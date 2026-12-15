# Việc còn tồn

Trạng thái tại commit này: `npm test` xanh (in `smoke ok`, `pack ok`, `bot api ok`), `docs:build` xanh, cây làm việc sạch.
Mỗi mục dưới đây là thứ **cố ý** chưa làm, kèm lý do — không phải thứ bị bỏ quên.

---

## A. Cần chủ dự án quyết

| # | Việc | Vì sao còn tồn | Ảnh hưởng |
|---|---|---|---|
| A1 | ~~**Chưa lên version.**~~ **Đã chốt: 0.3.0.** `package.json` và `package-lock.json` đã lên `0.3.0`, `CHANGELOG.md` chuyển `## Unreleased` thành `## 0.3.0 — 2026-12-15`, PR #3 đang mở vào `main` | Bản minor nên 13 endpoint chỉ `@deprecated`, không xoá | Muốn xoá hẳn thì để dành cho một bản major sau |
| A2 | ~~**13 endpoint ngoài tài liệu.**~~ **Đã chốt bằng API thật (2026-12): cả 13 trả `error_code: 404` — "sai đường dẫn hoặc tên API không hợp lệ" — nên chúng không tồn tại.** Cả 13 method đã được đánh dấu `@deprecated` trong `src/core/Bot.ts`, giữ lại để code 0.2.x còn compile | Bằng chứng tái lập được: `node scripts/probe-api.mjs endpoints` với token thật | Còn lại là quyết định của A1: lên major thì xoá hẳn, lên minor thì giữ `@deprecated` |
| A3 | **Số phận docs song ngữ.** `scripts/translate-docs-vi-to-en.mjs` vẫn còn nhưng `translate-google` không có trong devDependencies | Đo lại: **6** file `docs/en` còn khớp grep tiếng Việt (application, callback-context, command-handler, process-update, send-message, webhook-events), 37 trang mỗi ngôn ngữ. Nhưng khoảng cách thật lớn hơn: 15/37 cặp lệch số heading, nặng nhất `docs/en/n8n.md` (8 heading, 318 từ) thiếu hẳn 5 mục của bản vi (28 heading, 2728 từ) | Cần chọn: bỏ máy dịch để viết tay phần còn thiếu, hay thêm dependency |

---

## B. Khiếm khuyết kỹ thuật, cố ý chưa sửa

| # | Vấn đề | Bằng chứng | Vì sao chưa sửa |
|---|---|---|---|
| B1 | `RequestPayload` mất type safety | `src/request/BaseRequest.ts:26-28`: index signature `... \| unknown` thực chất là `unknown` | Sửa sẽ lộ lỗi ở mọi call site; cần một lượt riêng |
| B2 | `EventMetadata.match` không bao giờ được set | grep `metadata.match` → 0 | `onText` nhận match qua tham số riêng; đổi shape metadata là thay đổi public |
| B3 | `writeTimeout` / `connectTimeout` / `poolTimeout` là field chết | grep ngoài `src/types.ts` → 0 | Xoá là breaking type; TSDoc đã ghi "nhận cho đối xứng" |
| B4 | `Forbidden` không còn được ném ra | grep `new Forbidden` → 0, vì HTTP 403 giờ là `NetworkError` theo tài liệu | Class vẫn export; `catch (e instanceof Forbidden)` sẽ không khớp nữa. Đã ghi CHANGELOG, chỉ xoá được ở major |
| B5 | `SendPhotoOptions` thừa `parse_mode` / `text_styles` | `sendPhoto` không forward hai field này (grep 0) | Siết type là breaking cho object literal đang truyền |
| B6 | `Message.fromApi` thiếu `date` thì lấy `Date.now()` | `src/models/Message.ts:119` | Bỏ đi thì payload lỗi không có timestamp; bản Python ném `KeyError`. Đây là chỗ chọn "dễ sống" thay vì đúng |
| B7 | `updatedAt` khác kiểu giữa hai model | `WebhookInfo` là `string`, `WebhookResultModel` là `number` | Đổi là breaking; đã thêm `updatedAtMs` cho cả hai |
| B8 | `readWebhookBody` bỏ qua chunk lạ và không tính vào `maxBodyBytes` | nhánh `else` rỗng trong `src/webhook/index.ts` | Gần như không xảy ra với `node:http`; sửa cần chọn ném lỗi hay decode |
| B9 | `getUpdates` gửi 3 param ngoài tài liệu; cơ chế offset dựa trên `update_id` **không có trong tài liệu** | `src/api/bot.ts`; tài liệu 0 lần `update_id` | Client Python của chủ API cũng gửi 3 param này nên bỏ có thể mất tính năng. Cần chốt với Zalo |
| B10 | `dropPendingUpdates` vẫn nằm trong type nhưng không gửi | `src/core/options.ts:210` | Xoá là breaking; docs đã ghi "nhận để tương thích, không gửi" |
| B11 | `sendPhotos` tự chèn `[i/n]` vào caption | helper ngoài tài liệu | Đổi format sẽ phá người đang dùng |
| B12 | Không validate `text` 1–2000, caption, HTTPS, dung lượng | — | Chặn cứng ở client sẽ phá người đang chạy được; server đã trả 400/431… |
| B13 | 10 endpoint chưa xác minh trả `true` khi "không ném lỗi" | sau khi sửa `Boolean(result)` | `true` nghĩa là request không lỗi, **không** phải server xác nhận đã làm |
| B14 | `reply_to_message_id` gửi đi dù tài liệu 0 lần nhắc | 5 endpoint | Client Python của chủ API có gửi; bỏ sẽ mất tính năng reply |

---

## C. Khoảng trống test

| # | Lỗ | Vì sao |
|---|---|---|
| ~~C1~~ | ~~Chưa test trên Node 18 thật~~ **Đã đóng:** CI chạy matrix `[18, 20]` và cả hai leg xanh, nên `engines: >=18` có bằng chứng |
| ~~C2~~ | ~~i18n chỉ kiểm "hai lần gọi khác nhau"~~ **Một phần:** đã kiểm nội dung khoá `test.accountName` (nội suy `{value}` có mặt và placeholder bị thay), nhưng chưa kiểm từng khoá trong bảng |
| C3 | `updatedAt` string vs number đang bị pin như hiện trạng | Pin sự mâu thuẫn, không pin hợp đồng |
| C4 | ~~Payload của 10 endpoint chưa xác minh không được khoá~~ **Không còn cần:** cả 13 endpoint đã chứng minh không tồn tại (404), nên `MockRequest` chỉ dùng để kiểm phần boolean-return của code cũ |
| C5 | Upload chỉ tồn tại ở `FetchRequest` | Transport tự viết (subclass `BaseRequest`) không có multipart — đúng thiết kế nhưng là giới hạn |
| C6 | ~~Chưa xác minh tin trong nhóm không tag có tới bot hay không~~ **Đã xác minh 2026-12: không tới.** Gửi `hello` trần trong nhóm không sinh update nào; chỉ `@Bot icheck …` mới tới | Bằng chứng ở `API_GAP_REPORT.md` §9.4. Đây là giới hạn của Zalo, không phải lỗi SDK |
| C7 | **Chưa xác minh reply vào tin của bot có field quote hay không.** Payload chưa có trường nào đánh dấu tin được reply | Cần người dùng reply vào tin bot, rồi so payload với tin thường |

---

## D. Đóng gói và hạ tầng

| # | Việc | Lý do |
|---|---|---|
| D1 | Không có build ESM kép | Nhánh `import` trỏ vào CJS: chạy được nhưng bundler không tree-shake. Cần build 2 output + `exports` hai nhánh |
| D2 | Không có sourcemap | `files` không kèm `src/`, nên map sẽ trỏ vào file không tồn tại |
| D3 | Tarball **61.5 kB** (unpacked 234.5 kB, 71 file, đo lại sau đợt sửa này; trước đó 58.2 kB) vì TSDoc nằm cả trong `.js` | Đã thử `removeComments: true`: giảm mạnh nhưng mất docs trong `.d.ts` → mất IntelliSense, nên giữ |
| D4 | `prepare` trong manifest làm npm 11 in cảnh báo `install-scripts` | Cần `prepare` để `npm i github:...` không ra package rỗng. Nếu npm tương lai thực thi nó cho dependency registry thì cài sẽ hỏng, vì tarball không có `src/` |
| D5 | `scripts/translate-docs-vi-to-en.mjs` là lệnh chết | Thiếu `translate-google` (xem A3) |
| D6 | `.tmp/zalo-bot-docs-vi.md` không commit | Là tài liệu của Zalo, giữ ngoài git. Hệ quả: các báo cáo tham chiếu tới file không có trong repo |

---

## Thứ tự đề xuất

1. **A1** trước, vì nó chốt luôn A2 và B4/B7/B10 — có major thì mới xoá được.
2. **B9** vì đây là câu hỏi kỹ thuật duy nhất còn treo với Zalo.
3. **C1, C2** rồi **D1**.


---

## E. Vòng review độc lập trên PR #3

Bốn reviewer riêng biệt, không chia sẻ kết luận với nhau, mỗi người tự đọc code và tự chạy kiểm chứng, rồi tự đăng nhận xét lên PR. Kết quả: 3 REQUEST CHANGES, 1 APPROVE kèm lưu ý.

| Vấn đề họ tìm ra | Trạng thái |
|---|---|
| **Webhook không gọi `getMe()`** nên `update.command` và `mentionFilter()` không tham số im lặng sai: command không chạy, mention filter trả `false` và lọc mất tin nhóm. Hai reviewer độc lập cùng tìm ra | **Đã sửa**: `createWebhookHandler` gọi `bot.initialize()` trước khi xử lý, lỗi handshake chỉ báo qua `onError` chứ không làm mất event. Có test chạy qua HTTP thật, và test đó đã được kiểm bằng mutation |
| `mentionFilter()` không tham số trả `false` khi chưa có `cachedUser` | **Đã sửa**: chưa biết tên thì khớp mọi `@mention` thay vì bỏ hết |
| `setWebHook(url, options)` siết type thành bắt buộc `options.secret_token`, làm code TypeScript 0.2.x không compile | **Đã sửa**: để `options?` và `secret_token?` ở type; thiếu secret vẫn bị chặn lúc chạy như `setWebhook` |
| `API_GAP_REPORT.md` để nguyên `display_name` thật và `message_id` thật của một người dùng | **Đã sửa**: che hết id và tên |
| README/READMEvi trỏ `./dist/test/*.js` không tồn tại | **Đã sửa**: `./dist-test/test/*.js`, đã chạy thật để chắc chắn tồn tại |
| CI chỉ chạy Node 20 dù `engines: >=18`; PR sửa 36 file docs mà CI không build docs; chạy 2 lần mỗi push | **Đã sửa**: matrix 18/20, thêm `docs:build` trên leg Node 20, thêm `concurrency` |
| `BaseRequest.readTimeout` ghi "seconds" trong khi transport dùng milliseconds | **Đã sửa** chú thích, nêu rõ `RequestOptions.readTimeout` mới là seconds |
| Ví dụ docs gọi `stripMention(text)` không tên nên trả `"icheck hello there"` | **Đã sửa** ví dụ, thêm ghi chú |
| `.env.example` thiếu biến webhook và API URL | **Đã sửa**, kèm ghi rõ biến nào SDK đọc và biến nào chỉ script đọc |
| `WebhookPayload` đổi thành optional hết field (`src/models/Update.ts`) | **Chấp nhận**: payload thật là `{ event_name, message }` nên type bắt buộc `result` sẽ nói sai. Đã ghi trong CHANGELOG; code nào đọc `payload.result.message` phải thêm kiểm tra |
| `Message.bot` non-enumerable nên `{ ...message }` mất `bot` và `replyText()` ném lỗi | **Chấp nhận**: đây là giá của việc không để token rò vào log. Đã ghi trong CHANGELOG |
| `allowed_updates` gửi dạng JSON array mà tài liệu Zalo không nhắc | **Chưa kiểm chứng**: chưa thấy tài liệu nào xác nhận; xem mục L7 |
| Bốn mutation sống trong bộ test: nhánh `"direct"` của `Chat.isDirect`, nội suy `{value}` của `t()`, precedence `chat_type` > `type`, `sleepWithAbort` bỏ abort | **Sửa một phần**: thêm test cho `"direct"` và precedence. Hai cái còn lại vẫn hở |

### Vòng 2 — sau khi 4 reviewer đọc PR

Đã sửa hết các mục họ nêu, trừ những chỗ ghi rõ là chấp nhận:

- Mention: chuẩn hoá khoảng trắng hai phía, biên Unicode (`@Botọ`, `@Bot-x`), không bóc mention của người khác khi đã biết tên, `mentionFilter("")` ném lỗi, cache giới hạn 50.
- `sendPhotos`: trim caption, `PhotoBatchError` kèm `sent`, phần tử không phải string → `BadRequest` có số thứ tự.
- `Chat`: `chat_type` rỗng không thắng `type`, cả hai được trim.
- `WebhookPayload` trả lại `ok`/`result` required; thêm `WebhookEvent` cho body trần.
- `allowed_updates`: xác minh bằng API thật (cả 5 dạng trả cùng 408) → trả về format chuỗi 0.2.3, ghi rõ là không lọc gì.
- Docs: `on.md` signature `stripMention`, `set-webhook.md` tham số thứ hai là bắt buộc, README nói rõ `--env-file` cần Node 20.6+.
- Báo cáo: `API_EVIDENCE.md` mới (mọi số 404/timeout kèm lệnh tái lập), ghi chú cột `file:dòng` lệch sau refactor và sửa 7 tham chiếu cụ thể, A3 (6 file chứ không phải 10, nêu khoảng cách `n8n.md`), D3 (61.5 kB).
- Test: bỏ assertion tautology và assertion chết, thay 5 chỗ `sleep(20)` bằng `waitFor`, thêm test nội suy `t()` và `sleepWithAbort` bị abort (cả hai đã kiểm bằng mutation), thêm test hành vi cho timeout mặc định bằng HTTP server thật.

Còn lại, không sửa vì đổi hành vi hoặc ngoài phạm vi:

- `Message.bot` non-enumerable vẫn làm `{ ...message }` mất `bot`; đã ghi trong CHANGELOG và trong thông báo lỗi của `replyText()`.
- `BotEvent`/`BotErrorContext` union mọc thêm thành viên: additive nhưng `switch` exhaustive của consumer phải xử lý.
- 6 trang `docs/en` còn lẫn tiếng Việt, và `docs/en/n8n.md` thiếu 5 mục so với bản vi.
- Payload của tin reply vào tin bot vẫn chưa thu được.