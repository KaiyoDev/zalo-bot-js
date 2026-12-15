# sendPhoto

This page describes the `sendPhoto()` function in `zalo-bot-js`, used to send a single photo with an optional caption to a user or chat.

## Function signature

```ts
sendPhoto(
  chatId: string,
  caption: string,
  photo: string | FileInput,
  options?: { reply_to_message_id?: string },
): Promise<Message>
```

`photo` accepts a URL or a `FileInput` (`{ data: Uint8Array; filename: string; contentType?: string }`). With a `FileInput` the SDK posts `multipart/form-data` under `photo`; with a URL it posts `photo` in a JSON body.

## When to use it

- send an illustration or reference image
- send product images or visual responses
- return image content from a bot flow

## Example

```ts
await bot.sendPhoto(
  process.env.ZALO_CHAT_ID!,
  "Sample image",
  "https://example.com/image.jpg",
);
```

## Relationship with `replyPhoto()`

If you already have a `Message`, you can use `message.replyPhoto()` for a shorter reply flow.

## Practical notes

- one call carries one photo; this is an endpoint rule, not an SDK choice
- if a photo in a `sendPhotos()` batch fails, the call throws `PhotoBatchError`, whose `sent` array holds the photos that already went out, so a retry does not duplicate them
- `sendPhotos(chatId, urls[], caption?, { showIndex })` loops over `sendPhoto` and returns the messages it sent. Each photo becomes its own message with an `[n/total]` label, which `showIndex: false` turns off
- an album in a single message is not possible: against the live endpoint, `photo` as an array answers `400` "Parameters are in an invalid format", and a plural `photos` field answers `400` "Either photo (a URL) or a photo file part is required"
- a URL Zalo has not fetched before makes the call take about 10 seconds, because Zalo downloads it server side. The transport default is 15 seconds; raise `readTimeout` for large files

## Next

- See [sendMessage](./send-message.md) to send text.
- See [replyPhoto](./reply-photo.md) for the message helper version.

Last updated: April 5, 2026
