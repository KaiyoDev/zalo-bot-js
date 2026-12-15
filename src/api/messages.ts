import type { Bot } from "../core/Bot";
import type {
  DeleteMessageOptions,
  EditMessageTextOptions,
  PinMessageOptions,
  SendMessageOptions,
  SendPhotoOptions,
  SendPhotosOptions,
  SendStickerOptions,
  SendVoiceOptions,
  UnpinMessageOptions,
} from "../core/options";
import { BadRequest, PhotoBatchError } from "../errors";
import { t } from "../i18n/runtime";
import { Chat } from "../models/Chat";
import { Message } from "../models/Message";
import type { RequestPayload } from "../request/BaseRequest";
import { isFileInput, type FileInput, type JsonObject, type RequestOptions } from "../types";
import type { ApiClient } from "./client";

/**
 * The `sendPhoto` call `sendPhotos` drives. `Bot` passes its own public
 * `sendPhoto` here, so an override of that method still wins inside the album
 * helper.
 */
export type SendPhotoDelegate = (
  chatId: string,
  caption: string,
  photo: string | FileInput,
  options?: SendPhotoOptions,
) => Promise<Message>;

export async function sendMessage(
  client: ApiClient,
  chatId: string,
  text: string,
  options?: SendMessageOptions,
): Promise<Message> {
  return client.send("sendMessage", {
    chat_id: chatId,
    text,
    reply_to_message_id: options?.reply_to_message_id || undefined,
    parse_mode: options?.parse_mode,
    // The API ignores text_styles when parse_mode is set, so never send both.
    text_styles: options?.parse_mode ? undefined : options?.text_styles,
  }, options?.requestOptions);
}

export async function sendFile(
  client: ApiClient,
  chatId: string,
  file: string | FileInput,
  fileName = "",
  caption = "",
  options?: SendMessageOptions,
): Promise<Message> {
  // A URL goes in file_url; a local file goes in file as a multipart part.
  const media = isFileInput(file) ? { file } : { file_url: file };

  return client.send("sendFile", {
    chat_id: chatId,
    ...media,
    file_name: fileName || undefined,
    caption: caption || undefined,
    reply_to_message_id: options?.reply_to_message_id || undefined,
  }, options?.requestOptions);
}

export async function sendPhoto(
  client: ApiClient,
  chatId: string,
  caption: string,
  photo: string | FileInput,
  options?: SendPhotoOptions,
): Promise<Message> {
  return client.send("sendPhoto", {
    chat_id: chatId,
    caption: caption || undefined,
    photo,
    reply_to_message_id: options?.reply_to_message_id || undefined,
  }, options?.requestOptions);
}

export async function sendSticker(
  client: ApiClient,
  chatId: string,
  sticker: string,
  options?: SendStickerOptions,
): Promise<Message> {
  return client.send("sendSticker", {
    chat_id: chatId,
    sticker,
    reply_to_message_id: options?.reply_to_message_id,
  }, options?.requestOptions);
}

export async function sendVoice(
  client: ApiClient,
  chatId: string,
  voice: string | FileInput,
  options?: SendVoiceOptions,
): Promise<Message> {
  // A URL goes in voice_url; a local file goes in voice as a multipart part.
  const media = isFileInput(voice) ? { voice } : { voice_url: voice };

  return client.send("sendVoice", {
    chat_id: chatId,
    ...media,
    reply_to_message_id: options?.reply_to_message_id || undefined,
  }, options?.requestOptions);
}

/**
 * Sends photos one message at a time, because that is all the API allows: a
 * `photo` array and a plural `photos` field both answer `400` against the live
 * endpoint, so a single call carrying several images is not possible. The
 * `[n/total]` label keeps the burst readable and can be turned off with
 * `showIndex: false`.
 *
 * A failure stops the batch and throws `PhotoBatchError`, whose `sent` list says
 * which photos already went out, so a retry does not duplicate them.
 */
export async function sendPhotos(
  sendPhoto: SendPhotoDelegate,
  chatId: string,
  photos: string[],
  caption = "",
  options: SendPhotosOptions = {},
): Promise<Message[]> {
  const sanitizedPhotos = photos.map((photo, index) => {
    if (typeof photo !== "string") {
      throw new BadRequest(
        `sendPhotos() expects photo URLs as strings; item ${index + 1} is ${photo === null ? "null" : typeof photo}`,
      );
    }
    return photo.trim();
  }).filter(Boolean);

  if (sanitizedPhotos.length === 0) {
    return [];
  }

  const separator = options.separator ?? " ";
  const showIndex = options.showIndex ?? true;
  const cleanCaption = caption.trim();
  const replies: Message[] = [];

  for (let index = 0; index < sanitizedPhotos.length; index += 1) {
    const photo = sanitizedPhotos[index];
    const label = showIndex ? `[${index + 1}/${sanitizedPhotos.length}]` : "";
    const indexedCaption = !label ? cleanCaption : cleanCaption ? `${label}${separator}${cleanCaption}` : label;

    try {
      const message = await sendPhoto(chatId, indexedCaption, photo, {
        reply_to_message_id: options.reply_to_message_id,
        requestOptions: options.requestOptions,
      });
      replies.push(message);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new PhotoBatchError(
        `sendPhotos() stopped at photo ${index + 1}/${sanitizedPhotos.length}: ${reason}. ${replies.length} photo(s) had already been sent.`,
        replies,
        error,
      );
    }
  }

  return replies;
}

export async function sendChatAction(
  client: ApiClient,
  chatId: string,
  action: string,
  options?: RequestOptions,
): Promise<boolean> {
  // The API answers { "ok": true } with no result, so reaching this point is
  // the success signal; Boolean(result) would be false.
  await client.post(
    "sendChatAction",
    {
      chat_id: chatId,
      action,
    },
    options,
  );

  return true;
}

export async function editMessageText(
  client: ApiClient,
  chatId: string,
  messageId: string,
  text: string,
  options?: EditMessageTextOptions,
): Promise<Message> {
  return client.send("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
  }, options?.requestOptions);
}

export async function deleteMessage(
  client: ApiClient,
  chatId: string,
  messageId: string,
  options?: DeleteMessageOptions,
): Promise<boolean> {
  await client.post(
    "deleteMessage",
    {
      chat_id: chatId,
      message_id: messageId,
    },
    options?.requestOptions,
  );
  return true;
}

export async function pinMessage(
  client: ApiClient,
  chatId: string,
  messageId: string,
  options?: PinMessageOptions,
): Promise<boolean> {
  await client.post(
    "pinMessage",
    {
      chat_id: chatId,
      message_id: messageId,
    },
    options?.requestOptions,
  );
  return true;
}

export async function unpinMessage(
  client: ApiClient,
  chatId: string,
  messageId: string,
  options?: UnpinMessageOptions,
): Promise<boolean> {
  await client.post(
    "unpinMessage",
    {
      chat_id: chatId,
      message_id: messageId,
    },
    options?.requestOptions,
  );
  return true;
}

/**
 * Builds the `Message` a send returns when the API answered without one, out of
 * the payload we sent. `bot` is only attached to the message, so it stays the
 * non-enumerable owner of the reply.
 */
export function buildMessageFallback(
  bot: Bot,
  data: RequestPayload,
  result?: JsonObject,
): Message {
  const chatId = typeof data.chat_id === "string" ? data.chat_id : undefined;
  if (!chatId) {
    throw new Error(t("error.invalidMessageWithoutChatContext"));
  }

  const messageIdValue = result?.message_id;
  const timestampValue = result?.date;

  return new Message({
    bot,
    messageId:
      typeof messageIdValue === "string"
        ? messageIdValue
        : typeof messageIdValue === "number"
          ? String(messageIdValue)
          : `local-${Date.now()}`,
    date:
      typeof timestampValue === "number"
        ? new Date(timestampValue)
        : new Date(),
    chat: new Chat(chatId, typeof data.chat_type === "string" ? data.chat_type : "direct"),
    messageType: typeof result?.message_type === "string" ? result.message_type : "CHAT_MESSAGE",
    text: typeof data.text === "string" ? data.text : undefined,
    caption: typeof data.caption === "string" ? data.caption : undefined,
    sticker: typeof data.sticker === "string" ? data.sticker : undefined,
    stickerUrl: typeof result?.sticker_url === "string" ? result.sticker_url : undefined,
    photoUrl: typeof data.photo === "string" ? data.photo : undefined,
    voiceUrl: typeof data.voice_url === "string" ? data.voice_url : undefined,
    fileUrl: typeof data.file_url === "string" ? data.file_url : undefined,
    fileName: typeof data.file_name === "string" ? data.file_name : undefined,
    fileSize: typeof data.file_size === "number" ? data.file_size : undefined,
    raw: result,
  });
}
