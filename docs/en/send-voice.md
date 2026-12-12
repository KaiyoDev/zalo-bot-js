# sendVoice

This page describes the `sendVoice()` function in `zalo-bot-js`, used to send a voice message (`.aac` audio file) to a user in a 1-on-1 chat or a group.

> ⚠️ **Limits:** `.aac` audio only, up to **16 MB**, and a voice message never carries a caption. An invalid `voice_url` or file is rejected with `error_code` 428.

## Function signature

```ts
sendVoice(
  chatId: string,
  voice: string | FileInput,
  options?: SendVoiceOptions,
): Promise<Message>
```

`voice` accepts a URL or a `FileInput`. With a `FileInput` the SDK posts `multipart/form-data` under `voice`; with a URL it posts `voice_url` in a JSON body.

## When to use it

- send an audio/voice message to a user
- reply with an audio file from your server
- deliver voice content in a 1-on-1 chat or a group

## Parameters

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `chatId` | `string` | Yes | ID of the recipient or the group |
| `voice` | `string | FileInput` | Yes | An HTTPS URL (:file:`.aac`) or a file on the bot host |
| `options.reply_to_message_id` | `string` | No | Message ID to reply to |
| `options.requestOptions` | `RequestOptions` | No | Advanced request options |

## Format requirements

- File format: **.aac** audio only
- Maximum size: **16 MB**
- No caption or text attached to voice messages
- URL must be publicly accessible

## Return value

Returns `Promise<Message>`.

## Example

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

await bot.sendVoice("user-chat-id", "https://example.com/audio.aac");
```

## Example with reply

```ts
bot.on("text", async (message) => {
  await bot.sendVoice(
    message.chat.id,
    "https://example.com/response.aac",
    {
      reply_to_message_id: message.messageId,
    },
  );
});
```

## Practical notes

- `sendVoice()` works in 1-on-1 chats and in groups
- send exactly one of `voice` or `voice_url`; sending both, or neither, is rejected
- the audio file must be in `.aac` format
- the `voice_url` must be a valid, publicly accessible HTTPS URL

## Next

- See [sendMessage](./send-message.md) for text messages.
- See [sendPhoto](./send-photo.md) for image messages.
- See [sendSticker](./send-sticker.md) for sticker messages.

Last updated: September 7, 2026
