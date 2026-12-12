import { ZaloError } from "../errors";
import type { RequestPayload } from "../request/BaseRequest";
import type { JsonObject } from "../types";
import type { BotLogger, FileInfo } from "./options";

export function compactPayload(data?: RequestPayload): RequestPayload {
  if (!data) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined && value !== null),
  );
}

export function asJsonObject(
  value: JsonObject | JsonObject[] | boolean | undefined,
): JsonObject | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value;
}

export function asJsonObjectArray(
  value: JsonObject | JsonObject[] | boolean | undefined,
): JsonObject[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is JsonObject => Boolean(item) && typeof item === "object");
  }

  const singleValue = asJsonObject(value);
  return singleValue ? [singleValue] : [];
}

export function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

export function createRegexMatcher(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

export function normalizeCommand(command: string): string {
  const normalized = command.trim().replace(/^\//, "");
  return normalized.toLowerCase();
}

export const defaultLogger: BotLogger = {
  error(message: string, error: unknown): void {
    console.error(message, error);
  },
};

export async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    await sleep(ms);
    return;
  }
  if (signal.aborted) {
    return;
  }

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function toFileInfo(value: JsonObject | undefined): FileInfo | undefined {
  if (!value) {
    return undefined;
  }

  const fileId = value.file_id;
  if (typeof fileId !== "string") {
    return undefined;
  }

  return {
    fileId,
    filePath: typeof value.file_path === "string" ? value.file_path : undefined,
    fileSize: typeof value.file_size === "number" ? value.file_size : undefined,
    raw: value,
  };
}

/**
 * The API documents secret_token as required, 8 to 256 characters, and answers
 * a 400 when it is missing. Failing here keeps the message readable.
 */
export function assertWebhookSecret(secretToken: string | undefined): asserts secretToken is string {
  if (typeof secretToken !== "string" || secretToken.length === 0) {
    throw new ZaloError("setWebhook requires a secretToken: Zalo rejects a webhook without a secret.");
  }

  if (secretToken.length < 8 || secretToken.length > 256) {
    throw new ZaloError("setWebhook secretToken must be 8 to 256 characters.");
  }
}
