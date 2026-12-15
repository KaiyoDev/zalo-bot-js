import type { Message } from "../models/Message";

/**
 * Base class for everything this SDK throws. A leading `Error: `, `[Error]: ` or
 * `Bad Request: ` prefix is stripped from the message, and `name` is set to the
 * concrete class name.
 */
export class ZaloError extends Error {
  constructor(message: string) {
    super(ZaloError.normalizeMessage(message));
    this.name = new.target.name;
  }

  private static normalizeMessage(message: string): string {
    return message
      .replace(/^Error:\s*/i, "")
      .replace(/^\[Error\]:\s*/i, "")
      .replace(/^Bad Request:\s*/i, "");
  }
}

/**
 * Kept for callers that treat a denial as its own case. This SDK does not throw
 * it: an HTTP 403 is reported as `NetworkError`.
 */
export class Forbidden extends ZaloError {}

/** The token is missing, expired or rejected. Default message: `Invalid token`. */
export class InvalidToken extends ZaloError {
  constructor(message = "Invalid token") {
    super(message);
  }
}

/** The request never produced a usable response. */
export class NetworkError extends ZaloError {}

/**
 * The server rejected the request: an HTTP 400 or 404 answer, or a body whose
 * `error_code` is 404. A body with `error_code` 400 becomes `ApiError`
 * instead. It extends `NetworkError`, so `instanceof NetworkError` matches as
 * well.
 */
export class BadRequest extends NetworkError {}

/**
 * The attempt used up its read timeout, or `RequestOptions.signal` aborted it.
 * Default message: `Timed out`.
 */
export class TimedOut extends NetworkError {
  constructor(message = "Timed out") {
    super(message);
  }
}

/**
 * A group became a supergroup. `newChatId` is the id to use from now on; it
 * comes from the `migrate_to_chat_id` response parameter.
 */
export class ChatMigrated extends ZaloError {
  constructor(public readonly newChatId: number) {
    super(`Group migrated to supergroup. New chat id: ${newChatId}`);
  }
}

/**
 * Flood control. `retryAfter` is in **seconds**, and the retry loop waits
 * exactly that long instead of its own backoff delay.
 */
export class RetryAfter extends ZaloError {
  constructor(public readonly retryAfter: number) {
    super(`Flood control exceeded. Retry in ${retryAfter} seconds`);
  }
}

/** An HTTP 409 answer: the request collided with the current state. */
export class Conflict extends ZaloError {}

/**
 * `sendPhotos()` stopped part way through a batch. `sent` holds the photos that
 * did go out before the failure, so a retry can continue after them instead of
 * sending them again.
 */
export class PhotoBatchError extends ZaloError {
  constructor(
    message: string,
    public readonly sent: readonly Message[],
    public readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** A rejection carried in the response body, for `error_code` values with no dedicated class. */
export class ApiError extends ZaloError {
  constructor(
    message: string,
    /** The numeric `error_code` from the body, absent when the body had none. */
    public readonly errorCode?: number,
  ) {
    super(message);
  }
}
