# Sending a file (sendFile)

This page describes `sendFile()` in `zalo-bot-js`, used to send a document (PDF, DOCX, ZIP…) to a user or a group.

## Function signature

```ts
sendFile(
  chatId: string,
  file: string | FileInput,
  fileName?: string,
  caption?: string,
  options?: SendMessageOptions,
): Promise<Message>
```

## Parameters

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `chatId` | `string` | Yes | Recipient or group id |
| `file` | `string \| FileInput` | Yes | A public URL, or a file on the bot host |
| `fileName` | `string` | No | Displayed file name (up to 255 characters) |
| `caption` | `string` | No | Caption (up to 2000 characters) |
| `options.reply_to_message_id` | `string` | No | Message id to reply to |
| `options.requestOptions` | `RequestOptions` | No | Advanced request options |

`FileInput` is `{ data: Uint8Array; filename: string; contentType?: string }`. With a `FileInput` the SDK posts `multipart/form-data` with a `file` part; with a URL it posts `file_url` in a JSON body.

## API limits

- Up to **20 MB** through `file_url`, **50 MB** when uploaded
- Only certain formats are accepted; anything else returns `error_code` 432
- A bad `file_url` returns `431`, an oversized file returns `433`

## Example

```ts
import { readFileSync } from "node:fs";
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

// By URL
await bot.sendFile("chat-id", "https://example.com/report.pdf", "report.pdf", "December report");

// From the bot host
await bot.sendFile(
  "chat-id",
  { data: readFileSync("./report.pdf"), filename: "report.pdf", contentType: "application/pdf" },
  "report.pdf",
  "December report",
);
```

## Next

- See [sendMessage](./send-message.md) for text messages.
- See [sendPhoto](./send-photo.md) for photos.
