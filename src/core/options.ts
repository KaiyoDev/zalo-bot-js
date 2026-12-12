import type { Message } from "../models/Message";
import type { ParsedCommand, Update } from "../models/Update";
import type { BaseRequest } from "../request/BaseRequest";
import type { JsonObject, RequestOptions } from "../types";

export interface BotConfig {
  token: string;
  baseUrl?: string;
  adminId?: string;
  request?: BaseRequest;
  pollingRequest?: BaseRequest;
  polling?: boolean | PollingOptions;
  logger?: BotLogger;
  onError?: BotErrorHandler;
}

export interface BotConstructorOptions extends Omit<BotConfig, "token"> {}

export interface GetUpdatesParams {
  offset?: number;
  limit?: number;
  timeout?: number;
  allowedUpdates?: string[];
}

export interface EventMetadata {
  match?: RegExpExecArray;
  update: Update;
  command?: ParsedCommand;
}

export interface PollingOptions {
  timeoutSeconds?: number;
  retryDelayMs?: number;
  allowedUpdates?: string[];
  onUpdate?: (update: Update) => Promise<void> | void;
  onError?: BotErrorHandler;
  requestOptions?: RequestOptions;
}

export type ParseMode = "markdown" | "html";

export interface TextStyleRun {
  start: number;
  len: number;
  st: string[];
}

export interface SendMessageOptions {
  reply_to_message_id?: string;
  parse_mode?: ParseMode;
  text_styles?: TextStyleRun[];
  requestOptions?: RequestOptions;
}

export interface SendPhotoOptions extends SendMessageOptions {}

export interface SendStickerOptions extends SendMessageOptions {}

export interface SendPhotosOptions extends SendMessageOptions {
  separator?: string;
}

export interface SendVoiceOptions {
  reply_to_message_id?: string;
  requestOptions?: RequestOptions;
}

export interface EditMessageTextOptions {
  requestOptions?: RequestOptions;
}

export interface DeleteMessageOptions {
  requestOptions?: RequestOptions;
}

export interface PinMessageOptions {
  requestOptions?: RequestOptions;
}

export interface UnpinMessageOptions {
  requestOptions?: RequestOptions;
}

export interface BanUserOptions {
  reason?: string;
  requestOptions?: RequestOptions;
}

export interface UnbanUserOptions {
  requestOptions?: RequestOptions;
}

export interface PromoteAdminOptions {
  role?: string;
  requestOptions?: RequestOptions;
}

export interface DemoteAdminOptions {
  requestOptions?: RequestOptions;
}

export interface SetChatKeyboardOptions {
  requestOptions?: RequestOptions;
}

export interface DeleteChatKeyboardOptions {
  requestOptions?: RequestOptions;
}

export interface GetFileInfoOptions {
  requestOptions?: RequestOptions;
}

export interface GetFileDownloadUrlOptions {
  requestOptions?: RequestOptions;
}

export interface UploadFileOptions {
  requestOptions?: RequestOptions;
}

export interface WebhookOptions {
  dropPendingUpdates?: boolean;
  requestOptions?: RequestOptions;
}

/** Options form of `setWebhook(url, options)`. The API requires the secret. */
export interface SetWebhookOptions extends WebhookOptions {
  /** 8 to 256 characters; the API rejects a webhook without it. */
  secretToken: string;
}

export type BotEvent =
  | "message"
  | "text"
  | "photo"
  | "sticker"
  | "voice"
  | "file"
  | "link"
  | "command";

export type BotEventCallback = (
  message: Message,
  metadata: EventMetadata,
) => Promise<void> | void;

export interface CommandContext {
  command: ParsedCommand;
  update: Update;
}

export type CommandCallback = (
  message: Message,
  context: CommandContext,
) => Promise<void> | void;

export type PollingState = "idle" | "starting" | "running" | "stopping";

/** Called for every parsed update, including events that carry no message. */
export type UpdateListener = (update: Update) => Promise<void> | void;

export interface BotErrorContext {
  kind: "request_temporary" | "payload_parse" | "listener_user_code";
  source: "polling" | "event_dispatch" | "update_listener" | "text_listener" | "command_listener";
  update?: Update;
  event?: BotEvent;
  command?: ParsedCommand;
}

export type BotErrorHandler = (error: unknown, context: BotErrorContext) => Promise<void> | void;

export interface BotLogger {
  error(message: string, error: unknown, context?: BotErrorContext): void;
}

export interface FileInfo {
  fileId: string;
  filePath?: string;
  fileSize?: number;
  raw?: JsonObject;
}

export type EventListener = {
  callback: BotEventCallback;
  once: boolean;
};

export type TextListener = {
  pattern: RegExp;
  callback: (message: Message, match: RegExpExecArray) => Promise<void> | void;
  once: boolean;
};

export type CommandListener = {
  command: string;
  callback: CommandCallback;
};
