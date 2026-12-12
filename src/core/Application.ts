import type { Handler } from "../handlers/BaseHandler";
import type { Update } from "../models/Update";
import type { Bot, PollingOptions } from "./Bot";

export class Application {
  private readonly handlers: Handler[] = [];

  constructor(public readonly bot: Bot) {}

  addHandler(handler: Handler): void {
    this.handlers.push(handler);
  }

  async initialize(): Promise<void> {
    await this.bot.initialize();
  }

  async shutdown(): Promise<void> {
    await this.bot.shutdown();
  }

  async processUpdate(update: Update): Promise<void> {
    for (const handler of this.handlers) {
      let matched: boolean;

      try {
        matched = handler.checkUpdate(update);
      } catch (error) {
        await this.reportHandlerError(error, update);
        continue;
      }

      if (!matched) {
        continue;
      }

      try {
        await handler.handleUpdate(update, this);
      } catch (error) {
        await this.reportHandlerError(error, update);
      }
      break;
    }
  }

  async runPolling(options: PollingOptions = {}): Promise<void> {
    const callerOnUpdate = options.onUpdate;

    await this.bot.startPolling({
      ...options,
      onUpdate: async (update) => {
        await callerOnUpdate?.(update);
        await this.processUpdate(update);
      },
    });
  }

  stop(): void {
    this.bot.stopPolling();
  }

  private async reportHandlerError(error: unknown, update: Update): Promise<void> {
    await this.bot.reportError(error, {
      kind: "listener_user_code",
      source: "event_dispatch",
      update,
    });
  }
}
