import type { JsonObject } from "../types";

/** The outcome of the last verification attempt Zalo made against the URL. */
export interface WebhookVerificationResult {
  ok: boolean;
  url: string;
  /** Result code such as `webhook.http.403`; empty when the payload had none. */
  outcome: string;
  /** What to check when `ok` is false. */
  hint?: string;
}

/** Answer of `setWebhook`. */
export interface WebhookResult {
  url: string;
  /** Numeric form of `updated_at`, in milliseconds. Same value as `updatedAtMs`. */
  updatedAt?: number;
  updatedAtMs?: number;
  verification?: WebhookVerificationResult;
  raw?: JsonObject;
}

/**
 * Answer of `getWebhookInfo`. `updatedAt` keeps the payload value as text, even
 * when it arrived as a number, while `updatedAtMs` is the same instant in
 * **milliseconds**; only the numeric field is safe to compare.
 */
export class WebhookInfo {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: string,
    public readonly raw?: JsonObject,
    /** Same instant as `updatedAt`, as milliseconds. Use this to compare timestamps. */
    public readonly updatedAtMs?: number,
  ) {}

  /** Builds from a payload, or `undefined` when it carries no string `url`. */
  static fromApi(data?: JsonObject): WebhookInfo | undefined {
    if (!data || typeof data.url !== "string") {
      return undefined;
    }

    const timestamp = parseTimestamp(data.updated_at);
    return new WebhookInfo(data.url, timestamp.iso, data, timestamp.ms);
  }
}

/**
 * Parsed answer of `setWebhook`. Unlike `WebhookInfo`, `updatedAt` is already in
 * **milliseconds** here, and `updatedAtMs` repeats it.
 */
export class WebhookResultModel {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: number,
    public readonly verification?: WebhookVerificationResult,
    public readonly raw?: JsonObject,
    /** Same instant as `updatedAt`. Named the same on every webhook model. */
    public readonly updatedAtMs?: number,
  ) {}

  /**
   * Builds from a payload, or `undefined` when it carries no string `url`. A
   * missing `verification` stays undefined rather than becoming an empty object.
   */
  static fromApi(data?: JsonObject): WebhookResultModel | undefined {
    if (!data || typeof data.url !== "string") {
      return undefined;
    }

    const verificationRaw = data.verification as JsonObject | undefined;
    const verification: WebhookVerificationResult | undefined = verificationRaw
      ? {
          ok: typeof verificationRaw.ok === "boolean" ? verificationRaw.ok : false,
          url: typeof verificationRaw.url === "string" ? verificationRaw.url : data.url,
          outcome: typeof verificationRaw.outcome === "string" ? verificationRaw.outcome : "",
          hint: typeof verificationRaw.hint === "string" ? verificationRaw.hint : undefined,
        }
      : undefined;

    const timestamp = parseTimestamp(data.updated_at);

    return new WebhookResultModel(data.url, timestamp.ms, verification, data, timestamp.ms);
  }
}

/** Answer of `testWebhook`. */
export interface TestWebhookResult {
  ok: boolean;
  url: string;
  /** Result code for the test call. */
  outcome: string;
  hint?: string;
}

/** Parsed answer of `testWebhook`. */
export class TestWebhookResultModel {
  constructor(
    public readonly ok: boolean,
    public readonly url: string,
    public readonly outcome: string,
    public readonly hint?: string,
    public readonly raw?: JsonObject,
  ) {}

  /**
   * Accepts a bare result object as well as the `{ result }` envelope. Fields with
   * the wrong type fall back to `false`, an empty string or undefined.
   */
  static fromApi(data?: JsonObject): TestWebhookResultModel | undefined {
    if (!data) {
      return undefined;
    }

    // The transport hands over the unwrapped result, so accept a bare result
    // object as well as the { result } envelope.
    const envelope = data.result;
    const result =
      envelope && typeof envelope === "object" && !Array.isArray(envelope)
        ? (envelope as JsonObject)
        : data;

    const ok = typeof result.ok === "boolean" ? result.ok : false;
    const url = typeof result.url === "string" ? result.url : "";
    const outcome = typeof result.outcome === "string" ? result.outcome : "";
    const hint = typeof result.hint === "string" ? result.hint : undefined;

    return new TestWebhookResultModel(ok, url, outcome, hint, data);
  }
}

interface ParsedTimestamp {
  iso?: string;
  ms?: number;
}

/**
 * `updated_at` arrives as milliseconds, but older payloads and hand-written
 * fixtures also send it as a numeric string or an ISO date, so all three are
 * accepted. A non-numeric string is kept verbatim and never loses its value.
 */
function parseTimestamp(value: unknown): ParsedTimestamp {
  if (typeof value === "number") {
    return Number.isFinite(value) ? { iso: String(value), ms: value } : {};
  }

  if (typeof value === "string") {
    if (value.length === 0) {
      return { iso: "" };
    }

    // Only plain digits are a timestamp. Number() would turn " ", "0x10" and
    // " 123 " into 0, 16 and 123, which are not the instants they look like.
    if (/^-?\d+$/.test(value)) {
      return { iso: value, ms: Number(value) };
    }

    // Only a real date shape goes to Date.parse: it would otherwise read " 123 "
    // as the year 123 and hand back a large negative instant.
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) {
        return { iso: value, ms: parsed };
      }
    }

    return { iso: value };
  }

  return {};
}
