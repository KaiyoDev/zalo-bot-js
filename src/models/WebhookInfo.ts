import type { JsonObject } from "../types";

export interface WebhookVerificationResult {
  ok: boolean;
  url: string;
  outcome: string;
  hint?: string;
}

export interface WebhookResult {
  url: string;
  updatedAt?: number;
  verification?: WebhookVerificationResult;
  raw?: JsonObject;
}

export class WebhookInfo {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: string,
    public readonly raw?: JsonObject,
  ) {}

  static fromApi(data?: JsonObject): WebhookInfo | undefined {
    if (!data || typeof data.url !== "string") {
      return undefined;
    }

    return new WebhookInfo(data.url, timestampToString(data.updated_at), data);
  }
}

export class WebhookResultModel {
  constructor(
    public readonly url: string,
    public readonly updatedAt?: number,
    public readonly verification?: WebhookVerificationResult,
    public readonly raw?: JsonObject,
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

    return new WebhookResultModel(
      data.url,
      typeof data.updated_at === "number" ? data.updated_at : undefined,
      verification,
      data,
    );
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

function timestampToString(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return undefined;
}
