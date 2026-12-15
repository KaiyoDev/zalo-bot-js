export const BASE_URL = "https://bot-api.zapps.me";

export const DEFAULT_POLL_TIMEOUT_SECONDS = 30;
export const DEFAULT_RETRY_DELAY_MS = 1000;

/**
 * The read timeout a request gets when nothing else sets one, in milliseconds.
 * It has to cover a media send on the server side: `sendPhoto` with a URL that
 * Zalo has not fetched before takes around 10 seconds on a real bot, so the old
 * 5-second default aborted a send that would have succeeded.
 */
export const DEFAULT_READ_TIMEOUT_MS = 15_000;

export const ChatAction = {
  TYPING: "typing",
  UPLOAD_PHOTO: "upload_photo",
} as const;

export type ChatAction = (typeof ChatAction)[keyof typeof ChatAction];
