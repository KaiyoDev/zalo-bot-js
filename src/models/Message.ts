import type { Bot } from "../core/Bot";
import type { JsonObject } from "../types";
import { Chat } from "./Chat";
import { User } from "./User";

/** Everything a `Message` is built from. */
export interface MessageInit {
  bot?: Bot;
  messageId: string;
  date: Date;
  chat: Chat;
  messageType?: string;
  text?: string;
  sticker?: string;
  stickerUrl?: string;
  photoUrl?: string;
  voiceUrl?: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  linkUrl?: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  caption?: string;
  fromUser?: User;
  admin?: boolean;
  raw?: JsonObject;
}

/**
 * A received or sent message. The kind-specific fields are filled only when the
 * payload carries them, so `text`, `photoUrl` and friends are undefined on the
 * kinds that do not have them.
 */
export class Message {
  /**
   * The bot that owns this message, when there is one. Non-enumerable, so
   * serializing a message never carries the token.
   */
  readonly bot?: Bot;
  readonly messageId: string;
  readonly date: Date;
  readonly chat: Chat;
  readonly messageType: string;
  readonly text?: string;
  readonly sticker?: string;
  readonly stickerUrl?: string;
  readonly photoUrl?: string;
  readonly voiceUrl?: string;
  readonly fileUrl?: string;
  readonly fileName?: string;
  readonly fileSize?: number;
  readonly linkUrl?: string;
  readonly title?: string;
  readonly description?: string;
  readonly thumbnailUrl?: string;
  readonly caption?: string;
  readonly fromUser?: User;
  readonly admin: boolean;
  readonly raw?: JsonObject;

  constructor(init: MessageInit) {
    // Non-enumerable: the bot instance holds the token and the base URL, so a
    // serialized Message must not carry it into logs or queue payloads.
    Object.defineProperty(this, "bot", {
      value: init.bot,
      enumerable: false,
      writable: false,
      configurable: true,
    });
    this.messageId = init.messageId;
    this.date = init.date;
    this.chat = init.chat;
    this.messageType = init.messageType ?? "CHAT_MESSAGE";
    this.text = init.text;
    this.sticker = init.sticker;
    this.stickerUrl = init.stickerUrl;
    this.photoUrl = init.photoUrl;
    this.voiceUrl = init.voiceUrl;
    this.fileUrl = init.fileUrl;
    this.fileName = init.fileName;
    this.fileSize = init.fileSize;
    this.linkUrl = init.linkUrl;
    this.title = init.title;
    this.description = init.description;
    this.thumbnailUrl = init.thumbnailUrl;
    this.caption = init.caption;
    this.fromUser = init.fromUser;
    this.admin = init.admin ?? false;
    this.raw = init.raw;
  }

  /**
   * Builds a message from a payload, or `undefined` when it has no
   * `message_id` or no chat. `date` arrives in **milliseconds** and falls back to
   * the current time when the payload has no usable one.
   */
  static fromApi(data?: JsonObject, bot?: Bot): Message | undefined {
    if (!data) {
      return undefined;
    }

    const messageId =
      typeof data.message_id === "string"
        ? data.message_id
        : typeof data.message_id === "number"
          ? String(data.message_id)
          : undefined;
    if (!messageId) {
      return undefined;
    }

    const chat = Chat.fromApi(asJsonObject(data.chat));
    if (!chat) {
      return undefined;
    }

    const timestamp = typeof data.date === "number" ? data.date : Date.now();
    const fromUser = User.fromApi(asJsonObject(data.from) ?? senderFromScalarId(data.from_id));

    return new Message({
      bot,
      messageId,
      date: new Date(timestamp),
      chat,
      messageType: typeof data.message_type === "string" ? data.message_type : undefined,
      text: typeof data.text === "string" ? data.text : undefined,
      sticker: typeof data.sticker === "string" ? data.sticker : undefined,
      stickerUrl: typeof data.sticker_url === "string" ? data.sticker_url : undefined,
      photoUrl: typeof data.photo_url === "string" ? data.photo_url : undefined,
      voiceUrl: typeof data.voice_url === "string" ? data.voice_url : undefined,
      fileUrl: typeof data.file_url === "string" ? data.file_url : undefined,
      fileName: typeof data.file_name === "string" ? data.file_name : undefined,
      fileSize: typeof data.file_size === "number" ? data.file_size : undefined,
      linkUrl: typeof data.link_url === "string" ? data.link_url : undefined,
      title: typeof data.title === "string" ? data.title : undefined,
      description: typeof data.description === "string" ? data.description : undefined,
      thumbnailUrl: typeof data.thumbnail_url === "string" ? data.thumbnail_url : undefined,
      caption: typeof data.caption === "string" ? data.caption : undefined,
      fromUser,
      admin: bot?.isAdmin(fromUser?.id),
      raw: data,
    });
  }

  /** Replies in the same chat. Throws when the message has no bot. */
  replyText(text: string): Promise<Message> {
    return this.requireBot().sendMessage(this.chat.id, text);
  }

  /** Replies with a photo URL; the caption defaults to none. Throws when the message has no bot. */
  replyPhoto(photo: string, caption = ""): Promise<Message> {
    return this.requireBot().sendPhoto(this.chat.id, caption, photo);
  }

  /** Replies with a sticker. Throws when the message has no bot. */
  replySticker(sticker: string): Promise<Message> {
    return this.requireBot().sendSticker(this.chat.id, sticker);
  }

  /** Shows a chat action such as `typing`. Throws when the message has no bot. */
  replyAction(action: string): Promise<boolean> {
    return this.requireBot().sendChatAction(this.chat.id, action);
  }

  /** Replies with a voice URL. Throws when the message has no bot. */
  replyVoice(voiceUrl: string): Promise<Message> {
    return this.requireBot().sendVoice(this.chat.id, voiceUrl);
  }

  /**
   * Replies with a file URL; the name and caption default to empty. Throws when
   * the message has no bot.
   */
  replyFile(fileUrl: string, fileName = "", caption = ""): Promise<Message> {
    return this.requireBot().sendFile(this.chat.id, fileUrl, fileName, caption);
  }

  private requireBot(): Bot {
    if (!this.bot) {
      throw new Error(
        "Message is not bound to a bot instance. `bot` is non-enumerable so a copy made with spread or Object.assign drops it; keep the original message, or call the method on the bot instead.",
      );
    }

    return this.bot;
  }
}

function asJsonObject(value: unknown): JsonObject | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as JsonObject;
}

function senderFromScalarId(value: unknown): JsonObject | undefined {
  if (typeof value === "string" && value) {
    return { id: value };
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return { id: String(value) };
  }

  return undefined;
}
