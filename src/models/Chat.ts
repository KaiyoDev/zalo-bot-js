import type { JsonObject } from "../types";

export class Chat {
  constructor(
    public readonly id: string,
    public readonly type?: string,
    public readonly raw?: JsonObject,
  ) {}

  static fromApi(data?: JsonObject): Chat | undefined {
    if (!data) {
      return undefined;
    }

    const id = readId(data.id);
    if (!id) {
      return undefined;
    }

    // Webhooks use chat_type, polling payloads use type.
    const type =
      typeof data.chat_type === "string"
        ? data.chat_type
        : typeof data.type === "string"
          ? data.type
          : undefined;

    return new Chat(id, type, data);
  }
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
