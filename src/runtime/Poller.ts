import { DEFAULT_POLL_TIMEOUT_SECONDS, DEFAULT_RETRY_DELAY_MS } from "../constants";
import { sleepWithAbort } from "../core/helpers";
import type {
  BotErrorContext,
  BotErrorHandler,
  GetUpdatesParams,
  PollingOptions,
  PollingState,
} from "../core/options";
import { TimedOut } from "../errors";
import type { Update } from "../models/Update";
import type { JsonObject, RequestOptions } from "../types";

/**
 * The bot as the polling loop sees it: only public methods, so a subclass
 * override of `getUpdates`, `processUpdate`, `initialize` or `shutdown` still
 * wins inside the loop.
 */
export interface PollingHost {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  getUpdates(params?: GetUpdatesParams, options?: RequestOptions): Promise<Update[]>;
  processUpdate(update: Update | JsonObject): Promise<void>;
  reportError(
    error: unknown,
    context: BotErrorContext,
    overrideHandler?: BotErrorHandler,
  ): Promise<void>;
}

/**
 * Owns the polling lifecycle: the run task, the abort controller and the
 * `PollingState` transitions, plus the loop itself.
 *
 * The offset cannot be read from public state — `processUpdate` advances it — so
 * the bot hands that in as a closure and the loop stays free of private access.
 */
export class Poller {
  private state: PollingState = "idle";
  private task?: Promise<void>;
  private abortController?: AbortController;

  constructor(
    private readonly host: PollingHost,
    private readonly getOffset: () => number | undefined,
  ) {}

  /** Starts `run` unless a run holds the task slot, and owns the state transitions around it. */
  start(options: PollingOptions = {}, run: () => Promise<void>): Promise<void> {
    if (this.task) {
      // A run that is shutting down still holds the task slot; chain onto it so
      // a restart after stopPolling() gets a fresh run instead of a dead one.
      if (this.state === "stopping") {
        return this.task.then(() => this.start(options, run));
      }
      if (Object.keys(options).length > 0) {
        throw new Error(
          "startPolling() is already running. Await the current task before starting again with new options.",
        );
      }
      return this.task;
    }

    this.state = "starting";
    this.abortController = new AbortController();
    this.task = run().finally(() => {
      this.state = "idle";
      this.task = undefined;
      this.abortController = undefined;
    });

    return this.task;
  }

  stop(): void {
    if (this.state === "idle") {
      return;
    }
    this.state = "stopping";
    this.abortController?.abort();
  }

  isPolling(): boolean {
    return this.state !== "idle";
  }

  getState(): PollingState {
    return this.state;
  }

  /** The loop. Returns once `stop()` has drained the current poll. */
  async poll(options: PollingOptions): Promise<void> {
    const timeoutSeconds = options.timeoutSeconds ?? DEFAULT_POLL_TIMEOUT_SECONDS;
    const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    const errorHandler = options.onError;

    await this.host.initialize();
    if (this.state === "stopping") {
      return;
    }
    this.state = "running";

    try {
      while (this.state === "running") {
        try {
          const updates = await this.host.getUpdates({
            timeout: timeoutSeconds,
            offset: this.getOffset(),
            allowedUpdates: options.allowedUpdates,
          }, {
            ...options.requestOptions,
            signal: this.abortController?.signal,
            timeoutProfile: options.requestOptions?.timeoutProfile ?? "long_poll",
          });

          if (updates.length > 0) {
            for (const update of updates) {
              if (options.onUpdate) {
                try {
                  await options.onUpdate(update);
                } catch (error) {
                  await this.host.reportError(
                    error,
                    {
                      kind: "listener_user_code",
                      source: "polling",
                      update,
                    },
                    errorHandler,
                  );
                }
              }
              await this.host.processUpdate(update);
              if (this.state !== "running") {
                break;
              }
            }
            continue;
          }
        } catch (error) {
          if (!(error instanceof TimedOut) && this.state === "running") {
            await this.host.reportError(
              error,
              {
                kind: "request_temporary",
                source: "polling",
              },
              errorHandler,
            );
          }
        }

        if (this.state !== "running") {
          break;
        }
        await sleepWithAbort(retryDelayMs, this.abortController?.signal);
      }
    } finally {
      await this.host.shutdown();
    }
  }
}
