import {
  ApiError,
  BadRequest,
  ChatMigrated,
  Conflict,
  Forbidden,
  InvalidToken,
  NetworkError,
  RetryAfter,
  TimedOut,
  ZaloError,
} from "../errors";
import type {
  JsonObject,
  RequestAttemptContext,
  RequestOptions,
  RequestResponseContext,
  RetryErrorKind,
  RetryPolicy,
} from "../types";

/**
 * A request body. `undefined` and `null` values are dropped before sending,
 * while an empty string is kept.
 */
export interface RequestPayload {
  [key: string]: string | number | boolean | null | undefined | unknown;
}

/** A raw transport answer: the HTTP status and the body as text. */
export interface TransportResponse {
  status: number;
  body: string;
}

/**
 * Base class for a transport. A subclass implements one HTTP call; `post` and
 * `requestWrapper` add JSON decoding, error mapping and retries on top of it.
 */
export abstract class BaseRequest {
  /**
   * Default read timeout of the transport, in **milliseconds**. Note that
   * `RequestOptions.readTimeout`, which a caller passes per request, is in
   * seconds and wins over this value.
   */
  abstract readonly readTimeout?: number;

  /** Prepares the transport, once, before the first request. */
  abstract initialize(): Promise<void>;

  /** Releases whatever `initialize` acquired. */
  abstract shutdown(): Promise<void>;

  /** Performs a single HTTP call and returns the raw answer, unparsed. */
  protected abstract doRequest(
    url: string,
    method: "GET" | "POST",
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<TransportResponse>;

  /**
   * POSTs a JSON body and returns its `result` field.
   *
   * Zalo reports failures with HTTP 200 and `ok: false`, so the body decides the
   * outcome: a failing body throws, except `getUpdates` answering `error_code`
   * 408, which is an empty long poll and returns `undefined`.
   */
  async post(
    url: string,
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<JsonObject | JsonObject[] | boolean | undefined> {
    const response = await this.requestWrapper(url, "POST", data, options);
    const json = this.parseJsonPayload(response.body);

    // Zalo reports failures with HTTP 200 and ok:false, so the error_code in
    // the body is the real source of truth, not the status line.
    if (json.ok === false) {
      const errorCode = typeof json.error_code === "number" ? json.error_code : undefined;
      // A long poll that closes with nothing in it answers ok:false, error_code 408.
      if (errorCode === 408 && url.endsWith("/getUpdates")) {
        return undefined;
      }

      throw mapApiError(json);
    }

    return json.result as JsonObject | JsonObject[] | boolean | undefined;
  }

  /**
   * Sends the call through the retry policy and returns the first 2xx answer.
   * Non-2xx statuses become SDK errors, and both hooks run on success and on
   * failure; an aborted signal stops further attempts.
   */
  protected async requestWrapper(
    url: string,
    method: "GET" | "POST",
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<TransportResponse> {
    const retryPolicy = resolveRetryPolicy(options?.retryPolicy);
    let attempt = 1;

    while (attempt <= retryPolicy.maxAttempts) {
      const start = Date.now();
      const attemptContext: RequestAttemptContext = {
        url,
        method,
        data: data as Record<string, unknown> | undefined,
        attempt,
      };
      await this.callBeforeRequestHook(options, attemptContext);

      let response: TransportResponse | undefined;
      let error: unknown;

      try {
        response = await this.doRequest(url, method, data, options);
        if (response.status >= 200 && response.status <= 299) {
          await this.callAfterResponseHook(options, {
            ...attemptContext,
            durationMs: Date.now() - start,
            responseStatus: response.status,
            responseBody: response.body,
          });
          return response;
        }

        error = this.mapErrorFromResponse(response);
      } catch (caught) {
        error = this.normalizeRequestError(caught);
      }

      await this.callAfterResponseHook(options, {
        ...attemptContext,
        durationMs: Date.now() - start,
        responseStatus: response?.status,
        responseBody: response?.body,
        error,
      });

      if (!this.shouldRetry(error, retryPolicy, options?.signal) || attempt >= retryPolicy.maxAttempts) {
        throw error;
      }

      await sleep(this.computeRetryDelayMs(attempt, retryPolicy, error), options?.signal);
      attempt += 1;
    }

    throw new NetworkError("Request retry loop exhausted unexpectedly");
  }

  /** Parses a body, throwing `ZaloError` when it is not valid JSON. */
  protected parseJsonPayload(payload: string): JsonObject {
    try {
      return JSON.parse(payload) as JsonObject;
    } catch (error) {
      throw new ZaloError(`Invalid server response: ${String(error)}`);
    }
  }

  private mapErrorFromResponse(response: TransportResponse): ZaloError {
    const payload = this.parseJsonPayload(response.body);
    const description = String(payload.description ?? "Unknown HTTP error");
    const parameters = payload.parameters as JsonObject | undefined;

    if (parameters?.migrate_to_chat_id && typeof parameters.migrate_to_chat_id === "number") {
      return new ChatMigrated(parameters.migrate_to_chat_id);
    }

    if (parameters?.retry_after && typeof parameters.retry_after === "number") {
      return new RetryAfter(parameters.retry_after);
    }

    if (response.status === 403) {
      // The API documents 403 as an internal server error, not a denial.
      return new NetworkError(description);
    }

    if (response.status === 401) {
      return new InvalidToken(description);
    }

    if (response.status === 404) {
      // Documented as "wrong path or unknown API", not a bad token.
      return new BadRequest(description);
    }

    if (response.status === 400) {
      return new BadRequest(description);
    }

    if (response.status === 409) {
      return new Conflict(description);
    }

    return new NetworkError(`${description} (${response.status})`);
  }

  private normalizeRequestError(error: unknown): ZaloError {
    if (error instanceof ZaloError) {
      return error;
    }
    return new NetworkError(`Unknown error in HTTP implementation: ${String(error)}`);
  }

  private shouldRetry(error: unknown, policy: Required<RetryPolicy>, signal?: AbortSignal): boolean {
    if (signal?.aborted) {
      return false;
    }

    const kind = toRetryErrorKind(error);
    return policy.retryOn.includes(kind);
  }

  private computeRetryDelayMs(
    attempt: number,
    policy: Required<RetryPolicy>,
    error: unknown,
  ): number {
    // The server knows better than our backoff curve how long flood control lasts.
    if (error instanceof RetryAfter) {
      return Math.max(0, error.retryAfter) * 1000;
    }

    const base = policy.baseDelayMs * 2 ** Math.max(attempt - 1, 0);
    const bounded = Math.min(policy.maxDelayMs, base);
    if (policy.jitterRatio <= 0) {
      return bounded;
    }

    const min = Math.max(0, bounded * (1 - policy.jitterRatio));
    const max = bounded * (1 + policy.jitterRatio);
    return Math.floor(min + Math.random() * (max - min));
  }

  private async callBeforeRequestHook(
    options: RequestOptions | undefined,
    context: RequestAttemptContext,
  ): Promise<void> {
    try {
      await options?.hooks?.beforeRequest?.(context);
    } catch {
      // Hooks are observer code: a throwing hook must not change the request outcome.
    }
  }

  private async callAfterResponseHook(
    options: RequestOptions | undefined,
    context: RequestResponseContext,
  ): Promise<void> {
    try {
      await options?.hooks?.afterResponse?.(context);
    } catch {
      // Hooks are observer code: a throwing hook must not change the request outcome.
    }
  }
}

function mapApiError(payload: JsonObject): ZaloError {
  const errorCode = typeof payload.error_code === "number" ? payload.error_code : undefined;
  const description =
    typeof payload.description === "string" && payload.description.length > 0
      ? payload.description
      : "Request was rejected by the server";

  switch (errorCode) {
    case 400:
      return new BadRequest(description);
    case 401:
      return new InvalidToken(description);
    case 404:
      return new BadRequest(description);
    case 408:
      return new TimedOut(description);
    case 403:
    case 503:
      return new NetworkError(description);
    default:
      return new ApiError(description, errorCode);
  }
}

function resolveRetryPolicy(policy?: RetryPolicy): Required<RetryPolicy> {
  return {
    maxAttempts: Math.max(1, policy?.maxAttempts ?? 1),
    baseDelayMs: Math.max(0, policy?.baseDelayMs ?? 250),
    maxDelayMs: Math.max(0, policy?.maxDelayMs ?? 3000),
    jitterRatio: Math.max(0, Math.min(1, policy?.jitterRatio ?? 0.2)),
    retryOn: policy?.retryOn ?? ["timed_out", "network_error", "conflict", "retry_after"],
  };
}

function toRetryErrorKind(error: unknown): RetryErrorKind {
  if (error instanceof TimedOut) {
    return "timed_out";
  }
  if (error instanceof RetryAfter) {
    return "retry_after";
  }
  if (error instanceof Conflict) {
    return "conflict";
  }
  if (error instanceof BadRequest) {
    return "bad_request";
  }
  if (error instanceof Forbidden) {
    return "forbidden";
  }
  if (error instanceof InvalidToken) {
    return "invalid_token";
  }
  if (error instanceof NetworkError) {
    return "network_error";
  }
  return "zalo_error";
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return;
  }
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
