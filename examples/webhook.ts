import { createServer } from "node:http";
import { Bot, createWebhookHandler } from "../src";

async function main() {
  const token = process.env.ZALO_BOT_TOKEN;
  const webhookUrl = process.env.ZALO_WEBHOOK_URL;
  const secretToken = process.env.ZALO_WEBHOOK_SECRET ?? "replace-me-with-8-plus-chars";

  if (!token || !webhookUrl) {
    throw new Error("Missing ZALO_BOT_TOKEN or ZALO_WEBHOOK_URL");
  }

  const bot = new Bot({ token });

  bot.command("start", async (message) => {
    await message.replyText("Bot webhook da san sang.");
  });

  bot.command("ping", async (message) => {
    await message.replyText("pong tu webhook");
  });

  bot.command("help", async (message) => {
    await message.replyText("Thu lenh: /start, /ping, /help\nHoac gui hello de kiem tra text event.");
  });

  bot.on("text", async (message) => {
    if (message.text === "hello") {
      await message.replyText("Xin chao! Day la phan hoi tu webhook bot.");
    }
  });

  // Verifies X-Bot-Api-Secret-Token, parses the body and feeds bot.processUpdate.
  const server = createServer(
    createWebhookHandler(bot, {
      secretToken,
      onError: (error) => console.error("Webhook error:", error),
    }),
  );

  server.listen(3000, async () => {
    const result = await bot.setWebhook(webhookUrl, secretToken);
    console.log("Webhook server listening on http://localhost:3000/webhook");
    console.log("Registration outcome:", result?.verification?.outcome ?? "unknown");
  });
}

void main();
