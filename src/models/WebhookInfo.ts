import type { JsonObject } from "../types";

export interface WebhookVerificationResult {
  ok: boolean;
  url: string;
  outcome: string;
  hint?: string;
}

export interface WebhookResult {
  url: string;
  /** Numeric form of `updated_at`, in milliseconds. Same value as `updatedAtMs`. */
  updatedAt?: number;
  updatedAtMs?: number;
  verification?: WebhookVerificationResult;
  raw?: JsonObject;
}

export class WebhookInfo {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: string,
    public readonly raw?: JsonObject,
    /** Same instant as `updatedAt`, as milliseconds. Use this to compare timestamps. */
    public readonly updatedAtMs?: number,
  ) {}

  static fromApi(data?: JsonObject): WebhookInfo | undefined {
    if (!data || typeof data.url !== "string") {
      return undefined;
    }

    const timestamp = parseTimestamp(data.updated_at);
    return new WebhookInfo(data.url, timestamp.iso, data, timestamp.ms);
  }
}

export class WebhookResultModel {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: number,
    public readonly verification?: WebhookVerificationResult,
    public readonly raw?: JsonObject,
    /** Same instant as `updatedAt`. Named the same on every webhook model. */
    public readonly updatedAtMs?: number,
  ) {}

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

export interface TestWebhookResult {
  ok: boolean;
  url: string;
  outcome: string;
  hint?: string;
}

export class TestWebhookResultModel {
  constructor(
    public readonly ok: boolean,
    public readonly url: string,
    public readonly outcome: string,
    public readonly hint?: string,
    public readonly raw?: JsonObject,
  ) {}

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

    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return { iso: value, ms: numeric };
    }

    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? { iso: value, ms: parsed } : { iso: value };
  }

  return {};
}
