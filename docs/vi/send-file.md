# Gửi tệp (sendFile)

Trang này mô tả hàm `sendFile()` trong `zalo-bot-js`, dùng để gửi một tệp (PDF, DOCX, ZIP…) đến người dùng hoặc nhóm.

## Chữ ký hàm

```ts
sendFile(
  chatId: string,
  file: string | FileInput,
  fileName?: string,
  caption?: string,
  options?: SendMessageOptions,
): Promise<Message>
```

## Tham số

| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| --- | --- | --- | --- |
| `chatId` | `string` | Có | ID người nhận hoặc nhóm |
| `file` | `string \| FileInput` | Có | URL công khai, hoặc tệp trên máy chạy bot |
| `fileName` | `string` | Không | Tên tệp hiển thị (tối đa 255 ký tự) |
| `caption` | `string` | Không | Chú thích (1–2000 ký tự) |
| `options.reply_to_message_id` | `string` | Không | ID tin nhắn cần reply |
| `options.requestOptions` | `RequestOptions` | Không | Tuỳ chọn request nâng cao |

`FileInput` có dạng `{ data: Uint8Array; filename: string; contentType?: string }`. Khi truyền `FileInput`, SDK gửi `multipart/form-data` với trường `file`; khi truyền URL, SDK gửi trường `file_url` trong body JSON.

## Giới hạn của API

- Tối đa **20 MB** khi gửi bằng `file_url`, **50 MB** khi upload trực tiếp
- Chỉ một số định dạng được hỗ trợ; định dạng lạ trả `error_code` 432
- `file_url` sai trả `431`, tệp quá lớn trả `433`

## Ví dụ

```ts
import { readFileSync } from "node:fs";
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

// Bằng URL
await bot.sendFile("chat-id", "https://example.com/report.pdf", "report.pdf", "Báo cáo tháng 12");

// Bằng tệp trên máy chạy bot
await bot.sendFile(
  "chat-id",
  { data: readFileSync("./report.pdf"), filename: "report.pdf", contentType: "application/pdf" },
  "report.pdf",
  "Báo cáo tháng 12",
);
```

## Kế tiếp

- Đọc [sendMessage](./send-message.md) để gửi tin nhắn văn bản.
- Xem [sendPhoto](./send-photo.md) để gửi ảnh.
