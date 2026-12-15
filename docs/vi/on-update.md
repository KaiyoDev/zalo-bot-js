# onUpdate

Trang này mô tả hàm `onUpdate()` trong `zalo-bot-js`, dùng để đăng ký callback nhận **mọi** `Update` đã parse, trước khi SDK phân phối update đó cho các listener khác.

Đây là listener duy nhất thấy được update không mang message, ví dụ `message.unsupported.received`, vì `on()`, `onText()` và `command()` đều cần `update.message` mới chạy.

## Chữ ký hàm

```ts
onUpdate(callback: UpdateListener): this
```

Trong đó `UpdateListener` là `(update: Update) => Promise<void> | void`.

## Khi nào nên dùng

- cần nhận mọi update, kể cả những update không listener nào khác bắt được
- cần bắt `message.unsupported.received` — sự kiện này đến mà không có message
- cần một chỗ duy nhất để log hoặc đếm traffic trước khi handler chạy
- cần `event_name` hoặc payload gốc, thứ mà `on()` không cung cấp

Nếu chỉ quan tâm message có nội dung, dùng [on](./on.md) hoặc [onText](./on-text.md).

## Tham số

| Tham số | Kiểu | Bắt buộc | Mô tả |
| --- | --- | --- | --- |
| `callback` | `UpdateListener` | Có | Nhận `Update` đã parse; được await xong mới sang listener kế tiếp và mới phân phối tiếp |

Callback nhận một tham số:

| Trường | Kiểu | Mô tả |
| --- | --- | --- |
| `update.updateId` | `number \| undefined` | `update_id` trong payload, nếu payload có |
| `update.message` | `Message \| undefined` | Message đã parse; `undefined` với sự kiện không mang message |
| `update.eventName` | `string \| undefined` | `event_name` đúng như Zalo gửi, ví dụ `message.text.received` |
| `update.raw` | `JsonObject \| undefined` | Payload nguyên bản như khi nhận |
| `update.eventTypes` | `string[]` | Các loại suy ra từ message: `message`, `text`, `command`, `photo`, `sticker`, `voice`, `file`, `link` |
| `update.hasEventType(name)` | `boolean` | `true` khi `eventTypes` có tên đó |
| `update.command` | `ParsedCommand \| undefined` | Command đã parse từ text, nếu text là command |
| `update.effectiveUser` | `User \| undefined` | Người gửi message, nếu có |

## Giá trị trả về

`this`, nên có thể nối chuỗi:

```ts
bot
  .onUpdate((update) => console.log(update.eventName))
  .on("text", (message) => console.log(message.text));
```

## Ví dụ

```ts
import { Bot } from "zalo-bot-js";

const bot = new Bot({ token: process.env.ZALO_BOT_TOKEN! });

bot.onUpdate(async (update) => {
  console.log("[update]", {
    updateId: update.updateId,
    eventName: update.eventName,
    eventTypes: update.eventTypes,
    chatId: update.message?.chat.id ?? null,
  });

  if (update.eventName === "message.unsupported.received") {
    // Sự kiện này không mang message, nên không listener nào khác chạy.
    console.warn("Tin nhắn không hỗ trợ, không có gì để xử lý:", update.raw);
  }
});

bot.on("text", async (message) => {
  await bot.sendMessage(message.chat.id, `Đã nhận: ${message.text}`);
});

void bot.startPolling();
```

Cùng callback đó dùng được cho webhook, vì `processUpdate()` chạy đúng luồng phân phối này:

```ts
await bot.processUpdate(payload);
```

## Lưu ý thực tế

- thứ tự chạy: listener của `onUpdate()` trước, rồi listener theo từng `eventType` suy ra được, rồi `onText()`, rồi `command()`
- các listener được await theo thứ tự đăng ký, nên một listener chậm sẽ giữ các listener sau lại
- payload không đọc được thành update sẽ được báo cho `onError` với `payload_parse`; nếu đó là một giá trị khác rỗng, nó vẫn đến listener này dưới dạng `Update` không có `message` và không có `eventName`
- payload có `event_name` nhưng không có message là sự kiện thật, không phải lỗi parse, và không bị báo thành lỗi parse
- listener throw sẽ được báo cho `onError` với `kind: "listener_user_code"` và `source: "event_dispatch"`; update vẫn được phân phối tiếp cho các listener khác
- `update.eventTypes` rỗng khi không có message, nên với các sự kiện đó hãy đọc `update.eventName`
- không có `onceUpdate()`; gỡ listener bằng `offUpdate(callback)` với đúng tham chiếu hàm đã đăng ký
- `startPolling({ onUpdate })` là hook khác: chỉ chạy trong vòng polling, trước `processUpdate()`, và không thấy update đến từ webhook. `bot.onUpdate()` chạy cho cả hai đường.

## Kế tiếp

- Xem [on](./on.md) và [onText](./on-text.md) để đăng ký listener theo message.
- Xem [processUpdate](./process-update.md) để hiểu update đi qua listener như thế nào.
- Xem [Sự kiện webhook](./webhook-events.md) để có danh sách `event_name` đầy đủ.

Cập nhật lần cuối: 13/12/2026
