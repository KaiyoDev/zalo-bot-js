/** A value a JSON encode/decode round trip returns unchanged. */
export type JsonPrimitive = string | number | boolean | null;

/** Any value the API can send or receive in a JSON body. */
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];

/**
 * A decoded JSON object. Values may be `undefined` so a payload can be built
 * from optional fields; `undefined` and `null` keys are stripped before the
 * request is sent, while an empty string is kept.
 */
export interface JsonObject {
  [key: string]: JsonValue | undefined;
}

/**
 * Which timeout budget a request uses. Defaults to `standard`; the polling loop
 * asks for `long_poll` because `getUpdates` holds the connection open.
 */
export type TimeoutProfile = "short" | "standard" | "long_poll";

/**
 * Timeout per profile, in **milliseconds**. A policy on the individual request
 * wins over the transport config, and `Number.POSITIVE_INFINITY` disables the
 * timeout for that profile.
 */
export interface TimeoutPolicy {
  /** Budget for the `short` profile, in milliseconds. */
  shortMs?: number;
  /** Budget for the `standard` profile, in milliseconds. */
  standardMs?: number;
  /** Budget for the `long_poll` profile, in milliseconds. */
  longPollMs?: number;
}

/** The error categories a `RetryPolicy.retryOn` list can name. */
export type RetryErrorKind =
  | "timed_out"
  | "network_error"
  | "conflict"
  | "retry_after"
  | "bad_request"
  | "forbidden"
  | "invalid_token"
  | "zalo_error";

/**
 * Retry schedule. Defaults: one attempt, 250 ms base delay doubling per attempt,
 * 3000 ms cap, 0.2 jitter, and retries only for `timed_out`, `network_error`,
 * `conflict` and `retry_after`.
 */
export interface RetryPolicy {
  /** Total attempts, the first one included. Defaults to 1, so nothing is retried. */
  maxAttempts?: number;
  /** Delay before the second attempt, in milliseconds. Doubles per attempt. Defaults to 250. */
  baseDelayMs?: number;
  /** Upper bound for a computed delay, in milliseconds. Defaults to 3000. */
  maxDelayMs?: number;
  /** Fraction of the delay to randomise, clamped to 0..1. Defaults to 0.2. */
  jitterRatio?: number;
  /** Error kinds that are retried at all. Defaults to the four transient kinds. */
  retryOn?: RetryErrorKind[];
}

/** What a `beforeRequest` hook receives for one attempt. `attempt` counts from 1. */
export interface RequestAttemptContext {
  url: string;
  method: "GET" | "POST";
  data?: Record<string, unknown>;
  attempt: number;
}

/**
 * What an `afterResponse` hook receives: the attempt plus its timing and
 * outcome. A failed attempt fills `error` and leaves the response fields
 * unset, so the hook runs on failures and retries too.
 */
export interface RequestResponseContext extends RequestAttemptContext {
  /** Wall-clock duration of the attempt, in milliseconds. */
  durationMs: number;
  responseStatus?: number;
  responseBody?: string;
  error?: unknown;
}

/**
 * Observer callbacks around every attempt, retries included. A throwing hook is
 * swallowed: hooks cannot change the outcome of a request.
 */
export interface RequestHooks {
  beforeRequest?: (context: RequestAttemptContext) => Promise<void> | void;
  afterResponse?: (context: RequestResponseContext) => Promise<void> | void;
}

/**
 * Transport settings for a single request. `timeoutPolicy` wins over
 * `readTimeout`, which wins over the transport default.
 */
export interface RequestOptions {
  /**
   * Read timeout in **seconds**; `FetchRequest` multiplies it by 1000.
   * `Number.POSITIVE_INFINITY` turns the timeout off.
   */
  readTimeout?: number;
  /** Accepted for symmetry. `FetchRequest` reads only `readTimeout`. */
  writeTimeout?: number;
  /** Accepted for symmetry. `FetchRequest` reads only `readTimeout`. */
  connectTimeout?: number;
  /** Accepted for symmetry. `FetchRequest` reads only `readTimeout`. */
  poolTimeout?: number;
  /**
   * Cancels the request. An abort during the call throws `TimedOut`, and an
   * aborted request is never retried.
   */
  signal?: AbortSignal;
  /** Profile used to pick a value from `timeoutPolicy`. Defaults to `standard`. */
  timeoutProfile?: TimeoutProfile;
  /** Timeouts in **milliseconds** for the profiles this request may use. */
  timeoutPolicy?: TimeoutPolicy;
  /** Replaces the transport default retry schedule for this request. */
  retryPolicy?: RetryPolicy;
  /** Hooks run around every attempt of this request. */
  hooks?: RequestHooks;
}

/**
 * A local file to upload. The API accepts a URL string or a file for `photo`,
 * `voice` and `file`; pass this shape to upload bytes instead of a URL.
 */
export interface FileInput {
  data: Uint8Array;
  filename: string;
  /** MIME type of the uploaded part. Defaults to `application/octet-stream`. */
  contentType?: string;
}

/**
 * True when the value is a local-file upload: `data` is a `Uint8Array` and
 * `filename` is a string.
 */
export function isFileInput(value: unknown): value is FileInput {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<FileInput>;
  return candidate.data instanceof Uint8Array && typeof candidate.filename === "string";
}
