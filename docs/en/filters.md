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

app.addMessage(mentionFilter(), async (update) => {
  const body = stripMention(update.message?.text ?? "", "Bot icheck");
  await update.message?.replyText(`Received: ${body}`);
});
```

Called with no argument, the filter takes the bot's display name and account name from `getMe()`, so there is no name to keep in sync. Pass a name (`mentionFilter("Bot icheck")`) only when your `Message` is not bound to a bot.

The name is matched case-insensitively, and `@MyBotExtra` does not count as a mention of `MyBot`. Once a name is known, a mention of somebody else is not treated as this bot's: `@alice /start` is not a command. An empty name throws, because it would otherwise match anything.

Two things that trip people up, both visible in real payloads:

- The mention is the **display name** the group shows, such as `Bot icheck`, not `account_name` (`bot.PjlUweww`). A display name may contain a space. Both names are matched.
- A photo or file carries the mention in `caption`, not `text`. `mentionFilter` checks both, so a mentioned photo still passes.

Without a name, `stripMention()` only removes the first `@word`, so a display name that contains a space has to be passed explicitly.

`CommandHandler` and `update.command` strip the mention for you, and `createWebhookHandler()` runs `getMe()` on the first call, so the names are known even without polling: `@Bot icheck /start payload` parses as the command `start` with argument `payload`, because the bot's account name and display name are matched automatically.

A group message with no mention never reaches the bot at all, so no filter can rescue it: that rule is enforced by Zalo, not by this SDK.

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
