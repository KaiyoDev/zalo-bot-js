// Verifies the published entry point loads and exposes the documented surface.
// Runs against dist/, so it catches a broken build layout, not just broken source.
const sdk = require("../dist/index.js");

const transport = {
  initialize: async () => {},
  shutdown: async () => {},
  post: async () => undefined,
};

const requiredExports = [
  "ApiError",
  "Application",
  "ApplicationBuilder",
  "BadRequest",
  "BaseRequest",
  "Bot",
  "Chat",
  "ChatMigrated",
  "CommandHandler",
  "Conflict",
  "FetchRequest",
  "Forbidden",
  "InvalidToken",
  "Message",
  "MessageHandler",
  "NetworkError",
  "RetryAfter",
  "TimedOut",
  "Update",
  "User",
  "WebhookInfo",
  "WebhookResultModel",
  "ZaloBot",
  "ZaloError",
  "filters",
  "getLanguage",
  "t",
];

const missing = requiredExports.filter((name) => sdk[name] === undefined);
if (missing.length > 0) {
  throw new Error(`Missing exports: ${missing.join(", ")}`);
}

const bot = new sdk.Bot({
  token: "test-token",
  request: transport,
  pollingRequest: transport,
});

const requiredMethods = [
  "on",
  "once",
  "off",
  "onText",
  "onceText",
  "offText",
  "command",
  "offCommand",
  "processUpdate",
  "startPolling",
  "stopPolling",
  "setWebHook",
  "setWebhook",
  "sendFile",
  "sendMessage",
];

const missingMethods = requiredMethods.filter((name) => typeof bot[name] !== "function");
if (missingMethods.length > 0) {
  throw new Error(`Missing Bot methods: ${missingMethods.join(", ")}`);
}

if (sdk.ZaloBot !== sdk.Bot) {
  throw new Error("Expected ZaloBot to be the same class as Bot");
}

if (!("FILE" in sdk.filters) || !("VOICE" in sdk.filters) || !("LINK" in sdk.filters)) {
  throw new Error("Expected FILE, VOICE and LINK filters to be exported");
}

console.log("smoke ok");
