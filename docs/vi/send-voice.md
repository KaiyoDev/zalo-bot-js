# Gửi tin nhắn thoại

Trang này mô tả hàm `sendVoice()` trong `zalo-bot-js`, dùng để gửi tin nhắn thoại (tệp âm thanh `.aac`) đến người dùng trong cuộc trò chuyện 1-1 hoặc nhóm.

> ⚠️ **Giới hạn:** Chỉ hỗ trợ tệp âm thanh `.aac`, tối đa **16 MB**, và tin nhắn thoại không kèm caption. Tệp hoặc `voice_url` không hợp lệ sẽ bị từ chối với `error_code` 428.

## Chữ ký hàm

```ts
sendVoice(
  chatId: string,
  voice: string | FileInput,
  options?: SendVoiceOptions,
): Promise<Message>
```

`voice` nhận URL hoặc `FileInput`. Với `FileInput`, SDK gửi `multipart/form-data` ở trường `voice`; với URL, trường là `voice_url` trong body JSON.

## Khi nào nên dùng

- gửi tin nhắn âm thanh/voice đến người dùng
- phản hồi bằng tệp âm thanh từ server của bạn
- cung cấp nội dung giọng nói trong cuộc trò chuyện 1-1 hoặc nhóm

## Tham số

| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| --- | --- | --- | --- |
| `chatId` | `string` | Có | ID người nhận hoặc ID nhóm |
| `voice` | `string | FileInput` | Có | URL HTTPS (`.aac`) hoặc tệp trên máy chạy bot |
| `options.reply_to_message_id` | `string` | Không | ID tin nhắn cần reply |
| `options.requestOptions` | `RequestOptions` | Không | Tuỳ chọn request nâng cao |

## Yêu cầu định dạng

- Định dạng tệp: **.aac** audio
- Kích thước tối đa: **16 MB**
- Không có caption hoặc text đi kèm
- URL phải truy cập được từ internet

## Giá trị trả về

Hàm trả về `Promise<Message>`.

## Ví dụ

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

await bot.sendVoice("user-chat-id", "https://example.com/audio.aac");
```

## Ví dụ reply tin nhắn thoại

```ts
bot.on("text", async (message) => {
  await bot.sendVoice(
    message.chat.id,
    "https://example.com/response.aac",
    {
      reply_to_message_id: message.messageId,
    },
  );
});
```

## Lưu ý thực tế

- `sendVoice()` dùng được trong cuộc trò chuyện 1-1 và cả trong nhóm
- chỉ truyền một trong hai: `voice` hoặc `voice_url`; truyền cả hai hoặc không truyền gì đều bị từ chối
- tệp âm thanh phải ở định dạng `.aac`
- `voice_url` phải là URL HTTPS hợp lệ, truy cập được công khai

## Kế tiếp

- Đọc [sendMessage](./send-message.md) để gửi tin nhắn văn bản.
- Xem [sendPhoto](./send-photo.md) để gửi ảnh.
- Xem [sendSticker](./send-sticker.md) để gửi sticker.

Cập nhật lần cuối: 07/09/2026
