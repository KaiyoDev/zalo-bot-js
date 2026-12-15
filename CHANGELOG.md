# Changelog

Notable changes to `zalo-bot-js`, newest first. Each entry is written for someone
who upgrades from the previous release, so it describes what your code or your logs
can observe. The project follows [Semantic Versioning](https://semver.org/).

## 0.3.0 — 2026-12-15

### Added

- `bot.onUpdate()` and `bot.offUpdate()`. The callback receives every parsed update before dispatch, in both polling and webhook mode. It is the only way to observe an event that carries no message, such as `message.unsupported.received`.
- `bot.on("file")` and `bot.on("link")` now fire. `Update.eventTypes` derives them from `fileUrl` and `linkUrl`, and `filters` gains `VOICE`, `FILE` and `LINK` to match.
- `sendFile()` and `message.replyFile()`, for the documented `sendFile` endpoint.
- Local file uploads. `sendPhoto`, `sendVoice` and `sendFile` also accept `{ data: Uint8Array, filename, contentType? }` and post it as `multipart/form-data`; a URL still goes in `photo`, `voice_url` or `file_url`.
- `createWebhookHandler()`, `verifyWebhookSecret()`, `readWebhookBody()` and `WEBHOOK_SECRET_HEADER`: a webhook endpoint in one call. The handler answers 403 on a bad secret, 404 on a wrong path or a non-POST, 400 on a JSON body that is not an object, 413 above `maxBodyBytes` and 500 when processing throws.
- `update.eventName` exposes the `event_name` Zalo sent, for example `message.text.received`.
- `Message` parses `sticker_url`, `file_url`, `file_name`, `file_size`, `link_url`, `title`, `description` and `thumbnail_url`.
- `updatedAtMs` on `WebhookInfo` and on the `setWebhook` result, so a timestamp can be compared without knowing which model produced it.
- `ApiError.errorCode` carries the `error_code` from the response body.
- `ChatAction.UPLOAD_PHOTO`, and `SetWebhookOptions` is exported so the options form of `setWebhook` is discoverable.
- `onceText()` and `offCommand()`, so a text listener can fire once and a command listener can be removed by name and callback.
- `Chat.isGroup` and `Chat.isDirect`. Zalo sends `chat_type` as `GROUP` or `PRIVATE`, so the getters compare without case instead of making you test the raw string. `Chat.type` still holds the value as sent.
- `mentionFilter()` also inspects `caption`, because a photo or file in a group carries the mention there rather than in `text`, and it can be called with **no name**: the bot's display name and account name are read from `getMe()`, so nothing has to be kept in sync. It throws on an empty name instead of quietly matching anything, and its pattern cache is bounded.
- `PhotoBatchError`, thrown by `sendPhotos()` when one photo fails. `sent` lists the messages that already went out, so a retry can continue after them instead of duplicating them.
- `WebhookEvent`, the bare `{ event_name, message }` body Zalo posts, so a captured webhook body can be typed without casting.
- `scripts/probe-api.mjs listen [seconds] [--echo]` long-polls with a terminal offset, prints every update as raw JSON, and can answer each text message so a group test is visible.
- `adminId` in the bot config, so two bots in one process can have different admins. `ZALO_BOT_ADMIN_ID` remains the fallback and is read once at construction.
- `ApplicationBuilder.addHandler()`, `addCommand()` and `addMessage()`, so routing can be declared before `build()`, plus `Application.initialize()` and `Application.shutdown()` so a webhook host does not have to reach into `app.bot`.
- `MessageInit`, `RequestPayload`, `TransportResponse`, `FetchRequestConfig`, `DEFAULT_POLL_TIMEOUT_SECONDS`, `DEFAULT_READ_TIMEOUT_MS` and `DEFAULT_RETRY_DELAY_MS` are exported, so extending `BaseRequest` no longer needs a deep import.
- `sendPhotos()` takes `showIndex: false` to drop the `[n/total]` caption label. The label stays the default, which is what 0.2.x sent.

### Fixed

- A webhook never ran `getMe()`, so a group message handled through `createWebhookHandler()` had no bot names to match: `update.command` stayed `undefined`, `command()` listeners never fired and `mentionFilter()` with no name dropped every group message. The handler now initializes the bot before the first update, and a failed handshake is reported through `onError` instead of losing the event. Polling was unaffected because its loop already initialized.
- `mentionFilter()` with no name matched nothing until `getMe()` had run. Without a known name it now accepts any `@mention` rather than silently dropping the message.
- `setWebHook()` and `setWebhook()` refuse a missing secret at call time, but the type still allows it, so TypeScript written for 0.2.x keeps compiling.
- A failure reported as HTTP 200 with `ok: false` threw nothing and resolved to `undefined`, so a rate-limited or rejected call looked like a success with an empty result. It now throws.
- `getUpdates()` without an explicit timeout aborted after 5 seconds; it now waits for the documented 30-second default, plus 5 seconds of slack.
- A long poll that closes empty (`error_code` 408 on `getUpdates`) was logged as a fault on every idle cycle. It is now an empty result.
- `allowed_updates` stays a comma-separated string, as 0.2.3 sent it. It was changed to a JSON array and then changed back: asked with a real token, the live API answers the same `408` idle for no value, an array, an empty array, the comma-separated form and even a bogus event name, so the parameter is accepted and ignored. `PollingOptions.allowedUpdates` documents that it filters nothing.
- Webhook and message models read field names the transport never produced, so the parsed value was silently `undefined`: `testWebhook()` returned `undefined`, `WebhookInfo.updatedAt` was empty, `Update.eventName` was missing, `Chat.type` ignored `chat_type`, and a message with a numeric `from.id` lost its sender.
- Loose strings were read as webhook timestamps: `" "` became epoch 0 and a padded number became the year 123. Only plain digits and a `YYYY-MM-DD` shape are accepted now.
- In a group, `/start@BotName` kept the mention in the command name, so `command("start")` never fired.
- In a group, `@Bot icheck /start` never parsed as a command. The mention Zalo sends is the bot's display name, which may contain a space, and it was only matched against `account_name`. The mention is now stripped against both names, longest first, so `command("start")` fires and `message.command` is set. Whitespace inside a name is normalised, so a padded cached name or a double space still matches, and the boundary check is Unicode-aware: `@Botọ` and `@Bot-x` no longer count as `@Bot`.
- Once a bot name is known, a mention of somebody else is left in the text, so `@alice /start` is no longer parsed as this bot's `start`. Without a known name the old behaviour stays, because there is nothing to compare against.
- `sendPhotos()` now trims its caption, reports a non-string entry as a `BadRequest` naming the item instead of a raw `TypeError`, and stops with a `PhotoBatchError` rather than losing track of which photos were sent.
- An empty `chat_type` no longer shadows a usable `type`, and both are trimmed, so `chat.isGroup` cannot be `false` because of a blank field.
- `setWebhook(url, options, moreOptions)` dropped its third argument.
- `sendPhoto` sent an empty `caption`.
- A `RetryAfter` waited the exponential backoff instead of the `retry_after` the server asked for.
- A throwing `beforeRequest` or `afterResponse` hook could replace a successful response or hide the real error. Hooks are now isolated from the outcome.
- Command listeners are snapshotted per dispatch, so a command registered inside a handler no longer runs on the same update.
- A timeout of `0` or `Infinity` aborted the request immediately; it now means no timeout. Abort listeners are detached when a request settles, so polling no longer accumulates two of them per request.
- The default read timeout was 5 seconds, which aborted a media send that would have succeeded: `sendPhoto` with a URL Zalo has not fetched before takes about 10 seconds, measured on a real bot. The default is `DEFAULT_READ_TIMEOUT_MS` (15 seconds) and `readTimeout` still overrides it.
- A failed `initialize()` left its transports open. They are now shut down, and a transport passed for both slots is initialized and shut down once.
- An update that cannot be turned into a message no longer blocks the offset; it is acknowledged, so the same payload is not fetched and reported again.
- An event with an `event_name` but no message was reported as a parse failure. It is a valid event and is no longer reported as `payload_parse`.
- `InvalidToken` no longer embeds the token in its message.
- `import { Bot } from "zalo-bot-js"` threw `ERR_PACKAGE_PATH_NOT_EXPORTED` for ESM consumers. The package now declares an `import` condition and exports `./package.json`.
- A handler that threw rejected out of `Application.processUpdate()`. Handler errors are now reported through the bot's `onError` chain, and a throwing `checkUpdate()` no longer aborts dispatch.
- `Application.runPolling()` overwrote the caller's `onUpdate` option instead of chaining it, so one of the two never ran. The hook and the registered handlers both run now.

### Changed

- Error mapping is driven by the `error_code` in the body, not by the HTTP status line: 400 becomes `BadRequest`, 401 `InvalidToken`, 404 `BadRequest`, 408 `TimedOut`, 403 and 503 `NetworkError`, and any other code becomes `ApiError` with `errorCode` set. A `426` flood-control rejection now arrives as `ApiError` with `errorCode: 426`. `Forbidden` is still exported but never thrown: an HTTP 403 is a `NetworkError`, as the API documents it.
- Endpoints that answer `{ ok: true }` with no result return `true` on success: `sendChatAction`, `deleteWebhook`, `deleteMessage`, `pinMessage`, `unpinMessage`, `banChatMember`, `unbanChatMember`, `promoteChatAdmin`, `demoteChatAdmin`, `setChatKeyboard` and `deleteChatKeyboard`. They used to return `false`, because `Boolean(undefined)` is false even when the call worked.
- `setWebhook` requires a secret of 8 to 256 characters and throws before sending when it is missing or the wrong length. Both forms work: `setWebhook(url, secretToken, options?)` and `setWebhook(url, { secretToken, ...options })`. `createWebhookHandler()` applies the same rule, and the `setWebHook` alias no longer sends `""` when no secret is given. The parameter stays optional in the type, so 0.2.x TypeScript compiles; the rejection happens at call time, not at build time.
- `createWebhookHandler()` calls `bot.initialize()` before the first update, because `getMe()` is what fills in the names that command parsing and `mentionFilter()` use.
- `drop_pending_updates` is still accepted in the options of `setWebhook` and `deleteWebhook`, but it is never sent: neither endpoint forwards it, so the option has no effect. `deleteWebhook` sends an empty body.
- `Message.bot` is non-enumerable, so `JSON.stringify(message)` no longer carries the token. The same flag means `{ ...message }` and `Object.assign({}, message)` **lose** `bot`, and `replyText()` on such a copy throws `Message is not bound to a bot instance`. Keep the original message, or pass `message.bot` along with the copy.
- `BotEvent` gains `"file"` and `"link"`, and `BotErrorContext.source` gains `"update_listener"`. Both are additive, but a `switch` with an exhaustive `assertNever` default will stop compiling until the new members are handled.
- The package layout is `dist/*` instead of `dist/src/*`. Imports through the `exports` map are unaffected; a deep import by path that ignored `exports` needs updating.
- A model now fills fields 0.2.x left `undefined`: `chat.type` falls back to `type` when `chat_type` is missing, and `message.fromUser` falls back to `from_id`, so `message.admin` can now be `true` where it used to be `false`.
- The `Message` synthesized when a send answers without one keeps `caption`, `file_name`, `file_size`, `sticker_url`, `voice_url` and the returned `message_type` instead of hardcoding `CHAT_MESSAGE`. Its `chat.type` stays `"direct"`, the value 0.2.3 always returned, unless the outgoing call itself carried a `chat_type`.
- `text_styles` is not sent when `parse_mode` is set, because the API ignores it then.
- `uploadFile`, `getFileInfo` and `getFileDownloadUrl` are marked `@deprecated`. Neither the official documentation nor Zalo's reference client defines them, and no documented response returns a `file_id`, so they cannot be driven from a real payload. They are kept so existing code still compiles.
- `startPolling()` while a run is already active throws when you pass options, instead of silently ignoring them; calling it again with no options returns the running task. A restart chained onto a stopping run gets a fresh run.
- Error and log messages point at `bot.zapps.me` instead of `bot.zapps.vn`.
- `BASE_URL` is unchanged: `https://bot-api.zapps.me`. It was compared with the host the official documentation uses on every endpoint (`bot-api.zaloplatforms.com`) and both answered identically, so no base URL setting changes.
