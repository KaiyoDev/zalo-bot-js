# filters

Trang này mô tả `filters` trong `zalo-bot-js`, nhóm bộ lọc dựng sẵn dùng với `MessageHandler` hoặc bất kỳ luồng nào cần kiểm tra `Update`.

Các filter trong SDK là các hàm có thể kết hợp với nhau bằng `and`, `or`, `not`.

## Các filter dựng sẵn

- `filters.TEXT`
- `filters.COMMAND`
- `filters.PHOTO`
- `filters.STICKER`
- `filters.VOICE`
- `filters.FILE`
- `filters.LINK`
- `filters.ALL`

## Lọc theo mention

`mentionFilter(botName)` khớp khi tin nhắn có nhắc tới bot. Trong nhóm, Zalo chỉ gửi sự kiện khi bot được mention hoặc bị reply, nên đây là cách chặn đúng các tin bạn cần xử lý.

```ts
import { mentionFilter, stripMention } from "zalo-bot-js";

app.addMessage(mentionFilter(), async (update) => {
  const body = stripMention(update.message?.text ?? "", "Bot icheck");
  await update.message?.replyText(`Nhận: ${body}`);
});
```

Gọi không tham số, filter tự lấy tên hiển thị và tên tài khoản của bot từ `getMe()`, nên không có tên nào phải giữ đồng bộ. Chỉ truyền tên (`mentionFilter("Bot icheck")`) khi `Message` của bạn không gắn với bot.

So sánh tên không phân biệt hoa/thường, và `@MyBotExtra` không bị coi là mention của `MyBot`. Khi đã biết tên, mention của người khác không bị coi là của bot này: `@alice /start` không phải command. Tên rỗng sẽ ném lỗi, vì nếu không nó khớp mọi thứ.

Hai chỗ dễ sai, đều thấy được từ payload thật:

- Mention là **tên hiển thị** mà nhóm nhìn thấy, ví dụ `Bot icheck`, không phải `account_name` (`bot.PjlUweww`). Tên hiển thị có thể chứa dấu cách. Cả hai tên đều được so khớp.
- Ảnh và file mang mention trong `caption` chứ không phải `text`. `mentionFilter` kiểm tra cả hai, nên ảnh có mention vẫn khớp.

Không truyền tên, `stripMention()` chỉ bỏ `@word` đầu tiên, nên tên hiển thị có dấu cách phải truyền tường minh.

`CommandHandler` và `update.command` tự bỏ mention, và `createWebhookHandler()` gọi `getMe()` ở lần gọi đầu để có sẵn tên kể cả khi không chạy polling: `@Bot icheck /start payload` được hiểu là command `start` với tham số `payload`, vì tên tài khoản và tên hiển thị của bot được so khớp tự động.

Tin nhóm **không có mention thì không tới bot**, nên không filter nào cứu được: đây là quy tắc Zalo áp đặt, không phải SDK.

## Ví dụ cơ bản

```ts
app.addHandler(new MessageHandler(filters.TEXT, async (update) => {
  await update.message?.replyText("Đây là text message.");
}));
```

## Kết hợp filter

Các filter có thể kết hợp:

```ts
const textButNotCommand = filters.TEXT.and(filters.COMMAND.not());
```

```ts
const media = filters.PHOTO.or(filters.STICKER);
```

## Khi nào nên dùng

- muốn tái sử dụng logic kiểm tra update
- muốn viết handler rõ ràng hơn
- muốn tránh lặp điều kiện `if` trong callback

## Kế tiếp

- Xem [MessageHandler](./message-handler.md) để dùng filter trong handler.
- Xem [Application](./application.md) để biết filter được đưa vào flow xử lý thế nào.

Cập nhật lần cuối: 05/04/2026
