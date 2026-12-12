import { createRegexMatcher, normalizeCommand } from "../core/helpers";
import type {
  BotErrorContext,
  BotEvent,
  BotEventCallback,
  CommandCallback,
  CommandListener,
  EventListener,
  EventMetadata,
  TextListener,
  UpdateListener,
} from "../core/options";
import type { Message } from "../models/Message";
import type { Update } from "../models/Update";

/**
 * What the dispatcher needs from the bot: the public failure reporter, so a
 * throwing listener is reported on the bot it was registered on.
 */
export interface DispatchHost {
  reportError(error: unknown, context: BotErrorContext): Promise<void>;
}

/**
 * The listener registry and the dispatch order. Registration keeps insertion
 * order per bucket, and `start`/`once` semantics are the same as before the
 * split: dispatch runs on a copy of each bucket, and a `once` entry is removed in
 * `finally`, so a throwing listener is still unregistered.
 *
 * The buckets fire in a fixed order: update listeners, then event listeners for
 * every type the update carries, then text listeners, then command listeners.
 */
export class Dispatcher {
  private readonly eventListeners = new Map<BotEvent, EventListener[]>();
  private readonly textListeners: TextListener[] = [];
  private readonly commandListeners: CommandListener[] = [];
  private readonly updateListeners: UpdateListener[] = [];

  constructor(private readonly host: DispatchHost) {}

  on(event: BotEvent, callback: BotEventCallback): void {
    const listeners = this.eventListeners.get(event) ?? [];
    listeners.push({ callback, once: false });
    this.eventListeners.set(event, listeners);
  }

  once(event: BotEvent, callback: BotEventCallback): void {
    const listeners = this.eventListeners.get(event) ?? [];
    listeners.push({ callback, once: true });
    this.eventListeners.set(event, listeners);
  }

  off(event: BotEvent, callback: BotEventCallback): void {
    const listeners = this.eventListeners.get(event);
    if (!listeners) {
      return;
    }

    this.eventListeners.set(
      event,
      listeners.filter((listener) => listener.callback !== callback),
    );
  }

  onText(
    pattern: RegExp,
    callback: (message: Message, match: RegExpExecArray) => Promise<void> | void,
  ): void {
    this.textListeners.push({ pattern, callback, once: false });
  }

  onceText(
    pattern: RegExp,
    callback: (message: Message, match: RegExpExecArray) => Promise<void> | void,
  ): void {
    this.textListeners.push({ pattern, callback, once: true });
  }

  offText(
    pattern: RegExp,
    callback: (message: Message, match: RegExpExecArray) => Promise<void> | void,
  ): void {
    const patternSource = pattern.toString();
    for (let index = this.textListeners.length - 1; index >= 0; index -= 1) {
      const listener = this.textListeners[index];
      if (listener.pattern.toString() === patternSource && listener.callback === callback) {
        this.textListeners.splice(index, 1);
      }
    }
  }

  command(command: string, callback: CommandCallback): void {
    const normalized = normalizeCommand(command);
    if (!normalized) {
      throw new Error("Command name must not be empty");
    }

    this.commandListeners.push({
      command: normalized,
      callback,
    });
  }

  offCommand(command: string, callback: CommandCallback): void {
    const normalized = normalizeCommand(command);
    for (let index = this.commandListeners.length - 1; index >= 0; index -= 1) {
      const listener = this.commandListeners[index];
      if (listener.command === normalized && listener.callback === callback) {
        this.commandListeners.splice(index, 1);
      }
    }
  }

  onUpdate(callback: UpdateListener): void {
    this.updateListeners.push(callback);
  }

  offUpdate(callback: UpdateListener): void {
    for (let index = this.updateListeners.length - 1; index >= 0; index -= 1) {
      if (this.updateListeners[index] === callback) {
        this.updateListeners.splice(index, 1);
      }
    }
  }

  /**
   * Runs every bucket for one parsed update. `rawWasUpdate` says whether the
   * caller passed an `Update` instance, which decides whether an unreadable
   * payload is a parse failure or a real event with no message.
   */
  async dispatch(normalizedUpdate: Update | undefined, rawWasUpdate: boolean): Promise<void> {
    if (normalizedUpdate) {
      for (const listener of [...this.updateListeners]) {
        try {
          await listener(normalizedUpdate);
        } catch (error) {
          await this.host.reportError(error, {
            kind: "listener_user_code",
            source: "event_dispatch",
            update: normalizedUpdate,
            event: "message",
          });
        }
      }
    }

    if (!normalizedUpdate?.message) {
      // A payload with an event_name but no message is a real event (for
      // example message.unsupported.received), not a parse failure. Only a
      // payload we cannot read at all counts as one.
      if (!rawWasUpdate && !normalizedUpdate?.eventName) {
        await this.host.reportError(new Error("Unable to parse incoming update payload"), {
          kind: "payload_parse",
          source: "event_dispatch",
        });
      }
      return;
    }

    const metadata: EventMetadata = {
      update: normalizedUpdate,
      command: normalizedUpdate.command,
    };
    for (const eventType of normalizedUpdate.eventTypes) {
      const listeners = [...(this.eventListeners.get(eventType as BotEvent) ?? [])];
      for (const listener of listeners) {
        try {
          await listener.callback(normalizedUpdate.message, metadata);
        } catch (error) {
          await this.host.reportError(error, {
            kind: "listener_user_code",
            source: "event_dispatch",
            update: normalizedUpdate,
            event: eventType as BotEvent,
            command: normalizedUpdate.command,
          });
        } finally {
          if (listener.once) {
            this.off(eventType as BotEvent, listener.callback);
          }
        }
      }
    }

    if (normalizedUpdate.message.text) {
      for (const listener of [...this.textListeners]) {
        const match = createRegexMatcher(listener.pattern).exec(normalizedUpdate.message.text);
        if (match) {
          try {
            await listener.callback(normalizedUpdate.message, match);
          } catch (error) {
            await this.host.reportError(error, {
              kind: "listener_user_code",
              source: "text_listener",
              update: normalizedUpdate,
              command: normalizedUpdate.command,
            });
          } finally {
            if (listener.once) {
              this.offText(listener.pattern, listener.callback);
            }
          }
        }
      }
    }

    if (normalizedUpdate.command) {
      for (const listener of [...this.commandListeners]) {
        if (listener.command !== normalizedUpdate.command.name.toLowerCase()) {
          continue;
        }
        try {
          await listener.callback(normalizedUpdate.message, {
            command: normalizedUpdate.command,
            update: normalizedUpdate,
          });
        } catch (error) {
          await this.host.reportError(error, {
            kind: "listener_user_code",
            source: "command_listener",
            update: normalizedUpdate,
            command: normalizedUpdate.command,
            event: "command",
          });
        }
      }
    }
  }
}
