# Đối chiếu SDK với tài liệu chuẩn của Zalo

Nguồn: `zalo-bot-docs-vi.md` (1914 dòng, tải 2026-12-13, docs 0.2.0-61) — bản sao ở `.tmp/zalo-bot-docs-vi.md`.
Code: `src/**`, tham chiếu theo `file:dòng`.
Cách làm: 5 agent độc lập đọc từng cụm endpoint rồi đối chiếu với code; tác giả tự kiểm lại các điểm nghiêm trọng nhất bằng cách đọc trực tiếp tài liệu.

> **Về cột `file:dòng`:** các số dòng được ghi khi `Bot.ts` còn hơn 1000 dòng. Sau khi tách thành `src/api/*` và `src/runtime/*`, **tên file vẫn đúng nhưng số dòng đã lệch**, có chỗ vượt quá độ dài file. Muốn xác vị trí hiện tại thì grep theo tên function trong cột ghi chú, đừng tin số dòng. Phần trích **tài liệu Zalo** (cột nguồn) thì vẫn chính xác.
>
> **Về bằng chứng đo trên API thật:** bảng §9 và mọi con số endpoint 404 / timeout nằm ở [`API_EVIDENCE.md`](./API_EVIDENCE.md), kèm lệnh chạy lại. Test trong `test/bot-api.ts` chỉ chứng minh SDK gửi và map đúng, không chứng minh server trả gì.


Ký hiệu mức: **S** = nghiêm trọng (hỏng hoặc trả sai), **M** = vừa (sai hành vi trong điều kiện thật), **L** = nhẹ (thiếu validate/tiện ích).

---

## 1. Nghiêm trọng

| # | Vấn đề | Tài liệu (dòng) | Code (file:dòng) | Cách sửa |
|---|---|---|---|---|
| S1 | **Sai host API.** Doc dùng `https://bot-api.zaloplatforms.com`, code dùng `bot-api.zapps.me`. `zapps.me` là host của trang docs, không phải API | 89, 108, 114, 174, 228, 298, 366, 458, 505, 552, 718, 797, 853, 923, 1008 | `src/constants.ts:1` → `src/core/Bot.ts:74` | Đổi `BASE_URL` thành `https://bot-api.zaloplatforms.com`. **Cần xác nhận bằng token thật** vì client Python của chủ API lại dùng `zapps.me` |
| S2 | **`secret_token` là bắt buộc**, code để tuỳ chọn và bỏ hẳn key khi rỗng | 333 (`Bắt buộc: true`, 8–256 ký tự) | `src/core/options.ts:130`, `src/api/webhook.ts:24-30`, `src/core/helpers.ts:136-142` | Bắt buộc tham số; validate 8–256; ném lỗi rõ ràng thay vì để server trả 400 |
| S3 | **`sendChatAction` trả `false` khi thành công.** Doc: response chỉ `{ "ok": true }`, không có `result`; `post()` trả `json.result` = `undefined`; `Boolean(undefined)` = `false` | 1043-1046 | `src/core/Bot.ts:205`, `src/api/messages.ts:147`, `src/request/BaseRequest.ts:68` | Trả `true` khi `ok !== false` thay vì `Boolean(result)` |
| S4 | **403 và 404 bị map ngược nghĩa.** Doc: 403 = "Internal server error — thử lại sau"; 404 = "Not found — sai đường dẫn hoặc tên API". Code: 403 → `Forbidden` (không retry), 404 → `InvalidToken` | 1481, 1482 | `src/request/BaseRequest.ts:150-156` | 404 → `BadRequest`/`NetworkError`; 403 → lỗi tạm thời có thể retry. Lưu ý ai đang `catch (e instanceof InvalidToken)` cho 404 sẽ đổi hành vi |

---

## 2. Vừa

| # | Vấn đề | Tài liệu (dòng) | Code (file:dòng) | Cách sửa |
|---|---|---|---|---|
| M1 | **`getUpdates` không truyền `timeout` thì client abort sau 5 giây** trong khi server long-poll 30 giây mặc định → `TimedOut` giả mỗi lần gọi trực tiếp | 257 (mặc định 30s) | `src/api/bot.ts:49` (`(params.timeout ?? 0) + 5`) | `(params.timeout ?? DEFAULT_POLL_TIMEOUT_SECONDS) + 5` |
| M2 | `sendChatAction` chỉ có `typing` trong hằng số, doc còn `upload_photo` | 1039 | `src/constants.ts:6-8` | Thêm `UPLOAD_PHOTO` |
| M3 | **Gửi tham số không có trong tài liệu**: `drop_pending_updates` ở `setWebhook` và `deleteWebhook` (doc: 0 lần xuất hiện; `deleteWebhook` còn ghi "không yêu cầu tham số đi kèm") | 330-333, 482 | `src/core/Bot.ts:352`, `:361-363` | Bỏ khỏi payload |
| M4 | **Gửi `reply_to_message_id` ở 5 endpoint** nhưng tài liệu: 0 lần xuất hiện | — | `src/api/messages.ts:41, 64, 79, 92, 108` | Cần quyết: client Python có gửi trường này, docs thì không. Giữ nhưng ghi rõ "ngoài doc", hoặc bỏ |
| M5 | **Mất `requestOptions`** khi gọi `setWebhook(url, { secretToken }, options)` — nhánh object chỉ spread tham số 2 | — | `src/core/Bot.ts:341-344` | Gộp `{ ...secretTokenOrOptions, ...options }` |
| M6 | **Lỗi không retry được bị retry.** 410/422/423/424/425/428/429/431/432/433 đều rơi vào `NetworkError`, mà `network_error` nằm trong `retryOn` mặc định → gửi lại ảnh sai, file quá lớn, hết quota | 1484-1494 | `src/request/BaseRequest.ts:160`, `:235` | Thêm nhánh cho các mã này, đánh dấu không retry; hoặc chỉ retry 5xx/timeout |
| M7 | **Message dựng từ fallback mất dữ liệu**: không set `caption`, `file_name`, `file_size`, `voice_url`; `messageType` cứng `"CHAT_MESSAGE"` dù doc có `CHAT_FILE`… | 986-996, 1155 | `src/core/Bot.ts:919-947` | Map đủ field từ `result`, lấy `message_type` từ payload |
| M8 | **Không có event cho file/link/unsupported.** Doc có `message.file.received`, `message.link.received`, `message.unsupported.received` | 1097, 1173 | `src/core/options.ts:133-139` (`BotEvent`), `src/models/Update.ts:34-61` | Thêm `"file"`, `"link"`, `"unsupported"` và map theo `fileUrl`/`linkUrl` |
| M9 | `message.unsupported.received` là sự kiện hợp lệ nhưng bị coi là lỗi parse (không có `message`) | 1097, 1173 | `src/core/Bot.ts:653-660` | Dispatch riêng, không báo `payload_parse` |
| M10 | `WebhookPayload` khai báo envelope `{ok, result}` trong khi payload thật là **trần** `{event_name, message}` | 1093-1098, 1104-1147 | `src/models/Update.ts:12-20` (type), `:76` (comment) | Sửa type + comment cho khớp payload trần |
| M11 | Webhook handler **không xác thực secret theo mặc định**; doc dặn xác thực trước khi xử lý | 1058, 1062 | `src/webhook/index.ts:120-126` | Bắt buộc `secretToken`, hoặc cảnh báo rõ khi tạo handler thiếu secret |
| M12 | `caption: ""` vẫn được gửi, trong khi doc yêu cầu 1–2000 ký tự | 764, 971 | `src/core/Bot.ts:267`, `src/models/Message.ts:136-137` | `caption || undefined` (như `sendFile`) |
| M13 | **Không hỗ trợ upload tệp.** Doc cho `photo`/`voice`/`file` là String **hoặc** File (multipart); SDK chỉ nhận URL | 763, 889-892, 967-973 | `src/request/FetchRequest.ts:42-49` (luôn JSON) | Thêm nhánh multipart, hoặc ghi rõ SDK chỉ hỗ trợ URL |
| M14 | `sendFile`/`sendVoice` gửi `reply_to_message_id`, không có trong doc | 965-971, 886-890 | `src/api/messages.ts:63, 106` | Như M4 |

---

## 3. Nhẹ

| # | Vấn đề | Tài liệu | Code | Ghi chú |
|---|---|---|---|---|
| L1 | `WebhookInfo.updatedAt` là `string`; doc là number ms | 538 | `src/models/WebhookInfo.ts:22` | Đổi kiểu là **breaking**; đã có `updatedAtMs` nên giữ `updatedAt` + ghi chú |
| L2 | `messageType` mặc định `"CHAT_MESSAGE"` không nằm trong danh sách của doc | 1155 | `src/models/Message.ts:65` | Doc tự thiếu `CHAT_FILE`; để optional thay vì bịa default |
| L3 | Không validate độ dài/định dạng: `text` 1–2000, `caption` 1–2000, secret 8–256, `url`/`voice_url` phải HTTPS, voice ≤16MB, file ≤20–50MB | 583, 764, 333, 332, 889, 977 | `src/core/Bot.ts`, `src/webhook/index.ts` | Thêm validate sớm để lỗi rõ ràng hơn 400/428/431-433 |
| L4 | Gửi đồng thời `parse_mode` + `text_styles`; doc nói `parse_mode` thắng và hai thứ không kết hợp được | 593 | `src/core/Bot.ts:238-239` | Nếu có `parse_mode` thì bỏ `text_styles` |
| L5 | `SendPhotoOptions`/`SendStickerOptions` thừa `parse_mode`/`text_styles` nhưng không forward | 762-764, 827-828 | `src/core/options.ts:56-58` | Tách interface riêng |
| L6 | `sendPhotos` tự chèn tiền tố `[i/n]` vào caption | not in doc | `src/core/Bot.ts:297-321` | Ghi rõ là tiện ích, hoặc bỏ tiền tố |
| L7 | `offset`/`limit`/`allowed_updates` không có trong doc; `offset` lại dựa vào `update_id` cũng không có trong doc (0 lần xuất hiện) → logic khử trùng lặp không bao giờ chạy | 255-257 | `src/api/bot.ts`, `src/models/Update.ts` | **Đã xác minh bằng API thật:** payload không có `update_id`; và `allowed_updates` thì API nhận mọi dạng rồi bỏ qua (không value, array, array rỗng, chuỗi phân cách phẩy, và cả tên event rác đều trả cùng một `408` idle). Giữ format chuỗi của 0.2.3, ghi rõ trong `PollingOptions` là không lọc gì |
| L8 | 13 endpoint code gọi mà doc không nhắc: `editMessageText`, `deleteMessage`, `pinMessage`, `unpinMessage`, `banChatMember`, `unbanChatMember`, `promoteChatAdmin`, `demoteChatAdmin`, `setChatKeyboard`, `deleteChatKeyboard`, `uploadFile`, `getFileInfo`, `getFileDownloadUrl` | not in doc | `src/core/Bot.ts` | **Đã xác minh: cả 13 endpoint trả `error_code: 404` = "sai đường dẫn hoặc tên API không hợp lệ" → không tồn tại.** Cả 13 method đã đánh dấu `@deprecated`, giữ lại để code cũ còn compile |
| L9 | `deleteWebhook` trả `boolean`, mất `url`/`updated_at` mà sample response có | 456 (True) vs 487-493 (object) | `src/core/Bot.ts:364-365` | Doc tự mâu thuẫn; trả object vẫn truthy sẽ dung hoà cả hai |
| L10 | Text lỗi trỏ `https://bot.zapps.vn/docs/create-bot/` | Doc dùng `bot.zapps.me` | `src/i18n/messages.ts:43, 66` | Đổi domain |

---

## 4. Tài liệu tự mâu thuẫn (không quy lỗi cho code)

1. `timeout` của getUpdates: bảng ghi kiểu **String** (dòng 257) nhưng sample gửi số `30` (241, 250). Code gửi number — khớp sample.
2. `deleteWebhook`: dòng 456 nói trả `True`, sample 487-493 là object.
3. `sendSticker`: ví dụ cURL ở dòng 815 lại trỏ `/sendPhoto`; URL chính thức (797) và sample JS (809) là `/sendSticker`. Code đúng.
4. `message_type`: dòng 1155 liệt kê `CHAT_TEXT/PHOTO/STICKER/VOICE/LINK` nhưng thiếu `CHAT_FILE` dù có `message.file.received` và response `sendFile` dùng `CHAT_FILE` (991).
5. `caption` được khai báo hai lần trong mục Message (1160 và 1171) với nghĩa khác nhau.
6. Mục Webhook không quy định status/body bắt buộc cho endpoint, chỉ có ví dụ code.

## 5. Chỗ agent suy diễn quá — tôi bác

- **"`sendPhoto` sai thứ tự tham số"**: bảng Parameters của doc là mô tả HTTP body, không phải chữ ký hàm. Cả SDK lẫn client Python đều dùng `(chat_id, caption, photo)`. **Không phải lỗi**, giữ nguyên.
- **"`secret_token` optional là sai"**: đúng theo chữ của doc (bắt buộc), nhưng cần cân nhắc trước khi biến thành lỗi ném ra — xem mục 6.

## 6. Cần bạn quyết trước khi sửa

| # | Câu hỏi | Vì sao cần hỏi |
|---|---|---|
| Q1 | Đổi `BASE_URL` sang `bot-api.zaloplatforms.com`? | Doc mới (2026-12) nói vậy; client Python của chủ API lại dùng `zapps.me`. Đây là thay đổi ảnh hưởng **mọi** request. Không có token để thử thật |
| Q2 | `secret_token` nên **bắt buộc và ném lỗi** khi thiếu, hay giữ optional? | Doc ghi bắt buộc; làm bắt buộc sẽ khiến `setWebhook(url)` ném lỗi ở client thay vì để server trả 400 |
| Q3 | Có bỏ `reply_to_message_id` không? | 0 lần trong doc, nhưng có trong client Python và có thể đang được người dùng dựa vào để reply |
| Q4 | Đổi cách map lỗi sang `error_code` (thay vì HTTP status)? | Doc mô tả lỗi qua `error_code`; code dựa vào HTTP status. Không rõ API trả cái nào — an toàn nhất là đọc cả hai, nhưng đó là viết lại `mapErrorFromResponse` |

## 7. Thứ tự sửa đề xuất (sau khi chốt mục 6)

1. S3 (`sendChatAction` trả sai) — lỗi rõ ràng, không cần quyết định.
2. M1 (`readTimeout` 5s) — một dòng, ảnh hưởng polling thật.
3. M5 (`options` bị rơi) — một dòng, lỗi do chính đợt sửa trước.
4. M3, M12 (bỏ `drop_pending_updates`, bỏ `caption: ""`).
5. M6 (không retry lỗi không retry được).
6. M7, M8, M9 (fallback + event file/link/unsupported).
7. M10, M11 (type webhook + bắt buộc secret).
8. S1, S2, Q3, Q4 theo quyết định của bạn.

---

## 8. Tiến độ sửa

**Quyết định đã chốt:**

- **Q1 (host)**: giữ `https://bot-api.zapps.me`. Kiểm bằng token rác: cả hai host trả `http=200 {"ok":false,"description":"Unauthorized","error_code":401}` → cùng backend. Không đổi.
- **Q2 (secret)**: bắt buộc, ném lỗi sớm tại client (8–256 ký tự).
- **Q3 (`reply_to_message_id`)**: giữ. Tài liệu không nhắc nhưng client Python của chủ API có gửi; bỏ đi sẽ làm hỏng tính năng reply mà người dùng có thể đang dùng. Ghi rõ là ngoài tài liệu.
- **Q4 (map lỗi)**: đọc `error_code` trước, HTTP status chỉ là fallback — vì lần gọi thật cho thấy API trả lỗi trong HTTP 200.

**Đã sửa (đợt 1):**

| Mục | Sửa gì | Test khoá |
|---|---|---|
| S3 | `sendChatAction` trả `true` khi API đáp `{ ok: true }` | bẻ thành `false` → fail |
| S4 | `error_code` 401→`InvalidToken`, 404→`BadRequest`, 403/503→`NetworkError`, còn lại → `ApiError` kèm mã; HTTP 403/404 map lại đúng nghĩa tài liệu | bỏ `case 401` → fail; 404/403 kỳ vọng đổi theo doc |
| M1 | `readTimeout` mặc định 35s khi không truyền `timeout` | bẻ về `0` → fail (`got 5`) |
| M3 | Bỏ `drop_pending_updates` khỏi payload `setWebhook`/`deleteWebhook`; `deleteWebhook` gửi body rỗng và trả `true` | bẻ payload → fail |
| M5 | `setWebhook(url, {…}, options)` gộp cả `options`, không rơi `requestOptions` | — |
| S2 | `secretToken` bắt buộc; validate 8–256 | bỏ check độ dài → fail |
| M12 | `caption: ""` không còn được gửi ở `sendPhoto` | bẻ → fail |

**Còn lại (đã cân nhắc và chủ động không sửa):**

| Mục | Vì sao dừng |
|---|---|
| S1 (host) | Đã kiểm bằng token rác: hai host trả giống hệt nhau, cùng backend. Giữ `zapps.me` |
| Q3 (`reply_to_message_id`) | Giữ: client Python của chủ API có gửi, tài liệu thì không. Bỏ sẽ làm hỏng tính năng reply |
| L3 (validate độ dài/định dạng) | Không thêm chặn cứng: `text` > 2000 hay caption dài sẽ ném lỗi ở client, phá người dùng đang chạy được. Để server trả `400` như hiện tại, ghi ở docs |
| L5 (`SendPhotoOptions` thừa `parse_mode`) | Chỉ dư field trong type, không gửi đi. Sửa sẽ phá object literal đang truyền |
| L6 (`sendPhotos` chèn `[i/n]`) | Là helper ngoài tài liệu; đổi format caption sẽ phá người đang dùng |
| L7 (`offset`/`update_id`) | Tài liệu không có `update_id`; cần chốt với Zalo trước khi bỏ hay giữ. Hiện vô hại (chỉ là `undefined`) |
| L9 (`deleteWebhook` trả `true`) | Tài liệu tự mâu thuẫn (dòng 456 nói `True`, sample là object). Trả `true` khớp câu chữ |
| `unsupported` trong `BotEvent` | Không thêm vào `BotEvent` vì callback cần `Message`; thay bằng `bot.onUpdate()` xem được event thô |

**Đã sửa (đợt 1)** — commit `8034159`: S3, S4, M1, M3, M5, S2, M12.
**Đã sửa (đợt 2)** — commit `2bef4df`: M8, M9 (qua `onUpdate`), M7, M10, M11, M2, L4, L10.
**Đã sửa (đợt 3)** — commit `55f7649`: M13 (upload multipart) + trang docs `sendFile` vi/en (trước đó **không có trang nào** cho API này) và bổ sung dạng upload cho `sendPhoto`/`sendVoice`.

---

## 9. Xác minh bằng API thật (token thật, 2026-12)

Chạy `scripts/probe-api.mjs` với bot thật, và một phiên `listen` bắt payload thô từ nhóm. Đây là các điểm **không còn suy đoán**.

### 9.1 Mười ba endpoint ngoài tài liệu: không tồn tại

Mỗi endpoint gọi với `chat_id: "0"` để không tạo/sửa/khoá gì. Cả 13 đều trả `error_code: 404` — theo tài liệu Zalo, 404 nghĩa là "sai đường dẫn hoặc tên API không hợp lệ":

```
editMessageText     404     deleteMessage       404
pinMessage          404     unpinMessage        404
banChatMember       404     unbanChatMember     404
promoteChatAdmin    404     demoteChatAdmin     404
setChatKeyboard     404     deleteChatKeyboard  404
uploadFile          404     getFileInfo         404
getFileDownloadUrl  404
```

Kết luận: chưa bao giờ chạy được. Giữ lại method để code 0.2.x còn compile, đánh dấu `@deprecated` cả 13.

### 9.2 `getWebhookInfo`: `updated_at` là number

```json
{ "ok": true, "result": { "url": "", "updated_at": 1788973053943 }, "error_code": 0 }
```

Model khai `updatedAt: string` là sai kiểu. `updatedAtMs` đọc đúng. Không đổi kiểu `updatedAt` vì đó là breaking change; đã ghi rõ trong docs.

### 9.3 Payload thật khi polling

```json
{
  "message": {
    "chat": { "id": "zgr-…", "chat_type": "GROUP" },
    "text": "@Bot icheck /start",
    "message_id": "<message-id>",
    "date": 1797348844470,
    "message_type": "CHAT_TEXT",
    "from": { "id": "<user-id>", "is_bot": false, "display_name": "<display name>" }
  },
  "event_name": "message.text.received"
}
```

Các điểm code phải khớp:

| Quan sát | Hệ quả |
|---|---|
| Không có `update_id` ở bất kỳ update nào | `offset`/khử trùng lặp không bao giờ chạy. SDK vẫn kiểm tra trước khi cộng, docs đã ghi rõ |
| `chat_type` là `GROUP`/`PRIVATE` chữ hoa, cả khi polling | `Chat.isGroup`/`isDirect` so không phân biệt hoa thường; comment cũ "polling dùng `type`" là sai |
| Mention là **tên hiển thị**, có dấu cách: `@Bot icheck /start` | Trước đây `bot.command("start")` không bao giờ chạy trong nhóm. Nay bỏ mention theo cả `account_name` và `display_name`, khớp tên dài trước |
| Ảnh trong nhóm: `message_type: "CHAT_PHOTO"`, mention nằm trong `caption`, `event_name: "message.image.received"` | `mentionFilter` phải đọc cả `caption`; `filters.TEXT` vẫn chỉ đúng với `text` |
| `date` là mili giây | `Message.date = new Date(date)` — đúng |
| Thành công trả `error_code: 0` | Chỉ nên coi `ok: false` là lỗi, không phụ thuộc `error_code` khác 0 |

### 9.4 Nhóm: chỉ mention mới được giao (đã thử, không phải suy đoán)

Gửi vào nhóm (bot đang ở trong nhóm, không có webhook, polling thật):

| Tin gửi | Có tới bot? |
|---|---|
| `hello` (không tag) | **Không.** Không có update nào xuất hiện trong ~60 giây polling |
| `@Bot icheck hello` | Có — `text: "@Bot icheck hello"` (mention nằm nguyên trong text, Zalo không gửi field đánh dấu mention) |
| `@Bot icheck /start` | Có — và **command `start` parse được** sau khi sửa mention |
| `@Bot icheck` (chỉ tag, không nội dung) | Có — `text: "@Bot icheck"`, `command: null` |

Kết luận: trong nhóm, `update_id`, `/start` trần, hay gọi tên bot đều **không được Zalo gửi tới**. Đây là giới hạn nền tảng, SDK không thể vượt qua. Cách dùng đúng: `mentionFilter("Bot icheck")` để lọc, và mention được bóc tự động nên `bot.command("start")` vẫn chạy.

Còn mở: chưa thu được payload của tin **reply vào tin bot** (bảng trên chưa có dòng đó), nên chưa biết payload có field quote để phân biệt "reply chính bot" hay không.

### 9.5 Gửi ảnh: một lệnh một ảnh, và timeout mặc định cũ quá ngắn

Ba lần gọi `sendPhoto` với API thật:

| Body | Kết quả |
|---|---|
| `photo: "https://…"` | `ok: true`, `message_type: "CHAT_PHOTO"` |
| `photo: ["…", "…"]` | `error_code: 400` — "Parameters are in an invalid format" |
| `photos: ["…", "…"]` | `error_code: 400` — "Either photo (a URL) or a photo file part is required" |

Kết luận: **không có album**. `sendPhotos()` chỉ có thể gửi từng ảnh một, nên nhãn `[n/total]` là thứ duy nhất nối các tin lại; thêm `showIndex: false` cho ai không muốn nhãn.

Lỗi thứ hai tìm được khi test chính việc gửi ảnh: một URL mà Zalo chưa từng tải về làm lệnh gọi mất **~10 giây** (Zalo tải ảnh ở phía server). Timeout mặc định của transport là **5 giây**, nên lệnh gửi hợp lệ bị huỷ:

```
default 5s budget      : failed in  5013ms -> TimedOut: Timed out
explicit 30s budget    : ok     in  9839ms
```

Sau khi nâng mặc định lên 15 giây, cùng URL mới đó đi qua được ở 10553ms. Vì vậy `DEFAULT_READ_TIMEOUT_MS = 15_000` và được export.





