import type { JsonObject } from "../types";

/** One chat. `id` is a string even when the payload sends a number. */
export class Chat {
  constructor(
    public readonly id: string,
    public readonly type?: string,
    public readonly raw?: JsonObject,
  ) {}

  /**
   * True when Zalo reports the chat as a group. Both polling and webhook
   * payloads send `chat_type` in upper case (`GROUP`, `PRIVATE`), so the
   * comparison ignores case instead of expecting `"group"`.
   */
  get isGroup(): boolean {
    return normalizeChatType(this.type) === "group";
  }

  /** True when the chat is a one-to-one chat with the bot. */
  get isDirect(): boolean {
    const type = normalizeChatType(this.type);
    return type === "private" || type === "direct";
  }

  /**
   * Builds a chat from a payload, or `undefined` when it carries no usable id.
   * `chat_type` wins over `type` when both are present.
   */
  static fromApi(data?: JsonObject): Chat | undefined {
    if (!data) {
      return undefined;
    }

    const id = readId(data.id);
    if (!id) {
      return undefined;
    }

    // An empty chat_type must not shadow a usable type, so both are required to
    // be non-empty strings before one wins over the other.
    const chatType = typeof data.chat_type === "string" ? data.chat_type.trim() : "";
    const plainType = typeof data.type === "string" ? data.type.trim() : "";
    const type = chatType.length > 0 ? chatType : plainType.length > 0 ? plainType : undefined;

    return new Chat(id, type, data);
  }
}

function normalizeChatType(value: string | undefined): string | undefined {
  return typeof value === "string" ? value.trim().toLowerCase() : undefined;
}

function readId(value: unknown): string | undefined {
  if (typeof value === "string" && value) {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return undefined;
}
