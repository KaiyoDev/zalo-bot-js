# Kế hoạch cải cách `zalo-bot-js` — v2

> Trạng thái: **chỉ là kế hoạch**, chưa sửa một dòng source nào trong `src/`.
> Khác v1 ở chỗ: đã có 5 lượt quét độc lập (transport, runtime, models, packaging, compat) và **ràng buộc mới của chủ dự án: không được phá vỡ người dùng bản 0.2.x**.

---

## Trạng thái thi công

| Pha | Trạng thái | Bằng chứng |
|---|---|---|
| 1 — Lưới an toàn | **Xong** | `npm test` in `bot api ok` (trước: im lặng, exit 0). Mutation 1 (sai kỳ vọng dispatch) → exit 1. Mutation 2 (bỏ fixture getUpdates) → pass, chứng minh `abort` đã đánh thức được `post`. Mutation 3 (bỏ `stopPolling`) → watchdog `process.exit(1)` sau **30 s** (đúng ngưỡng `30_000` trong test; con số "1 s" ở bản v2 là do tôi thử trên bản copy đã hạ ngưỡng xuống 1.5 s). Thêm `.github/workflows/ci.yml` |
| 2 — Lỗi ổn định B1–B10 | **Xong 10/10** | B1 lưới an toàn (`888c11f`); B2, B3, B4 (`e638415`); B5, B6, B9, B10 + rò token (`af7b155`); B7, B8 (`39ee5f6`). Mỗi lỗi có test fail trước khi sửa; B7/B8 dùng HTTP server cục bộ và mutation test để chứng minh |
| 3 — Lỗi sử dụng U1–U6 + additive E1–E8 | **Xong (E7 bỏ có lý do)** | U1–U6 + `exports` (`078832c`); đối chiếu bản Python (`1820066`); E1–E4 (`e5dfcd4`); E5, E6, E8 (`c387ee5`). Mọi mục đều có bảng đối chiếu code cũ vs mới. **E7 (ChatType) bỏ**: bản Python không có enum chat type, bằng chứng duy nhất là chuỗi `"PRIVATE"` trong fixture test — đoán literal sẽ tệ hơn là để nguyên |
| 4 — Chẻ `Bot.ts` | **Một phần** | `af56be7`: tách 38 khai báo type → `src/core/options.ts`, 10 helper module-level → `src/core/helpers.ts`. `Bot.ts` 1139 → 862 dòng. Chứng minh không phá: export list (33 value), 10 error class và `Object.getOwnPropertyNames` của cả 15 class prototype **giống hệt** trước/sau; `bot-api.ts` xanh mà không sửa một assert nào. **Chưa làm:** tách thân 24 endpoint sang `api/*.ts` (xem ghi chú dưới) |
| 5 — Đóng gói và docs | **Đóng gói xong, docs chưa** | `a48a15a`. `npm pack` từ 64 file (18 file rác) xuống **46 file**: 42 file thư viện + LICENSE + 2 README + package.json. Entry point chuyển `dist/src/index.js` → `dist/index.js`; an toàn vì `exports` map đã chặn deep import sẵn (đã kiểm: `ERR_PACKAGE_PATH_NOT_EXPORTED`). `tsconfig` tách ba: editor (`noEmit`), build (`src` → `dist`), test (`dist-test`, gitignored). `engines: node >=18`, bỏ `lib: DOM`, hạ `@types/node` 25 → 18 cho khớp runtime. `node -e` smoke thành [`test/smoke.cjs`](test/smoke.cjs) có assert danh sách export. Đã pack + cài thử: `require`, `import`, `require('zalo-bot-js/package.json')` đều chạy. **Còn lại:** TSDoc cho 86 export và quyết định Q3 (bỏ hay giữ máy dịch docs) |

Ghi chú Pha 1: `package-lock.json` bị lệch phiên bản (0.2.1 so với package.json 0.2.3) nên `npm ci` sẽ từ chối; đã đồng bộ lại, 2 dòng.

---

## 0. Đính chính so với v1

Ba điểm trong v1 sai hoặc chưa đủ, đã sửa trong bản này:

1. **"`npm test` pass" là sai.** `test/bot-api.ts` treo ở `QueueRequest.post` (không ai enqueue fixture cho `getUpdates`), Node thoát **exit 0 im lặng**. Nghĩa là repo hiện **không có lưới an toàn nào**. Đây là việc phải làm trước mọi thứ khác.
2. **Hai "bản sửa" trong v1 là breaking** và bị loại bỏ:
   - Đổi getter `Update.eventTypes`/`Update.command` thành field: getter trả mảng mới mỗi lần và đọc `bot.cachedUser` lazy; đổi thành field sẽ làm dữ liệu cũ đi và lọt vào `JSON.stringify`. **Chỉ được memoize bên trong, vẫn trả mảng mới.**
   - Đổi tên `readTimeout`: là public API. **Chỉ được thêm alias additive** (`readTimeoutMs`).
3. **"Application dispatch trùng" là mô tả sai.** Một update không tự chạy hai lần; chỉ trùng khi người dùng đăng ký handler trên **cả hai** surface. Vấn đề thật là `ApplicationBuilder` không đăng ký được handler, và `startPolling` lần hai nuốt mất `onUpdate` (lỗi B4 dưới đây).

---

## 1. Ràng buộc

- Public API của 0.2.x **không đổi**: 86 export (30 value + 56 type) trong `src/index.ts`, mọi method/property/getter của 9 class, toàn bộ union `MessageKey`, và `SupportedLanguage = "vi"|"en"`.
- Được phép: thêm optional vào interface, thêm export mới, thêm method mới, đổi cấu trúc file (deep import đã bị `exports` map chặn sẵn).
- Không được: bỏ/đổi tên symbol, đổi kiểu trả về, đổi `private` → `#private` (đang là property runtime thật), bỏ `this.` ở các lời gọi nội bộ mà subclass có thể override (`this.sendPhoto`, `this.getUpdates`, `this.processUpdate`, `this.bot.startPolling`).

**Quy tắc thiết kế khi chẻ file (quan trọng nhất):** collaborator được phép giữ tham chiếu tới instance `Bot` và chỉ gọi **public method** của nó. Không dùng free function đọc field nội bộ, vì sẽ làm mất polymorphism của subclass.

---

## 2. Bốn triệu chứng → nguyên nhân đã xác minh

### 2.1 "Chạy chưa ổn định" (ưu tiên 1)

| # | Lỗi | Vị trí | Ảnh hưởng |
|---|---|---|---|
| B1 | Test duy nhất có assertion treo rồi exit 0 (không có fixture `getUpdates`, resolver không bao giờ được gọi) | `test/bot-api.ts:85-88,519,565` | Không bug nào bị bắt; CI xanh giả |
| B2 | Update không parse được **không được ack**: guard `if (!message) return` chạy trước khi tăng `nextUpdateOffset` | `src/core/Bot.ts:689-703` + `Update.ts:84-93` | Update đó được fetch lại **vô hạn**, bot kẹt |
| B3 | `initialize()` (có gọi mạng `getMe`) nằm **ngoài** `try/finally` của `runPolling` | `src/core/Bot.ts:868-874` | Token sai/offline → unhandled rejection, Node 18 kill process, `shutdown()` không chạy, transport leak |
| B4 | `startPolling()` lần hai trả lại task cũ và **nuốt options**: `onUpdate` không bao giờ được cài | `src/core/Bot.ts:776-778` | Dùng `polling: true` + `Application` thì handler **không chạy**, không có lỗi nào báo |
| B5 | Hook `afterResponse` ném lỗi: ở nhánh lỗi thì **xóa mất lỗi thật** (`RetryAfter`, `InvalidToken`); ở nhánh thành công thì biến response 2xx thành `NetworkError` | `src/request/BaseRequest.ts:79-99` | Lỗi bị báo sai loại, không catch được đúng class |
| B6 | `commandListeners` bị lặp trực tiếp khi dispatch | `src/core/Bot.ts:753` | Handler đăng ký command mới trong lúc chạy → command đó chạy luôn trên update hiện tại |
| B7 | Timeout `0`/âm → `setTimeout(0)` → abort ngay; không có cách tắt timeout (`Infinity` bị `Number.isFinite` loại, rơi về 5 s) | `src/request/FetchRequest.ts:34,76,82` | Request chết tức thời nếu cấu hình 0 |
| B8 | `mergeSignals` thêm 2 abort listener mỗi request, **không gỡ** ở nhánh thành công; polling dùng chung controller cả phiên | `src/request/FetchRequest.ts:112-120` | Listener tích lũy không giới hạn |
| B9 | `retry_after` của server bị bỏ qua; `computeRetryDelayMs` không nhận error | `src/request/BaseRequest.ts:105,168-180` | Bị flood control mà backoff vẫn theo cấp số nhân, dễ bị chặn tiếp |
| B10 | `ok: false` trong envelope HTTP 200 không được kiểm tra | `src/request/BaseRequest.ts:49-51` | Ca rate-limit (mã 426) trả `undefined` im lặng |

### 2.2 "Khó sử dụng"

| # | Lỗi | Vị trí | Ảnh hưởng |
|---|---|---|---|
| U1 | `testWebhook()` **luôn** trả `undefined`: `fromApi` đòi `data.result` trong khi `post()` đã bóc `result` | `WebhookInfo.ts:86` + `BaseRequest.ts:51` | API không dùng được; test giả che mất |
| U2 | `WebhookInfo.updatedAt` **luôn** `undefined`: khai `string` nhưng chỉ nhận string, dữ liệu thật là number (ms) | `WebhookInfo.ts:20,31` | Field vô dụng |
| U3 | ESM consumer **vỡ ngay**: `exports` chỉ có `require`, không có `import` → `ERR_PACKAGE_PATH_NOT_EXPORTED` (đã kiểm chứng bằng `npm pack` + install trên Node 24) | `package.json:8-13` | Người dùng `import { Bot }` không chạy được dù TypeScript compile xanh |
| U4 | Nhánh webhook của `Update.fromApi` **không bao giờ chạy** vì `ok` đã bị bóc; `event_name` đọc ra rồi bỏ | `Update.ts:77-83` | Dạng payload `{ok,result}` rơi vào nhánh legacy, `updateId` undefined |
| U5 | `chat.type` có 3 nguồn ghi khác nhau: đọc `chat_type`, fallback ghi `"direct"`, docs ghi `"PRIVATE"`, consumer so `=== "GROUP"` | `Chat.ts:17`, `Bot.ts:971`, `docs/en/process-update.md:41` | So sánh group/private sai |
| U6 | `from_id` không được đọc; `from.id` không phải string → mất cả `User` | `Message.ts:74`, `User.ts:15` | `fromUser` undefined, `admin` false, mất strip `@BotName` |

### 2.3 "Khó bổ sung" (thêm tính năng)

| # | Thiếu | Vị trí |
|---|---|---|
| E1 | `ApplicationBuilder` không có `addHandler`/`addCommand`/`addMessage` → mọi ví dụ docs phải tự gọi `app.addHandler(...)` | `ApplicationBuilder.ts:4-24` |
| E2 | `Application.processUpdate` không có `try/catch` → webhook mode gọi trực tiếp là reject unhandled | `Application.ts:14-21` |
| E3 | `Application.runPolling` **ghi đè** `onUpdate` của người gọi thay vì nối tiếp | `Application.ts:26-28` |
| E4 | `Application.stop()` chỉ dừng polling, không có `initialize`/`shutdown` | `Application.ts:32-34` |
| E5 | `command()` không có `off`, `onText` không có `once` | `Bot.ts:649-682` |
| E6 | `adminId` đọc `process.env` trong field initializer → hai bot trong một process không thể khác admin | `Bot.ts:210` |
| E7 | Không có `ChatType` chuẩn hóa để so sánh | `Chat.ts` |
| E8 | `MessageInit`, `RequestPayload`, `TransportResponse`, `FetchRequestConfig`, `DEFAULT_*` là kiểu public nhưng chưa re-export → muốn extend `BaseRequest` phải deep import | `src/index.ts` |

### 2.4 "Khó mở rộng" (bảo trì)

| # | Vấn đề | Số liệu |
|---|---|---|
| M1 | `src/core/Bot.ts` một file 1084 dòng, 76 public member | 47% source |
| M2 | 4 bản copy `asJsonObject`/`compactPayload`; payload bị compact 2 lần mỗi request | `Bot.ts`, `Update.ts`, `Message.ts`, `FetchRequest.ts` |
| M3 | Hot path: **3 + 2N** lần `parseCommand` mỗi command update; `Set` mới mỗi lần đọc `eventTypes`; `RegExp` mới mỗi text listener mỗi update | `Update.ts:33-68,117-118`, `Bot.ts:732,1025-1028` |
| M4 | Token rò qua `JSON.stringify(message)` vì `bot` là enumerable và `Bot` giữ `config.token` + `baseUrl`; token còn nằm trong message lỗi | `Message.ts:23,38`, `Bot.ts:222,229,264` |
| M5 | `reportError` log cứng key `app.pollingFetchError` cho mọi loại lỗi | `Bot.ts:848` |
| M6 | `resolveLanguage()` đọc `process.env` **mỗi lần gọi `t()`**; `getLanguage` export nhưng không dùng | `i18n/runtime.ts:4,8` |
| M7 | 18/64 file publish là `dist/test` + `dist/examples`; build 2 lần trong `npm test` và trong publish hook | `tsconfig.json:8,17`, `package.json:26-28,36` |
| M8 | `BASE_URL` trỏ `bot-api.zapps.me` trong khi script live của chính repo và vendor docs dùng `bot-api.zaloplatforms.com` | `constants.ts:1` |
| M9 | `.gitignore` hỏng (khối `*.pywp` lặp 8 lần, không có newline cuối); `.tmp/zalo-collage.jpg` (197 KB) bị track; `.env.example` khai 11 biến, code chỉ đọc 2; `translate-google` thiếu nên script dịch không chạy | — |
| M10 | Không có CI: workflow duy nhất chỉ build docs, không chạy `check`/`test` | `.github/workflows/deploy-docs.yml` |

---

## 3. Thứ tự thi công (không phá vỡ tương thích)

### Pha 1 — Lưới an toàn (bắt buộc trước mọi thứ)
- Sửa `QueueRequest.post` để reject khi `signal.aborted`, cấp đủ fixture cho cả hai cửa sổ polling, thêm cờ `finished` assert trong `finally`. Test phải **fail to** khi treo, không được exit 0.
- Thêm `test/fixtures/*.json` cho: getMe, polling update, webhook `{ok,result}`, group message, message thiếu `chat`.
- Thêm `.github/workflows/ci.yml` chạy `npm ci && npm test`.
- **DoD**: cố tình làm hỏng một hành vi (ví dụ đảo thứ tự dispatch) thì `npm test` phải **fail**, và `npm test` phải chạy xong trong thời gian hữu hạn.

### Pha 2 — Sửa lỗi ổn định (B1–B10)
Mỗi lỗi một commit + một test. Thứ tự theo mức nguy hiểm: B2, B3, B4, B5, B1, B9, B7, B8, B10, B6.
- **DoD**: mỗi dòng B có test fail trước / pass sau; `bot-api.ts` vẫn xanh.

### Pha 3 — Sửa lỗi sử dụng (U1–U6) + additive API (E1–E8)
- U3 làm trước vì ảnh hưởng người dùng ESM: thêm `"import": "./dist/src/index.js"` và `"./package.json": "./package.json"` (đã kiểm chứng chạy được), có test pack + install thật.
- U1/U2/U4/U5/U6: sửa parser, thêm nhánh fallback, chuẩn hóa `chat_type ?? type`, đọc `from_id`. **Không** thêm `date < 1e12 ? *1000` như bản nháp: bản Python chia 1000 vô điều kiện, tức API luôn gửi milis, nên chuẩn hóa hai chiều là đoán mò. Đổi lại, `date` hiện không được pin bởi test nào — xem mục 6.
- E1–E8: chỉ thêm, không sửa chữ ký cũ.
- **DoD**: test mới cho từng mục; không export nào bị đổi tên.

### Pha 4 — Chẻ `Bot.ts` (làm một phần, có chủ ý dừng)
Đã xong: `options.ts` (38 type), `helpers.ts` (10 helper). `Bot.ts` 1139 → 862.
Chưa làm: tách thân 24 endpoint sang `api/*.ts`. Lý do dừng: mỗi method phải viết lại thân, và mỗi thân là một chỗ có thể gõ sai một key payload (`voice_url` thành `voice`, `file_name` thành `filename`) mà `tsc` không bắt được vì payload là `RequestPayload` mở. Muốn làm phải kèm test khẳng định đúng key của từng endpoint trước, rồi mới chuyển. Khi làm, cổng chặn là: export list + `getOwnPropertyNames` của 15 prototype giống hệt, và `bot-api.ts` xanh không sửa assert.


Khi làm tiếp, các nguyên tắc đã chốt:

- Cấu trúc đích giữ nguyên `Bot` là **một class duy nhất** (instanceof, subclass, `ZaloBot` alias phải nguyên vẹn).
- Tách theo collaborator gọi public method:
  - `src/runtime/Poller.ts` — nhận `bot`, gọi `bot.getUpdates()`, `bot.processUpdate()`, `bot.shutdown()`, `bot.initialize()`.
  - `src/runtime/Dispatch.ts` — registry listener; nhận callback `(update) => void`.
  - `src/api/*.ts` — thân từng nhóm endpoint, nhận `{ post }` là interface hẹp, `Bot` implement.
  - `src/transport/helpers.ts` — `compactPayload`, `asJsonObject`, `sleep`, `createRegexMatcher` (gộp 4 bản copy).
- Memoize `command`/`eventTypes` **bên trong getter**, vẫn trả mảng mới: `return [...this.memo]`.
- Cache matcher theo listener, `lastIndex = 0` trước mỗi lần exec.
- **DoD**: `npm test` xanh mà **không sửa một dòng assert nào**; `wc -l src/core/Bot.ts` < 300; `Object.getOwnPropertyNames(Bot.prototype)` giống hệt baseline.

### Pha 5 — Đóng gói và docs (M7–M10)
- `tsconfig.build.json` (`rootDir: src`) + stub `dist/src/index.js` re-export để giữ layout cũ cho ai đang trỏ `dist/src`; `files` chỉ `dist`.
- `engines: {node: ">=18"}`, bỏ `lib: ["DOM"]` (đã chứng minh không cần), pin `@types/node` về `^18`.
- `tsc` chạy 1 lần thay vì 2.
- TSDoc cho 86 export; docs viết tay song ngữ thay máy dịch (69 trang hiện tại, 10 trang `en` còn tiếng Việt).
- **DoD**: `npm pack --dry-run` ≤ 46 file và không có `dist/test`/`dist/examples`; `require()` + `import` đều chạy sau khi pack.

---

## 4b. Đối chiếu với bản Python chính chủ (`python_zalo_bot-0.2.0`)

Đã đọc toàn bộ client Python của chủ API và so từng field.

**Khớp sẵn, không cần sửa:** `BASE_URL` (`https://bot-api.zapps.me`), cách ghép `baseUrl/bot<token>`, đơn vị `date` (milis), `message_type` mặc định `CHAT_MESSAGE`, tên field `photo_url`/`voice_url`/`sticker`/`caption`/`from`, tên tham số `chat_id`/`text`/`parse_mode`/`text_styles`/`reply_to_message_id`/`allowed_updates`/`offset`/`limit`/`timeout`, mapping 400/401/403/404/409, timeout đọc mặc định 5 s, poll 30 s, backoff 1 s, `getUpdates` cộng 5 s vào read timeout, rẽ nhánh transport riêng cho `getUpdates`. Bản Python **cũng** map 404 → `InvalidToken`, nên Q1 bên dưới coi như đã có đáp án: giữ nguyên.

**Đã sửa theo bản Python:**
- `allowed_updates` phải là **mảng JSON**, không phải chuỗi CSV.
- `ok:false` + `error_code 408` trên `getUpdates` là long-poll rỗng, không phải lỗi.
- `ok:false` giờ ném `ApiError` có `errorCode`.
- `Message` đọc thêm `sticker_url`, `file_url`, `file_name`, `file_size`, `link_url`, `title`, `description`, `thumbnail_url`.
- Thêm `sendFile` và `Message.replyFile` (endpoint có trong bản Python, mình thiếu).
- Thêm `filters.VOICE`, `filters.FILE`, `filters.LINK`.
- `reply_to_message_id` rỗng không còn được gửi.

**Rủi ro còn lại — cần chủ dự án xác nhận:** 13 endpoint trong `Bot.ts` **không tồn tại** trong client của chủ API: `editMessageText`, `deleteMessage`, `pinMessage`, `unpinMessage`, `banChatMember`, `unbanChatMember`, `promoteChatAdmin`, `demoteChatAdmin`, `setChatKeyboard`, `deleteChatKeyboard`, `uploadFile`, `getFileInfo`, `getFileDownloadUrl`. Khoảng 180 dòng chưa có nguồn xác nhận. Nếu sai đường dẫn hoặc param, chúng chỉ lỗi lúc chạy.

**Khác biệt cố ý (giữ, không sửa theo Python):** bản Python không ack offset, không có `update_id`, không có `stop()` cho polling, handler ném lỗi là chết cả bot, `run_polling()` không dừng được. Bản TS làm đúng hơn ở các điểm này.

---

## 5. Kiểm định độc lập (4 agent, không phải tác giả)

Bốn agent tự chạy lệnh và tự kết luận, không dùng lời của tôi làm bằng chứng:

| Agent | Kết luận | Ghi chú |
|---|---|---|
| `v-compat` | **PASS** | Build baseline `751d1f6` và bản hiện tại bằng cùng TS 6.0.2 rồi so: 30 export giữ nguyên, +3 mới, **0 xoá**; 27 class **0 member bị xoá**; `instanceof` chain không đổi; `.d.ts` 86 → 93 khai báo, **0 xoá**. Harness đã được chứng minh fail được (xoá thử → bắt đúng 4 loại) |
| `v-tests` | **PASS cơ chế, FAIL độ phủ** | Tái hiện được lỗi cũ: baseline 751d1f6 treo ở `await pollingTask`, exit 0, 0 byte stdout. Xác nhận gate mới fail được (9/11 mutation, kể cả sửa source rồi chạy đủ `npm test`) và không treo (watchdog 30 s) |
| `v-contract` | **85/85 payload đúng, 117/118 assertion** | Dùng chính bản Python làm oracle qua `httpx.MockTransport`, nên là so sánh với API thật chứ không phải với giả định |
| `v-package` | **PASS** | Pack 50 file, cài ngoài repo, CJS + ESM + subpath + 0 dependency đều chạy; 23 `.js` ⇔ 23 `.d.ts`, không file mồ côi |

**Việc chúng bắt được mà tôi đã sửa sau đó:**
- `message.chat.type` từng trả `"direct"` (giá trị bịa) — tôi đã đổi thành `undefined`, tức **đổi hành vi người dùng thấy được**. Đã khôi phục `"direct"` khi payload không có `chat_type`.
- `sendFile` đặt tham số lệch so với `send_file(chat_id, file, file_name, caption)` → người port từ Python sẽ hoán vị `file` và `fileName`. Đã đổi thành `sendFile(chatId, fileUrl, fileName?, caption?)`.
- `test/smoke.cjs` import bằng đường dẫn tương đối nên **không** đi qua `exports` map → gate ESM vô dụng. Đã chuyển sang `import("zalo-bot-js")` và chứng minh: gỡ `exports.import` → smoke exit 1 với `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- Thiếu test cho `filters.COMMAND/PHOTO/STICKER` và cho `chat.type` ở nhánh fallback. Đã thêm, và chứng minh bắt được lỗi (bẻ trên `dist-test` → exit 1).
- Ảnh logo hỏng trên npm (`image/` không nằm trong `files`) → không nhét 3.3 MB ảnh vào package, mà đổi README sang URL tuyệt đối.
- `npm i github:...` cho package rỗng vì chỉ có `prepack` → thêm `prepare`.

**Rủi ro còn lại, chấp nhận có ghi chú:**
- **Không hỗ trợ upload file** (multipart). Bản Python nhận cả URL lẫn file cục bộ; bản JS chỉ nhận URL. Đây là khoảng trống tính năng, không phải lỗi.
- `filters.COMMAND` với `" /start"` (space đầu): JS coi là command, Python thì không. Cố ý — `parseCommand` trim trước, có test pin.
- `date` không được test nào pin. Không có gì để sửa (API luôn gửi milis), nhưng nếu ai đổi sang `Date.now()` hay giây thì sẽ không ai bắt.
- `drop_pending_updates` không có trong bản Python; chỉ gửi khi người dùng bật.
- Không có sourcemap, `import` trỏ vào CJS (không tree-shake được). Chấp nhận.

---


## 6. Quyết định còn mở

| # | Vấn đề | Trạng thái | Kết luận |
|---|---|---|---|
| Q1 | 404 đang map thành `InvalidToken` | **Đã đóng** | Bản Python của chủ API cũng map 404 → `InvalidToken`, nên giữ nguyên là đúng hợp đồng. Đổi sang class mới chỉ làm lệch khỏi reference mà không được gì |
| Q2 | `BASE_URL` trỏ `bot-api.zapps.me` | **Đã đóng** | `constants.py:17` của bản Python dùng đúng chuỗi đó → giá trị hiện tại đúng |
| Q3 | 69 trang docs máy dịch | **Còn mở** | (a) thêm `translate-google`, giữ máy dịch; (b) bỏ máy dịch, 34 trang viết tay song ngữ. Khuyến nghị (b): 69 trang cho thư viện 2.400 dòng là quá nhiều bề mặt để lệch, và hiện 10 trang `docs/en` còn nguyên tiếng Việt |

Ngoài ra: `WebhookResultModel`/`TestWebhookResultModel` trùng chức năng với `WebhookResult`/`TestWebhookResult` và chính là nguồn của U1. Giữ lại cả hai (không phá), nhưng sửa parser để cả hai chạy đúng.

---

## 7. Không nằm trong phạm vi

- Không publish npm, không tạo tag, không đụng `main`, không force-push.
- Không xoá `Application`/`handlers`/`filters` — thay vào đó nối cho đúng và bổ sung API (E1–E4).
- Không đổi `private` → `#private`, không đổi getter thành field, không đổi tên `readTimeout`.
