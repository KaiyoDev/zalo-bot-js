# Zalo Webhook Events

This page documents the webhook event structure that Zalo sends to your bot's webhook URL.

## Overview

When a user interacts with your bot, Zalo sends an HTTP POST request to your webhook URL with a JSON payload.

## Request Details

| Property | Value |
|---|---|
| URL | Your configured webhook URL |
| Method | POST |
| Content-Type | application/json |
| Headers | `X-Bot-Api-Secret-Token: <your-secret-token>` |

> ⚠️ Always verify the `X-Bot-Api-Secret-Token` header before processing the request to ensure it's from Zalo.

## Payload Structure

The body is the event object itself:

```json
{
  "event_name": "message.text.received",
  "message": {
    "from": { ... },
    "chat": { ... },
    "text": "...",
    "message_id": "...",
    "date": 1750316131602
  }
}
```

`getUpdates()` returns the same structure inside its `result` field; the SDK accepts both shapes.

## Event Types

| `event_name` | Description |
|---|---|
| `message.text.received` | Text message received |
| `message.image.received` | Image message received |
| `message.sticker.received` | Sticker message received |
| `message.voice.received` | Voice message received |
| `message.file.received` | File message received |
| `message.link.received` | Link message received |
| `message.unsupported.received` | Unsupported message type (special user groups) |

## Message Fields

### `from` (object)

Information about the sender:

| Field | Type | Description |
|---|---|---|
| `id` | string | User ID |
| `display_name` | string | User's display name |
| `is_bot` | boolean | Whether the sender is a bot |

### `chat` (object)

Information about the conversation:

| Field | Type | Description |
|---|---|---|
| `id` | string | Chat ID |
| `chat_type` | string | `PRIVATE` or `GROUP` |

`chat_type` arrives in upper case from polling and from webhooks alike, and `Chat.type` keeps it as sent. Compare through `message.chat.isGroup` instead of testing the string yourself.

### Message content fields

| Field | Type | Description |
|---|---|---|
| `text` | string | Text content (for text messages) |
| `photo_url` | string | Image URL (for image messages) |
| `caption` | string | Caption text (for image messages) |
| `sticker` | string | Sticker ID |
| `voice_url` | string | Audio file URL (for voice messages, `.aac` format) |
| `message_id` | string | Unique message ID |
| `date` | number | Timestamp in milliseconds |

## Message Type Examples

### Text message

```json
{
  "event_name": "message.text.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "text": "Xin chào",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

### Image message

```json
{
  "event_name": "message.image.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "photo_url": "https://example.com/image.jpg",
    "caption": "Photo caption",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

### Voice message

```json
{
  "event_name": "message.voice.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "voice_url": "https://example.com/audio.aac",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

## Special Notes

- **Unsupported messages**: For certain user groups (children, disabled, illiterate), the system sends `message.unsupported.received` instead of the actual message content to comply with legal regulations.
- **Voice messages**: Only `.aac` format is supported, up to 16 MB, and a voice message carries no caption.
- **Rate limiting**: The `testWebhook()` API is rate-limited per bot per day.

## Building the endpoint with the helper

`createWebhookHandler()` does the work this page tells you to do by hand: it checks the `X-Bot-Api-Secret-Token` header, reads the body, parses the JSON, calls `processUpdate` and answers with the right status code.

```ts
import { createServer } from "node:http";
import { Bot, createWebhookHandler } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });
bot.on("message", async (message) => {
  await message.replyText(message.text ?? message.messageId);
});

createServer(
  createWebhookHandler(bot, {
    secretToken: process.env.ZALO_BOT_SECRET!,
    onError: (error) => console.error("webhook", error),
  }),
).listen(3000);
```

Default behaviour:

| Situation | Status |
| --- | --- |
| Valid `POST /webhook` | `200` |
| Wrong or missing secret | `403` |
| Wrong path, or not `POST` | `404` |
| Body is not a JSON object | `400` |
| Body above `maxBodyBytes` (default 1 MiB) | `413` |
| `processUpdate` throws | `500` |

`verifyWebhookSecret()` and `readWebhookBody()` are exported separately for other frameworks. The handler takes `req`/`res` structurally, so both `node:http` and Express fit.

> Without `secretToken` the header check is skipped. Only do that behind another authentication layer.

## Debugging

If you're not receiving events:

1. Call `bot.testWebhook()` to diagnose connectivity issues
2. Check that your webhook URL is publicly accessible (not localhost or internal IP)
3. Verify the `X-Bot-Api-Secret-Token` header matches your configured secret
4. Ensure your server responds with `200 OK` quickly

## Next

- See [setWebhook](./set-webhook.md) to configure your webhook URL.
- See [processUpdate](./process-update.md) to handle incoming webhook payloads.
- See [testWebhook](./test-webhook.md) to diagnose webhook issues.

Last updated: September 11, 2026
