import { TextDecoder } from "node:util";
import type { Bot } from "../core/Bot";
import { assertWebhookSecret } from "../core/helpers";
import type { JsonObject } from "../types";

/** Header Zalo sends on every webhook call. */
export const WEBHOOK_SECRET_HEADER = "x-bot-api-secret-token";

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** The slice of an incoming request this module needs. `node:http` and Express both satisfy it. */
export interface WebhookRequestLike {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: "data", listener: (chunk: unknown) => void): unknown;
  on(event: "end", listener: () => void): unknown;
  on(event: "error", listener: (error: unknown) => void): unknown;
}

/** The slice of a response this module needs. */
export interface WebhookResponseLike {
  statusCode: number;
  setHeader?(name: string, value: string): unknown;
  end(chunk?: string): unknown;
}

/** Settings for `createWebhookHandler`. */
export interface WebhookHandlerOptions {
  /**
   * Required. Zalo documents that every call carries `X-Bot-Api-Secret-Token`
   * and that it must be verified before the payload is processed.
   */
  secretToken: string;
  /** Path the handler answers on. Defaults to `/webhook`. */
  path?: string;
  /** Reject bodies larger than this. Defaults to 1 MiB. */
  maxBodyBytes?: number;
  /**
   * Called for a rejected body or a failed dispatch (413, 400, 500), so the
   * caller can log them. A 404 or a bad secret never reaches it.
   */
  onError?: (error: unknown, request: WebhookRequestLike) => void;
}

/**
 * Compares the secret header with the configured token without leaking length
 * or content through timing. Returns false when the header is missing or empty,
 * when a repeated header has no first entry, or when the expected token is an
 * empty string.
 */
export function verifyWebhookSecret(
  headerValue: string | string[] | undefined,
  secretToken: string,
): boolean {
  const received = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!received || secretToken.length === 0) {
    return false;
  }

  let mismatch = received.length === secretToken.length ? 0 : 1;
  const length = Math.max(received.length, secretToken.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (received.charCodeAt(index) || 0) ^ (secretToken.charCodeAt(index) || 0);
  }

  return mismatch === 0;
}

/**
 * Collects a request body as text, refusing to buffer more than
 * `maxBodyBytes` (default 1 MiB) and rejecting with an `Error` that names the
 * limit. Chunks arrive as strings or `Uint8Array`; any other chunk type is
 * ignored, so its size is not counted.
 */
export function readWebhookBody(
  request: WebhookRequestLike,
  maxBodyBytes: number = DEFAULT_MAX_BODY_BYTES,
): Promise<string> {
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";

  return new Promise<string>((resolve, reject) => {
    request.on("data", (chunk: unknown) => {
      let text: string;

      if (typeof chunk === "string") {
        size += chunk.length;
        text = chunk;
      } else if (chunk instanceof Uint8Array) {
        size += chunk.byteLength;
        text = decoder.decode(chunk, { stream: true });
      } else {
        return;
      }

      if (size > maxBodyBytes) {
        reject(new Error(`Webhook body exceeded ${maxBodyBytes} bytes`));
        return;
      }

      body += text;
    });
    request.on("end", () => resolve(body + decoder.decode()));
    request.on("error", reject);
  });
}

/**
 * Builds a request handler that verifies the secret, parses the payload and
 * feeds it to the bot, so a webhook endpoint is one call instead of a
 * hand-written body reader plus a header comparison.
 *
 * Throws `ZaloError` when `options.secretToken` is missing or empty, before any
 * request arrives. The returned handler answers 404 for a method other than POST
 * or another path, 403 for a wrong secret, 413 for an oversized body, 400 for a
 * body that is not a JSON object, 500 when `bot.processUpdate` throws, and 200
 * `ok` otherwise.
 *
 * ```ts
 * createServer(createWebhookHandler(bot, { secretToken: process.env.SECRET! })).listen(3000);
 * ```
 */
export function createWebhookHandler(bot: Bot, options: WebhookHandlerOptions) {
  // Same 8-256 rule setWebhook enforces, so a secret cannot pass one side only.
  assertWebhookSecret(options.secretToken);

  const path = options.path ?? "/webhook";
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  return async function handleWebhookRequest(
    request: WebhookRequestLike,
    response: WebhookResponseLike,
  ): Promise<void> {
    const pathname = (request.url ?? "").split("?")[0];
    const method = (request.method ?? "POST").toUpperCase();

    if (method !== "POST" || pathname !== path) {
      respond(response, 404, "not found");
      return;
    }

    if (!verifyWebhookSecret(request.headers[WEBHOOK_SECRET_HEADER], options.secretToken)) {
      respond(response, 403, "unauthorized");
      return;
    }

    let rawBody: string;
    try {
      rawBody = await readWebhookBody(request, maxBodyBytes);
    } catch (error) {
      options.onError?.(error, request);
      respond(response, 413, "payload too large");
      return;
    }

    let payload: JsonObject;
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Webhook payload must be a JSON object");
      }
      payload = parsed as JsonObject;
    } catch (error) {
      options.onError?.(error, request);
      respond(response, 400, "invalid payload");
      return;
    }

    try {
      // Command parsing and the no-argument mentionFilter read the bot's own
      // names, which only `getMe()` fills in. Polling initializes before its
      // first poll; a webhook has no such moment, so do it here.
      await bot.initialize();
    } catch (error) {
      // A failed handshake must not drop the event: it still dispatches, only
      // mention parsing loses the cached names.
      options.onError?.(error, request);
    }

    try {
      await bot.processUpdate(payload);
    } catch (error) {
      options.onError?.(error, request);
      respond(response, 500, "processing failed");
      return;
    }

    respond(response, 200, "ok");
  };
}

function respond(response: WebhookResponseLike, statusCode: number, body: string): void {
  response.statusCode = statusCode;
  response.setHeader?.("content-type", "text/plain; charset=utf-8");
  response.end(body);
}
