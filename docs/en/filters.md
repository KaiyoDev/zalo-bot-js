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

`mentionFilter(botName)` matches when the message mentions the bot. In a group Zalo only sends an event when the bot is mentioned or replied to, so this is how you gate the messages you actually receive.

```ts
import { mentionFilter, stripMention } from "zalo-bot-js";

app.addMessage(mentionFilter("MyBot"), async (update) => {
  const body = stripMention(update.message?.text ?? "", "MyBot");
  await update.message?.replyText(`Received: ${body}`);
});
```

The name is matched case-insensitively, and `@MyBotExtra` does not count as a mention of `MyBot`.

Two things that trip people up, both visible in real payloads:

- Pass the **display name** the group shows, such as `Bot icheck`. That is what Zalo puts in the text, not `account_name` (`bot.PjlUweww`). A display name may contain a space.
- A photo or file carries the mention in `caption`, not `text`. `mentionFilter` checks both, so a mentioned photo still passes.

`CommandHandler` and `update.command` strip the mention for you: `@Bot icheck /start payload` parses as the command `start` with argument `payload`, because the bot's account name and display name are matched automatically.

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
