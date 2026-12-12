# deleteWebhook

This page describes the `deleteWebhook()` function in `zalo-bot-js`, which deletes the bot's current webhook configuration.

This function is useful when you want to move a bot from webhooks back to polling or reset its deployment configuration.

## Function signature

```ts
deleteWebhook(options?: WebhookOptions): Promise<boolean>
```

## When should you use it?

- switch from webhooks to polling
- remove an old webhook before reconfiguring
- test or reset the bot's status

## Return value

The function returns `Promise<boolean>`.

## For example

```ts
await bot.deleteWebhook();
```

> ⚠️ This is required when you move to polling: the Zalo Bot API documents that `getUpdates` does not work while a webhook is registered. Delete it once before calling [startPolling](./start-polling.md).

## Compatible Alias

The SDK still keeps the alias:

```ts
await bot.deleteWebHook();
```

If you are starting a new project, prefer `deleteWebhook()`.

## Practical note

- after removing the webhook you can switch to `startPolling()`
- call `getWebhookInfo()` if you need to confirm the current state

## Next

- See [setWebhook](./set-webhook.md) to re-register webhooks.
- See [startPolling](./start-polling.md) if you want to run a bot with polling.

Last updated: April 5, 2026
