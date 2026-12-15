# Gửi ảnh

Trang này mô tả hàm `sendPhoto()` trong `zalo-bot-js`, dùng để gửi một ảnh kèm caption đến người dùng hoặc cuộc trò chuyện.

Nếu bạn cần gửi ảnh minh họa, ảnh sản phẩm hoặc ảnh phản hồi từ bot, đây là hàm phù hợp thay cho `sendMessage()`.

## Chữ ký hàm

```ts
sendPhoto(
  chatId: string,
  caption: string,
  photo: string | FileInput,
  options?: { reply_to_message_id?: string },
): Promise<Message>
```

`photo` nhận URL hoặc `FileInput` (`{ data: Uint8Array; filename: string; contentType?: string }`). Với `FileInput`, SDK gửi `multipart/form-data` ở trường `photo`; với URL, trường là `photo` trong body JSON.

## Khi nào nên dùng

- gửi ảnh minh họa
- gửi ảnh sản phẩm, hóa đơn hoặc tài liệu hình ảnh
- phản hồi có ảnh từ bot

## Tham số

| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| --- | --- | --- | --- |
| `chatId` | `string` | Có | ID người nhận hoặc cuộc trò chuyện |
| `caption` | `string` | Có | Chú thích đi kèm ảnh |
| `photo` | `string \| FileInput` | Có | URL hoặc giá trị ảnh mà Bot API chấp nhận |
| `options.reply_to_message_id` | `string` | Không | ID message cần reply |

## Giá trị trả về

Hàm trả về `Promise<Message>`.

Khi thành công, SDK parse phản hồi thành `Message` để bạn đọc tiếp các thuộc tính như `messageId`, `chat`, `photoUrl`, `raw`.

## Ví dụ tối thiểu

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

async function main() {
  await bot.sendPhoto(
    process.env.ZALO_CHAT_ID!,
    "Ảnh minh họa",
    "https://example.com/image.jpg",
  );
}

void main();
```

## Ví dụ dùng trong event

```ts
bot.onText(/\/photo/, async (message) => {
  await bot.sendPhoto(
    message.chat.id,
    "Đây là ảnh mẫu",
    "https://example.com/image.jpg",
    {
      reply_to_message_id: message.messageId,
    },
  );
});
```

## Dùng qua `Message.replyPhoto()`

Nếu đang xử lý một `Message`, bạn có thể gọi:

```ts
bot.on("text", async (message) => {
  await message.replyPhoto("https://example.com/image.jpg", "Xin mời xem ảnh");
});
```

## Lưu ý thực tế

- một lần gọi gửi được **một** ảnh; đây là quy định của endpoint, không phải giới hạn của SDK
- nếu một ảnh trong lô `sendPhotos()` lỗi, lệnh gọi ném `PhotoBatchError`, với `sent` là danh sách ảnh đã gửi xong, để retry không gửi trùng
- `sendPhotos(chatId, urls[], caption?, { showIndex })` lặp qua `sendPhoto` và trả về danh sách tin đã gửi. Mỗi ảnh là một tin riêng, caption có nhãn `[n/total]`; đặt `showIndex: false` để bỏ nhãn
- gửi nhiều ảnh trong **một** tin là không làm được: thử với API thật, `photo` dạng mảng trả `400` "Parameters are in an invalid format", còn field `photos` trả `400` "Either photo (a URL) or a photo file part is required"
- URL mà Zalo chưa từng lấy về làm lệnh gọi mất khoảng 10 giây, vì Zalo tải ảnh ở phía server. Timeout mặc định của transport là 15 giây; tăng `readTimeout` nếu tệp lớn

## Kế tiếp

- Xem [sendMessage](./send-message.md) nếu bạn chỉ cần gửi văn bản.
- Xem [sendSticker](./send-sticker.md) nếu bạn muốn gửi sticker.

Cập nhật lần cuối: 05/04/2026
