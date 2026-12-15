import { Bot, type BotConfig } from "./Bot";
import { Application } from "./Application";
import { CommandHandler } from "../handlers/CommandHandler";
import { MessageHandler } from "../handlers/MessageHandler";
import type { Handler, HandlerCallback } from "../handlers/BaseHandler";
import type { Filter } from "../filters";

export class ApplicationBuilder {
  private config: Partial<BotConfig> = {};
  private readonly handlers: Handler[] = [];
  private readonly commands: { command: string; callback: HandlerCallback }[] = [];
  private readonly messages: { filter: Filter; callback: HandlerCallback }[] = [];

  token(token: string): this {
    this.config.token = token;
    return this;
  }

  baseUrl(baseUrl: string): this {
    this.config.baseUrl = baseUrl;
    return this;
  }

  addHandler(handler: Handler): this {
    this.handlers.push(handler);
    return this;
  }

  addCommand(command: string, callback: HandlerCallback): this {
    this.commands.push({ command, callback });
    return this;
  }

  addMessage(filter: Filter, callback: HandlerCallback): this {
    this.messages.push({ filter, callback });
    return this;
  }

  build(): Application {
    if (!this.config.token) {
      throw new Error("Token must be set");
    }

    const application = new Application(new Bot(this.config as BotConfig));

    for (const handler of this.handlers) {
      application.addHandler(handler);
    }

    for (const registration of this.commands) {
      application.addHandler(new CommandHandler(registration.command, registration.callback));
    }

    for (const registration of this.messages) {
      application.addHandler(new MessageHandler(registration.filter, registration.callback));
    }

    return application;
  }
}
