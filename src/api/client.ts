import type { Message } from "../models/Message";
import type { RequestPayload } from "../request/BaseRequest";
import type { JsonObject, RequestOptions } from "../types";

/**
 * What a raw endpoint call evaluates to: the unwrapped `result` of the API
 * response, which is an object, a list of updates or a boolean acknowledgement.
 */
export type ApiResult = JsonObject | JsonObject[] | boolean | undefined;

/**
 * The two transport calls every endpoint module drives. `Bot` builds exactly one
 * frozen instance of this in its constructor, so the modules reach the same
 * private transport behaviour without seeing the class.
 */
export interface ApiClient {
  /** Raw call: the response is handed back untouched. */
  post(
    endpoint: string,
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<ApiResult>;
  /** Call that must answer a `Message`; the local fallback applies when the payload has none. */
  send(
    endpoint: string,
    data: RequestPayload,
    options?: RequestOptions,
  ): Promise<Message>;
}
