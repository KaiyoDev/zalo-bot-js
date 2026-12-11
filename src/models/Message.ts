import type { Bot } from "../core/Bot";
import type { JsonObject } from "../types";
import { Chat } from "./Chat";
import { User } from "./User";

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

export class Message {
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

  replyText(text: string): Promise<Message> {
    return this.requireBot().sendMessage(this.chat.id, text);
  }

  replyPhoto(photo: string, caption = ""): Promise<Message> {
    return this.requireBot().sendPhoto(this.chat.id, caption, photo);
  }

  replySticker(sticker: string): Promise<Message> {
    return this.requireBot().sendSticker(this.chat.id, sticker);
  }

  replyAction(action: string): Promise<boolean> {
    return this.requireBot().sendChatAction(this.chat.id, action);
  }

  replyVoice(voiceUrl: string): Promise<Message> {
    return this.requireBot().sendVoice(this.chat.id, voiceUrl);
  }

  replyFile(fileName: string, fileUrl: string, caption = ""): Promise<Message> {
    return this.requireBot().sendFile(this.chat.id, fileName, caption, fileUrl);
  }

  private requireBot(): Bot {
    if (!this.bot) {
      throw new Error("Message is not bound to a bot instance.");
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
