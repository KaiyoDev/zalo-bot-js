# onUpdate

This page describes the `onUpdate()` function in `zalo-bot-js`, used to register a callback that receives every parsed `Update` before the SDK dispatches it to the other listeners.

It is the only listener that can see an update carrying no message, such as `message.unsupported.received`, because `on()`, `onText()` and `command()` all need `update.message` to run.

## Function signature

```ts
onUpdate(callback: UpdateListener): this
```

`UpdateListener` is `(update: Update) => Promise<void> | void`.

## When to use it

- you need every incoming update, including the ones no other listener fires for
- you must see `message.unsupported.received`, which arrives without a message
- you want one place to log or count traffic before handlers run
- you need the `event_name` or the untouched payload, which `on()` does not hand over

Use [on](./on.md) or [onText](./on-text.md) instead when you only care about messages with content.

## Parameters

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `callback` | `UpdateListener` | Yes | Receives the parsed `Update`; awaited before the next listener and before dispatch continues |

The callback receives one argument:

| Field | Type | Description |
| --- | --- | --- |
| `update.updateId` | `number \| undefined` | `update_id` from the payload, when the payload has one |
| `update.message` | `Message \| undefined` | The parsed message; `undefined` for an event that carries none |
| `update.eventName` | `string \| undefined` | `event_name` as Zalo sent it, for example `message.text.received` |
| `update.raw` | `JsonObject \| undefined` | The payload as it arrived |
| `update.eventTypes` | `string[]` | Types derived from the message: `message`, `text`, `command`, `photo`, `sticker`, `voice`, `file`, `link` |
| `update.hasEventType(name)` | `boolean` | True when `eventTypes` contains the name |
| `update.command` | `ParsedCommand \| undefined` | The text parsed as a command, if it is one |
| `update.effectiveUser` | `User \| undefined` | Sender of the message, when there is one |

## Return value

`this`, so calls chain:

```ts
bot
  .onUpdate((update) => console.log(update.eventName))
  .on("text", (message) => console.log(message.text));
```

## Example

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

bot.onUpdate(async (update) => {
  console.log("[update]", {
    updateId: update.updateId,
    eventName: update.eventName,
    eventTypes: update.eventTypes,
    chatId: update.message?.chat.id ?? null,
  });

  if (update.eventName === "message.unsupported.received") {
    // This event carries no message, so no other listener will fire for it.
    console.warn("Unsupported message, nothing to route:", update.raw);
  }
});

bot.on("text", async (message) => {
  await bot.sendMessage(message.chat.id, `Received: ${message.text}`);
});

void bot.startPolling();
```

The same callback works for webhook traffic, because `processUpdate()` runs the same dispatch:

```ts
await bot.processUpdate(payload);
```

## Practical notes

- update listeners run first, then the event listeners for each derived `eventType`, then `onText()` listeners, then `command()` listeners
- listeners are awaited in registration order, so a slow one delays the rest
- a payload that cannot be read as an update is reported to `onError` as `payload_parse`; when it was a non-empty value it also reaches this listener as an `Update` with no `message` and no `eventName`
- an event with an `event_name` but no message is a real event, not a parse failure, and it is not reported as one
- a throwing listener is reported to `onError` with `kind: "listener_user_code"` and `source: "event_dispatch"`; the update is still dispatched to the other listeners
- `update.eventTypes` is empty when there is no message, so read `update.eventName` for these events
- there is no `onceUpdate()`; remove a listener with `offUpdate(callback)`, passing the same function reference
- `startPolling({ onUpdate })` is a different hook: it runs only in the polling loop, before `processUpdate()`, and never sees webhook updates. `bot.onUpdate()` runs for both.

## Next

- See [on](./on.md) and [onText](./on-text.md) for message listeners.
- See [processUpdate](./process-update.md) to understand how an update reaches the listeners.
- See [Webhook events](./webhook-events.md) for the full `event_name` list.

Last updated: December 13, 2026
