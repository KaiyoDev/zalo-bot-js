import { DEFAULT_POLL_TIMEOUT_SECONDS } from "../constants";
import type { Bot } from "../core/Bot";
import { asJsonObject, asJsonObjectArray, isDefined } from "../core/helpers";
import type { GetUpdatesParams } from "../core/options";
import { InvalidToken } from "../errors";
import { t } from "../i18n/runtime";
import { Update } from "../models/Update";
import { User } from "../models/User";
import type { RequestOptions } from "../types";
import type { ApiClient } from "./client";

/**
 * Handshake call. Throws `InvalidToken` when the payload cannot be read as a
 * user; the caller is the one that caches the result.
 */
export async function getMe(client: ApiClient, options?: RequestOptions): Promise<User> {
  const result = await client.post("getMe", {}, options);
  const user = User.fromApi(asJsonObject(result));

  if (!user) {
    throw new InvalidToken(t("error.invalidGetMePayload"));
  }

  return user;
}

/**
 * Long-poll call. `bot` is only used to attach itself to the messages of the
 * parsed updates, so a subclass still owns the messages it hands to listeners.
 */
export async function getUpdates(
  client: ApiClient,
  bot: Bot,
  params: GetUpdatesParams = {},
  options?: RequestOptions,
): Promise<Update[]> {
  const result = await client.post(
    "getUpdates",
    {
      timeout: params.timeout,
      offset: params.offset,
      limit: params.limit,
      // The live API accepts this in any shape and ignores it: an array, a
      // comma-separated string and even a bogus event name all answer the same
      // 408 idle. The 0.2.x wire format is therefore kept as it was.
      allowed_updates:
        params.allowedUpdates && params.allowedUpdates.length > 0
          ? params.allowedUpdates.join(",")
          : undefined,
    },
    {
      ...options,
      // Long polling must wait slightly longer than the API timeout parameter,
      // which defaults to 30 seconds when the caller does not pass one.
      readTimeout: (params.timeout ?? DEFAULT_POLL_TIMEOUT_SECONDS) + 5,
    },
  );

  const payloads = asJsonObjectArray(result);
  return payloads.map((payload) => Update.fromApi(payload, bot)).filter(isDefined);
}
