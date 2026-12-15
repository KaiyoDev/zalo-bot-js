# Bằng chứng đo trên API thật

Mọi con số trong `CHANGELOG.md` và `API_GAP_REPORT.md` đến từ đây. Chạy lại được bằng token của bạn, không cần tin lời kể: copy `.env.example` thành `.env`, điền token, rồi dùng các lệnh dưới. Token và id đã được che trong tài liệu này.

Đo ngày 2026-12-15, bot `BASIC`, Node 24, host `https://bot-api.zapps.me`.

## 1. Mười ba endpoint ngoài tài liệu: không tồn tại

```bash
node scripts/probe-api.mjs endpoints
```

Mỗi endpoint gọi với id `"0"` để không tạo, sửa hay khoá gì. Cả 13 đều trả `error_code: 404` — theo bảng mã lỗi của Zalo, 404 là "sai đường dẫn hoặc tên API không hợp lệ".

```
editMessageText      http=200 error_code=404 DOES NOT EXIST
deleteMessage        http=200 error_code=404 DOES NOT EXIST
pinMessage           http=200 error_code=404 DOES NOT EXIST
unpinMessage         http=200 error_code=404 DOES NOT EXIST
banChatMember        http=200 error_code=404 DOES NOT EXIST
unbanChatMember      http=200 error_code=404 DOES NOT EXIST
promoteChatAdmin     http=200 error_code=404 DOES NOT EXIST
demoteChatAdmin      http=200 error_code=404 DOES NOT EXIST
setChatKeyboard      http=200 error_code=404 DOES NOT EXIST
deleteChatKeyboard   http=200 error_code=404 DOES NOT EXIST
uploadFile           http=200 error_code=404 DOES NOT EXIST
getFileInfo          http=200 error_code=404 DOES NOT EXIST
getFileDownloadUrl   http=200 error_code=404 DOES NOT EXIST
```

Lưu ý: HTTP vẫn là **200**, lỗi nằm trong body. Đó là lý do SDK map theo `error_code` trước, HTTP status sau.

## 2. `getWebhookInfo`: `updated_at` là number

```json
{ "ok": true, "result": { "url": "", "updated_at": 1788973053943 }, "error_code": 0 }
```

Mili giây, không phải chuỗi. `WebhookInfo.updatedAtMs` đọc đúng field này; `updatedAt` giữ kiểu `string` của 0.2.x để không phá code cũ.

## 3. Payload thật khi polling

```bash
node scripts/probe-api.mjs listen 60 --echo
```

```json
{
  "message": {
    "chat": { "id": "<group-id>", "chat_type": "GROUP" },
    "text": "@Bot icheck /start",
    "message_id": "<message-id>",
    "date": 1797348844470,
    "message_type": "CHAT_TEXT",
    "from": { "id": "<user-id>", "is_bot": false, "display_name": "<display name>" }
  },
  "event_name": "message.text.received"
}
```

| Quan sát | Hệ quả cho SDK |
|---|---|
| Không có `update_id` ở bất kỳ update nào | `offset` không có gì để ack; xem mục 5 |
| `chat_type` là `GROUP`/`PRIVATE`, chữ hoa, cả khi polling | `Chat.isGroup`/`isDirect` so không phân biệt hoa thường |
| Mention là tên hiển thị, có dấu cách: `@Bot icheck /start` | `stripMention`/`parseCommand` nhận cả `account_name` và `display_name`, khớp tên dài trước |
| Ảnh trong nhóm: `message_type: "CHAT_PHOTO"`, mention nằm trong `caption`, `event_name: "message.image.received"` | `mentionFilter` đọc cả `text` và `caption` |
| `date` là mili giây | `Message.date = new Date(date)` |
| Thành công trả `error_code: 0` | Chỉ `ok: false` mới là lỗi |

## 4. Trong nhóm, không tag thì không tới bot

Cùng phiên `listen`, gửi vào nhóm có bot:

| Tin gửi | Có tới bot? |
|---|---|
| `hello` (không tag) | **Không.** Không update nào trong 60 giây |
| `@Bot icheck hello` | Có, `text` giữ nguyên mention |
| `@Bot icheck /start` | Có, và command `start` parse được |
| `@Bot icheck` (chỉ tag) | Có, `command: null` |

Đây là quy tắc của Zalo Bot API, không phải bộ lọc của SDK. Không có cách nào nhận tin nhóm không tag qua Bot API.

## 5. `allowed_updates` bị bỏ qua

```bash
node .tmp/allowed-updates.mjs   # cùng nội dung ở scripts/probe-api.mjs nếu cần chạy lại
```

| Body | Kết quả |
|---|---|
| không có `allowed_updates` | `ok=false error_code=408 "Request timeout"` |
| `allowed_updates: ["message.text.received"]` | `408` |
| `allowed_updates: []` | `408` |
| `allowed_updates: "message.text.received"` (0.2.3) | `408` |
| `allowed_updates: ["not.an.event"]` | `408` |

Cùng một kết quả cho mọi dạng, kể cả tên event rác: tham số được nhận và bỏ qua. Vì vậy SDK giữ format chuỗi của 0.2.3 và ghi rõ trong `PollingOptions` là nó không lọc gì.

## 6. Ảnh: một lệnh một ảnh, và timeout mặc định cũ quá ngắn

| Body gửi `sendPhoto` | Kết quả |
|---|---|
| `photo: "https://…"` | `ok: true`, `message_type: "CHAT_PHOTO"` |
| `photo: ["…", "…"]` | `400` "Parameters are in an invalid format" |
| `photos: ["…", "…"]` | `400` "Either photo (a URL) or a photo file part is required" |

Không có album một lệnh. `sendPhotos()` vì thế gửi từng ảnh, và nhãn `[n/total]` là thứ nối chúng lại.

Timeout: ảnh có URL mà Zalo chưa từng tải về làm lệnh gọi mất khoảng 10 giây (Zalo tải ảnh phía server).

```
default 5s budget    failed in  5013ms -> TimedOut: Timed out
explicit 30s budget  ok     in  9839ms
sau khi nâng lên 15s ok     in 10553ms
```

Vì vậy `DEFAULT_READ_TIMEOUT_MS = 15_000`.

## 7. Điều chưa đo được

- Payload của tin **reply vào tin của bot**. Chưa thu được, nên chưa biết có field quote để nhận diện "đang reply bot" hay không.
- `BASE_URL`: `bot-api.zapps.me` và `bot-api.zaloplatforms.com` trả kết quả giống nhau cho cùng lệnh gọi, nên không đổi host.
- Giới hạn tần suất thật của từng endpoint.
