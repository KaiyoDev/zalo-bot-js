// Verifies the published entry point loads and exposes the documented surface.
// Both loaders resolve through the package name, so this goes through the
// "exports" map: removing either condition makes it fail, which is exactly the
// class of bug 0.2.3 shipped for ESM consumers.
const sdk = require("zalo-bot-js");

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
  "mentionFilter",
  "stripMention",
  "getLanguage",
  "t",
];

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

function checkCommonJs() {
  const missing = requiredExports.filter((name) => sdk[name] === undefined);
  if (missing.length > 0) {
    throw new Error(`CJS: missing exports: ${missing.join(", ")}`);
  }

  const bot = new sdk.Bot({ token: "test-token", request: transport, pollingRequest: transport });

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
}

const watchdog = setTimeout(() => {
  console.error("smoke did not finish within 15s: a pending promise never resolved");
  process.exit(1);
}, 15_000);

void main()
  .then(() => {
    clearTimeout(watchdog);
    console.log("smoke ok");
  })
  .catch((error) => {
    clearTimeout(watchdog);
    console.error(error);
    process.exitCode = 1;
  });
