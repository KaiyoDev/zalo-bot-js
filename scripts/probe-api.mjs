#!/usr/bin/env node
// Probes the live Zalo Bot API and prints redacted raw JSON, so real payload
// shapes can be checked against the SDK's models.
//
// Usage (Node 18+, no dependencies):
//   ZALO_BOT_TOKEN=xxx node scripts/probe-api.mjs me
//   ZALO_BOT_TOKEN=xxx node scripts/probe-api.mjs webhook
//   ZALO_BOT_TOKEN=xxx node scripts/probe-api.mjs poll 10
//   ZALO_BOT_TOKEN=xxx node scripts/probe-api.mjs listen 60 --echo
//   ZALO_BOT_TOKEN=xxx node scripts/probe-api.mjs endpoints
//
// The token is always redacted. Add --mask-ids to replace chat/user ids too.
//
// "endpoints" sends every endpoint our SDK exposes that the official docs do not
// document, with deliberately invalid ids, and reads the error code:
//   404 -> the endpoint does not exist          (Zalo: "wrong path or unknown API")
//   410 -> the endpoint exists, chat_id invalid
//   400 -> the endpoint exists, a parameter is wrong
//   401 -> the token is bad, so the probe proves nothing
// Nothing is created, modified or banned: every id is "0".

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Reads KEY=value lines from .env so the token never has to be pasted into a
// shell command or a chat window. Existing environment variables win.
function loadDotEnv() {
  const explicit = process.argv.find((arg) => arg.startsWith("--env="));
  const path = resolve(explicit ? explicit.slice("--env=".length) : ".env");
  if (!existsSync(path)) {
    return path;
  }

  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) {
      continue;
    }
    const [, key, raw] = match;
    if (process.env[key] !== undefined) {
      continue;
    }
    process.env[key] = raw.trim().replace(/^['"]|['"]$/g, "");
  }

  return path;
}

const envPath = loadDotEnv();

const BASE_URL = process.env.ZALO_BOT_API_URL ?? "https://bot-api.zapps.me";
const token = process.env.ZALO_BOT_TOKEN?.trim();

if (!token) {
  console.error(`Missing ZALO_BOT_TOKEN. Looked for ${envPath}.`);
  process.exit(1);
}

const maskIds = process.argv.includes("--mask-ids");
const command = process.argv[2] ?? "me";

function redact(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  text = text.split(token).join("<TOKEN>");
  if (maskIds) {
    text = text.replace(/"(\d{6,})"/g, '"<ID>"');
  }
  return text;
}

async function call(endpoint, body = {}) {
  const response = await fetch(`${BASE_URL}/bot${token}/${endpoint}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  return { status: response.status, payload: parsed };
}

async function probeMe() {
  const result = await call("getMe");
  console.log("== getMe ==");
  console.log(redact(result));
}

async function probeWebhook() {
  const info = await call("getWebhookInfo");
  console.log("== getWebhookInfo ==");
  console.log(redact(info));
}

async function probePoll(seconds) {
  const timeout = Number.isFinite(seconds) ? seconds : 10;

  const info = await call("getWebhookInfo");
  const registeredUrl = info.payload && typeof info.payload === "object" ? info.payload.result?.url : undefined;
  if (registeredUrl) {
    console.log(`CẢNH BÁO: bot đang đăng ký webhook (${registeredUrl}).`);
    console.log("getUpdates sẽ không trả gì cho tới khi bạn gọi deleteWebhook.");
    console.log("");
  }

  console.log(`== getUpdates (timeout=${timeout}s, no offset) ==`);
  console.log("Gửi tin trong nhóm/1-1 ngay bây giờ nếu muốn bắt sự kiện.");
  const result = await call("getUpdates", { timeout });
  console.log(redact(result));
  console.log("");
  console.log("Lặp lại: nếu lần hai trả cùng một sự kiện, tức là cần offset để ack.");
}

// Long-polls until the time budget runs out, prints every update as raw JSON and
// acks with the next offset, so the same event is never delivered twice. With
// --echo the bot answers each text message, which makes a group test visible.
async function probeListen(seconds, echo) {
  const total = Number.isFinite(seconds) ? seconds : 60;
  const deadline = Date.now() + total * 1000;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  let offset = 0;
  let received = 0;

  const info = await call("getWebhookInfo");
  const registeredUrl = info.payload && typeof info.payload === "object" ? info.payload.result?.url : undefined;
  if (registeredUrl) {
    console.log(`CẢNH BÁO: bot đang đăng ký webhook (${registeredUrl}).`);
    console.log("getUpdates sẽ không trả gì cho tới khi bạn gọi deleteWebhook.");
    console.log("");
  }

  console.log(`== getUpdates (listen ${total}s, ack bằng offset${echo ? ", echo bật" : ""}) ==`);
  console.log("Gửi tin cho bot ngay bây giờ. Ctrl-C để dừng sớm.");
  console.log("");

  while (Date.now() < deadline) {
    const remaining = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
    const startedAt = Date.now();
    const { payload } = await call("getUpdates", { timeout: Math.min(remaining, 30), offset, limit: 10 });

    // 408 Request timeout is the normal "nothing new" answer, not an error.
    const raw = payload && typeof payload === "object" && payload.ok !== false ? payload.result : undefined;
    const updates = Array.isArray(raw) ? raw : raw ? [raw] : [];

    for (const update of updates) {
      received += 1;
      console.log(`--- update #${received} ---`);
      console.log(redact(update));
      console.log("");

      const id = Number(update.update_id);
      if (Number.isFinite(id)) {
        offset = Math.max(offset, id + 1);
      }

      if (echo && typeof update.message?.text === "string" && update.message?.chat?.id !== undefined) {
        const sent = await call("sendMessage", {
          chat_id: update.message.chat.id,
          text: `echo: ${update.message.text}`,
        });
        console.log("-> sendMessage");
        console.log(redact(sent));
        console.log("");
      }
    }

    if (updates.length === 0 && Date.now() - startedAt < 1000) {
      await sleep(1000);
    }
  }

  console.log(`Hết ${total}s: nhận ${received} update, offset cuối = ${offset}.`);
}

const undocumented = [
  ["editMessageText", { chat_id: "0", message_id: "0", text: "probe" }],
  ["deleteMessage", { chat_id: "0", message_id: "0" }],
  ["pinMessage", { chat_id: "0", message_id: "0" }],
  ["unpinMessage", { chat_id: "0", message_id: "0" }],
  ["banChatMember", { chat_id: "0", user_id: "0" }],
  ["unbanChatMember", { chat_id: "0", user_id: "0" }],
  ["promoteChatAdmin", { chat_id: "0", user_id: "0" }],
  ["demoteChatAdmin", { chat_id: "0", user_id: "0" }],
  ["setChatKeyboard", { chat_id: "0", keyboard: "{}" }],
  ["deleteChatKeyboard", { chat_id: "0" }],
  ["uploadFile", { file_url: "https://example.com/probe.png" }],
  ["getFileInfo", { file_id: "0" }],
  ["getFileDownloadUrl", { file_id: "0" }],
];

async function probeEndpoints() {
  console.log("== undocumented endpoints ==");
  const summary = [];
  const details = [];

  for (const [endpoint, body] of undocumented) {
    const { status, payload } = await call(endpoint, body);
    const errorCode = payload && typeof payload === "object" ? payload.error_code : undefined;

    let verdict = "unknown";
    if (errorCode === 404) verdict = "DOES NOT EXIST";
    else if (errorCode === 410) verdict = "exists (chat_id invalid)";
    else if (errorCode === 400) verdict = "exists (bad parameter)";
    else if (errorCode === 401) verdict = "token problem";

    summary.push(`${endpoint.padEnd(20)} http=${status} error_code=${String(errorCode)} ${verdict}`);
    details.push(`-- ${endpoint} (http ${status})\n${redact(payload)}`);
  }

  console.log(summary.join("\n"));
  console.log("");
  console.log("Chi tiết thô của từng lần gọi:");
  console.log(details.join("\n"));
}

async function main() {
  if (command === "me") return probeMe();
  if (command === "webhook") return probeWebhook();
  if (command === "poll") return probePoll(Number(process.argv[3]));
  if (command === "listen") {
    return probeListen(Number(process.argv[3]), process.argv.includes("--echo"));
  }
  if (command === "endpoints") return probeEndpoints();

  console.error(
    `Unknown command "${command}". Use: me | webhook | poll [seconds] | listen [seconds] [--echo] | endpoints`,
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error("Probe failed:", redact(String(error?.message ?? error)));
  process.exitCode = 1;
});
