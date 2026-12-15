import type { Message } from "../models/Message";
import type { ParsedCommand, Update } from "../models/Update";
import type { BaseRequest } from "../request/BaseRequest";
import type { JsonObject, RequestOptions } from "../types";

/**
 * Everything `new Bot(config)` accepts. The token is appended to the base URL as
 * `/bot<token>`, and an empty token throws `InvalidToken`.
 */
export interface BotConfig {
  token: string;
  /** API host without the bot path. Defaults to the public host. */
  baseUrl?: string;
  /**
   * User id that `isAdmin` compares against. Falls back to `ZALO_BOT_ADMIN_ID`,
   * and the value is trimmed.
   */
  adminId?: string;
  /** Transport for every endpoint but `getUpdates`. Defaults to a new `FetchRequest`. */
  request?: BaseRequest;
  /** Transport used only for `getUpdates`. Defaults to a new `FetchRequest`. */
  pollingRequest?: BaseRequest;
  /**
   * `true` or an options object starts polling in a microtask after
   * construction; `false` leaves the bot stopped.
   */
  polling?: boolean | PollingOptions;
  /** Defaults to a logger writing to `console.error`. */
  logger?: BotLogger;
  /** Called for every reported failure, in addition to handlers added with `onError()`. */
  onError?: BotErrorHandler;
}

/** The options form of `new Bot(token, options)`: the config without its token. */
export interface BotConstructorOptions extends Omit<BotConfig, "token"> {}

/** Long-poll parameters, sent as `offset`, `limit`, `timeout` and `allowed_updates`. */
export interface GetUpdatesParams {
  /** Id of the last handled update; the API answers with the ones after it. */
  offset?: number;
  /** Maximum number of updates to return. */
  limit?: number;
  /**
   * How long the API keeps the request open, in **seconds**. The API default is
   * 30, and the transport waits 5 seconds longer than this before giving up —
   * unless `requestOptions.timeoutPolicy.longPollMs` is set, which wins over
   * both this value and the 5 seconds of slack.
   */
  timeout?: number;
  /**
   * Update kinds to receive, sent as a comma-separated list. The live API
   * accepts this parameter in any shape and ignores it, so it filters nothing:
   * gate on the bot's own event listeners instead.
   */
  allowedUpdates?: string[];
}

/**
 * Second argument of an event listener. The dispatcher fills `update` and
 * `command`; `match` is declared for text matches but is never set by the SDK,
 * so read the match from an `onText` callback instead.
 */
export interface EventMetadata {
  /** Never set by the dispatcher. */
  match?: RegExpExecArray;
  update: Update;
  /** Present when the message text parsed as a command. */
  command?: ParsedCommand;
}

/** Options for `startPolling()`, and for the `polling` field of the bot config. */
export interface PollingOptions {
  /** Long-poll window handed to the API, in **seconds**. Defaults to 30. */
  timeoutSeconds?: number;
  /**
   * Pause before the next poll, in **milliseconds**, used after an error as
   * well. Defaults to 1000.
   */
  retryDelayMs?: number;
  /**
   * Update kinds to request, sent as `allowed_updates`. The live API accepts
   * this parameter in any shape and ignores it, so it filters nothing.
   */
  allowedUpdates?: string[];
  /**
   * Called for every update before it reaches the listeners. A throw is reported
   * through `onError` and the update is still dispatched.
   */
  onUpdate?: (update: Update) => Promise<void> | void;
  /** Extra handler for failures during this run, called in addition to the bot handlers. */
  onError?: BotErrorHandler;
  /** Transport options for the poll request. `timeoutProfile` defaults to `long_poll`. */
  requestOptions?: RequestOptions;
}

/**
 * Rich-text mode parsed by the server. `sendMessage` never sends both this and
 * `text_styles`, because the API ignores the styles when a mode is set.
 */
export type ParseMode = "markdown" | "html";

/**
 * One formatted span of the message text. Offsets are UTF-16 code units, the
 * plain string indices JavaScript uses.
 */
export interface TextStyleRun {
  start: number;
  len: number;
  /** Style codes for the span, for example `["b", "c_db342e"]`. */
  st: string[];
}

/** Options for `sendMessage`. */
export interface SendMessageOptions {
  /** Answers that message in the same chat. */
  reply_to_message_id?: string;
  parse_mode?: ParseMode;
  /** Ignored by the API when `parse_mode` is set, so it is dropped then. */
  text_styles?: TextStyleRun[];
  requestOptions?: RequestOptions;
}

/** Options for `sendPhoto`. Only `reply_to_message_id` and `requestOptions` are sent. */
export interface SendPhotoOptions extends SendMessageOptions {}

/** Options for `sendSticker`. Only `reply_to_message_id` and `requestOptions` are sent. */
export interface SendStickerOptions extends SendMessageOptions {}

/**
 * Options for `sendPhotos`, which sends one message per photo. Only
 * `reply_to_message_id`, `requestOptions` and `separator` are used.
 */
export interface SendPhotosOptions extends SendMessageOptions {
  /** Placed between the `[n/total]` label and the caption. Defaults to a single space. */
  separator?: string;
  /**
   * Adds an `[n/total]` label before each caption. Defaults to `true`, which is
   * the 0.2.x behaviour. One call carries one photo — `sendPhoto` answers `400`,
   * "Parameters are in an invalid format", for an array — so the label is what
   * ties the separate messages together.
   */
  showIndex?: boolean;
}

/** Options for `sendVoice`. There is no `parse_mode`: a voice note carries no text. */
export interface SendVoiceOptions {
  reply_to_message_id?: string;
  requestOptions?: RequestOptions;
}

/** Options for `editMessageText`. */
export interface EditMessageTextOptions {
  requestOptions?: RequestOptions;
}

/** Options for `deleteMessage`. */
export interface DeleteMessageOptions {
  requestOptions?: RequestOptions;
}

/** Options for `pinMessage`. */
export interface PinMessageOptions {
  requestOptions?: RequestOptions;
}

/** Options for `unpinMessage`. */
export interface UnpinMessageOptions {
  requestOptions?: RequestOptions;
}

/** Options for `banChatMember`. */
export interface BanUserOptions {
  /** Sent as `reason`; an empty string is still sent. */
  reason?: string;
  requestOptions?: RequestOptions;
}

/** Options for `unbanChatMember`. */
export interface UnbanUserOptions {
  requestOptions?: RequestOptions;
}

/** Options for `promoteChatAdmin`. */
export interface PromoteAdminOptions {
  /** Sent as `role`; the API documentation does not list the accepted values. */
  role?: string;
  requestOptions?: RequestOptions;
}

/** Options for `demoteChatAdmin`. */
export interface DemoteAdminOptions {
  requestOptions?: RequestOptions;
}

/** Options for `setChatKeyboard`. */
export interface SetChatKeyboardOptions {
  requestOptions?: RequestOptions;
}

/** Options for `deleteChatKeyboard`. */
export interface DeleteChatKeyboardOptions {
  requestOptions?: RequestOptions;
}

/** Options for `getFileInfo`. */
export interface GetFileInfoOptions {
  requestOptions?: RequestOptions;
}

/** Options for `getFileDownloadUrl`. */
export interface GetFileDownloadUrlOptions {
  requestOptions?: RequestOptions;
}

/** Options for `uploadFile`. */
export interface UploadFileOptions {
  requestOptions?: RequestOptions;
}

/** Options for `setWebhook` and `deleteWebhook`. */
export interface WebhookOptions {
  /**
   * Accepted for the API's `drop_pending_updates` parameter but never sent:
   * neither endpoint forwards it.
   */
  dropPendingUpdates?: boolean;
  requestOptions?: RequestOptions;
}

/** Options form of `setWebhook(url, options)`. The API requires the secret. */
export interface SetWebhookOptions extends WebhookOptions {
  /** 8 to 256 characters; the API rejects a webhook without it. */
  secretToken: string;
}

/** Event names `on` and `once` accept, matched against the types derived from a message. */
export type BotEvent =
  | "message"
  | "text"
  | "photo"
  | "sticker"
  | "voice"
  | "file"
  | "link"
  | "command";

/** Event listener signature: the message and the update it came from. */
export type BotEventCallback = (
  message: Message,
  metadata: EventMetadata,
) => Promise<void> | void;

/** What a command callback receives besides the message. */
export interface CommandContext {
  command: ParsedCommand;
  update: Update;
}

/** Command listener signature. The name is matched case-insensitively. */
export type CommandCallback = (
  message: Message,
  context: CommandContext,
) => Promise<void> | void;

/**
 * Lifecycle of the polling loop: `idle` before the first run and after it ends,
 * `starting` just after `startPolling()`, `running` while polling, `stopping`
 * while `stopPolling()` drains the current poll.
 */
export type PollingState = "idle" | "starting" | "running" | "stopping";

/** Called for every parsed update, including events that carry no message. */
export type UpdateListener = (update: Update) => Promise<void> | void;

/** Says where a failure came from, so a handler can decide whether to act. */
export interface BotErrorContext {
  /**
   * `request_temporary` for a transport failure, `payload_parse` for an update
   * that could not be read, `listener_user_code` for a throwing listener.
   */
  kind: "request_temporary" | "payload_parse" | "listener_user_code";
  /** The listener or loop that hit the failure. */
  source: "polling" | "event_dispatch" | "update_listener" | "text_listener" | "command_listener";
  /** Set when the failure belongs to one update. */
  update?: Update;
  /** Event name, set when the failure came from an event listener. */
  event?: BotEvent;
  /** Set when the message text parsed as a command. */
  command?: ParsedCommand;
}

/** Called with the error and its context. A handler that throws is logged and ignored. */
export type BotErrorHandler = (error: unknown, context: BotErrorContext) => Promise<void> | void;

/** The logging surface the SDK needs: a single `error` level. */
export interface BotLogger {
  error(message: string, error: unknown, context?: BotErrorContext): void;
}

/** A file the API knows about. */
export interface FileInfo {
  fileId: string;
  filePath?: string;
  /** Size in bytes. */
  fileSize?: number;
  /** The untouched response payload. */
  raw?: JsonObject;
}

/** A registered event listener; `once` removes it after its first call. */
export type EventListener = {
  callback: BotEventCallback;
  once: boolean;
};

/** A registered text listener; `once` removes it after its first match. */
export type TextListener = {
  pattern: RegExp;
  callback: (message: Message, match: RegExpExecArray) => Promise<void> | void;
  once: boolean;
};

/** A registered command listener, matched against the normalized command name. */
export type CommandListener = {
  command: string;
  callback: CommandCallback;
};
