# CallbackContext

This page describes `CallbackContext` in `zalo-bot-js`, the context object passed to the callbacks of `CommandHandler` and `MessageHandler`.

`CallbackContext` gives callbacks quick access to `application`, `bot`, and the `args` list already split off from the command.

## Key properties

- `application`
- `bot`
- `args`

## Example with `CommandHandler`

```ts
app.addHandler(new CommandHandler("start", async (update, ctx) => {
  console.log(ctx.args);
  await ctx.bot.sendMessage(update.message!.chat.id, "Xin chào!");
}));
```

## How `args` works

For example, if the user sends:

```text
/start demo value
```

then `ctx.args` would be:

```ts
["demo", "value"]
```

## When should you use it?

- the callback needs to reuse `bot`
- the callback needs access to `application`
- the command callback needs to read the arguments that follow the command

## Next

- See [CommandHandler](./command-handler.md) to see when `CallbackContext` is passed in.
- See [Application](./application.md) to understand the relationship between context and app.

Last updated: April 5, 2026
