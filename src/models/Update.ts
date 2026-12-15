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
 * The `{ ok, result }` envelope some transports hand over. `ok` and `result`
 * stay required, as they were in 0.2.x, so code that reads them keeps
 * compiling; the bare fields are here for the body Zalo actually posts, which
 * is `WebhookEvent`.
 */
export interface WebhookPayload {
  ok: boolean;
  result: WebhookEventResult;
  /** Present when the same object is the bare body Zalo posts. */
  event_name?: string;
  /** Present when the same object is the bare body Zalo posts. */
  message?: JsonObject;
}

/**
 * The bare body Zalo posts to a webhook: `{ event_name, message }`, with no
 * envelope. Use it to type a captured body; `processUpdate` accepts it.
 */
export interface WebhookEvent {
  event_name: string;
  message?: JsonObject;
}

/** One incoming update: the event name plus the message it carried, if any. */
export class Update {
  constructor(
    /**
     * `update_id`, used as the next polling offset when the payload carries one.
     * The live API does not send it, so polling has nothing to dedupe on.
     */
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
   * cached bot account name and display name, so `@Bot icheck /start` parses as
   * well as `@Bot /start`.
   */
  get command(): ParsedCommand | undefined {
    const cachedUser = this.message?.bot?.cachedUser;
    return parseCommand(this.message?.text, cachedUser?.accountName, cachedUser?.displayName);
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
 * Removes a leading `@name` mention. Every known name is matched, longest
 * first, with any run of whitespace between its words, because Zalo writes the
 * mention as the name shown in the group: `@Bot icheck /start` is a real
 * payload, and a padded display name or a double space must still match.
 *
 * Once at least one name is known, a mention of somebody else is left alone, so
 * `@alice /start` is not this bot's command. With no known name there is
 * nothing to compare against, so the first leading `@word` is removed instead.
 * Text without a leading mention comes back trimmed and unchanged.
 */
export function stripMention(text: string, ...names: (string | undefined)[]): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("@")) {
    return trimmed;
  }

  const known = names
    .filter((name): name is string => typeof name === "string" && normalizeName(name).length > 0)
    .sort((left, right) => normalizeName(right).length - normalizeName(left).length);

  for (const name of known) {
    const mentionRegex = new RegExp(`^@${nameToRegexSource(name)}(?=\\s|$)`, "iu");
    if (mentionRegex.test(trimmed)) {
      return trimmed.replace(mentionRegex, "").trim();
    }
  }

  if (known.length > 0) {
    return trimmed;
  }

  const genericMatch = trimmed.match(/^@[^\s/]+\s+/iu);
  return genericMatch ? trimmed.slice(genericMatch[0].length) : trimmed;
}

/** A name as it is written, with its whitespace collapsed. */
function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/**
 * Turns a bot name into a regular-expression source: each word escaped, words
 * joined by `\s+` so a double space still matches. Exported because
 * `mentionFilter` has to match the same name the command parser strips.
 */
export function nameToRegexSource(name: string): string {
  return normalizeName(name)
    .split(" ")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
}

/**
 * Parses `/name args` out of message text, or returns `undefined` when the text
 * holds no command.
 *
 * A leading `@mention` is removed first, matching the bot's account name and
 * display name, so a group message works whether it is written `@Bot /start` or
 * `@Bot icheck /start`. The name comes back as typed, without the slash.
 */
export function parseCommand(
  text: string | undefined,
  botAccountName?: string,
  botDisplayName?: string,
): ParsedCommand | undefined {
  if (!text) {
    return undefined;
  }

  // Groups deliver "@BotName /start"; the mention is not part of the command.
  const normalized = stripMention(text, botAccountName, botDisplayName);

  if (!normalized.startsWith("/") || normalized.length <= 1) {
    return undefined;
  }

  const body = normalized.slice(1);
  const [rawName, ...rest] = body.split(/\s+/);
  // Groups also deliver "/start@BotName".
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
