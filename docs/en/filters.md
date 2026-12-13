# filters

This page describes `filters` in `zalo-bot-js`, the built-in filter set used with `MessageHandler` or any flow that needs to inspect an `Update`.

The SDK filters are composable functions that can be combined with `and`, `or`, and `not`.

## Built-in filters

- `filters.TEXT`
- `filters.COMMAND`
- `filters.PHOTO`
- `filters.STICKER`
- `filters.VOICE`
- `filters.FILE`
- `filters.LINK`
- `filters.ALL`

## Filtering by mention

`mentionFilter(accountName)` matches when the message mentions the bot. In a group Zalo only sends an event when the bot is mentioned or replied to, so this is how you gate the messages you actually receive.

```ts
import { mentionFilter, stripMention } from "zalo-bot-js";

app.addMessage(mentionFilter("MyBot"), async (update) => {
  const body = stripMention(update.message?.text ?? "", "MyBot");
  await update.message?.replyText(`Received: ${body}`);
});
```

The name is matched case-insensitively, and `@MyBotExtra` does not count as a mention of `MyBot`.

## Basic example

```ts
app.addHandler(new MessageHandler(filters.TEXT, async (update) => {
  await update.message?.replyText("This is a text message.");
}));
```

## Combining filters

```ts
const textButNotCommand = filters.TEXT.and(filters.COMMAND.not());
```

```ts
const media = filters.PHOTO.or(filters.STICKER);
```

## Next

- See [MessageHandler](./message-handler.md) to use filters in handlers.
- See [Application](./application.md) to understand where filters fit in the runtime flow.

Last updated: April 5, 2026
