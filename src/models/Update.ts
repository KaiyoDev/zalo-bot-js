import type { Bot } from "../core/Bot";
import type { JsonObject } from "../types";
import { Message } from "./Message";
import { User } from "./User";

/** A command parsed out of the message text. */
export interface ParsedCommand {
  /** Command name without the leading slash, in the case the user typed it. */
  name: string;
  /** Everything after the name, trimmed, as one string. */
  argsRaw: string;
  /** `argsRaw` split on runs of whitespace; empty when there are no arguments. */
  args: string[];
}

/** The unwrapped `result` of a webhook payload. */
export interface WebhookEventResult {
  eventName: string;
  message?: JsonObject;
}

/**
 * The webhook body Zalo posts is bare: `{ event_name, message }`. The envelope
 * fields are still accepted because some transports hand over `{ ok, result }`.
 */
export interface WebhookPayload {
  event_name?: string;
  message?: JsonObject;
  ok?: boolean;
  result?: WebhookEventResult;
}

/** One incoming update: the event name plus the message it carried, if any. */
export class Update {
  constructor(
    /** `update_id`, used as the next polling offset. */
    public readonly updateId?: number,
    public readonly message?: Message,
    /** The payload as it arrived. */
    public readonly raw?: JsonObject,
    /** `event_name`, for example `message.text.received`. */
    public readonly eventName?: string,
  ) {}

  /** The user who sent the message, when there is one. */
  get effectiveUser(): User | undefined {
    return this.message?.fromUser;
  }

  /**
   * Event names this update triggers, derived from what the message carries:
   * `message` first, then `text`, `command`, `photo`, `sticker`, `voice`,
   * `file` and `link` when present.
   */
  get eventTypes(): string[] {
    const eventTypes = new Set<string>();

    if (this.message) {
      eventTypes.add("message");
    }

    if (this.message?.text) {
      eventTypes.add("text");
      if (this.command) {
        eventTypes.add("command");
      }
    }

    if (this.message?.photoUrl) {
      eventTypes.add("photo");
    }

    if (this.message?.sticker) {
      eventTypes.add("sticker");
    }

    if (this.message?.voiceUrl) {
      eventTypes.add("voice");
    }

    if (this.message?.fileUrl) {
      eventTypes.add("file");
    }

    if (this.message?.linkUrl) {
      eventTypes.add("link");
    }

    return [...eventTypes];
  }

  /** True when `eventTypes` contains the name. */
  hasEventType(eventType: string): boolean {
    return this.eventTypes.includes(eventType);
  }

  /**
   * The message text parsed as a command. A group mention is stripped using the
   * cached bot account name, so `@Bot /start` parses as well.
   */
  get command(): ParsedCommand | undefined {
    return parseCommand(this.message?.text, this.message?.bot?.cachedUser?.accountName);
  }

  /**
   * Builds an update from a payload, or `undefined` when there is none. Both the
   * bare `{ event_name, message }` body and the `{ ok, result }` envelope are
   * accepted; `raw` keeps the payload as it arrived.
   */
  static fromApi(data?: JsonObject, bot?: Bot): Update | undefined {
    if (!data) {
      return undefined;
    }

    // Webhook payloads arrive as { ok, result: { event_name, message } }, but the
    // transport already unwraps them, so both shapes are accepted here.
    const envelope = (data as Record<string, unknown>).result;
    const payload =
      envelope && typeof envelope === "object" && !Array.isArray(envelope)
        ? (envelope as JsonObject)
        : data;

    return new Update(
      readUpdateId(payload) ?? readUpdateId(data),
      Message.fromApi(asJsonObject(payload.message), bot),
      data,
      typeof payload.event_name === "string" ? payload.event_name : undefined,
    );
  }
}

function readUpdateId(data?: JsonObject): number | undefined {
  if (!data) {
    return undefined;
  }

  const value = data.update_id;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? undefined : parsed;
  }

  return undefined;
}

function asJsonObject(value: unknown): JsonObject | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as JsonObject;
}

/**
 * Parses `/name args` out of message text, or returns `undefined` when the text
 * holds no command.
 *
 * A leading `@mention` is removed before parsing: matched exactly against
 * `botAccountName` when it is given, and otherwise against any `@word`. Only text
 * that does not already start with `/` is treated as mentioned, so `/start` with
 * `@` in its arguments keeps them. The name comes back as typed, without the
 * slash.
 */
export function parseCommand(text: string | undefined, botAccountName?: string): ParsedCommand | undefined {
  if (!text) {
    return undefined;
  }

  let normalized = text.trim();

  // Handle @mention in groups: strip "@BotName " prefix
  // If botAccountName is provided, use it for precise matching
  if (normalized.includes("@") && !normalized.startsWith("/")) {
    if (botAccountName) {
      // Precise match: @BotName followed by space
      const escapedName = botAccountName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const mentionRegex = new RegExp(`^@${escapedName}\\s+`, "i");
      normalized = normalized.replace(mentionRegex, "");
    } else {
      // Fallback: match @ followed by non-space chars
      const mentionMatch = normalized.match(/^@[^\s/]+\s+/i);
      if (mentionMatch) {
        normalized = normalized.slice(mentionMatch[0].length);
      }
    }
  }

  if (!normalized.startsWith("/") || normalized.length <= 1) {
    return undefined;
  }

  const body = normalized.slice(1);
  const [rawName, ...rest] = body.split(/\s+/);
  // Groups send "/start@BotName"; the bot name is not part of the command.
  const name = rawName.trim().replace(/@[^\s]+$/, "");
  if (!name) {
    return undefined;
  }

  const argsRaw = rest.join(" ").trim();
  return {
    name,
    argsRaw,
    args: argsRaw ? argsRaw.split(/\s+/) : [],
  };
}
