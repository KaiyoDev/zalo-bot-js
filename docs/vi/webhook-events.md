# Sự kiện Webhook Zalo

Trang này tài liệu hóa cấu trúc sự kiện webhook mà Zalo gửi đến URL webhook của bot bạn.

## Tổng quan

Khi người dùng tương tác với bot, Zalo gửi request HTTP POST đến URL webhook của bạn với payload JSON.

## Thông tin Request

| Thuộc tính | Giá trị |
|---|---|
| URL | URL webhook đã cấu hình |
| Method | POST |
| Content-Type | application/json |
| Headers | `X-Bot-Api-Secret-Token: <secret-token-cua-ban>` |

> ⚠️ Luôn xác thực header `X-Bot-Api-Secret-Token` trước khi xử lý request để đảm bảo đến từ Zalo.

## Cấu trúc Payload

Body request chính là object sự kiện:

```json
{
  "event_name": "message.text.received",
  "message": {
    "from": { ... },
    "chat": { ... },
    "text": "...",
    "message_id": "...",
    "date": 1750316131602
  }
}
```

`getUpdates()` trả về cùng cấu trúc đó trong trường `result`; SDK nhận cả hai dạng.

## Các loại sự kiện

| `event_name` | Mô tả |
|---|---|
| `message.text.received` | Nhận tin nhắn văn bản |
| `message.image.received` | Nhận tin nhắn hình ảnh |
| `message.sticker.received` | Nhận tin nhắn sticker |
| `message.voice.received` | Nhận tin nhắn thoại |
| `message.file.received` | Nhận tin nhắn dạng tệp |
| `message.link.received` | Nhận tin nhắn liên kết |
| `message.unsupported.received` | Loại tin nhắn chưa hỗ trợ xử lý |

## Các trường trong Message

### `from` (object)

Thông tin người gửi:

| Trường | Kiểu | Mô tả |
|---|---|---|
| `id` | string | ID người dùng |
| `display_name` | string | Tên hiển thị |
| `is_bot` | boolean | Có phải bot không |

### `chat` (object)

Thông tin cuộc trò chuyện:

| Trường | Kiểu | Mô tả |
|---|---|---|
| `id` | string | ID chat |
| `chat_type` | string | `PRIVATE` hoặc `GROUP` |

`chat_type` luôn ở dạng chữ hoa, cả khi polling và khi webhook, và `Chat.type` giữ nguyên như Zalo gửi. Hãy so sánh qua `message.chat.isGroup` thay vì tự so chuỗi.

### Các trường nội dung tin nhắn

| Trường | Kiểu | Mô tả |
|---|---|---|
| `text` | string | Nội dung văn bản |
| `photo_url` | string | URL ảnh |
| `caption` | string | Caption (với ảnh) |
| `sticker` | string | ID sticker |
| `voice_url` | string | URL audio (voice messages, định dạng `.aac`) |
| `message_id` | string | ID tin nhắn duy nhất |
| `date` | number | Timestamp (ms) |

## Ví dụ các loại tin nhắn

### Tin nhắn văn bản

```json
{
  "event_name": "message.text.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "text": "Xin chào",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

### Tin nhắn ảnh

```json
{
  "event_name": "message.image.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "photo_url": "https://example.com/image.jpg",
    "caption": "Caption ảnh",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

### Tin nhắn thoại

```json
{
  "event_name": "message.voice.received",
  "message": {
    "from": { "id": "user-id", "display_name": "Ted", "is_bot": false },
    "chat": { "id": "chat-id", "chat_type": "PRIVATE" },
    "voice_url": "https://example.com/audio.aac",
    "message_id": "msg-id",
    "date": 1750316131602
  }
}
```

## Lưu ý quan trọng

- **Tin nhắn không hỗ trợ**: Với một số nhóm người dùng đặc biệt (trẻ em, người khuyết tật, người không biết chữ), hệ thống gửi `message.unsupported.received` thay vì nội dung thực để tuân thủ quy định pháp luật.
- **Tin nhắn thoại**: Chỉ hỗ trợ định dạng `.aac`, tối đa 16 MB, và tin nhắn thoại không kèm caption.
- **Rate limiting**: API `testWebhook()` bị giới hạn số lần gọi mỗi ngày cho mỗi bot.

## Dựng endpoint bằng helper

`createWebhookHandler()` làm đúng phần việc mà trang này dặn bạn tự làm: kiểm tra header `X-Bot-Api-Secret-Token`, đọc body, parse JSON, gọi `processUpdate` và trả mã trạng thái.

```ts
import { createServer } from "node:http";
import { Bot, createWebhookHandler } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });
bot.on("message", async (message) => {
  await message.replyText(`Nhận: ${message.text ?? message.messageId}`);
});

createServer(
  createWebhookHandler(bot, {
    secretToken: process.env.ZALO_BOT_SECRET!,
    onError: (error) => console.error("webhook", error),
  }),
).listen(3000);
```

Hành vi mặc định:

| Tình huống | Mã trả về |
| --- | --- |
| `POST /webhook` hợp lệ | `200` |
| Sai hoặc thiếu secret | `403` |
| Sai path, hoặc không phải `POST` | `404` |
| Body không phải JSON object | `400` |
| Body vượt `maxBodyBytes` (mặc định 1 MiB) | `413` |
| `processUpdate` ném lỗi | `500` |

`verifyWebhookSecret()` và `readWebhookBody()` được export riêng nếu bạn dùng framework khác. Handler nhận `req`/`res` theo dạng cấu trúc, nên `node:http` và Express đều dùng được.

> Không truyền `secretToken` thì bước kiểm tra header bị bỏ qua. Chỉ làm vậy khi đã có lớp xác thực khác phía trước.

## Gỡ lỗi

Nếu không nhận được sự kiện:

1. Gọi `bot.testWebhook()` để chẩn đoán vấn đề kết nối
2. Kiểm tra URL webhook có truy cập được công khai không (không phải localhost hay IP nội bộ)
3. Xác thực header `X-Bot-Api-Secret-Token` khớp với secret đã cấu hình
4. Đảm bảo server trả về `200 OK` nhanh chóng

## Kế tiếp

- Xem [setWebhook](./set-webhook.md) để cấu hình URL webhook.
- Xem [processUpdate](./process-update.md) để xử lý payload webhook.
- Xem [testWebhook](./test-webhook.md) để chẩn đoán sự cố webhook.

Cập nhật lần cuối: 11/08/2026
