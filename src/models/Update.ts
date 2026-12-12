import type { Bot } from "../core/Bot";
import type { JsonObject } from "../types";
import { Message } from "./Message";
import { User } from "./User";

export interface ParsedCommand {
  name: string;
  argsRaw: string;
  args: string[];
}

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

export class Update {
  constructor(
    public readonly updateId?: number,
    public readonly message?: Message,
    public readonly raw?: JsonObject,
    public readonly eventName?: string,
  ) {}

  get effectiveUser(): User | undefined {
    return this.message?.fromUser;
  }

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

  hasEventType(eventType: string): boolean {
    return this.eventTypes.includes(eventType);
  }

  get command(): ParsedCommand | undefined {
    return parseCommand(this.message?.text, this.message?.bot?.cachedUser?.accountName);
  }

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
  const name = rawName.trim();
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
