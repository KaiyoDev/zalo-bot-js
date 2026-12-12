// Verifies the published entry point loads and exposes the documented surface.
// Runs against dist/, so it catches a broken build layout, not just broken source.
// The ESM check matters: 0.2.3 could not be imported at all from ESM.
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
  "DEFAULT_POLL_TIMEOUT_SECONDS",
  "DEFAULT_RETRY_DELAY_MS",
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

function checkCommonJs() {
  const missing = requiredExports.filter((name) => sdk[name] === undefined);
  if (missing.length > 0) {
    throw new Error(`CJS: missing exports: ${missing.join(", ")}`);
  }

  const bot = new sdk.Bot({ token: "test-token", request: transport, pollingRequest: transport });

  const requiredMethods = [
    "command",
    "off",
    "offCommand",
    "offText",
    "on",
    "onText",
    "once",
    "onceText",
    "processUpdate",
    "sendFile",
    "sendMessage",
    "setWebHook",
    "setWebhook",
    "startPolling",
    "stopPolling",
  ];

  const missingMethods = requiredMethods.filter((name) => typeof bot[name] !== "function");
  if (missingMethods.length > 0) {
    throw new Error(`CJS: missing Bot methods: ${missingMethods.join(", ")}`);
  }

  if (sdk.ZaloBot !== sdk.Bot) {
    throw new Error("CJS: expected ZaloBot to be the same class as Bot");
  }

  for (const name of ["FILE", "LINK", "VOICE"]) {
    if (typeof sdk.filters[name] !== "function") {
      throw new Error(`CJS: missing filters.${name}`);
    }
  }
}

async function checkEsm() {
  // Resolve through the package name, not a relative path: this goes through
  // the "exports" map, which is exactly what broke ESM consumers in 0.2.3.
  const namespace = await import("zalo-bot-js");

  const missing = requiredExports.filter((name) => namespace[name] === undefined);
  if (missing.length > 0) {
    throw new Error(`ESM: missing exports: ${missing.join(", ")}`);
  }

  if (namespace.Bot !== sdk.Bot) {
    throw new Error("ESM: Bot is not the same binding as the CommonJS one");
  }
}

async function main() {
  checkCommonJs();
  await checkEsm();
  console.log("smoke ok");
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
