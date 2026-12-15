# CommandHandler

This page describes `CommandHandler` in `zalo-bot-js`, a handler used to capture commands with syntax like `/start`.

`CommandHandler` is of the handler-based style and is often used with `Application`.

## How it works

This handler:

1. reads `update.message?.text`
2. splits off the first word at the first space
3. compares it with `/${command}`
4. calls the callback with a `CallbackContext` when it matches

## For example

```ts
import { ApplicationBuilder, CommandHandler } from "zalo-bot-js";

const app = new ApplicationBuilder()
  .token(process.env.ZALO_BOT_TOKEN!)
  .build();

app.addHandler(new CommandHandler("start", async (update, ctx) => {
  await update.message?.replyText(`Xin chào ${ctx.args[0] ?? "bạn"}!`);
}));

void app.runPolling();
```

## `CallbackContext`

Inside the callback, `ctx.args` holds the arguments that follow the command.

For example, given the text:

```text
/start abc
```

then `ctx.args` would be:

```ts
["abc"]
```

## When should you use it?

- you want to handle a command explicitly with the `/name` syntax
- you are using `Application` instead of `bot.onText()`

## Next

- See [MessageHandler](./message-handler.md) to process messages by filter.
- See [CallbackContext](./callback-context.md) to understand received callback data.

Last updated: April 5, 2026
