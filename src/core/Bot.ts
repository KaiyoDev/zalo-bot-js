import * as apiBot from "../api/bot";
import type { ApiClient } from "../api/client";
import * as apiFiles from "../api/files";
import * as apiKeyboard from "../api/keyboard";
import * as apiMembers from "../api/members";
import * as apiMessages from "../api/messages";
import * as apiWebhook from "../api/webhook";
import { BASE_URL } from "../constants";
import { InvalidToken } from "../errors";
import { t } from "../i18n/runtime";
import { Message } from "../models/Message";
import { Update } from "../models/Update";
import { User } from "../models/User";
import type { TestWebhookResult, WebhookInfo, WebhookResult } from "../models/WebhookInfo";
import { BaseRequest, type RequestPayload } from "../request/BaseRequest";
import { FetchRequest } from "../request/FetchRequest";
import { Dispatcher } from "../runtime/Dispatch";
import { Poller } from "../runtime/Poller";
import type { FileInput, JsonObject, RequestOptions } from "../types";

import type {
  BotConfig, BotConstructorOptions, GetUpdatesParams, PollingOptions,
  SendMessageOptions, SendPhotoOptions, SendStickerOptions, SendPhotosOptions,
  SendVoiceOptions, EditMessageTextOptions, DeleteMessageOptions, PinMessageOptions,
  UnpinMessageOptions, BanUserOptions, UnbanUserOptions, PromoteAdminOptions,
  DemoteAdminOptions, SetChatKeyboardOptions, DeleteChatKeyboardOptions,
  GetFileInfoOptions, GetFileDownloadUrlOptions, UploadFileOptions, WebhookOptions,
  SetWebhookOptions, BotEvent, BotEventCallback, CommandCallback, UpdateListener,
  PollingState, BotErrorContext, BotErrorHandler, BotLogger, FileInfo,
} from "./options";
export type {
  BotConfig, BotConstructorOptions, GetUpdatesParams, EventMetadata,
  PollingOptions, ParseMode, TextStyleRun, SendMessageOptions, SendPhotoOptions,
  SendStickerOptions, SendPhotosOptions, SendVoiceOptions, EditMessageTextOptions,
  DeleteMessageOptions, PinMessageOptions, UnpinMessageOptions, BanUserOptions,
  UnbanUserOptions, PromoteAdminOptions, DemoteAdminOptions, SetChatKeyboardOptions,
  DeleteChatKeyboardOptions, GetFileInfoOptions, GetFileDownloadUrlOptions,
  UploadFileOptions, WebhookOptions, SetWebhookOptions, BotEvent, BotEventCallback,
  CommandContext, CommandCallback, UpdateListener, PollingState, BotErrorContext,
  BotErrorHandler, BotLogger, FileInfo, EventListener, TextListener, CommandListener,
} from "./options";
import { asJsonObject, compactPayload, defaultLogger } from "./helpers";

export class Bot {
  private readonly baseUrl: string;
  private readonly request: [BaseRequest, BaseRequest];
  private initialized = false;
  private botUser?: User;
  private readonly errorHandlers: BotErrorHandler[] = [];
  private readonly logger: BotLogger;
  private nextUpdateOffset?: number;
  private readonly adminId: string;
  private readonly config: BotConfig;
  /** Frozen once, in the constructor: every endpoint module drives this object. */
  private readonly client: ApiClient;
  private readonly dispatcher: Dispatcher;
  private readonly poller: Poller;

  constructor(token: string, options?: BotConstructorOptions);
  constructor(config: BotConfig);
  constructor(tokenOrConfig: string | BotConfig, options: BotConstructorOptions = {}) {
    const config =
      typeof tokenOrConfig === "string"
        ? { ...options, token: tokenOrConfig }
        : tokenOrConfig;

    this.config = config;
    this.adminId = (config.adminId ?? process.env.ZALO_BOT_ADMIN_ID)?.trim() ?? "";

    if (!config.token) {
      throw new InvalidToken(t("error.invalidTokenInput"));
    }

    const rootUrl = config.baseUrl ?? BASE_URL;
    this.baseUrl = `${rootUrl}/bot${config.token}`;
    this.request = [
      config.pollingRequest ?? new FetchRequest(),
      config.request ?? new FetchRequest(),
    ];
    this.logger = config.logger ?? defaultLogger;
    // Arrow closures over the private transport calls, so an endpoint module
    // reaches exactly the `post` and `sendMessageLike` behaviour of this bot.
    this.client = Object.freeze({
      post: (endpoint: string, data?: RequestPayload, requestOptions?: RequestOptions) =>
        this.post(endpoint, data, requestOptions),
      send: (endpoint: string, data: RequestPayload, requestOptions?: RequestOptions) =>
        this.sendMessageLike(endpoint, data, requestOptions),
    });
    // The registry reports listener failures through the public `reportError`,
    // and the loop drives the public lifecycle methods, so a subclass override
    // of either still wins.
    this.dispatcher = new Dispatcher(this);
    this.poller = new Poller(this, () => this.nextUpdateOffset);

    if (config.onError) {
      this.errorHandlers.push(config.onError);
    }

    if (config.polling) {
      const pollingOptions =
        typeof config.polling === "object" ? config.polling : undefined;
      queueMicrotask(() => {
        void this.startPolling(pollingOptions).catch((error) => {
          this.reportError(error, {
            kind: "request_temporary",
            source: "polling",
          });
        });
      });
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    const transports = [...new Set(this.request)];
    await Promise.all(transports.map((transport) => transport.initialize()));

    try {
      await this.getMe();
    } catch (error) {
      // A failed handshake must not leave initialized transports behind.
      await Promise.all(transports.map((transport) => transport.shutdown()));
      if (error instanceof InvalidToken) {
        throw new InvalidToken(t("error.rejectedToken"));
      }
      throw error;
    }

    this.initialized = true;
  }

  async shutdown(): Promise<void> {
    if (!this.initialized) {
      return;
    }

    await Promise.all([...new Set(this.request)].map((transport) => transport.shutdown()));
    this.initialized = false;
  }

  async getMe(options?: RequestOptions): Promise<User> {
    const user = await apiBot.getMe(this.client, options);
    this.botUser = user;
    return user;
  }

  async getUpdate(params: GetUpdatesParams = {}, options?: RequestOptions): Promise<Update | undefined> {
    const updates = await this.getUpdates(params, options);
    return updates[0];
  }

  async getUpdates(params: GetUpdatesParams = {}, options?: RequestOptions): Promise<Update[]> {
    return apiBot.getUpdates(this.client, this, params, options);
  }

  async sendMessage(chatId: string, text: string, options?: SendMessageOptions): Promise<Message> {
    return apiMessages.sendMessage(this.client, chatId, text, options);
  }

  async sendFile(
    chatId: string,
    file: string | FileInput,
    fileName = "",
    caption = "",
    options?: SendMessageOptions,
  ): Promise<Message> {
    return apiMessages.sendFile(this.client, chatId, file, fileName, caption, options);
  }

  async sendPhoto(
    chatId: string, caption: string, photo: string | FileInput, options?: SendPhotoOptions,
  ): Promise<Message> {
    return apiMessages.sendPhoto(this.client, chatId, caption, photo, options);
  }

  async sendSticker(chatId: string, sticker: string, options?: SendStickerOptions): Promise<Message> {
    return apiMessages.sendSticker(this.client, chatId, sticker, options);
  }

  async sendVoice(chatId: string, voice: string | FileInput, options?: SendVoiceOptions): Promise<Message> {
    return apiMessages.sendVoice(this.client, chatId, voice, options);
  }

  async sendPhotos(
    chatId: string,
    photos: string[],
    caption = "",
    options: SendPhotosOptions = {},
  ): Promise<Message[]> {
    // The album helper drives the public `sendPhoto`, so an override of it still
    // wins for every photo.
    return apiMessages.sendPhotos(
      (photoChatId, photoCaption, photo, photoOptions) =>
        this.sendPhoto(photoChatId, photoCaption, photo, photoOptions),
      chatId,
      photos,
      caption,
      options,
    );
  }

  async sendChatAction(chatId: string, action: string, options?: RequestOptions): Promise<boolean> {
    return apiMessages.sendChatAction(this.client, chatId, action, options);
  }

  async setWebhook(
    url: string, secretTokenOrOptions: string | SetWebhookOptions, options?: WebhookOptions,
  ): Promise<WebhookResult | undefined> {
    return apiWebhook.setWebhook(this.client, url, secretTokenOrOptions, options);
  }

  async deleteWebhook(options?: WebhookOptions): Promise<boolean> {
    return apiWebhook.deleteWebhook(this.client, options);
  }

  async getWebhookInfo(options?: RequestOptions): Promise<WebhookInfo | undefined> {
    return apiWebhook.getWebhookInfo(this.client, options);
  }

  async testWebhook(options?: RequestOptions): Promise<TestWebhookResult | undefined> {
    return apiWebhook.testWebhook(this.client, options);
  }

  /**
   * @deprecated The endpoint does not exist. Called with a real token,
   * `editMessageText` answers `error_code: 404`, "wrong path or unknown API",
   * which surfaces as `BadRequest`. Kept only so existing code keeps compiling.
   */
  async editMessageText(
    chatId: string, messageId: string, text: string, options?: EditMessageTextOptions,
  ): Promise<Message> {
    return apiMessages.editMessageText(this.client, chatId, messageId, text, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async deleteMessage(chatId: string, messageId: string, options?: DeleteMessageOptions): Promise<boolean> {
    return apiMessages.deleteMessage(this.client, chatId, messageId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async pinMessage(chatId: string, messageId: string, options?: PinMessageOptions): Promise<boolean> {
    return apiMessages.pinMessage(this.client, chatId, messageId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async unpinMessage(chatId: string, messageId: string, options?: UnpinMessageOptions): Promise<boolean> {
    return apiMessages.unpinMessage(this.client, chatId, messageId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async banChatMember(chatId: string, userId: string, options?: BanUserOptions): Promise<boolean> {
    return apiMembers.banChatMember(this.client, chatId, userId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async unbanChatMember(chatId: string, userId: string, options?: UnbanUserOptions): Promise<boolean> {
    return apiMembers.unbanChatMember(this.client, chatId, userId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async promoteChatAdmin(chatId: string, userId: string, options?: PromoteAdminOptions): Promise<boolean> {
    return apiMembers.promoteChatAdmin(this.client, chatId, userId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async demoteChatAdmin(chatId: string, userId: string, options?: DemoteAdminOptions): Promise<boolean> {
    return apiMembers.demoteChatAdmin(this.client, chatId, userId, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async setChatKeyboard(
    chatId: string, keyboard: JsonObject, options?: SetChatKeyboardOptions,
  ): Promise<boolean> {
    return apiKeyboard.setChatKeyboard(this.client, chatId, keyboard, options);
  }

  /**
   * @deprecated The endpoint does not exist; the live API answers
   * `error_code: 404`, which surfaces as `BadRequest`. Kept only so existing code
   * keeps compiling.
   */
  async deleteChatKeyboard(chatId: string, options?: DeleteChatKeyboardOptions): Promise<boolean> {
    return apiKeyboard.deleteChatKeyboard(this.client, chatId, options);
  }

  /**
   * @deprecated Not part of the published Zalo Bot API. Neither the official
   * documentation nor the vendor reference client defines an upload endpoint, and no
   * documented response ever returns a file_id, so this cannot be driven from a
   * real payload. Kept only so existing code keeps compiling.
   */
  async uploadFile(fileUrl: string, options?: UploadFileOptions): Promise<FileInfo | undefined> {
    return apiFiles.uploadFile(this.client, fileUrl, options);
  }

  /**
   * @deprecated Not part of the published Zalo Bot API. Neither the official
   * documentation nor the vendor reference client defines a file-info endpoint, and no
   * documented response ever returns a file_id, so this cannot be driven from a
   * real payload. Kept only so existing code keeps compiling.
   */
  async getFileInfo(fileId: string, options?: GetFileInfoOptions): Promise<FileInfo | undefined> {
    return apiFiles.getFileInfo(this.client, fileId, options);
  }

  /**
   * @deprecated Not part of the published Zalo Bot API. Neither the official
   * documentation nor the vendor reference client defines a file-download endpoint, and no
   * documented response ever returns a file_id, so this cannot be driven from a
   * real payload. Kept only so existing code keeps compiling.
   */
  async getFileDownloadUrl(
    fileId: string, options?: GetFileDownloadUrlOptions,
  ): Promise<string | undefined> {
    return apiFiles.getFileDownloadUrl(this.client, fileId, options);
  }

  on(event: BotEvent, callback: BotEventCallback): this {
    this.dispatcher.on(event, callback);
    return this;
  }

  once(event: BotEvent, callback: BotEventCallback): this {
    this.dispatcher.once(event, callback);
    return this;
  }

  off(event: BotEvent, callback: BotEventCallback): this {
    this.dispatcher.off(event, callback);
    return this;
  }

  onText(pattern: RegExp, callback: (message: Message, match: RegExpExecArray) => Promise<void> | void): this {
    this.dispatcher.onText(pattern, callback);
    return this;
  }

  onceText(pattern: RegExp, callback: (message: Message, match: RegExpExecArray) => Promise<void> | void): this {
    this.dispatcher.onceText(pattern, callback);
    return this;
  }

  offText(pattern: RegExp, callback: (message: Message, match: RegExpExecArray) => Promise<void> | void): this {
    this.dispatcher.offText(pattern, callback);
    return this;
  }

  command(command: string, callback: CommandCallback): this {
    this.dispatcher.command(command, callback);
    return this;
  }

  offCommand(command: string, callback: CommandCallback): this {
    this.dispatcher.offCommand(command, callback);
    return this;
  }

  onError(callback: BotErrorHandler): this {
    this.errorHandlers.push(callback);
    return this;
  }

  /**
   * Receives every parsed update, before listener dispatch. This is the only
   * way to observe an event that carries no message, such as
   * `message.unsupported.received`.
   */
  onUpdate(callback: UpdateListener): this {
    this.dispatcher.onUpdate(callback);
    return this;
  }

  offUpdate(callback: UpdateListener): this {
    this.dispatcher.offUpdate(callback);
    return this;
  }

  async processUpdate(update: Update | JsonObject): Promise<void> {
    const normalizedUpdate = update instanceof Update ? update : Update.fromApi(update, this);

    // Acknowledge the update before parsing it: an update we cannot turn into a
    // message still advances the offset, otherwise the same payload is fetched
    // and reported again forever.
    if (normalizedUpdate && typeof normalizedUpdate.updateId === "number") {
      this.nextUpdateOffset = normalizedUpdate.updateId + 1;
    }

    await this.dispatcher.dispatch(normalizedUpdate, update instanceof Update);
  }

  startPolling(options: PollingOptions = {}): Promise<void> {
    return this.poller.start(options, () => this.runPolling(options));
  }

  stopPolling(): void {
    this.poller.stop();
  }

  isPolling(): boolean {
    return this.poller.isPolling();
  }

  getPollingState(): PollingState {
    return this.poller.getState();
  }

  /**
   * The 0.2.x spelling. The parameter stays optional in the type so existing
   * TypeScript still compiles; a missing secret is rejected at call time by the
   * same check `setWebhook` uses, which is louder than sending `""`.
   */
  async setWebHook(
    url: string,
    options?: { secret_token?: string; drop_pending_updates?: boolean; requestOptions?: RequestOptions },
  ): Promise<WebhookResult | undefined> {
    return this.setWebhook(url, {
      secretToken: options?.secret_token ?? "",
      dropPendingUpdates: options?.drop_pending_updates,
      requestOptions: options?.requestOptions,
    });
  }

  async deleteWebHook(options?: { drop_pending_updates?: boolean; requestOptions?: RequestOptions }): Promise<boolean> {
    return this.deleteWebhook({
      dropPendingUpdates: options?.drop_pending_updates,
      requestOptions: options?.requestOptions,
    });
  }

  async getWebHookInfo(options?: RequestOptions): Promise<WebhookInfo | undefined> {
    return this.getWebhookInfo(options);
  }

  get cachedUser(): User | undefined {
    return this.botUser;
  }

  getAdminId(): string | undefined {
    return this.adminId || undefined;
  }

  isAdmin(userId?: string): boolean {
    if (!userId || !this.adminId) {
      return false;
    }
    return userId === this.adminId;
  }

  async reportError(
    error: unknown,
    context: BotErrorContext,
    overrideHandler?: BotErrorHandler,
  ): Promise<void> {
    this.logger.error(t("app.pollingFetchError"), error, context);

    const handlers = [
      ...(overrideHandler ? [overrideHandler] : []),
      ...this.errorHandlers,
    ];
    for (const handler of handlers) {
      try {
        await handler(error, context);
      } catch (handlerError) {
        this.logger.error("Unhandled error from bot onError callback", handlerError, context);
      }
    }
  }

  private async runPolling(options: PollingOptions): Promise<void> {
    await this.poller.poll(options);
  }

  private async sendMessageLike(
    endpoint: string,
    data: RequestPayload,
    options?: RequestOptions,
  ): Promise<Message> {
    const result = await this.post(endpoint, data, options);
    const rawResult = asJsonObject(result);
    const message = Message.fromApi(rawResult, this);

    if (!message) {
      return this.buildMessageFallback(data, rawResult);
    }

    return message;
  }

  private buildMessageFallback(data: RequestPayload, result?: JsonObject): Message {
    return apiMessages.buildMessageFallback(this, data, result);
  }

  private async post(
    endpoint: string,
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<JsonObject | JsonObject[] | boolean | undefined> {
    const request = endpoint === "getUpdates" ? this.request[0] : this.request[1];
    return request.post(`${this.baseUrl}/${endpoint}`, compactPayload(data), options);
  }
}
