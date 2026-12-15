# on

Trang này mô tả hàm `on()` trong `zalo-bot-js`, dùng để đăng ký listener theo loại event đã được SDK chuẩn hóa.

Đây là cách chính để viết bot theo mô hình event listener.

## Chữ ký hàm

```ts
on(event: BotEvent, callback: BotEventCallback): this
```

## Các event hiện có

- `message`
- `text`
- `photo`
- `sticker`
- `voice`
- `file`
- `link`
- `command`

## Callback nhận gì

Callback nhận hai tham số:

- `message: Message`
- `metadata: { update: Update }`

Ví dụ dữ liệu thực tế:

```ts
bot.on("message", async (message, metadata) => {
  console.log("[message]", {
    updateId: metadata.update.updateId,
    chatId: message.chat.id,
    messageId: message.messageId,
    fromUserId: message.fromUser?.id,
    messageType: message.messageType,
    eventTypes: metadata.update.eventTypes,
    text: message.text ?? null,
    sticker: message.sticker ?? null,
    photoUrl: message.photoUrl ?? null,
  });
});
```

## Khi nào nên dùng

- tách xử lý theo loại event
- viết bot rõ ràng hơn thay vì tự parse payload thô
- gắn nhiều listener cho các loại nội dung khác nhau

## Ví dụ với `text`

```ts
bot.on("text", async (message) => {
  console.log("[text]", {
    chatId: message.chat.id,
    text: message.text,
  });
});
```

## Cách `eventTypes` được suy ra

SDK không trả raw event name từ Bot API. Thay vào đó:

- nếu có `message` thì có event `message`
- nếu có `message.text` thì có event `text`
- nếu `text` bắt đầu bằng `/` thì có thêm `command`
- nếu có `photoUrl` thì có `photo`
- nếu có `sticker` thì có `sticker`

## Lưu ý thực tế

- `on("message")` là listener tổng quát nhất
- `on("text")` chỉ chạy khi message có text
- nếu cần regex matching, dùng [onText](./on-text.md)

## Nhóm chat chỉ gửi hai loại sự kiện

Theo tài liệu Zalo Bot API, sau khi bot được thêm vào nhóm, bot **chỉ nhận được sự kiện** khi:

| Dạng | Khi nào |
| --- | --- |
| Reply (quote) | có người trả lời trực tiếp vào một tin nhắn bot đã gửi |
| Mention | có người gõ `@` và chọn tên bot trong tin nhắn |

Tin thường trong nhóm — kể cả `"/start"` trơn hay câu gọi tên như `"bot ơi"` — **không được gửi tới server của bạn**. Không có cách nào bắt được ở phía SDK, vì sự kiện không tồn tại.

Trong nhóm, các cú pháp sau vẫn được nhận đúng:

```ts
"/start"           // không tới được trong nhóm
"/start@MyBot"     // tới được, command = start
"@MyBot /start"    // tới được, command = start
"@MyBot nội dung"  // tới được, event text (không phải command)
```

Dùng `mentionFilter()` để chỉ xử lý khi bot được nhắc:

```ts
import { mentionFilter, stripMention } from "zalo-bot-js";

app.addMessage(mentionFilter("MyBot"), async (update) => {
  const text = update.message?.text ?? "";
  await update.message?.replyText(`Bạn vừa nhắc bot: ${stripMention(text, "MyBot")}`);
});
```

Còn `stripMention(text, ...names)` tách phần `@Tên` ra khỏi nội dung để bạn lấy đúng câu người dùng gõ. Truyền tên tài khoản và/hoặc tên hiển thị; cả hai so không phân biệt hoa/thường, tên hiển thị có thể chứa dấu cách, và khi đã biết tên thì mention của người khác được giữ nguyên.

Chat 1-1 nhận **mọi** tin, nên ở đó có thể trigger theo từ khoá bằng `onText(/^bot\b/i)`.

## Kế tiếp

- Xem [onText](./on-text.md) để match bằng regex.
- Xem [processUpdate](./process-update.md) để hiểu event được phát ra từ đâu.

Cập nhật lần cuối: 05/04/2026
