# on

This page describes the `on()` function in `zalo-bot-js`, used to register listeners for SDK-normalized event types.

This is one of the main ways to write a bot with the event-listener API.

## Function signature

```ts
on(event: BotEvent, callback: BotEventCallback): this
```

## Supported events

- `message`
- `text`
- `photo`
- `sticker`
- `voice`
- `file`
- `link`
- `command`

## Callback shape

The callback receives:

- `message: Message`
- `metadata: { update: Update }`

## Example

```ts
bot.on("message", async (message, metadata) => {
  console.log("[message]", {
    updateId: metadata.update.updateId,
    chatId: message.chat.id,
    messageId: message.messageId,
    fromUserId: message.fromUser?.id,
    messageType: message.messageType,
    eventTypes: metadata.update.eventTypes,
    text: message.text ?? null,
    sticker: message.sticker ?? null,
    photoUrl: message.photoUrl ?? null,
  });
});
```

## Practical notes

- `on("message")` is the broadest listener
- `on("text")` runs only when the message has text
- if you need regex matching, use [onText](./on-text.md)

## Groups deliver only two kinds of event

Per the Zalo Bot API documentation, once a bot is added to a group it **only receives an event** when:

| Kind | When |
| --- | --- |
| Reply (quote) | someone replies directly to a message the bot sent |
| Mention | someone types `@` and picks the bot name in a message |

Ordinary group messages — including a bare `"/start"` or a name call such as `"bot please"` — are **never sent to your server**. There is no workaround on the SDK side, because the event does not exist.

Inside a group, these forms still arrive correctly:

```ts
"/start"           // does not arrive in a group
"/start@MyBot"     // arrives, command = start
"@MyBot /start"    // arrives, command = start
"@MyBot some text" // arrives, text event (not a command)
```

Use `mentionFilter()` to only act when the bot is mentioned:

```ts
import { mentionFilter, stripMention } from "zalo-bot-js";

app.addMessage(mentionFilter(), async (update) => {
  const text = update.message?.text ?? "";
  await update.message?.replyText(`You mentioned the bot: ${stripMention(text, "MyBot")}`);
});
```

`stripMention(text, ...names)` removes the leading `@Name` so you get exactly what the user typed. Pass the bot account name and/or the display name; both match case-insensitively, a display name may contain a space, and a mention of somebody else is left alone once a name is known.

A 1-on-1 chat receives **every** message, so keyword triggers work there with `onText(/^bot\b/i)`.

## Next

- See [onText](./on-text.md) for regex-based matching.
- See [processUpdate](./process-update.md) to understand how SDK events are emitted.

Last updated: April 5, 2026
