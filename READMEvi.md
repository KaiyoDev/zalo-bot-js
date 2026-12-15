# zalo-bot-js

![zalo-bot-js](https://raw.githubusercontent.com/KaiyoDev/zalo-bot-js/main/image/zalo-bot-js.png)

`zalo-bot-js` là SDK TypeScript **không phụ thuộc thư viện bên thứ ba** dành cho Zalo Bot API, được thiết kế cho nhà phát triển Node.js muốn có một bot runtime gọn nhẹ với polling, webhook, event listeners và cấu trúc TypeScript chuẩn mực.

> 📖 [English README](./README.md) · [Tài liệu tiếng Việt](https://kaiyodev.github.io/zalo-bot-js/vi/) · [English Docs](https://kaiyodev.github.io/zalo-bot-js/en/)

---

## Tính năng chính

| Tính năng | Chi tiết |
|---|---|
| **Zero dependencies** | Không có runtime dependency — chỉ cần Node.js 18+ |
| **Polling** | `startPolling()` với long-polling, retry policy, timeout profiles |
| **Webhook** | `setWebhook()`, `testWebhook()`, `createWebhookHandler()` dựng endpoint trong một lời gọi, xác thực token qua header |
| **Event listeners** | `on("message" \| "text" \| "photo" \| "sticker" \| "voice" \| "file" \| "link" \| "command")` |
| **Regex text matching** | `onText(/pattern/, callback)` với `offText()` |
| **Command handler** | `bot.command("/name", callback)` — case-insensitive, parse args tự động |
| **Update hook** | `onUpdate()` / `offUpdate()` — nhận mọi update trước khi phân phối, kể cả sự kiện không có message |
| **Handler-based API** | `ApplicationBuilder` + `CommandHandler` + `MessageHandler` + `filters` |
| **Gửi tin nhắn** | `sendMessage`, `sendPhoto`, `sendSticker`, `sendVoice`, `sendFile`, `sendPhotos` (multi) |
| **Tải tệp cục bộ** | Gửi ảnh/voice/tệp từ máy bot bằng `multipart/form-data` (`FileInput`) |
| **Quản lý chat** | `banChatMember`, `promoteChatAdmin`, `setChatKeyboard` — thử nghiệm, không có trong tài liệu chính thức |
| **File API** | `uploadFile`, `getFileInfo`, `getFileDownloadUrl` — đã `@deprecated`, không có trong tài liệu chính thức |
| **i18n** | Tiếng Việt (`vi`) và tiếng Anh (`en`) cho log/runtime messages |
| **Retry & Timeout** | Cấu hình được `maxAttempts`, `baseDelayMs`, `timeoutProfile`, request hooks |

---

## Cài đặt

```bash
npm i zalo-bot-js
```

### Biến môi trường

| Biến | Mục đích | Bắt buộc |
|---|---|---|
| `ZALO_BOT_TOKEN` | Bot token từ Zalo | ✅ |
| `ZALO_BOT_LANG` | Ngôn ngữ runtime (`vi` / `en`) | ❌ (mặc định: `vi`) |
| `ZALO_BOT_ADMIN_ID` | Admin ID để kiểm tra quyền | ❌ |

Tạo file `.env`:

```dotenv
ZALO_BOT_TOKEN=your_zalo_bot_token_here
ZALO_BOT_LANG=vi
ZALO_BOT_ADMIN_ID=your_zalo_account_id_here
```

---

## Bắt đầu nhanh

### Cách 1 — Event API (nhanh nhất)

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

bot.on("text", async (message) => {
  if (message.text && !message.text.startsWith("/")) {
    await bot.sendMessage(message.chat.id, `Bạn vừa nói: ${message.text}`);
  }
});

bot.onText(/\/start(?:\s+(.+))?/, async (message, match) => {
  const name = match[1]?.trim() ?? "bạn";
  await bot.sendMessage(message.chat.id, `Xin chào ${name}!`);
});

bot.command("ping", async (message) => {
  await bot.sendMessage(message.chat.id, "pong");
});

void bot.startPolling();
```

### Cách 2 — Handler-based API (tổ chức theo handler)

```ts
import { ApplicationBuilder, CommandHandler, MessageHandler, filters } from "zalo-bot-js";

const app = new ApplicationBuilder()
  .token(process.env.ZALO_BOT_TOKEN!)
  .build();

app.addHandler(new CommandHandler("start", async (update) => {
  await update.message?.replyText("Xin chào!");
}));

app.addHandler(new MessageHandler(filters.TEXT, async (update) => {
  const text = update.message?.text ?? "";
  if (!text.startsWith("/")) {
    await update.message?.replyText(`Bạn vừa nói: ${text}`);
  }
}));

void app.runPolling();
```

### Cách 3 — Webhook (production)

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

// Đăng ký webhook
await bot.setWebhook("https://your-domain.com/webhook", "my-secret-token");

// Xử lý payload từ Zalo
app.post("/webhook", async (req, res) => {
  const payload = req.body;
  await bot.processUpdate(payload);
  res.json({ ok: true });
});
```

---

## Admin

Admin là **tiện ích đọc** — SDK không quản lý lifecycle hay ghi file.

```ts
bot.on("text", async (message) => {
  if (!bot.isAdmin(message.fromUser?.id)) return; // phi admin bỏ qua
  await bot.sendMessage(message.chat.id, "Lệnh admin-only");
});
```

- `bot.getAdminId()` — trả về admin ID đã cấu hình hoặc `undefined`
- `bot.isAdmin(userId?)` — kiểm tra `userId === adminId`
- `message.admin` — `true` khi người gửi trùng admin ID

⚠️ Không có lệnh `/setadmin` tích hợp. Đặt `ZALO_BOT_ADMIN_ID` trong môi trường trước khi khởi động bot.

---

## API Surface

### Lifecycle

| Phương thức | Mô tả |
|---|---|
| `bot.initialize()` | Gọi `getMe()` để xác thực token |
| `bot.shutdown()` | Ngắt kết nối transport |
| `bot.getMe()` | Lấy thông tin bot từ Zalo API |

### Polling

| Phương thức | Mô tả |
|---|---|
| `bot.startPolling(options?)` | Bắt đầu long-polling loop |
| `bot.stopPolling()` | Dừng polling gracefully |
| `bot.isPolling()` | Trả về `true` nếu đang chạy |
| `bot.getPollingState()` | `"idle" \| "starting" \| "running" \| "stopping"` |

### Gửi tin nhắn

Đây là các endpoint gửi tin mà Zalo có tài liệu:

| Phương thức | Mô tả |
|---|---|
| `bot.sendMessage(chatId, text, opts?)` | Gửi văn bản, hỗ trợ `parse_mode` & `text_styles` |
| `bot.sendPhoto(chatId, caption, url, opts?)` | Gửi ảnh |
| `bot.sendPhotos(chatId, urls[], caption?, opts?)` | Helper của SDK, không phải endpoint: gọi `sendPhoto` lần lượt với caption `[N/M]`, tắt nhãn bằng `{ showIndex: false }` |
| `bot.sendSticker(chatId, stickerId, opts?)` | Gửi sticker |
| `bot.sendVoice(chatId, voiceUrl, opts?)` | Gửi voice, chỉ `.aac`, tối đa 16 MB, dùng được cho chat 1-1 và nhóm |
| `bot.sendFile(chatId, fileUrl, fileName?, caption?, opts?)` | Gửi tệp |
| `bot.sendChatAction(chatId, "typing")` | Gửi action `typing` hoặc `upload_photo` |

`sendPhoto`, `sendVoice` và `sendFile` còn nhận tệp cục bộ dạng `{ data: Uint8Array, filename, contentType? }` và gửi bằng `multipart/form-data`.

### Thử nghiệm — không có trong tài liệu chính thức

Zalo chỉ có tài liệu cho mười hai endpoint: `getMe`, `getUpdates`, `setWebhook`, `deleteWebhook`, `getWebhookInfo`, `testWebhook`, `sendMessage`, `sendPhoto`, `sendSticker`, `sendVoice`, `sendFile`, `sendChatAction`. Các lệnh dưới đây không nằm trong danh sách đó.

SDK vẫn giữ chúng, nhưng hãy coi là **chưa được xác minh**: tài liệu chính thức không mô tả, client tham chiếu của Zalo không định nghĩa, và chưa có nguồn nào trong repo này xác nhận tên endpoint, tham số hay phản hồi tồn tại trên API thật. Mỗi lệnh gửi POST tới endpoint cùng tên; với các lệnh trả về `boolean`, request hoàn tất được báo là thành công.

| Phương thức | Ghi chú |
|---|---|
| `bot.editMessageText(chatId, messageId, text)` | Sửa tin nhắn |
| `bot.deleteMessage(chatId, messageId)` | Xóa tin nhắn |
| `bot.pinMessage(chatId, messageId)` / `bot.unpinMessage(chatId, messageId)` | Ghim / bỏ ghim |
| `bot.banChatMember(chatId, userId)` / `bot.unbanChatMember(chatId, userId)` | Chặn / bỏ chặn thành viên |
| `bot.promoteChatAdmin(chatId, userId)` / `bot.demoteChatAdmin(chatId, userId)` | Thêm / bỏ quyền admin |
| `bot.setChatKeyboard(chatId, keyboardJson)` / `bot.deleteChatKeyboard(chatId)` | Đặt / xóa bàn phím |
| `bot.uploadFile(fileUrl)` / `bot.getFileInfo(fileId)` / `bot.getFileDownloadUrl(fileId)` | Đã đánh dấu `@deprecated` trong source, chỉ giữ để code cũ còn biên dịch |

### Trường không có trong tài liệu: `reply_to_message_id`

`reply_to_message_id` không có trong tài liệu chính thức. `sendMessage` chỉ mô tả `chat_id`, `text`, `parse_mode` và `text_styles`; `sendPhoto` chỉ mô tả `chat_id`, `photo` và `caption`. Client tham chiếu của Zalo vẫn gửi trường này, nên SDK giữ tùy chọn và gửi kèm khi bạn đặt. Không có gì bảo đảm API sẽ xử lý nó.

### Webhook

| Phương thức | Mô tả |
|---|---|
| `bot.setWebhook(url, secretToken, opts?)` | Đăng ký webhook, trả về `WebhookResult` |
| `bot.deleteWebhook(opts?)` | Huỷ webhook |
| `bot.getWebhookInfo(opts?)` | Lấy thông tin webhook hiện tại |
| `bot.testWebhook(opts?)` | Kiểm tra webhook có reach được không |

### Event Listeners

```ts
bot.on("message", cb)       // mọi tin nhắn
bot.on("text", cb)          // tin nhắn text
bot.on("photo", cb)         // tin nhắn ảnh
bot.on("sticker", cb)       // tin nhắn sticker
bot.on("voice", cb)         // tin nhắn giọng nói
bot.on("file", cb)          // tin nhắn dạng tệp
bot.on("link", cb)          // tin nhắn liên kết
bot.on("command", cb)       // tin nhắn có command

bot.once(event, cb)         // chỉ chạy 1 lần
bot.off(event, cb)          // xoá listener

bot.onText(regex, cb)       // regex match trên text
bot.offText(regex, cb)      // xoá text listener

bot.command("/name", cb)    // command handler
bot.onUpdate(cb)            // mọi update trước khi phân phối (kể cả sự kiện không có message)
bot.offUpdate(cb)           // xoá update listener
bot.onError(handler)        // global error handler
```

### Handler-based API

```ts
ApplicationBuilder  // builder pattern tạo Application
  .token(token)
  .baseUrl(url)
  .build()          // → Application

filters.TEXT   // có text
filters.COMMAND // có command
filters.PHOTO  // có ảnh
filters.STICKER // có sticker
filters.ALL    // mọi update

// Chaining
filters.TEXT.and(filters.NOT_COMMAND)
filters.PHOTO.or(filters.STICKER)
```

### Message Helpers

```ts
message.replyText(text)
message.replyPhoto(photoUrl, caption?)
message.replySticker(stickerId)
message.replyAction(action)
message.replyVoice(voiceUrl)
```

---

## Models

| Model | Thuộc tính chính |
|---|---|
| `Message` | `messageId`, `date`, `chat.id`, `chat.type`, `text`, `photoUrl`, `sticker`, `voiceUrl`, `fromUser`, `admin` |
| `Update` | `updateId`, `message`, `command`, `eventTypes`, `hasEventType()`, `effectiveUser` |
| `User` | `id`, `displayName`, `accountName`, `isBot`, `canJoinGroups` |
| `Chat` | `id`, `type` |
| `WebhookInfo` | `url`, `updatedAt` |

---

## Transport & Resilience

- **Retry policy**: `maxAttempts`, `baseDelayMs`, `maxDelayMs`, `jitterRatio`, `retryOn`
- **Timeout profiles**: `short`, `standard`, `long_poll`
- **Request hooks**: `beforeRequest`, `afterResponse`
- **AbortController**: huỷ polling loop đang chạy giữa chừng

---

## Xử lý lỗi

SDK throw các lỗi kế thừa từ `ZaloError`:

| Error | Ý nghĩa |
|---|---|
| `InvalidToken` | Token không hợp lệ (`error_code` 401) |
| `NetworkError` | Lỗi mạng / fetch thất bại, hoặc `error_code` 403 và 503 |
| `TimedOut` | Request hết timeout (`error_code` 408) |
| `BadRequest` | `error_code` 400 hoặc 404 (sai đường dẫn, không phải sai token) |
| `Conflict` | HTTP 409 |
| `RetryAfter` | Flood control; chờ đúng `retry_after` giây của server |
| `ApiError` | Server từ chối trong body với `error_code` không có lớp riêng; `errorCode` giữ mã đó (ví dụ 426) |
| `ZaloError` | Lớp gốc của mọi lỗi SDK throw |

`Forbidden` vẫn được export nhưng SDK không throw: một HTTP 403 được báo là `NetworkError`, đúng như tài liệu Zalo mô tả (lỗi phía server, không phải bị từ chối quyền).

---

## Kiểm tra cục bộ

```bash
npm run check        # TypeScript type check
npm run build        # compile ra dist/
npm run smoke        # kiểm tra exports
npm test             # full test suite
npm run test:bot-api # integration test với API thực
```

Script test cần token thật (Node 20.6+ mới có `--env-file`; trên Node 18 hãy export biến môi trường thay vì dùng cờ này):

```bash
node --env-file=.env ./dist-test/test/check-token.js
node --env-file=.env ./dist-test/test/hello-bot.js
node --env-file=.env ./dist-test/test/event-debug.js
```

---

## Hạn chế hiện tại

- Chỉ mười hai endpoint có tài liệu của Zalo là bề mặt được hỗ trợ; mọi lệnh trong mục "Thử nghiệm" đều chưa được xác minh
- Chưa có album send native một lệnh: `photo` dạng mảng trả 400 "Parameters are in an invalid format", field `photos` trả 400 "Either photo (a URL) or a photo file part is required" — đều thử với API thật. `sendPhotos()` là fallback, gửi từng ảnh bằng `sendPhoto`
- Chưa bundle framework adapter (Express, Fastify, Hono, …); `createWebhookHandler()` nhận `req`/`res` theo cấu trúc nên dùng được với `node:http` và Express
- `Application` dừng ở handler đầu tiên khớp; cần nhiều handler cùng chạy cho một update thì dùng listener của `Bot`

---

## Cấu trúc dự án

```
src/
  core/         Bot, Application, ApplicationBuilder, CallbackContext
  models/       User, Chat, Message, Update, WebhookInfo
  handlers/     CommandHandler, MessageHandler
  filters/      TEXT, COMMAND, PHOTO, STICKER, ALL (+ .and/.or/.not)
  request/      BaseRequest, FetchRequest
  i18n/         Tiếng Việt / English runtime messages
  errors/       ZaloError hierarchy
examples/       polling.ts, webhook.ts
test/           các script kiểm tra
docs/           VitePress documentation (vi/ en/)
```

---

## Tài nguyên

- 📖 [Tài liệu tiếng Việt](https://kaiyodev.github.io/zalo-bot-js/vi/)
- 📖 [English Documentation](https://kaiyodev.github.io/zalo-bot-js/en/)
- 📋 [API Reference (Vi)](https://kaiyodev.github.io/zalo-bot-js/vi/api-reference)
- 📋 [API Reference (En)](https://kaiyodev.github.io/zalo-bot-js/en/api-reference)
- 💻 [GitHub Repository](https://github.com/KaiyoDev/zalo-bot-js)

---

## Giấy phép

MIT License. Xem [LICENSE](./LICENSE) để biết thêm chi tiết.
