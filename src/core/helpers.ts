import { ZaloError } from "../errors";
import type { RequestPayload } from "../request/BaseRequest";
import type { JsonObject } from "../types";
import type { BotLogger, FileInfo } from "./options";

/**
 * Drops `undefined` and `null` values so an unset option never reaches the
 * wire. An empty string is kept, and missing data becomes `{}`.
 */
export function compactPayload(data?: RequestPayload): RequestPayload {
  if (!data) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined && value !== null),
  );
}

/** Narrows a parsed body to a plain object, or `undefined` for an array, a primitive or `false`. */
export function asJsonObject(
  value: JsonObject | JsonObject[] | boolean | undefined,
): JsonObject | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value;
}

/**
 * Normalizes the shapes the API answers with: a list keeps its object entries, a
 * single object becomes a one-element list, and anything else becomes an empty
 * list.
 */
export function asJsonObjectArray(
  value: JsonObject | JsonObject[] | boolean | undefined,
): JsonObject[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is JsonObject => Boolean(item) && typeof item === "object");
  }

  const singleValue = asJsonObject(value);
  return singleValue ? [singleValue] : [];
}

/** Type guard for `.filter`: drops `undefined` only, so `null` survives. */
export function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

/**
 * Returns a fresh copy of the pattern with the `g` flag added when it is
 * missing, keeping every other flag. A new instance per match means `lastIndex`
 * starts at 0 instead of continuing from a previous call.
 */
export function createRegexMatcher(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

/** Trims, removes one leading `/` and lowercases, so `/Help` and `help` match. */
export function normalizeCommand(command: string): string {
  const normalized = command.trim().replace(/^\//, "");
  return normalized.toLowerCase();
}

/** Writes to `console.error`. The error context is accepted but not printed. */
export const defaultLogger: BotLogger = {
  error(message: string, error: unknown): void {
    console.error(message, error);
  },
};

/**
 * Waits `ms` milliseconds, or less when `signal` aborts. It never rejects, and
 * an already-aborted signal returns at once.
 */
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

/** Resolves after `ms` milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Maps a file payload to `FileInfo`, keeping `file_path` and `file_size` only
 * when they have that type. Returns `undefined` when `file_id` is not a string.
 */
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
 * Validates a webhook secret before the request goes out, throwing `ZaloError`
 * when it is absent or empty and again when its length is outside 8 to 256
 * characters. The API documents `secret_token` as required with that length
 * range and answers a 400 without it, so failing here keeps the message
 * readable.
 */
export function assertWebhookSecret(secretToken: string | undefined): asserts secretToken is string {
  if (typeof secretToken !== "string" || secretToken.length === 0) {
    throw new ZaloError("setWebhook requires a secretToken: Zalo rejects a webhook without a secret.");
  }

  if (secretToken.length < 8 || secretToken.length > 256) {
    throw new ZaloError("setWebhook secretToken must be 8 to 256 characters.");
  }
}
