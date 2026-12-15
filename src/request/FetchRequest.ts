import { DEFAULT_READ_TIMEOUT_MS } from "../constants";
import { TimedOut, NetworkError } from "../errors";
import type { RequestOptions } from "../types";
import { isFileInput } from "../types";
import { BaseRequest, type RequestPayload, type TransportResponse } from "./BaseRequest";

/**
 * Transport settings. Both timeouts are in **milliseconds**, unlike
 * `RequestOptions.readTimeout`, which is in seconds.
 */
export interface FetchRequestConfig {
  /** Fallback timeout in **milliseconds** when a request sets none. Defaults to `DEFAULT_READ_TIMEOUT_MS`. */
  readTimeout?: number;
  /** Timeouts in **milliseconds** per profile; a request's own policy wins over it. */
  timeoutPolicy?: {
    shortMs?: number;
    standardMs?: number;
    longPollMs?: number;
  };
}

/**
 * The zero-dependency transport, built on the global `fetch`. A payload holding
 * a `FileInput` is sent as multipart, anything else as JSON.
 */
export class FetchRequest extends BaseRequest {
  /** Default timeout in **milliseconds**: `DEFAULT_READ_TIMEOUT_MS` unless the config sets another. */
  readonly readTimeout?: number;

  constructor(private readonly config: FetchRequestConfig = {}) {
    super();
    this.readTimeout = config.readTimeout ?? DEFAULT_READ_TIMEOUT_MS;
  }

  /** No-op: `fetch` needs no preparation. */
  async initialize(): Promise<void> {}

  /** No-op: `fetch` keeps nothing to release. */
  async shutdown(): Promise<void> {}

  /**
   * Performs the call and aborts it when the timeout expires.
   *
   * An aborted call throws `TimedOut`, with the message `Request aborted` when
   * the caller's own signal fired; any other failure throws `NetworkError` with
   * the original message. A timeout of 0 means no timeout at all.
   */
  protected async doRequest(
    url: string,
    method: "GET" | "POST",
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<TransportResponse> {
    const timeoutMs = this.resolveTimeout(options);
    // A zero timeout means "wait as long as the server needs", not "abort now".
    const timeoutController = timeoutMs > 0 ? new AbortController() : undefined;
    const timeoutId =
      timeoutController === undefined
        ? undefined
        : setTimeout(() => timeoutController.abort(), timeoutMs);
    const merged = mergeSignals(options?.signal, timeoutController?.signal);

    try {
      const hasUpload = data !== undefined && Object.values(data).some(isFileInput);
      const response = await fetch(url, {
        method,
        headers: hasUpload
          ? { "User-Agent": "zalo-bot-js" }
          : {
              "Content-Type": "application/json",
              "User-Agent": "zalo-bot-js",
            },
        body:
          method !== "POST"
            ? undefined
            : hasUpload
              ? buildFormData(data as RequestPayload)
              : JSON.stringify(this.compactPayload(data)),
        signal: merged.signal,
      });

      return {
        status: response.status,
        body: await response.text(),
      };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        if (options?.signal?.aborted) {
          throw new TimedOut("Request aborted");
        }
        throw new TimedOut();
      }
      throw new NetworkError(`fetch.${error instanceof Error ? error.message : String(error)}`);
    } finally {
      merged.cleanup();
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }

  private resolveTimeout(options?: RequestOptions): number {
    const explicitPolicy = options?.timeoutPolicy;
    const configPolicy = this.config.timeoutPolicy;
    const profile = options?.timeoutProfile ?? "standard";
    const profileTimeout =
      profile === "short"
        ? explicitPolicy?.shortMs ?? configPolicy?.shortMs
        : profile === "long_poll"
          ? explicitPolicy?.longPollMs ?? configPolicy?.longPollMs
          : explicitPolicy?.standardMs ?? configPolicy?.standardMs;
    if (profileTimeout === Number.POSITIVE_INFINITY) {
      return 0;
    }
    if (typeof profileTimeout === "number" && Number.isFinite(profileTimeout)) {
      return Math.max(profileTimeout, 0);
    }

    const readTimeoutSeconds = options?.readTimeout;

    if (readTimeoutSeconds === Number.POSITIVE_INFINITY) {
      return 0;
    }
    if (typeof readTimeoutSeconds === "number" && Number.isFinite(readTimeoutSeconds)) {
      return Math.max(readTimeoutSeconds, 0) * 1000;
    }

    return this.readTimeout ?? DEFAULT_READ_TIMEOUT_MS;
  }

  private compactPayload(data?: RequestPayload): Record<string, string | number | boolean> {
    if (!data) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined && value !== null),
    ) as Record<string, string | number | boolean>;
  }
}

function mergeSignals(
  signalA?: AbortSignal,
  signalB?: AbortSignal,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  const noop = () => {};
  if (!signalA) {
    return { signal: signalB, cleanup: noop };
  }
  if (!signalB) {
    return { signal: signalA, cleanup: noop };
  }
  if (signalA.aborted || signalB.aborted) {
    const controller = new AbortController();
    controller.abort();
    return { signal: controller.signal, cleanup: noop };
  }

  const controller = new AbortController();
  const detach = () => {
    signalA.removeEventListener("abort", abort);
    signalB.removeEventListener("abort", abort);
  };
  const abort = () => {
    controller.abort();
    detach();
  };
  signalA.addEventListener("abort", abort, { once: true });
  signalB.addEventListener("abort", abort, { once: true });
  return { signal: controller.signal, cleanup: detach };
}

function buildFormData(data: RequestPayload): FormData {
  const form = new FormData();

  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) {
      continue;
    }

    if (isFileInput(value)) {
      const blob = new Blob([value.data], { type: value.contentType ?? "application/octet-stream" });
      form.append(key, blob, value.filename);
      continue;
    }

    // The API rejects JSON-encoded strings in a form body, so strings go raw
    // and everything else keeps its JSON form.
    form.append(key, typeof value === "string" ? value : JSON.stringify(value));
  }

  return form;
}
