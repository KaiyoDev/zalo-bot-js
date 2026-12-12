import { asJsonObject, assertWebhookSecret } from "../core/helpers";
import type { SetWebhookOptions, WebhookOptions } from "../core/options";
import {
  WebhookInfo,
  WebhookResultModel,
  TestWebhookResultModel,
  type WebhookResult,
  type TestWebhookResult,
} from "../models/WebhookInfo";
import type { RequestOptions } from "../types";
import type { ApiClient } from "./client";

export async function setWebhook(
  client: ApiClient,
  url: string,
  secretTokenOrOptions: string | SetWebhookOptions,
  options?: WebhookOptions,
): Promise<WebhookResult | undefined> {
  const settings: SetWebhookOptions =
    typeof secretTokenOrOptions === "string"
      ? { ...options, secretToken: secretTokenOrOptions }
      : { ...secretTokenOrOptions, ...options };

  assertWebhookSecret(settings.secretToken);

  const result = await client.post(
    "setWebhook",
    {
      url,
      secret_token: settings.secretToken,
    },
    settings.requestOptions,
  );

  return WebhookResultModel.fromApi(asJsonObject(result));
}

export async function deleteWebhook(client: ApiClient, options?: WebhookOptions): Promise<boolean> {
  // deleteWebhook takes no parameters according to the API documentation.
  await client.post("deleteWebhook", {}, options?.requestOptions);
  return true;
}

export async function getWebhookInfo(
  client: ApiClient,
  options?: RequestOptions,
): Promise<WebhookInfo | undefined> {
  const result = await client.post("getWebhookInfo", undefined, options);
  return WebhookInfo.fromApi(asJsonObject(result));
}

export async function testWebhook(
  client: ApiClient,
  options?: RequestOptions,
): Promise<TestWebhookResult | undefined> {
  const result = await client.post("testWebhook", undefined, options);
  return TestWebhookResultModel.fromApi(asJsonObject(result));
}
