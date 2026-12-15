import { getEventListeners } from "node:events";
import { createServer } from "node:http";
import {
  ApiError,
  Application,
  ApplicationBuilder,
  BadRequest,
  Bot,
  ZaloBot,
  Chat,
  ChatAction,
  ChatMigrated,
  CommandHandler,
  Conflict,
  createWebhookHandler,
  DEFAULT_POLL_TIMEOUT_SECONDS,
  DEFAULT_READ_TIMEOUT_MS,
  DEFAULT_RETRY_DELAY_MS,
  FetchRequest,
  Forbidden,
  InvalidToken,
  Message,
  MessageHandler,
  NetworkError,
  PhotoBatchError,
  TimedOut,
  Update,
  WEBHOOK_SECRET_HEADER,
  WebhookInfo,
  WebhookResultModel,
  mentionFilter,
  stripMention,
  filters,
  getLanguage,
  t,
  verifyWebhookSecret,
  type EventMetadata,
} from "../src";
import type { FileInput, JsonObject, RequestOptions } from "../src/types";
import { sendPhotos as sendPhotosHelper } from "../src/api/messages";
import { parseCommand } from "../src/models/Update";
import { sleepWithAbort } from "../src/core/helpers";
import { BaseRequest, type RequestPayload } from "../src/request/BaseRequest";
import { RetryAfter, ZaloError } from "../src/errors";

class MockRequest extends BaseRequest {
  readonly readTimeout = 0;

  constructor(private readonly responses: Record<string, JsonObject | JsonObject[] | boolean>) {
    super();
  }

  readonly callCount: Record<string, number> = {};

  /** The last body posted to each endpoint, for asserting what was actually sent. */
  readonly lastPayload: Record<string, RequestPayload> = {};

  async initialize(): Promise<void> {}

  async shutdown(): Promise<void> {}

  async post(
    url: string,
    data?: RequestPayload,
    _options?: RequestOptions,
  ): Promise<JsonObject | JsonObject[] | boolean | undefined> {
    const endpoint = url.split("/").pop() ?? "";
    this.callCount[endpoint] = (this.callCount[endpoint] ?? 0) + 1;
    if (data) {
      this.lastPayload[endpoint] = data;
    }
    return this.responses[endpoint];
  }

  protected async doRequest(): Promise<never> {
    throw new Error("MockRequest.doRequest should not be called");
  }
}

class HookRequest extends BaseRequest {
  readonly readTimeout = 0;

  constructor(private readonly responses: Record<string, JsonObject | JsonObject[] | boolean>) {
    super();
  }

  async initialize(): Promise<void> {}

  async shutdown(): Promise<void> {}

  protected async doRequest(
    url: string,
    _method: "GET" | "POST",
    _data?: RequestPayload,
  ): Promise<{ status: number; body: string }> {
    const endpoint = url.split("/").pop() ?? "";
    const result = this.responses[endpoint];
    return {
      status: 200,
      body: JSON.stringify({ result }),
    };
  }
}

class QueueRequest extends BaseRequest {
  readonly readTimeout = 0;
  readonly requests: { endpoint: string; options?: RequestOptions; data?: RequestPayload }[] = [];
  private readonly queue = new Map<string, Array<JsonObject | JsonObject[] | boolean | undefined>>();
  private pendingResolver?: () => void;

  enqueue(endpoint: string, value: JsonObject | JsonObject[] | boolean | undefined): void {
    const items = this.queue.get(endpoint) ?? [];
    items.push(value);
    this.queue.set(endpoint, items);
    this.pendingResolver?.();
    this.pendingResolver = undefined;
  }

  async initialize(): Promise<void> {}

  async shutdown(): Promise<void> {}

  async post(
    url: string,
    data?: RequestPayload,
    options?: RequestOptions,
  ): Promise<JsonObject | JsonObject[] | boolean | undefined> {
    const endpoint = url.split("/").pop() ?? "";
    this.requests.push({ endpoint, options, data });

    const signal = options?.signal;

    while (true) {
      if (signal?.aborted) {
        throw new Error("aborted");
      }

      const items = this.queue.get(endpoint);
      if (items && items.length > 0) {
        return items.shift();
      }

      await new Promise<void>((resolve) => {
        const settle = () => {
          signal?.removeEventListener("abort", settle);
          if (this.pendingResolver === settle) {
            this.pendingResolver = undefined;
          }
          resolve();
        };
        this.pendingResolver = settle;
        signal?.addEventListener("abort", settle, { once: true });
      });
    }
  }

  protected async doRequest(): Promise<never> {
    throw new Error("QueueRequest.doRequest should not be called");
  }
}

class LifecycleRequest extends BaseRequest {
  readonly readTimeout = 0;
  initializeCalls = 0;
  shutdownCalls = 0;

  constructor(private readonly getMeResponse: JsonObject | undefined) {
    super();
  }

  async initialize(): Promise<void> {
    this.initializeCalls += 1;
  }

  async shutdown(): Promise<void> {
    this.shutdownCalls += 1;
  }

  async post(url: string): Promise<JsonObject | JsonObject[] | boolean | undefined> {
    return url.endsWith("/getMe") ? this.getMeResponse : undefined;
  }

  protected async doRequest(): Promise<never> {
    throw new Error("LifecycleRequest.doRequest should not be called");
  }
}

class ScriptedRequest extends BaseRequest {
  readonly readTimeout = 0;
  readonly statuses: number[] = [];

  constructor(private readonly responses: Array<{ status: number; body: string }>) {
    super();
  }

  async initialize(): Promise<void> {}

  async shutdown(): Promise<void> {}

  protected async doRequest(): Promise<{ status: number; body: string }> {
    const index = Math.min(this.statuses.length, this.responses.length - 1);
    const response = this.responses[index];
    this.statuses.push(response.status);
    return response;
  }
}

class ExposedFetchRequest extends FetchRequest {
  run(url: string, options?: RequestOptions): Promise<{ status: number; body: string }> {
    return this.doRequest(url, "POST", undefined, options);
  }
}

async function startSlowServer(delayMs: number): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((_request, response) => {
    setTimeout(() => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true, result: true }));
    }, delayMs);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  // Do not let a failing assertion leave this server holding the event loop open.
  server.unref();
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected a TCP address for the local test server");
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

async function main() {
  const getMeResult = {
    id: "bot-1",
    display_name: "Test Bot",
    account_name: "test-bot",
    account_type: "official",
  } satisfies JsonObject;

  const updatePayload = {
    update_id: 101,
    message: {
      message_id: "m-1",
      date: Date.now(),
      message_type: "CHAT_MESSAGE",
      text: "/start demo",
      chat: {
        id: "chat-1",
        type: "direct",
      },
      from: {
        id: "user-1",
        display_name: "Demo User",
      },
    },
  } satisfies JsonObject;

  const sendMessageResult = {
    message_id: "m-2",
    date: Date.now(),
    chat: {
      id: "chat-1",
      type: "direct",
    },
    text: "ok",
  } satisfies JsonObject;

  const sendPhotoResult = {
    message_id: "m-photo",
    date: Date.now(),
    chat: {
      id: "chat-1",
      type: "direct",
    },
    photo_url: "https://example.com/photo.jpg",
    text: "[1/2] Album fallback from SDK",
  } satisfies JsonObject;

  const sendVoiceResult = {
    message_id: "m-voice",
    date: Date.now(),
    chat: {
      id: "chat-1",
      type: "direct",
    },
    voice_url: "https://example.com/audio.aac",
  } satisfies JsonObject;

  const editMessageResult = {
    message_id: "m-edit",
    date: Date.now(),
    chat: {
      id: "chat-1",
      type: "direct",
    },
    text: "edited",
  } satisfies JsonObject;

  const webhookInfoResult = {
    url: "https://example.com/webhook",
    has_custom_certificate: false,
    pending_update_count: 0,
  } satisfies JsonObject;

  const request = new MockRequest({
    getMe: getMeResult,
    sendMessage: sendMessageResult,
    sendPhoto: sendPhotoResult,
    editMessageText: editMessageResult,
    deleteMessage: true,
    pinMessage: true,
    unpinMessage: true,
    banChatMember: true,
    unbanChatMember: true,
    promoteChatAdmin: true,
    demoteChatAdmin: true,
    setChatKeyboard: true,
    deleteChatKeyboard: true,
    uploadFile: {
      file_id: "file-1",
      file_path: "/files/1",
      file_size: 123,
    },
    getFileInfo: {
      file_id: "file-1",
      file_path: "/files/1",
      file_size: 123,
    },
    getFileDownloadUrl: {
      file_url: "https://example.com/files/1",
    },
    setWebhook: {
      url: "https://example.com/webhook",
      updated_at: 1749538250568,
      verification: {
        ok: true,
        url: "https://example.com/webhook",
        outcome: "webhook.ok",
        hint: "Your endpoint responded successfully.",
      },
    },
    testWebhook: {
      ok: true,
      result: {
        ok: true,
        url: "https://example.com/webhook",
        outcome: "webhook.ok",
        hint: "Your endpoint responded successfully.",
      },
    },
    sendVoice: sendVoiceResult,
    deleteWebhook: true,
    getWebhookInfo: webhookInfoResult,
  });

  const pollingRequest = new MockRequest({
    getUpdates: [updatePayload],
  });

  const bot = new Bot("test-token", {
    request,
    pollingRequest,
    logger: {
      error: (..._args: unknown[]) => {
        // silence test output
      },
    } as { error: (message: string, error: unknown, context?: unknown) => void },
  });

  const seenEvents: string[] = [];
  const regexMatches: string[] = [];
  const commandEvents: string[] = [];
  const onErrorKinds: string[] = [];

  bot.on("message", (message, metadata) => {
    if (!metadata.update.hasEventType("message")) {
      throw new Error("message event metadata missing");
    }
    seenEvents.push(`message:${message.messageId}`);
  });

  bot.on("text", (message) => {
    seenEvents.push(`text:${message.text}`);
  });

  bot.on("command", (message) => {
    seenEvents.push(`command:${message.text}`);
  });

  bot.command("start", (_message, ctx) => {
    commandEvents.push(`${ctx.command.name}:${ctx.command.argsRaw}:${ctx.command.args.join(",")}`);
  });

  bot.command("help", (_message, ctx) => {
    commandEvents.push(`${ctx.command.name}:${ctx.command.argsRaw}:${ctx.command.args.join(",")}`);
  });

  bot.onText(/\/start (.+)/, (_message, match) => {
    regexMatches.push(match[1]);
  });

  await bot.initialize();

  const updates = await bot.getUpdates({ timeout: 1 });
  if (updates.length !== 1) {
    throw new Error(`Expected 1 update but received ${updates.length}`);
  }

  await bot.processUpdate(updatePayload);

  if (seenEvents.join("|") !== "message:m-1|text:/start demo|command:/start demo") {
    throw new Error(`Unexpected event dispatch order: ${seenEvents.join("|")}`);
  }

  if (regexMatches[0] !== "demo") {
    throw new Error(`Expected regex payload 'demo' but received '${regexMatches[0] ?? ""}'`);
  }

  if (commandEvents[0] !== "start:demo:demo") {
    throw new Error(`Unexpected command ctx for /start: ${commandEvents[0] ?? ""}`);
  }

  await bot.processUpdate({
    update_id: 102,
    message: {
      message_id: "m-3",
      date: Date.now(),
      message_type: "CHAT_MESSAGE",
      text: "   /HELP   ",
      chat: {
        id: "chat-1",
        type: "direct",
      },
      from: {
        id: "user-1",
        display_name: "Demo User",
      },
    },
  });

  if (commandEvents[1] !== "HELP::") {
    throw new Error(`Expected case-insensitive /help parse but got: ${commandEvents[1] ?? ""}`);
  }

  const transientErrors: string[] = [];
  const textPattern = /ping/;
  const removableText = (_message: Message, _match: RegExpExecArray) => {
    regexMatches.push("removed-text-listener-triggered");
  };
  bot.onText(textPattern, removableText);
  bot.offText(textPattern, removableText);

  const removableListener = (_message: Message, _metadata: EventMetadata) => {
    transientErrors.push("removed-event-listener-triggered");
  };
  bot.on("message", removableListener);
  bot.off("message", removableListener);

  let onceCount = 0;
  bot.once("message", () => {
    onceCount += 1;
  });

  bot.on("text", () => {
    throw new Error("listener boom");
  });

  bot.onError((_error, context) => {
    onErrorKinds.push(`${context.kind}:${context.source}`);
  });

  await bot.processUpdate({
    update_id: 103,
    message: {
      message_id: "m-4",
      date: Date.now(),
      message_type: "CHAT_MESSAGE",
      text: "ping /start",
      chat: {
        id: "chat-1",
        type: "direct",
      },
      from: {
        id: "user-1",
        display_name: "Demo User",
      },
    },
  });

  await bot.processUpdate({
    update_id: 104,
    message: {
      message_id: "m-5",
      date: Date.now(),
      message_type: "CHAT_MESSAGE",
      text: "pong",
      chat: {
        id: "chat-1",
        type: "direct",
      },
      from: {
        id: "user-1",
        display_name: "Demo User",
      },
    },
  });

  if (onceCount !== 1) {
    throw new Error(`Expected once listener called once but got ${onceCount}`);
  }

  if (transientErrors.length > 0 || regexMatches.includes("removed-text-listener-triggered")) {
    throw new Error("off/offText listeners should not fire");
  }

  if (!onErrorKinds.includes("listener_user_code:event_dispatch")) {
    throw new Error(`Expected listener error to be reported. Seen: ${onErrorKinds.join("|")}`);
  }

  await bot.processUpdate({
    invalid: true,
  });
  if (!onErrorKinds.includes("payload_parse:event_dispatch")) {
    throw new Error(`Expected payload parse error to be reported. Seen: ${onErrorKinds.join("|")}`);
  }

  const webhookSet = await bot.setWebHook("https://example.com/webhook", {
    secret_token: "s3cret-token",
  });
  const webhookDeleted = await bot.deleteWebHook();
  const webhookInfo = await bot.getWebHookInfo();
  const webhookTest = await bot.testWebhook();

  if (!webhookSet?.url || !webhookDeleted || webhookInfo?.url !== "https://example.com/webhook") {
    throw new Error("Webhook helpers failed");
  }

  if (!webhookTest?.ok || webhookTest.outcome !== "webhook.ok") {
    throw new Error("testWebhook failed");
  }

  const sent = await bot.sendMessage("chat-1", "ok");
  if (sent.text !== "ok") {
    throw new Error("sendMessage did not return parsed message");
  }

  const sentPhotos = await bot.sendPhotos(
    "chat-1",
    ["https://example.com/photo-1.jpg", "https://example.com/photo-2.jpg"],
    "Album fallback from SDK",
  );
  if (sentPhotos.length !== 2) {
    throw new Error(`Expected 2 sent photos but got ${sentPhotos.length}`);
  }
  if ((request.callCount.sendPhoto ?? 0) !== 2) {
    throw new Error(`Expected sendPhoto to be called 2 times but got ${request.callCount.sendPhoto ?? 0}`);
  }
  if (request.lastPayload.sendPhoto?.caption !== "[2/2] Album fallback from SDK") {
    const actual: unknown = request.lastPayload.sendPhoto?.caption;
    throw new Error(`Expected the default indexed caption, got ${JSON.stringify(actual)}`);
  }

  const plainPhotos = await bot.sendPhotos(
    "chat-1",
    ["https://example.com/photo-3.jpg"],
    "no index",
    { showIndex: false },
  );
  if (plainPhotos.length !== 1) {
    throw new Error(`Expected 1 sent photo with showIndex off but got ${plainPhotos.length}`);
  }
  const plainCaption: unknown = request.lastPayload.sendPhoto?.caption;
  if (plainCaption !== "no index") {
    throw new Error(`Expected showIndex: false to send the caption untouched, got ${JSON.stringify(plainCaption)}`);
  }

  const paddedPhotos = await bot.sendPhotos("chat-1", ["https://example.com/photo-4.jpg"], "  padded  ");
  if (paddedPhotos.length !== 1) {
    throw new Error("Expected one photo for the padded caption");
  }
  const paddedCaption: unknown = request.lastPayload.sendPhoto?.caption;
  if (paddedCaption !== "[1/1] padded") {
    throw new Error(`Expected the caption to be trimmed, got ${JSON.stringify(paddedCaption)}`);
  }

  // A failure part way through must say what already went out.
  let batchCalls = 0;
  const flakyPhoto = async (chatId: string, caption: string, photo: string | FileInput) => {
    batchCalls += 1;
    if (batchCalls === 2) {
      throw new Error("mock transport failure");
    }
    return Message.fromApi({
      message_id: `m-batch-${batchCalls}`,
      date: Date.now(),
      chat: { id: chatId, chat_type: "PRIVATE" },
      caption,
      photo_url: typeof photo === "string" ? photo : photo.filename,
    })!;
  };

  const batchError = await sendPhotosHelper(
    flakyPhoto,
    "chat-1",
    ["https://a/1.jpg", "https://a/2.jpg"],
    "cap",
  ).catch((error: unknown) => error);
  if (!(batchError instanceof PhotoBatchError)) {
    throw new Error(`Expected a PhotoBatchError, got ${String(batchError)}`);
  }
  if (batchError.sent.length !== 1) {
    throw new Error(`Expected PhotoBatchError.sent to hold 1 message, got ${batchError.sent.length}`);
  }
  if (!batchError.message.includes("2/2")) {
    throw new Error(`Expected the error to name the failed photo, got ${batchError.message}`);
  }

  // A non-string entry is a caller mistake, reported as ours rather than as a raw TypeError.
  const badEntryError = await sendPhotosHelper(flakyPhoto, "chat-1", [
    null as unknown as string,
  ]).catch((error: unknown) => error);
  if (!(badEntryError instanceof BadRequest) || !badEntryError.message.includes("item 1")) {
    throw new Error(`Expected a BadRequest naming the bad item, got ${String(badEntryError)}`);
  }

  const edited = await bot.editMessageText("chat-1", "m-2", "edited");
  if (edited.text !== "edited") {
    throw new Error("editMessageText did not return edited payload");
  }

  const deleted = await bot.deleteMessage("chat-1", "m-2");
  const pinned = await bot.pinMessage("chat-1", "m-2");
  const unpinned = await bot.unpinMessage("chat-1", "m-2");
  const banned = await bot.banChatMember("chat-1", "user-2", { reason: "spam" });
  const unbanned = await bot.unbanChatMember("chat-1", "user-2");
  const promoted = await bot.promoteChatAdmin("chat-1", "user-2", { role: "moderator" });
  const demoted = await bot.demoteChatAdmin("chat-1", "user-2");
  const keyboardSet = await bot.setChatKeyboard("chat-1", { buttons: ["A"] });
  const keyboardDeleted = await bot.deleteChatKeyboard("chat-1");
  const uploadedFile = await bot.uploadFile("https://example.com/files/1.jpg");
  const fileInfo = await bot.getFileInfo("file-1");
  const fileUrl = await bot.getFileDownloadUrl("file-1");
  const voiceSent = await bot.sendVoice("chat-1", "https://example.com/audio.aac");
  if (voiceSent.messageId !== "m-voice") {
    throw new Error("sendVoice did not return parsed message");
  }
  if (
    !deleted ||
    !pinned ||
    !unpinned ||
    !banned ||
    !unbanned ||
    !promoted ||
    !demoted ||
    !keyboardSet ||
    !keyboardDeleted ||
    uploadedFile?.fileId !== "file-1" ||
    fileInfo?.filePath !== "/files/1" ||
    fileUrl !== "https://example.com/files/1"
  ) {
    throw new Error("Extended typed API endpoint checks failed");
  }

  const hookEvents: string[] = [];
  await bot.sendMessage("chat-1", "hooked", {
    requestOptions: {
      timeoutProfile: "short",
      retryPolicy: {
        maxAttempts: 2,
        baseDelayMs: 1,
        maxDelayMs: 5,
      },
      hooks: {
        beforeRequest: (context) => {
          hookEvents.push(`before:${context.method}:${context.attempt}`);
        },
        afterResponse: (context) => {
          hookEvents.push(`after:${context.method}:${context.attempt}:${context.responseStatus ?? 0}`);
        },
      },
    },
  });

  if (bot.isPolling()) {
    throw new Error("Bot should not be polling in local API test");
  }

  await bot.shutdown();

  let invalidTokenRaised = false;
  try {
    new Bot({ token: "" });
  } catch (error) {
    invalidTokenRaised = error instanceof InvalidToken;
  }

  if (!invalidTokenRaised) {
    throw new Error("Expected InvalidToken for empty token");
  }

  const aliasBot = new ZaloBot("test-token", {
    request,
    pollingRequest,
  });
  if (!(aliasBot instanceof Bot)) {
    throw new Error("Expected ZaloBot export to alias Bot");
  }

  const pollingQueueRequest = new QueueRequest();
  pollingQueueRequest.enqueue("getMe", getMeResult);
  const pollingErrorKinds: string[] = [];

  const pollingBot = new Bot("test-token", {
    request: pollingQueueRequest,
    pollingRequest: pollingQueueRequest,
    logger: {
      error: () => {
        // silence test output
      },
    },
  });
  pollingBot.onError((_error, context) => {
    pollingErrorKinds.push(`${context.kind}:${context.source}`);
  });

  pollingQueueRequest.enqueue("sendMessage", sendMessageResult);
  const hookTransport = new HookRequest({
    sendMessage: sendMessageResult,
  });
  const hookBot = new Bot("test-token", {
    request: hookTransport,
    pollingRequest: hookTransport,
    logger: {
      error: () => {
        // silence test output
      },
    },
  });
  await hookBot.sendMessage("chat-1", "hooked", {
    requestOptions: {
      timeoutProfile: "short",
      hooks: {
        beforeRequest: (context) => {
          hookEvents.push(`beforePolling:${context.method}:${context.attempt}`);
        },
        afterResponse: (context) => {
          hookEvents.push(`afterPolling:${context.method}:${context.attempt}:${context.responseStatus ?? 0}`);
        },
      },
    },
  });
  if (!hookEvents.some((entry) => entry.startsWith("beforePolling")) || !hookEvents.some((entry) => entry.startsWith("afterPolling"))) {
    throw new Error(`Expected request hooks to run on transport path, got events: ${hookEvents.join("|")}`);
  }

  pollingQueueRequest.enqueue("getUpdates", []);
  const pollingTask = pollingBot.startPolling({
    timeoutSeconds: 30,
    retryDelayMs: 1,
  });

  if (pollingBot.getPollingState() === "idle") {
    throw new Error("Polling state should leave idle right after startPolling");
  }

  await waitFor(() => pollingBot.getPollingState() === "running", "polling to reach the running state");
  pollingBot.stopPolling();
  await pollingTask;

  if (pollingBot.getPollingState() !== "idle") {
    throw new Error(`Expected polling state idle but got ${pollingBot.getPollingState()}`);
  }

  const pollingCall = pollingQueueRequest.requests.find((requestEntry) => requestEntry.endpoint === "getUpdates");
  if (!pollingCall?.options?.signal) {
    throw new Error("Expected polling getUpdates call to include AbortSignal");
  }

  pollingBot.on("text", () => {
    throw new Error("polling listener boom");
  });
  pollingQueueRequest.enqueue("getUpdates", [
    {
      update_id: 999,
      message: {
        message_id: "m-9",
        date: Date.now(),
        message_type: "CHAT_MESSAGE",
        text: "/start hi",
        chat: {
          id: "chat-1",
          type: "direct",
        },
        from: {
          id: "user-1",
          display_name: "Demo User",
        },
      },
    },
  ]);
  pollingQueueRequest.enqueue("getMe", getMeResult);
  const pollingTaskWithError = pollingBot.startPolling({
    timeoutSeconds: 1,
    retryDelayMs: 1,
  });
  await waitFor(
    () => pollingErrorKinds.some((kind) => kind.startsWith("listener_user_code:")),
    "the polling listener error to be reported",
  );
  pollingBot.stopPolling();
  await pollingTaskWithError;

  if (!pollingErrorKinds.some((kind) => kind.startsWith("listener_user_code:"))) {
    throw new Error(`Expected polling listener errors to be reported. Seen: ${pollingErrorKinds.join("|")}`);
  }

  const offsetRequest = new QueueRequest();
  offsetRequest.enqueue("getMe", getMeResult);
  offsetRequest.enqueue("getUpdates", [
    {
      update_id: 500,
      message: {
        message_id: "m-unparseable",
        date: Date.now(),
      },
    },
  ]);
  const offsetBot = new Bot("test-token", {
    request: offsetRequest,
    pollingRequest: offsetRequest,
    logger: {
      error: () => {
        // silence test output
      },
    },
  });

  const offsetTask = offsetBot.startPolling({ timeoutSeconds: 1, retryDelayMs: 1 });
  await waitFor(
    () => offsetRequest.requests.filter((entry) => entry.endpoint === "getUpdates").length >= 2,
    "the loop to poll again after an unparseable update",
  );
  offsetBot.stopPolling();
  await offsetTask;

  const offsetCalls = offsetRequest.requests.filter((entry) => entry.endpoint === "getUpdates");
  if (offsetCalls.length < 2) {
    throw new Error(
      `Expected polling to keep going after an unparseable update, got ${offsetCalls.length} getUpdates call(s)`,
    );
  }
  if (offsetCalls[1].data?.offset !== 501) {
    throw new Error(
      `Expected offset 501 after an unparseable update, got ${String(offsetCalls[1].data?.offset)}`,
    );
  }

  const failingInitRequest = new LifecycleRequest(undefined);
  const failingInitBot = new Bot("test-token", {
    request: failingInitRequest,
    pollingRequest: failingInitRequest,
    logger: {
      error: () => {
        // silence test output
      },
    },
  });

  let initRejected = false;
  try {
    await failingInitBot.initialize();
  } catch {
    initRejected = true;
  }
  if (!initRejected) {
    throw new Error("Expected initialize() to reject when getMe returns an invalid payload");
  }
  if (failingInitRequest.shutdownCalls !== 1) {
    throw new Error(
      `Expected transports to be released once after a failed initialize(), got ${failingInitRequest.shutdownCalls}`,
    );
  }

  const busyRequest = new QueueRequest();
  busyRequest.enqueue("getMe", getMeResult);
  busyRequest.enqueue("getUpdates", []);
  const busyBot = new Bot("test-token", {
    request: busyRequest,
    pollingRequest: busyRequest,
    logger: {
      error: () => {
        // silence test output
      },
    },
  });

  const busyTask = busyBot.startPolling({ timeoutSeconds: 1, retryDelayMs: 1 });
  let duplicateStartRejected = false;
  try {
    busyBot.startPolling({ onUpdate: () => {} });
  } catch {
    duplicateStartRejected = true;
  }
  if (!duplicateStartRejected) {
    throw new Error("Expected startPolling() with new options to throw while polling is already running");
  }

  busyBot.stopPolling();
  busyRequest.enqueue("getMe", getMeResult);
  busyRequest.enqueue("getUpdates", []);
  const restartTask = busyBot.startPolling({ timeoutSeconds: 1, retryDelayMs: 1 });
  await waitFor(
    () => busyBot.getPollingState() === "running",
    "the restarted polling run to reach the running state",
  );
  busyBot.stopPolling();
  await Promise.all([busyTask, restartTask]);

  if (busyBot.getPollingState() !== "idle") {
    throw new Error(`Expected a restart after stopPolling() to settle back to idle, got ${busyBot.getPollingState()}`);
  }

  const quietLogger = {
    error: () => {
      // silence test output
    },
  };

  const hookSuccessRequest = new ScriptedRequest([
    { status: 200, body: JSON.stringify({ result: true }) },
  ]);
  const hookSuccessBot = new Bot("test-token", {
    request: hookSuccessRequest,
    pollingRequest: hookSuccessRequest,
    logger: quietLogger,
  });
  let hookSuccess: boolean | undefined;
  let hookSuccessError: unknown;
  try {
    hookSuccess = await hookSuccessBot.deleteWebhook({
      requestOptions: {
        hooks: {
          afterResponse: () => {
            throw new Error("hook boom");
          },
        },
      },
    });
  } catch (error) {
    hookSuccessError = error;
  }
  if (hookSuccessError) {
    throw new Error(`Expected a throwing afterResponse hook to keep a 2xx response, got ${String(hookSuccessError)}`);
  }
  if (hookSuccess !== true) {
    throw new Error("Expected the request to return its parsed result despite the throwing hook");
  }

  const hookFailureRequest = new ScriptedRequest([
    {
      status: 429,
      body: JSON.stringify({ description: "flood control", parameters: { retry_after: 1 } }),
    },
  ]);
  const hookFailureBot = new Bot("test-token", {
    request: hookFailureRequest,
    pollingRequest: hookFailureRequest,
    logger: quietLogger,
  });
  let hookFailureError: unknown;
  try {
    await hookFailureBot.sendMessage("chat-1", "x", {
      requestOptions: {
        hooks: {
          afterResponse: () => {
            throw new Error("hook boom");
          },
        },
      },
    });
  } catch (error) {
    hookFailureError = error;
  }
  if (!(hookFailureError instanceof RetryAfter)) {
    throw new Error(`Expected RetryAfter to survive a throwing hook, got ${String(hookFailureError)}`);
  }

  const retryAfterRequest = new ScriptedRequest([
    {
      status: 429,
      body: JSON.stringify({ description: "flood control", parameters: { retry_after: 1 } }),
    },
    { status: 200, body: JSON.stringify({ result: true }) },
  ]);
  const retryAfterBot = new Bot("test-token", {
    request: retryAfterRequest,
    pollingRequest: retryAfterRequest,
    logger: quietLogger,
  });
  const retryStartedAt = Date.now();
  await retryAfterBot.deleteWebhook({
    requestOptions: { retryPolicy: { maxAttempts: 2, baseDelayMs: 10, maxDelayMs: 20 } },
  });
  const retryWaitedMs = Date.now() - retryStartedAt;
  if (retryWaitedMs < 700) {
    throw new Error(`Expected the server retry_after of 1s to be honored, waited only ${retryWaitedMs}ms`);
  }

  const okFalseRequest = new ScriptedRequest([
    { status: 200, body: JSON.stringify({ ok: false, description: "Rate limit exceeded", error_code: 426 }) },
  ]);
  const okFalseBot = new Bot("test-token", {
    request: okFalseRequest,
    pollingRequest: okFalseRequest,
    logger: quietLogger,
  });
  let okFalseError: unknown;
  try {
    await okFalseBot.deleteWebhook();
  } catch (error) {
    okFalseError = error;
  }
  if (!(okFalseError instanceof ZaloError)) {
    throw new Error(`Expected an ok:false envelope to raise a ZaloError, got ${String(okFalseError)}`);
  }

  const nestedCommandBot = new Bot("test-token", {
    request,
    pollingRequest,
    logger: quietLogger,
  });
  let nestedCommandRuns = 0;
  nestedCommandBot.command("nest", () => {
    nestedCommandBot.command("nest", () => {
      nestedCommandRuns += 1;
    });
  });
  await nestedCommandBot.processUpdate({
    update_id: 700,
    message: {
      message_id: "m-nest",
      date: Date.now(),
      message_type: "CHAT_MESSAGE",
      text: "/nest",
      chat: { id: "chat-1", type: "direct" },
      from: { id: "user-1", display_name: "Demo User" },
    },
  });
  if (nestedCommandRuns !== 0) {
    throw new Error("A command registered during dispatch must not run on the same update");
  }

  const leakRequest = new LifecycleRequest(undefined);
  const leakBot = new Bot("super-secret-token", {
    request: leakRequest,
    pollingRequest: leakRequest,
    logger: quietLogger,
  });
  let leakError: Error | undefined;
  try {
    await leakBot.initialize();
  } catch (error) {
    leakError = error instanceof Error ? error : undefined;
  }
  if (leakError?.message.includes("super-secret-token")) {
    throw new Error(`Token leaked into an error message: ${leakError.message}`);
  }

  const leakMessage = new Message({
    bot: leakBot,
    messageId: "m-leak",
    date: new Date(),
    chat: new Chat("chat-1", "direct"),
    text: "hi",
  });
  if (JSON.stringify(leakMessage).includes("super-secret-token")) {
    throw new Error("JSON.stringify(message) must not serialize the bot token");
  }

  const slowServer = await startSlowServer(80);
  const exposedFetch = new ExposedFetchRequest();

  // A media send can take ~10s server side, so the default budget must cover it.
  // Proved against a server that answers after 5.5s: the old 5s default aborted.
  const defaultTransport = new FetchRequest();
  if (defaultTransport.readTimeout !== DEFAULT_READ_TIMEOUT_MS) {
    throw new Error(
      `Expected the transport default to be ${DEFAULT_READ_TIMEOUT_MS}ms but got ${String(defaultTransport.readTimeout)}`,
    );
  }

  const slowMediaServer = await startSlowServer(5500);
  const slowMediaStartedAt = Date.now();
  await new ExposedFetchRequest().run(slowMediaServer.url);
  const slowMediaElapsed = Date.now() - slowMediaStartedAt;
  if (slowMediaElapsed < 5000) {
    throw new Error(`Expected the slow server to outlast 5s, it answered in ${slowMediaElapsed}ms`);
  }

  // An explicit budget still wins over the default.
  let shortBudgetError: unknown;
  try {
    await new ExposedFetchRequest().run(slowMediaServer.url, { readTimeout: 1 });
  } catch (error) {
    shortBudgetError = error;
  }
  await slowMediaServer.close();
  if (!(shortBudgetError instanceof TimedOut)) {
    throw new Error(`Expected a 1s budget to abort the slow server, got ${String(shortBudgetError)}`);
  }

  let zeroTimeoutError: unknown;
  try {
    await exposedFetch.run(slowServer.url, { timeoutPolicy: { standardMs: 0 } });
  } catch (error) {
    zeroTimeoutError = error;
  }
  if (zeroTimeoutError) {
    throw new Error(`Expected a zero timeout to mean no timeout, got ${String(zeroTimeoutError)}`);
  }

  const abortController = new AbortController();
  await exposedFetch.run(slowServer.url, {
    signal: abortController.signal,
    timeoutPolicy: { standardMs: 2000 },
  });
  const leftoverListeners = getEventListeners(abortController.signal, "abort").length;
  if (leftoverListeners !== 0) {
    throw new Error(`Expected abort listeners to be removed after the request, found ${leftoverListeners}`);
  }

  let timeoutError: unknown;
  try {
    await exposedFetch.run(slowServer.url, { timeoutPolicy: { standardMs: 20 } });
  } catch (error) {
    timeoutError = error;
  }
  if (!(timeoutError instanceof TimedOut)) {
    throw new Error(`Expected a short timeout to raise TimedOut, got ${String(timeoutError)}`);
  }

  const abortedController = new AbortController();
  abortedController.abort();
  let abortError: unknown;
  try {
    await exposedFetch.run(slowServer.url, {
      signal: abortedController.signal,
      timeoutPolicy: { standardMs: 2000 },
    });
  } catch (error) {
    abortError = error;
  }
  if (!(abortError instanceof TimedOut)) {
    throw new Error(`Expected a caller abort to surface as TimedOut, got ${String(abortError)}`);
  }

  await slowServer.close();

  const webhookProbe = new HookRequest({
    testWebhook: {
      ok: true,
      url: "https://example.com/webhook",
      outcome: "webhook.ok",
      hint: "Your endpoint responded successfully.",
    },
  });
  const webhookProbeBot = new Bot("test-token", {
    request: webhookProbe,
    pollingRequest: webhookProbe,
    logger: quietLogger,
  });
  const webhookProbeResult = await webhookProbeBot.testWebhook();
  if (!webhookProbeResult?.ok || webhookProbeResult.outcome !== "webhook.ok") {
    throw new Error(`Expected testWebhook to parse the result envelope, got ${JSON.stringify(webhookProbeResult)}`);
  }

  const webhookInfoParsed = WebhookInfo.fromApi({
    url: "https://example.com/webhook",
    updated_at: 1749538250568,
  });
  if (webhookInfoParsed?.updatedAt !== "1749538250568") {
    throw new Error(`Expected updatedAt to be preserved, got ${String(webhookInfoParsed?.updatedAt)}`);
  }

  const eventNameUpdate = Update.fromApi({
    event_name: "user_send_text",
    message: {
      message_id: "m-event",
      date: Date.now(),
      chat: { id: "chat-1", type: "GROUP" },
      text: "hi",
    },
  });
  if (eventNameUpdate?.eventName !== "user_send_text") {
    throw new Error(`Expected event_name to be kept, got ${String(eventNameUpdate?.eventName)}`);
  }

  const chatFromType = Chat.fromApi({ id: "c-1", type: "GROUP" });
  const chatFromChatType = Chat.fromApi({ id: "c-2", chat_type: "GROUP" });
  if (chatFromType?.type !== "GROUP" || chatFromChatType?.type !== "GROUP") {
    throw new Error(
      `Expected both type and chat_type to be read, got ${String(chatFromType?.type)}/${String(chatFromChatType?.type)}`,
    );
  }

  const messageFromScalarId = Message.fromApi({
    message_id: "m-from",
    date: Date.now(),
    chat: { id: "chat-1" },
    text: "hi",
    from_id: 4290011223,
  });
  if (messageFromScalarId?.fromUser?.id !== "4290011223") {
    throw new Error(`Expected from_id to become the sender, got ${String(messageFromScalarId?.fromUser?.id)}`);
  }

  const allowedCapture = new QueueRequest();
  allowedCapture.enqueue("getUpdates", []);
  allowedCapture.enqueue("getUpdates", []);
  const allowedBot = new Bot("test-token", {
    request: allowedCapture,
    pollingRequest: allowedCapture,
    logger: quietLogger,
  });
  await allowedBot.getUpdates({ allowedUpdates: ["message", "text"] });
  const allowedSent = allowedCapture.requests[0]?.data?.allowed_updates;
  // The live API accepts this parameter in any shape and ignores it, so the
  // 0.2.x comma-separated wire format stays; an empty list is not sent at all.
  if (allowedSent !== "message,text") {
    throw new Error(`Expected allowed_updates to stay a comma-separated string, got ${JSON.stringify(allowedSent)}`);
  }
  await allowedBot.getUpdates({ allowedUpdates: [] });
  const emptyAllowedSent = allowedCapture.requests[1]?.data?.allowed_updates;
  if (emptyAllowedSent !== undefined) {
    throw new Error(`Expected an empty allowedUpdates to be omitted, got ${JSON.stringify(emptyAllowedSent)}`);
  }

  const timeoutPollRequest = new ScriptedRequest([
    { status: 200, body: JSON.stringify({ ok: false, error_code: 408, description: "Request timeout" }) },
  ]);
  const timeoutPollBot = new Bot("test-token", {
    request: timeoutPollRequest,
    pollingRequest: timeoutPollRequest,
    logger: quietLogger,
  });
  const idleUpdates = await timeoutPollBot.getUpdates();
  if (idleUpdates.length !== 0) {
    throw new Error(`Expected a 408 long-poll close to yield no updates, got ${idleUpdates.length}`);
  }

  const apiErrorRequest = new ScriptedRequest([
    { status: 200, body: JSON.stringify({ ok: false, error_code: 426, description: "Rate limit exceeded" }) },
  ]);
  const apiErrorBot = new Bot("test-token", {
    request: apiErrorRequest,
    pollingRequest: apiErrorRequest,
    logger: quietLogger,
  });
  let apiErrorCaught: unknown;
  try {
    await apiErrorBot.sendMessage("chat-1", "x");
  } catch (error) {
    apiErrorCaught = error;
  }
  if (!(apiErrorCaught instanceof ApiError) || apiErrorCaught.errorCode !== 426) {
    throw new Error(`Expected an ApiError carrying errorCode 426, got ${String(apiErrorCaught)}`);
  }

  const richMessage = Message.fromApi({
    message_id: "m-file",
    date: 1750316131602,
    message_type: "CHAT_FILE",
    chat: { id: "c1", chat_type: "PRIVATE" },
    from: { id: "u1", display_name: "Ted" },
    file_url: "https://example.com/a.pdf",
    file_name: "a.pdf",
    file_size: 1234,
    link_url: "https://example.com/page",
    title: "Title",
    description: "Desc",
    thumbnail_url: "https://example.com/t.jpg",
    sticker_url: "https://example.com/s.webp",
  });
  if (
    richMessage?.fileUrl !== "https://example.com/a.pdf" ||
    richMessage?.fileName !== "a.pdf" ||
    richMessage?.fileSize !== 1234 ||
    richMessage?.linkUrl !== "https://example.com/page" ||
    richMessage?.title !== "Title" ||
    richMessage?.description !== "Desc" ||
    richMessage?.thumbnailUrl !== "https://example.com/t.jpg" ||
    richMessage?.stickerUrl !== "https://example.com/s.webp"
  ) {
    throw new Error(
      `Expected file and link fields to be parsed, got ${JSON.stringify({
        fileUrl: richMessage?.fileUrl,
        fileName: richMessage?.fileName,
        fileSize: richMessage?.fileSize,
        linkUrl: richMessage?.linkUrl,
        title: richMessage?.title,
        description: richMessage?.description,
        thumbnailUrl: richMessage?.thumbnailUrl,
        stickerUrl: richMessage?.stickerUrl,
      })}`,
    );
  }

  const sendFileCapture = new QueueRequest();
  sendFileCapture.enqueue("sendFile", {
    message_id: "m-sent-file",
    date: Date.now(),
    chat: { id: "chat-1", chat_type: "PRIVATE" },
    file_url: "https://example.com/a.pdf",
  });
  const sendFileBot = new Bot("test-token", {
    request: sendFileCapture,
    pollingRequest: sendFileCapture,
    logger: quietLogger,
  });
  const sentFile = await sendFileBot.sendFile("chat-1", "https://example.com/a.pdf", "a.pdf", "caption");
  const sendFileData = sendFileCapture.requests[0]?.data;
  if (sentFile.messageId !== "m-sent-file") {
    throw new Error("sendFile should return the parsed message");
  }
  if (
    sendFileData?.file_url !== "https://example.com/a.pdf" ||
    sendFileData?.file_name !== "a.pdf" ||
    sendFileData?.caption !== "caption"
  ) {
    throw new Error(`Expected sendFile to post file_url/file_name/caption, got ${JSON.stringify(sendFileData)}`);
  }

  const fileUpdate = richMessage ? new Update(undefined, richMessage) : undefined;
  if (!fileUpdate || !filters.FILE(fileUpdate) || !filters.LINK(fileUpdate) || filters.VOICE(fileUpdate)) {
    throw new Error("Expected FILE and LINK to match a file message, and VOICE not to");
  }

  if (richMessage?.date.getTime() !== 1750316131602) {
    throw new Error(`Expected date to stay in milliseconds, got ${String(richMessage?.date.getTime())}`);
  }

  const appMessage = Message.fromApi({
    message_id: "m-app",
    date: Date.now(),
    chat: { id: "chat-1", chat_type: "PRIVATE" },
    text: "/start hi",
    from: { id: "u1" },
  });
  if (!appMessage) {
    throw new Error("Expected the application fixture message to parse");
  }
  const appUpdate = new Update(undefined, appMessage, undefined, "message.text.received");

  const builtCommandHits: string[] = [];
  const builtMessageHits: string[] = [];
  const builtApp = new ApplicationBuilder()
    .token("test-token")
    .addCommand("start", (update) => {
      builtCommandHits.push(update.message?.messageId ?? "");
    })
    .addMessage(filters.TEXT, (update) => {
      builtMessageHits.push(update.message?.messageId ?? "");
    })
    .build();

  await builtApp.processUpdate(appUpdate);
  if (builtCommandHits.join(",") !== "m-app") {
    throw new Error(`Expected the builder command handler to run, got ${builtCommandHits.join("|")}`);
  }
  if (builtMessageHits.length !== 0) {
    throw new Error("Expected only the first matching handler to run for a command");
  }

  const plainMessage = Message.fromApi({
    message_id: "m-plain",
    date: Date.now(),
    chat: { id: "chat-1", chat_type: "PRIVATE" },
    text: "hello",
    from: { id: "u1" },
  });
  if (!plainMessage) {
    throw new Error("Expected the plain message fixture to parse");
  }
  await builtApp.processUpdate(new Update(undefined, plainMessage, undefined, "message.text.received"));
  if (builtMessageHits.join(",") !== "m-plain") {
    throw new Error(`Expected the builder message handler to run for plain text, got ${builtMessageHits.join("|")}`);
  }

  const appErrorBot = new Bot("test-token", {
    request,
    pollingRequest,
    logger: quietLogger,
  });
  const appErrorKinds: string[] = [];
  appErrorBot.onError((_error, context) => {
    appErrorKinds.push(`${context.kind}:${context.source}`);
  });
  const throwingApp = new Application(appErrorBot);
  throwingApp.addHandler(
    new MessageHandler(filters.ALL, () => {
      throw new Error("handler boom");
    }),
  );
  await throwingApp.processUpdate(appUpdate);
  if (!appErrorKinds.includes("listener_user_code:event_dispatch")) {
    throw new Error(`Expected an Application handler error to be reported, got ${appErrorKinds.join("|")}`);
  }

  const chainQueue = new QueueRequest();
  chainQueue.enqueue("getMe", getMeResult);
  chainQueue.enqueue("getUpdates", [updatePayload]);
  const chainBot = new Bot("test-token", {
    request: chainQueue,
    pollingRequest: chainQueue,
    logger: quietLogger,
  });
  const chainApp = new Application(chainBot);
  const chainHandlerHits: string[] = [];
  chainApp.addHandler(
    new MessageHandler(filters.TEXT, (update) => {
      chainHandlerHits.push(`handler:${update.message?.messageId}`);
    }),
  );
  const chainCallerHits: string[] = [];
  const chainTask = chainApp.runPolling({
    timeoutSeconds: 1,
    retryDelayMs: 1,
    onUpdate: (update) => {
      chainCallerHits.push(`caller:${update.message?.messageId}`);
    },
  });
  await waitFor(() => chainCallerHits.length > 0, "the caller onUpdate to run in application polling");
  chainApp.stop();
  await chainTask;
  if (chainCallerHits.join(",") !== "caller:m-1") {
    throw new Error(`Expected the caller onUpdate to run during application polling, got ${chainCallerHits.join("|")}`);
  }
  if (chainHandlerHits.join(",") !== "handler:m-1") {
    throw new Error(`Expected the registered handler to run during application polling, got ${chainHandlerHits.join("|")}`);
  }

  const lifecycleAppRequest = new LifecycleRequest(getMeResult);
  const lifecycleAppBot = new Bot("test-token", {
    request: lifecycleAppRequest,
    pollingRequest: lifecycleAppRequest,
    logger: quietLogger,
  });
  const lifecycleApp = new Application(lifecycleAppBot);
  await lifecycleApp.initialize();
  await lifecycleApp.shutdown();
  if (lifecycleAppRequest.shutdownCalls !== 1) {
    throw new Error(
      `Expected Application.shutdown() to release the transport once, got ${lifecycleAppRequest.shutdownCalls}`,
    );
  }

  const listenerBot = new Bot("test-token", {
    request,
    pollingRequest,
    logger: quietLogger,
  });
  const textUpdate = (id: string, text: string) =>
    new Update(
      undefined,
      Message.fromApi({
        message_id: id,
        date: Date.now(),
        chat: { id: "c1", chat_type: "PRIVATE" },
        text,
        from: { id: "u1" },
      }),
      undefined,
      "message.text.received",
    );

  let onceTextRuns = 0;
  listenerBot.onceText(/once-xyz/, () => {
    onceTextRuns += 1;
  });
  await listenerBot.processUpdate(textUpdate("m-o1", "once-xyz"));
  await listenerBot.processUpdate(textUpdate("m-o2", "once-xyz"));
  if (onceTextRuns !== 1) {
    throw new Error(`Expected onceText to fire exactly once, got ${onceTextRuns}`);
  }

  let removableCommandRuns = 0;
  const removableCommand = () => {
    removableCommandRuns += 1;
  };
  listenerBot.command("removable", removableCommand);
  listenerBot.offCommand("/removable", removableCommand);
  await listenerBot.processUpdate(textUpdate("m-c1", "/removable"));
  if (removableCommandRuns !== 0) {
    throw new Error("offCommand should stop the command listener");
  }

  const adminBot = new Bot("test-token", {
    request,
    pollingRequest,
    adminId: "42",
    logger: quietLogger,
  });
  if (adminBot.getAdminId() !== "42" || !adminBot.isAdmin("42") || adminBot.isAdmin("43")) {
    throw new Error("Expected adminId to come from the bot config");
  }

  if (DEFAULT_POLL_TIMEOUT_SECONDS !== 30 || DEFAULT_RETRY_DELAY_MS !== 1000) {
    throw new Error("Expected the poll defaults to stay exported and unchanged");
  }

  if (t("error.invalidTokenInput") === t("error.invalidTokenInput", undefined, "en")) {
    throw new Error("Expected t() to honour the language argument");
  }
  // `getLanguage()` must be the language `t()` defaults to, not just any string.
  if (t("error.invalidTokenInput", undefined, getLanguage()) !== t("error.invalidTokenInput")) {
    throw new Error("Expected getLanguage() to report the language t() defaults to");
  }
  // Interpolation is the other half of t(): a dropped {value} would slip through.
  if (!t("test.accountName", { value: "42" }).includes("42")) {
    throw new Error("Expected t() to interpolate {value} into the message");
  }
  if (t("test.accountName", { value: "42" }).includes("{value}")) {
    throw new Error("Expected t() to replace the placeholder, not leave it in the output");
  }

  // A retry delay must give up as soon as the run is aborted, or stopPolling()
  // would wait out the full delay.
  const abortSleepController = new AbortController();
  const abortSleepStartedAt = Date.now();
  const abortSleep = sleepWithAbort(5000, abortSleepController.signal);
  setTimeout(() => abortSleepController.abort(), 20);
  await abortSleep;
  const abortSleepElapsed = Date.now() - abortSleepStartedAt;
  if (abortSleepElapsed > 1000) {
    throw new Error(`Expected an aborted sleep to return early, it took ${abortSleepElapsed}ms`);
  }

  // The verifiers found these three filters were never exercised, so a
  // regression in them would have gone unnoticed.
  const commandMessage = Message.fromApi({
    message_id: "m-cmd",
    date: Date.now(),
    chat: { id: "c1", chat_type: "PRIVATE" },
    text: "/start",
    from: { id: "u1" },
  });
  const photoMessage = Message.fromApi({
    message_id: "m-photo",
    date: Date.now(),
    chat: { id: "c1", chat_type: "PRIVATE" },
    photo_url: "https://example.com/p.jpg",
    from: { id: "u1" },
  });
  const stickerMessage = Message.fromApi({
    message_id: "m-sticker",
    date: Date.now(),
    chat: { id: "c1", chat_type: "PRIVATE" },
    sticker: "sticker-id",
    from: { id: "u1" },
  });
  if (!commandMessage || !photoMessage || !stickerMessage) {
    throw new Error("Expected the filter fixtures to parse");
  }
  if (!filters.COMMAND(new Update(undefined, commandMessage, undefined, "message.text.received"))) {
    throw new Error("Expected filters.COMMAND to match a slash command");
  }
  if (filters.COMMAND(new Update(undefined, photoMessage, undefined, "message.image.received"))) {
    throw new Error("Expected filters.COMMAND not to match a photo message");
  }
  if (!filters.PHOTO(new Update(undefined, photoMessage, undefined, "message.image.received"))) {
    throw new Error("Expected filters.PHOTO to match a photo message");
  }
  if (!filters.STICKER(new Update(undefined, stickerMessage, undefined, "message.sticker.received"))) {
    throw new Error("Expected filters.STICKER to match a sticker message");
  }

  // 0.2.3 fabricated chat type "direct" when the send response had no chat
  // object; that value is public, so it has to keep behaving the same.
  const fallbackCapture = new QueueRequest();
  fallbackCapture.enqueue("sendMessage", { message_id: "m-fallback" });
  const fallbackBot = new Bot("test-token", {
    request: fallbackCapture,
    pollingRequest: fallbackCapture,
    logger: quietLogger,
  });
  const fallbackMessage = await fallbackBot.sendMessage("chat-9", "hi");
  if (fallbackMessage.chat.type !== "direct") {
    throw new Error(`Expected the fallback chat type to stay "direct", got ${String(fallbackMessage.chat.type)}`);
  }

  // Parameter order of sendFile/replyFile matters: it mirrors the reference
  // send_file(chat_id, file, file_name, caption), so a swap must fail here.
  const replyFileCapture = new QueueRequest();
  replyFileCapture.enqueue("sendFile", {
    message_id: "m-reply-file",
    date: Date.now(),
    chat: { id: "chat-9", chat_type: "PRIVATE" },
    file_url: "https://example.com/b.pdf",
  });
  const replyFileBot = new Bot("test-token", {
    request: replyFileCapture,
    pollingRequest: replyFileCapture,
    logger: quietLogger,
  });
  const sourceMessage = new Message({
    bot: replyFileBot,
    messageId: "m-src",
    date: new Date(),
    chat: new Chat("chat-9", "PRIVATE"),
    text: "hi",
  });
  const replyFileResult = await sourceMessage.replyFile("https://example.com/b.pdf", "b.pdf", "cap2");
  const replyFileData = replyFileCapture.requests[0]?.data;
  if (
    replyFileResult.messageId !== "m-reply-file" ||
    replyFileData?.file_url !== "https://example.com/b.pdf" ||
    replyFileData?.file_name !== "b.pdf" ||
    replyFileData?.caption !== "cap2"
  ) {
    throw new Error(`Expected replyFile to send file_url/file_name/caption in that order, got ${JSON.stringify(replyFileData)}`);
  }

  // Error mapping had no coverage at all, so a reordering in BaseRequest would
  // have gone unnoticed.
  const statusCases: Array<[number, string, new (...args: any[]) => Error]> = [
    [401, JSON.stringify({ description: "unauthorized" }), InvalidToken],
    // The API documents 404 as a wrong path or unknown API, not a bad token.
    [404, JSON.stringify({ description: "not found" }), BadRequest],
    // 403 is documented as an internal server error, so it stays retryable.
    [403, JSON.stringify({ description: "internal error" }), NetworkError],
    [400, JSON.stringify({ description: "bad request" }), BadRequest],
    [409, JSON.stringify({ description: "conflict" }), Conflict],
    [502, JSON.stringify({ description: "bad gateway" }), NetworkError],
    [400, JSON.stringify({ description: "migrated", parameters: { migrate_to_chat_id: 99 } }), ChatMigrated],
  ];
  for (const [status, body, expected] of statusCases) {
    const mappingTransport = new ScriptedRequest([{ status, body }]);
    const mappingBot = new Bot("test-token", {
      request: mappingTransport,
      pollingRequest: mappingTransport,
      logger: quietLogger,
    });
    let mappedError: unknown;
    try {
      await mappingBot.deleteWebhook();
    } catch (error) {
      mappedError = error;
    }
    if (!(mappedError instanceof expected)) {
      throw new Error(`Expected HTTP ${status} to raise ${expected.name}, got ${String(mappedError)}`);
    }
  }

  // The reply* helpers were entirely untested, so a wrong wire key in any of
  // them would only surface against the live API.
  const replyCases: Array<[string, (message: Message) => Promise<unknown>, Record<string, unknown>]> = [
    ["sendMessage", (message) => message.replyText("hello"), { text: "hello" }],
    ["sendPhoto", (message) => message.replyPhoto("https://example.com/p.jpg", "cap"), { photo: "https://example.com/p.jpg", caption: "cap" }],
    ["sendSticker", (message) => message.replySticker("sticker-id"), { sticker: "sticker-id" }],
    ["sendVoice", (message) => message.replyVoice("https://example.com/v.aac"), { voice_url: "https://example.com/v.aac" }],
    ["sendChatAction", (message) => message.replyAction("typing"), { action: "typing" }],
  ];

  for (const [endpoint, call, expected] of replyCases) {
    const replyCapture = new QueueRequest();
    replyCapture.enqueue(
      endpoint,
      endpoint === "sendChatAction"
        ? true
        : { message_id: "m-reply", date: Date.now(), chat: { id: "chat-9", chat_type: "PRIVATE" } },
    );
    const replyBot = new Bot("test-token", {
      request: replyCapture,
      pollingRequest: replyCapture,
      logger: quietLogger,
    });
    const boundMessage = new Message({
      bot: replyBot,
      messageId: "m-bound",
      date: new Date(),
      chat: new Chat("chat-9", "PRIVATE"),
    });

    await call(boundMessage);

    const sentData = replyCapture.requests[0]?.data;
    for (const key of Object.keys(expected)) {
      if (sentData?.[key] !== expected[key]) {
        throw new Error(
          `Expected ${endpoint} to send ${key}=${JSON.stringify(expected[key])}, got ${JSON.stringify(sentData)}`,
        );
      }
    }
  }

  if (WEBHOOK_SECRET_HEADER !== "x-bot-api-secret-token") {
    throw new Error(`Unexpected webhook secret header: ${WEBHOOK_SECRET_HEADER}`);
  }
  const secretMatches =
    verifyWebhookSecret("secret-token-123", "secret-token-123") &&
    !verifyWebhookSecret("secret-token-124", "secret-token-123") &&
    !verifyWebhookSecret(undefined, "secret-token-123") &&
    !verifyWebhookSecret("", "secret-token-123") &&
    !verifyWebhookSecret("secret-token-123", "") &&
    verifyWebhookSecret(["secret-token-123", "extra"], "secret-token-123");
  if (!secretMatches) {
    throw new Error("verifyWebhookSecret should accept only an exact, non-empty match");
  }

  const webhookHits: string[] = [];
  const webhookBot = new Bot("test-token", { request, pollingRequest, logger: quietLogger });
  webhookBot.on("text", (message) => {
    webhookHits.push(message.text ?? "");
  });

  const webhookPayload = JSON.stringify({
    ok: true,
    result: {
      event_name: "message.text.received",
      message: {
        message_id: "m-webhook",
        date: Date.now(),
        chat: { id: "chat-1", chat_type: "PRIVATE" },
        text: "hello webhook",
        from: { id: "u1" },
      },
    },
  });

  const webhookServer = createServer(
    createWebhookHandler(webhookBot, { secretToken: "secret-token-123", maxBodyBytes: 512 }),
  );
  await new Promise<void>((resolve) => webhookServer.listen(0, "127.0.0.1", resolve));
  webhookServer.unref();
  const webhookAddress = webhookServer.address();
  const webhookPort = typeof webhookAddress === "object" && webhookAddress ? webhookAddress.port : 0;
  const webhookBase = `http://127.0.0.1:${webhookPort}`;

  const expectStatus = async (
    label: string,
    request: () => Promise<{ status: number; text: () => Promise<string> }>,
    expected: number,
  ) => {
    const response = await request();
    await response.text();
    if (response.status !== expected) {
      throw new Error(`Expected ${label} to answer ${expected}, got ${response.status}`);
    }
  };

  const withSecret = { [WEBHOOK_SECRET_HEADER]: "secret-token-123", "content-type": "application/json" };

  await expectStatus(
    "valid webhook",
    () => fetch(`${webhookBase}/webhook`, { method: "POST", headers: withSecret, body: webhookPayload }),
    200,
  );
  if (webhookHits[0] !== "hello webhook") {
    throw new Error(`Expected the webhook payload to reach the listener, got ${JSON.stringify(webhookHits)}`);
  }

  await expectStatus(
    "wrong secret",
    () =>
      fetch(`${webhookBase}/webhook`, {
        method: "POST",
        headers: { [WEBHOOK_SECRET_HEADER]: "wrong-secret", "content-type": "application/json" },
        body: webhookPayload,
      }),
    403,
  );
  await expectStatus(
    "missing secret",
    () => fetch(`${webhookBase}/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: webhookPayload }),
    403,
  );
  await expectStatus("GET request", () => fetch(`${webhookBase}/webhook`), 404);
  await expectStatus(
    "wrong path",
    () => fetch(`${webhookBase}/other`, { method: "POST", headers: withSecret, body: webhookPayload }),
    404,
  );
  await expectStatus(
    "invalid json",
    () => fetch(`${webhookBase}/webhook`, { method: "POST", headers: withSecret, body: "not json" }),
    400,
  );
  await expectStatus(
    "oversized body",
    () => fetch(`${webhookBase}/webhook`, { method: "POST", headers: withSecret, body: "x".repeat(600) }),
    413,
  );

  webhookServer.closeAllConnections();
  await new Promise<void>((resolve) => webhookServer.close(() => resolve()));

  // A webhook has no polling handshake, so the handler has to run getMe() itself:
  // the bot's names are what a group mention and the no-argument mentionFilter
  // are matched against.
  const groupCommandHits: string[] = [];
  const groupBot = new Bot("test-token", { request, pollingRequest, logger: quietLogger });
  groupBot.command("start", (message) => {
    groupCommandHits.push(message.text ?? "");
  });
  let groupMentioned: boolean | undefined;
  groupBot.onUpdate((update) => {
    groupMentioned = mentionFilter()(update);
  });

  const groupServer = createServer(createWebhookHandler(groupBot, { secretToken: "secret-token-123" }));
  await new Promise<void>((resolve) => groupServer.listen(0, "127.0.0.1", resolve));
  groupServer.unref();
  const groupAddress = groupServer.address();
  const groupPort = typeof groupAddress === "object" && groupAddress ? groupAddress.port : 0;
  const groupBase = `http://127.0.0.1:${groupPort}`;

  const bareGroupPayload = JSON.stringify({
    event_name: "message.text.received",
    message: {
      message_id: "m-group",
      date: Date.now(),
      chat: { id: "zgr-1", chat_type: "GROUP" },
      text: "@Test Bot /start",
      from: { id: "u1" },
    },
  });

  const groupResponse = await fetch(`${groupBase}/webhook`, {
    method: "POST",
    headers: withSecret,
    body: bareGroupPayload,
  });
  await groupResponse.text();
  if (groupResponse.status !== 200) {
    throw new Error(`Expected the bare group payload to answer 200, got ${groupResponse.status}`);
  }
  if (groupCommandHits.length !== 1) {
    throw new Error(
      `Expected the webhook to run the command listener once, got ${JSON.stringify(groupCommandHits)}`,
    );
  }
  if (groupMentioned !== true) {
    throw new Error(`Expected mentionFilter() to match through the webhook, got ${String(groupMentioned)}`);
  }

  groupServer.closeAllConnections();
  await new Promise<void>((resolve) => groupServer.close(() => resolve()));

  // Zalo documents that the secret is sent on every call and must be verified,
  // so the handler refuses to be built without one.
  let unverifiedHandlerRejected = false;
  try {
    createWebhookHandler(webhookBot, { secretToken: "" });
  } catch (error) {
    unverifiedHandlerRejected = error instanceof ZaloError;
  }
  if (!unverifiedHandlerRejected) {
    throw new Error("Expected createWebhookHandler to reject an empty secretToken");
  }

  const webhookPayloadOf = async (call: (bot: Bot) => Promise<unknown>) => {
    const capture = new QueueRequest();
    capture.enqueue("setWebhook", { url: "https://example.com/hook" });
    const captureBot = new Bot("test-token", {
      request: capture,
      pollingRequest: capture,
      logger: quietLogger,
    });
    await call(captureBot);
    return capture.requests[0]?.data;
  };

  const positionalSecret = await webhookPayloadOf((target) =>
    target.setWebhook("https://example.com/hook", "s3cret-token"),
  );
  if (positionalSecret?.secret_token !== "s3cret-token" || positionalSecret?.url !== "https://example.com/hook") {
    throw new Error(`Expected the positional secret form to send secret_token, got ${JSON.stringify(positionalSecret)}`);
  }

  const optionsSecret = await webhookPayloadOf((target) =>
    target.setWebhook("https://example.com/hook", { secretToken: "s3cret-token" }),
  );
  if (optionsSecret?.secret_token !== "s3cret-token") {
    throw new Error(`Expected the options form to send secret_token, got ${JSON.stringify(optionsSecret)}`);
  }
  if (optionsSecret && "drop_pending_updates" in optionsSecret) {
    throw new Error(`Expected drop_pending_updates to stay out of the payload, got ${JSON.stringify(optionsSecret)}`);
  }

  const thirdArgumentSecret = await webhookPayloadOf((target) =>
    target.setWebhook("https://example.com/hook", "s3cret-token", { dropPendingUpdates: true }),
  );
  if (thirdArgumentSecret?.secret_token !== "s3cret-token") {
    throw new Error(`Expected the third argument form to keep the secret, got ${JSON.stringify(thirdArgumentSecret)}`);
  }

  // The API documents secret_token as required, 8 to 256 characters.
  const secretGaps: Array<[string, string]> = [
    ["empty", ""],
    ["too short", "1234567"],
    ["too long", "x".repeat(257)],
  ];
  for (const [label, secret] of secretGaps) {
    let rejected: unknown;
    try {
      await webhookPayloadOf((target) => target.setWebhook("https://example.com/hook", secret));
    } catch (error) {
      rejected = error;
    }
    if (!(rejected instanceof ZaloError)) {
      throw new Error(`Expected a ${label} secret to be rejected before the request, got ${String(rejected)}`);
    }
  }

  let aliasRejected = false;
  try {
    await webhookPayloadOf((target) => target.setWebHook("https://example.com/hook", { secret_token: "" }));
  } catch (error) {
    aliasRejected = error instanceof ZaloError;
  }
  if (!aliasRejected) {
    throw new Error("Expected setWebHook to reject an empty secret too");
  }

  const snakeSecret = await webhookPayloadOf((target) =>
    target.setWebHook("https://example.com/hook", { secret_token: "s3cret-token" }),
  );
  if (snakeSecret?.secret_token !== "s3cret-token") {
    throw new Error(`Expected setWebHook to forward secret_token, got ${JSON.stringify(snakeSecret)}`);
  }

  const stubUrl = "https://example.com/hook";
  const infoFromNumber = WebhookInfo.fromApi({ url: stubUrl, updated_at: 1749538250568 });
  const infoFromString = WebhookInfo.fromApi({ url: stubUrl, updated_at: "1749538250568" });
  const infoFromIso = WebhookInfo.fromApi({ url: stubUrl, updated_at: "2025-06-19T06:55:31.602Z" });
  const infoEmpty = WebhookInfo.fromApi({ url: stubUrl, updated_at: "" });
  const infoMissing = WebhookInfo.fromApi({ url: stubUrl });

  if (infoFromNumber?.updatedAt !== "1749538250568" || infoFromNumber?.updatedAtMs !== 1749538250568) {
    throw new Error(`Expected a numeric updated_at on WebhookInfo, got ${JSON.stringify([infoFromNumber?.updatedAt, infoFromNumber?.updatedAtMs])}`);
  }
  if (infoFromString?.updatedAt !== "1749538250568" || infoFromString?.updatedAtMs !== 1749538250568) {
    throw new Error(`Expected a numeric string updated_at to be understood, got ${JSON.stringify([infoFromString?.updatedAt, infoFromString?.updatedAtMs])}`);
  }
  if (
    infoFromIso?.updatedAt !== "2025-06-19T06:55:31.602Z" ||
    infoFromIso?.updatedAtMs !== Date.parse("2025-06-19T06:55:31.602Z")
  ) {
    throw new Error(`Expected an ISO updated_at to keep its text and yield milliseconds, got ${JSON.stringify([infoFromIso?.updatedAt, infoFromIso?.updatedAtMs])}`);
  }
  if (infoEmpty?.updatedAt !== "" || infoEmpty?.updatedAtMs !== undefined) {
    throw new Error(`Expected an empty updated_at to stay empty, got ${JSON.stringify([infoEmpty?.updatedAt, infoEmpty?.updatedAtMs])}`);
  }
  if (infoMissing?.updatedAt !== undefined || infoMissing?.updatedAtMs !== undefined) {
    throw new Error("Expected a missing updated_at to stay undefined on WebhookInfo");
  }

  const resultFromNumber = WebhookResultModel.fromApi({ url: stubUrl, updated_at: 1749538250568 });
  const resultFromString = WebhookResultModel.fromApi({ url: stubUrl, updated_at: "1749538250568" });
  const resultMissing = WebhookResultModel.fromApi({ url: stubUrl });

  if (resultFromNumber?.updatedAt !== 1749538250568 || resultFromNumber?.updatedAtMs !== 1749538250568) {
    throw new Error(`Expected WebhookResultModel to expose updatedAt and updatedAtMs, got ${JSON.stringify([resultFromNumber?.updatedAt, resultFromNumber?.updatedAtMs])}`);
  }
  if (resultFromString?.updatedAt !== 1749538250568) {
    throw new Error(`Expected WebhookResultModel to accept a numeric string timestamp, got ${JSON.stringify(resultFromString?.updatedAt)}`);
  }
  if (resultMissing?.updatedAt !== undefined || resultMissing?.updatedAtMs !== undefined) {
    throw new Error("Expected a missing updated_at to stay undefined on WebhookResultModel");
  }

  const infoWhitespace = WebhookInfo.fromApi({ url: stubUrl, updated_at: " " });
  if (infoWhitespace?.updatedAt !== " " || infoWhitespace?.updatedAtMs !== undefined) {
    throw new Error(`Expected a whitespace timestamp to stay text, got ${JSON.stringify([infoWhitespace?.updatedAt, infoWhitespace?.updatedAtMs])}`);
  }
  const resultHex = WebhookResultModel.fromApi({ url: stubUrl, updated_at: "0x10" });
  if (resultHex?.updatedAt !== undefined || resultHex?.updatedAtMs !== undefined) {
    throw new Error(`Expected a hex string not to be read as a timestamp, got ${JSON.stringify([resultHex?.updatedAt, resultHex?.updatedAtMs])}`);
  }
  const resultPadded = WebhookResultModel.fromApi({ url: stubUrl, updated_at: " 123 " });
  if (resultPadded?.updatedAt !== undefined) {
    throw new Error(`Expected a padded number not to be read as a timestamp, got ${JSON.stringify(resultPadded?.updatedAt)}`);
  }

  const updatedCapture = new QueueRequest();
  updatedCapture.enqueue("setWebhook", { url: stubUrl, updated_at: 1749538250568 });
  const updatedBot = new Bot("test-token", {
    request: updatedCapture,
    pollingRequest: updatedCapture,
    logger: quietLogger,
  });
  const setResult = await updatedBot.setWebhook(stubUrl, "s3cret-123");
  if (setResult?.updatedAtMs !== 1749538250568) {
    throw new Error(`Expected setWebhook to carry updatedAtMs, got ${String(setResult?.updatedAtMs)}`);
  }

  // The documented response for sendChatAction and deleteWebhook is { ok: true }
  // with no result, so "no result" must not be read as failure.
  const okOnlyBody = JSON.stringify({ ok: true });
  const okOnly = () => new ScriptedRequest([{ status: 200, body: okOnlyBody }]);
  const okOnlyBot = new Bot("test-token", { request: okOnly(), pollingRequest: okOnly(), logger: quietLogger });
  if ((await okOnlyBot.sendChatAction("chat-1", "typing")) !== true) {
    throw new Error("sendChatAction must return true when the API answers { ok: true }");
  }
  if ((await okOnlyBot.deleteWebhook()) !== true) {
    throw new Error("deleteWebhook must return true when the API answers { ok: true }");
  }

  // The API reports failures as HTTP 200 + ok:false + error_code.
  const apiCodeCases: Array<[number, string, new (...args: any[]) => Error]> = [
    [400, "Missing parameter", BadRequest],
    [401, "Unauthorized", InvalidToken],
    [404, "Not found", BadRequest],
    [403, "Internal server error", NetworkError],
    [503, "Maintenance", NetworkError],
    [429, "Quota exceeded", ApiError],
    [424, "Invalid image", ApiError],
  ];
  for (const [code, description, expected] of apiCodeCases) {
    const body = JSON.stringify({ ok: false, error_code: code, description });
    const transport = new ScriptedRequest([{ status: 200, body }]);
    const codeBot = new Bot("test-token", { request: transport, pollingRequest: transport, logger: quietLogger });
    let caught: unknown;
    try {
      await codeBot.sendMessage("chat-1", "x");
    } catch (error) {
      caught = error;
    }
    if (!(caught instanceof expected)) {
      throw new Error(`Expected error_code ${code} to raise ${expected.name}, got ${String(caught)}`);
    }
    if (expected === ApiError && (caught as ApiError).errorCode !== code) {
      throw new Error(`Expected ApiError to keep errorCode ${code}, got ${String((caught as ApiError).errorCode)}`);
    }
  }

  // Without a timeout parameter the server long-polls for 30s by default, so
  // the read timeout has to outlive that, not cut it off at five seconds.
  const readCapture = new QueueRequest();
  readCapture.enqueue("getUpdates", []);
  readCapture.enqueue("getUpdates", []);
  const readBot = new Bot("test-token", { request: readCapture, pollingRequest: readCapture, logger: quietLogger });
  await readBot.getUpdates();
  if (readCapture.requests[0]?.options?.readTimeout !== 35) {
    throw new Error(`Expected the default read timeout to be 35s, got ${String(readCapture.requests[0]?.options?.readTimeout)}`);
  }
  await readBot.getUpdates({ timeout: 5 });
  if (readCapture.requests[1]?.options?.readTimeout !== 10) {
    throw new Error(`Expected a 5s poll to use a 10s read timeout, got ${String(readCapture.requests[1]?.options?.readTimeout)}`);
  }

  const deleteCapture = new QueueRequest();
  deleteCapture.enqueue("deleteWebhook", true);
  const deleteBot = new Bot("test-token", { request: deleteCapture, pollingRequest: deleteCapture, logger: quietLogger });
  await deleteBot.deleteWebhook({ dropPendingUpdates: true });
  const deletePayload = deleteCapture.requests[0]?.data;
  if (deletePayload && Object.keys(deletePayload).length > 0) {
    throw new Error(`Expected deleteWebhook to send an empty body, got ${JSON.stringify(deletePayload)}`);
  }

  const photoCapture = new QueueRequest();
  photoCapture.enqueue("sendPhoto", { message_id: "m-photo-sent", date: Date.now(), chat: { id: "chat-1", chat_type: "PRIVATE" } });
  const photoBot = new Bot("test-token", { request: photoCapture, pollingRequest: photoCapture, logger: quietLogger });
  await photoBot.sendPhoto("chat-1", "", "https://example.com/p.jpg");
  const photoPayload = photoCapture.requests[0]?.data;
  if (photoPayload && "caption" in photoPayload) {
    throw new Error(`Expected an empty caption to be omitted, got ${JSON.stringify(photoPayload)}`);
  }

  if (ChatAction.UPLOAD_PHOTO !== "upload_photo") {
    throw new Error("ChatAction should expose upload_photo");
  }

  const fileMessage = Message.fromApi({
    message_id: "m-file-event",
    date: Date.now(),
    chat: { id: "chat-1", chat_type: "PRIVATE" },
    file_url: "https://example.com/a.pdf",
  });
  const linkMessage = Message.fromApi({
    message_id: "m-link-event",
    date: Date.now(),
    chat: { id: "chat-1", chat_type: "PRIVATE" },
    link_url: "https://example.com/page",
  });
  if (!fileMessage || !linkMessage) {
    throw new Error("Expected the file and link fixtures to parse");
  }
  if (!new Update(undefined, fileMessage).eventTypes.includes("file")) {
    throw new Error("Expected a file message to produce the file event");
  }
  if (!new Update(undefined, linkMessage).eventTypes.includes("link")) {
    throw new Error("Expected a link message to produce the link event");
  }

  const eventBot = new Bot("test-token", { request, pollingRequest, logger: quietLogger });
  const eventHits: string[] = [];
  eventBot.on("file", (message) => {
    eventHits.push(`file:${message.messageId}`);
  });
  eventBot.on("link", (message) => {
    eventHits.push(`link:${message.messageId}`);
  });
  await eventBot.processUpdate(new Update(undefined, fileMessage, undefined, "message.file.received"));
  await eventBot.processUpdate(new Update(undefined, linkMessage, undefined, "message.link.received"));
  if (eventHits.join(",") !== "file:m-file-event,link:m-link-event") {
    throw new Error(`Expected file and link listeners to fire, got ${eventHits.join("|")}`);
  }

  // message.unsupported.received carries no message: it is a valid event, not a
  // parse failure, and onUpdate is how you observe it.
  const unsupportedBot = new Bot("test-token", { request, pollingRequest, logger: quietLogger });
  const unsupportedErrors: string[] = [];
  unsupportedBot.onError((_error, context) => {
    unsupportedErrors.push(context.kind);
  });
  const observedEvents: string[] = [];
  unsupportedBot.onUpdate((update) => {
    observedEvents.push(update.eventName ?? "none");
  });
  await unsupportedBot.processUpdate({ event_name: "message.unsupported.received" });
  if (unsupportedErrors.includes("payload_parse")) {
    throw new Error("An unsupported-message event must not be reported as a parse error");
  }
  if (observedEvents[0] !== "message.unsupported.received") {
    throw new Error(`Expected onUpdate to see the raw event, got ${observedEvents.join("|")}`);
  }

  const fallbackCapture2 = new QueueRequest();
  fallbackCapture2.enqueue("sendFile", { message_id: "m-fb", date: 1700000000000, message_type: "CHAT_FILE" });
  const fallbackBot2 = new Bot("test-token", {
    request: fallbackCapture2,
    pollingRequest: fallbackCapture2,
    logger: quietLogger,
  });
  const fallbackSent = await fallbackBot2.sendFile("chat-9", "https://example.com/a.pdf", "a.pdf", "cap");
  if (
    fallbackSent.caption !== "cap" ||
    fallbackSent.fileUrl !== "https://example.com/a.pdf" ||
    fallbackSent.fileName !== "a.pdf" ||
    fallbackSent.messageType !== "CHAT_FILE"
  ) {
    throw new Error(
      `Expected the fallback message to keep caption/file fields, got ${JSON.stringify({
        caption: fallbackSent.caption,
        fileUrl: fallbackSent.fileUrl,
        fileName: fallbackSent.fileName,
        messageType: fallbackSent.messageType,
      })}`,
    );
  }

  const styleCapture = new QueueRequest();
  styleCapture.enqueue("sendMessage", { message_id: "m-style", date: Date.now(), chat: { id: "chat-1", chat_type: "PRIVATE" } });
  styleCapture.enqueue("sendMessage", { message_id: "m-style-2", date: Date.now(), chat: { id: "chat-1", chat_type: "PRIVATE" } });
  const styleBot = new Bot("test-token", { request: styleCapture, pollingRequest: styleCapture, logger: quietLogger });
  await styleBot.sendMessage("chat-1", "hi", { parse_mode: "markdown", text_styles: [{ start: 0, len: 2, st: ["bold"] }] });
  await styleBot.sendMessage("chat-1", "hi", { text_styles: [{ start: 0, len: 2, st: ["bold"] }] });
  const withMode = styleCapture.requests[0]?.data;
  const withoutMode = styleCapture.requests[1]?.data;
  if (withMode && "text_styles" in withMode) {
    throw new Error("Expected text_styles to be dropped when parse_mode is set");
  }
  if (!withoutMode || !("text_styles" in withoutMode)) {
    throw new Error("Expected text_styles to be sent when parse_mode is absent");
  }

  // A quota or validation error must not be retried.
  const noRetryTransport = new ScriptedRequest([
    { status: 200, body: JSON.stringify({ ok: false, error_code: 429, description: "Quota exceeded" }) },
    { status: 200, body: JSON.stringify({ ok: true, result: true }) },
  ]);
  const noRetryBot = new Bot("test-token", {
    request: noRetryTransport,
    pollingRequest: noRetryTransport,
    logger: quietLogger,
  });
  try {
    await noRetryBot.deleteWebhook({
      requestOptions: { retryPolicy: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2 } },
    });
  } catch {
    // expected
  }
  if (noRetryTransport.statuses.length !== 1) {
    throw new Error(`Expected a quota error not to be retried, got ${noRetryTransport.statuses.length} attempts`);
  }

  // Uploads: photo/voice/file may be a URL string or a local file (multipart).
  const captured: Array<{ contentType?: string; body: string }> = [];
  const uploadServer = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk as Buffer)));
    request.on("end", () => {
      captured.push({
        contentType: request.headers["content-type"],
        body: Buffer.concat(chunks).toString("utf8"),
      });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          ok: true,
          result: { message_id: "m-upload", date: Date.now(), chat: { id: "chat-1", chat_type: "PRIVATE" } },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => uploadServer.listen(0, "127.0.0.1", resolve));
  uploadServer.unref();
  const uploadAddress = uploadServer.address();
  const uploadPort = typeof uploadAddress === "object" && uploadAddress ? uploadAddress.port : 0;
  const uploadBot = new Bot({
    token: "test-token",
    baseUrl: `http://127.0.0.1:${uploadPort}`,
    logger: quietLogger,
  });

  const sampleFile = { data: new Uint8Array([1, 2, 3, 4]), filename: "p.png", contentType: "image/png" };

  await uploadBot.sendPhoto("chat-1", "cap", sampleFile);
  const photoUpload = captured[0];
  if (!photoUpload?.contentType?.startsWith("multipart/form-data")) {
    throw new Error(`Expected sendPhoto with a file to use multipart, got ${String(photoUpload?.contentType)}`);
  }
  if (
    !photoUpload.body.includes('name="photo"') ||
    !photoUpload.body.includes('filename="p.png"') ||
    !photoUpload.body.includes('name="caption"')
  ) {
    throw new Error(`Expected the photo part, filename and caption in the body, got ${photoUpload.body.slice(0, 200)}`);
  }

  await uploadBot.sendVoice("chat-1", { data: new Uint8Array([9]), filename: "v.aac", contentType: "audio/aac" });
  if (!captured[1]?.body.includes('name="voice"')) {
    throw new Error(`Expected sendVoice with a file to send a voice part, got ${String(captured[1]?.body).slice(0, 200)}`);
  }

  await uploadBot.sendFile("chat-1", { data: new Uint8Array([7]), filename: "a.pdf" }, "a.pdf", "cap");
  if (!captured[2]?.body.includes('name="file"')) {
    throw new Error(`Expected sendFile with a file to send a file part, got ${String(captured[2]?.body).slice(0, 200)}`);
  }
  if (captured[2]?.body.includes('name="file_url"')) {
    throw new Error("Expected the upload form to omit file_url");
  }

  await uploadBot.sendMessage("chat-1", "plain");
  if (captured[3]?.contentType !== "application/json") {
    throw new Error(`Expected a plain call to stay JSON, got ${String(captured[3]?.contentType)}`);
  }

  uploadServer.closeAllConnections();
  await new Promise<void>((resolve) => uploadServer.close(() => resolve()));

  // Groups send "/start@BotName"; the mention must not become part of the name.
  const mentionMessage = Message.fromApi({
    message_id: "m-mention",
    date: Date.now(),
    chat: { id: "chat-group", chat_type: "GROUP" },
    text: "/start@MyBot hello",
    from: { id: "u1" },
  });
  const mentionCommand = mentionMessage ? new Update(undefined, mentionMessage).command : undefined;
  if (mentionCommand?.name !== "start" || mentionCommand?.argsRaw !== "hello") {
    throw new Error(
      `Expected "/start@MyBot" to parse as start with args, got ${JSON.stringify([mentionCommand?.name, mentionCommand?.argsRaw])}`,
    );
  }

  // Every boolean endpoint means "the call happened"; the API throws on failure,
  // and a documented { ok: true } answer carries no result to coerce.
  const booleanBot = new Bot("test-token", {
    request: new ScriptedRequest([{ status: 200, body: okOnlyBody }]),
    pollingRequest: new ScriptedRequest([{ status: 200, body: okOnlyBody }]),
    logger: quietLogger,
  });
  const booleanResults = await Promise.all([
    booleanBot.pinMessage("chat-1", "m-1"),
    booleanBot.unpinMessage("chat-1", "m-1"),
    booleanBot.deleteMessage("chat-1", "m-1"),
    booleanBot.banChatMember("chat-1", "u-1"),
    booleanBot.unbanChatMember("chat-1", "u-1"),
    booleanBot.promoteChatAdmin("chat-1", "u-1"),
    booleanBot.demoteChatAdmin("chat-1", "u-1"),
    booleanBot.setChatKeyboard("chat-1", {}),
    booleanBot.deleteChatKeyboard("chat-1"),
  ]);
  const falseResults = booleanResults.filter((value) => value !== true).length;
  if (falseResults > 0) {
    throw new Error(`Expected every boolean endpoint to return true on { ok: true }, ${falseResults} returned false`);
  }

  // Mention handling: Zalo only delivers mentions or replies to a group.
  const mentionCases: Array<[string, string, string | undefined]> = [
    ["@MyBot /start", "/start", "MyBot"],
    ["@MyBot hello there", "hello there", "MyBot"],
    ["  @MyBot   spaced  ", "spaced", "MyBot"],
    // A known name means a mention of somebody else is not ours to strip.
    ["@Other /start", "@Other /start", "MyBot"],
    ["@MyBot /start", "/start", undefined],
    ["/start", "/start", "MyBot"],
    ["hello @bot", "hello @bot", "MyBot"],
  ];
  for (const [input, expected, accountName] of mentionCases) {
    const actual = stripMention(input, accountName);
    if (actual !== expected) {
      throw new Error(`stripMention(${JSON.stringify(input)}, ${String(accountName)}) = ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    }
  }

  // Real group payload: "@Bot icheck /start". The mention is the display name,
  // which contains a space, so it only strips when the name is known.
  const spacedMentionCases: Array<[string, string]> = [
    ["@Bot icheck /start", "/start"],
    ["@Bot icheck hello there", "hello there"],
    ["@Bot icheck", ""],
    ["@bot ICHEck /help me", "/help me"],
    // Whitespace is normalized on both sides: a double space in the text and a
    // padded cached name must still match.
    ["@Bot  icheck /start", "/start"],
    ["@Bot\tIcheck /start", "/start"],
    // Somebody else's mention is not this bot's command.
    ["@alice /start", "@alice /start"],
    ["@Botanist /start", "@Botanist /start"],
  ];
  for (const [input, expected] of spacedMentionCases) {
    const actual = stripMention(input, "bot.PjlUweww", "Bot icheck");
    if (actual !== expected) {
      throw new Error(
        `stripMention(${JSON.stringify(input)}, accountName, displayName) = ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
      );
    }
  }

  // Longest name wins, so "@Bot icheck" is not reduced to "icheck" by "@Bot".
  if (stripMention("@Bot icheck hi", "Bot", "Bot icheck") !== "hi") {
    throw new Error("Expected stripMention to match the longest known name first");
  }

  if (stripMention("@Bot icheck /start") !== "icheck /start") {
    throw new Error("Expected stripMention to fall back to a single @word without any known name");
  }

  const spacedCommand = parseCommand("@Bot icheck /start payload", "bot.PjlUweww", "Bot icheck");
  if (!spacedCommand || spacedCommand.name !== "start" || spacedCommand.argsRaw !== "payload") {
    throw new Error(`Expected a group command to parse, got ${JSON.stringify(spacedCommand)}`);
  }

  if (parseCommand("@Bot icheck", "bot.PjlUweww", "Bot icheck") !== undefined) {
    throw new Error("Expected a mention without a command to parse as undefined");
  }

  // chat_type arrives upper case from both transports.
  const groupChat = Chat.fromApi({ id: "g-1", chat_type: "GROUP" })!;
  const directChat = Chat.fromApi({ id: "d-1", chat_type: "PRIVATE" })!;
  const unknownChat = Chat.fromApi({ id: "u-1" })!;
  if (!groupChat.isGroup || groupChat.isDirect) {
    throw new Error("Expected chat_type GROUP to be a group and not direct");
  }
  if (!directChat.isDirect || directChat.isGroup) {
    throw new Error("Expected chat_type PRIVATE to be direct and not a group");
  }
  if (unknownChat.isGroup || unknownChat.isDirect) {
    throw new Error("Expected a chat with no chat_type to be neither group nor direct");
  }
  if (groupChat.type !== "GROUP") {
    throw new Error("Expected Chat.type to keep the raw upper-case value for compatibility");
  }
  // 0.2.x payloads carried `type: "direct"` instead of `chat_type`.
  if (!Chat.fromApi({ id: "d-2", type: "direct" })!.isDirect) {
    throw new Error("Expected the legacy type: \"direct\" to count as a direct chat");
  }
  // When both fields are present, chat_type wins.
  const bothTypes = Chat.fromApi({ id: "c-3", chat_type: "GROUP", type: "direct" })!;
  if (!bothTypes.isGroup || bothTypes.isDirect || bothTypes.type !== "GROUP") {
    throw new Error("Expected chat_type to win over type when a payload carries both");
  }
  // An empty chat_type must not shadow a usable type.
  if (!Chat.fromApi({ id: "c-4", chat_type: "", type: "GROUP" })!.isGroup) {
    throw new Error("Expected an empty chat_type to fall back to type");
  }

  const mentionMessageOf = (text: string) =>
    new Update(
      undefined,
      Message.fromApi({
        message_id: `m-${text.length}`,
        date: Date.now(),
        chat: { id: "chat-group", chat_type: "GROUP" },
        text,
        from: { id: "u1" },
      }),
    );
  const mentionMyBot = mentionFilter("MyBot");
  if (!mentionMyBot(mentionMessageOf("@MyBot help me"))) {
    throw new Error("Expected mentionFilter to match @MyBot");
  }
  if (!mentionFilter("mybot")(mentionMessageOf("@MyBot help"))) {
    throw new Error("Expected mentionFilter to match case-insensitively");
  }
  if (mentionFilter("MyBot")(mentionMessageOf("@MyBotExtra help"))) {
    throw new Error("Expected mentionFilter not to match a longer name");
  }
  if (mentionFilter("MyBot")(mentionMessageOf("no mention here"))) {
    throw new Error("Expected mentionFilter not to match a message without a mention");
  }
  if (!mentionFilter("MyBot").and(filters.TEXT)(mentionMessageOf("@MyBot hi"))) {
    throw new Error("Expected mentionFilter to compose with other filters");
  }

  // A cached name with padding must match too.
  if (stripMention("@Bot icheck /start", undefined, "  Bot   icheck  ") !== "/start") {
    throw new Error("Expected a padded display name to match the mention");
  }

  // A group photo carries the mention in caption, not text.
  const captionMention = new Update(
    undefined,
    Message.fromApi({
      message_id: "m-caption",
      date: Date.now(),
      chat: { id: "chat-group", chat_type: "GROUP" },
      message_type: "CHAT_PHOTO",
      photo_url: "https://photo.example/1.jpg",
      caption: "@MyBot look at this",
      from: { id: "u1" },
    }),
  );
  if (!mentionFilter("MyBot")(captionMention)) {
    throw new Error("Expected mentionFilter to match a mention inside caption");
  }
  if (filters.TEXT(captionMention)) {
    throw new Error("Expected filters.TEXT to stay false for a photo, so handlers keep distinct events");
  }

  // \w is ASCII-only, so a Unicode letter or a dash after the name used to pass
  // as a mention of this bot.
  if (mentionFilter("Bot")(mentionMessageOf("@Botọ hi"))) {
    throw new Error("Expected a Unicode letter after the name not to count as a word boundary");
  }
  if (mentionFilter("Bot")(mentionMessageOf("@Bot-x hi"))) {
    throw new Error("Expected a dash after the name not to count as a word boundary");
  }
  if (!mentionFilter("Bot")(mentionMessageOf("@Bot hi"))) {
    throw new Error("Expected a plain mention to still match");
  }

  // An empty name is a bug in the caller, not a request to guess.
  let emptyNameThrew = false;
  try {
    mentionFilter("");
  } catch (error) {
    emptyNameThrew = error instanceof Error && error.message.includes("empty name");
  }
  if (!emptyNameThrew) {
    throw new Error("Expected mentionFilter(\"\") to throw instead of silently matching anything");
  }

  // mentionFilter() with no name takes the names from the bot the message was parsed with.
  const mentionBot = new Bot({
    token: "test-token",
    request: new MockRequest({
      getMe: { id: "bot-2", display_name: "Bot icheck", account_name: "bot.PjlUweww" },
    }),
    logger: quietLogger,
  });
  await mentionBot.initialize();

  const groupTextOf = (text: string) =>
    new Update(
      undefined,
      Message.fromApi(
        {
          message_id: `m-${text.length}`,
          date: Date.now(),
          chat: { id: "chat-group", chat_type: "GROUP" },
          text,
          from: { id: "u1" },
        },
        mentionBot,
      ),
    );

  const autoMention = mentionFilter();
  if (!autoMention(groupTextOf("@Bot icheck /start"))) {
    throw new Error("Expected mentionFilter() to match the display name from getMe");
  }
  if (!autoMention(groupTextOf("@bot.PjlUweww /start"))) {
    throw new Error("Expected mentionFilter() to match the account name from getMe");
  }
  if (autoMention(groupTextOf("no mention here"))) {
    throw new Error("Expected mentionFilter() not to match a message without a mention");
  }
  // No getMe() yet means no name to compare, so any mention counts instead of
  // silently dropping the message.
  if (!autoMention(mentionMessageOf("@SomeBody hi"))) {
    throw new Error("Expected mentionFilter() to fall back to any @mention without a bound bot");
  }
}

// Guards against a hung promise, not a performance budget: the suite spends
// ~5.5s on the slow-media timeout test on purpose.
const watchdog = setTimeout(() => {
  console.error("bot-api test did not finish within 60s: a pending promise never resolved");
  process.exit(1);
}, 60_000);

void main()
  .then(() => {
    clearTimeout(watchdog);
    console.log("bot api ok");
  })
  .catch((error) => {
    clearTimeout(watchdog);
    console.error(error);
    process.exitCode = 1;
  });

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Waits for a condition instead of sleeping a fixed time, so a slow machine does
 * not turn a passing test into a flaky one.
 */
async function waitFor(condition: () => boolean, label: string, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) {
      return;
    }
    await sleep(5);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}
