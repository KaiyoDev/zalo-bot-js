# Application

This page describes `Application` in `zalo-bot-js`, a handler-based dispatcher class used with `ApplicationBuilder`, `CommandHandler`, and `MessageHandler`.

Unlike the event listener API on `Bot`, `Application` lets you register a list of handlers and have the app pick the first suitable handler for each update.

## Role

`Application` holds:

- a `bot`
- a `handlers` list
- dispatch logic that routes each update to the first matching handler

## Main functions

### `addHandler(handler): void`

Add a handler to the handler list.

### `processUpdate(update): Promise<void>`

Iterates through the handlers in order and runs the first one whose `checkUpdate(update)` returns `true`.

### `runPolling(options?): Promise<void>`

Runs polling through `bot.startPolling()` and passes each update to `Application.processUpdate()`.

### `stop(): void`

Stop current polling by calling `bot.stopPolling()`.

## For example

```ts
import { ApplicationBuilder, CommandHandler } from "zalo-bot-js";

const app = new ApplicationBuilder()
  .token(process.env.ZALO_BOT_TOKEN!)
  .build();

app.addHandler(new CommandHandler("start", async (update) => {
  await update.message?.replyText("Xin chào!");
}));

void app.runPolling();
```

## When should you use it?

- you want to organize bot logic around handlers
- you want filters and command parsing applied cleanly
- you want updates routed in handler order

## Next

- See [ApplicationBuilder](./application-builder.md) to initialize the app.
- See [MessageHandler](./message-handler.md) and [CommandHandler](./command-handler.md) to add specific handlers.

Last updated: April 5, 2026
