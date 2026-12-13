import type { Update } from "../models/Update";

export type Filter = ((update: Update) => boolean) & {
  and: (other: Filter) => Filter;
  or: (other: Filter) => Filter;
  not: () => Filter;
};

function createFilter(predicate: (update: Update) => boolean): Filter {
  const filter = ((update: Update) => predicate(update)) as Filter;
  filter.and = (other: Filter) => createFilter((update) => filter(update) && other(update));
  filter.or = (other: Filter) => createFilter((update) => filter(update) || other(update));
  filter.not = () => createFilter((update) => !filter(update));
  return filter;
}

export const filters = {
  TEXT: createFilter((update) => Boolean(update.message?.text)),
  COMMAND: createFilter((update) => Boolean(update.command)),
  PHOTO: createFilter((update) => Boolean(update.message?.photoUrl)),
  STICKER: createFilter((update) => Boolean(update.message?.sticker)),
  VOICE: createFilter((update) => Boolean(update.message?.voiceUrl)),
  FILE: createFilter((update) => Boolean(update.message?.fileUrl)),
  LINK: createFilter((update) => Boolean(update.message?.linkUrl)),
  ALL: createFilter(() => true),
};

/**
 * Matches messages where the bot is mentioned. Zalo only delivers two kinds of
 * group message to a bot, and one of them is a mention, so this is how you gate
 * group replies.
 *
 * ```ts
 * app.addMessage(mentionFilter("MyBot"), handler);
 * ```
 */
export function mentionFilter(accountName: string): Filter {
  const escapedName = accountName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mentionPattern = new RegExp(`@${escapedName}(?![\\w.])`, "i");

  return createFilter((update) => {
    const text = update.message?.text;
    return typeof text === "string" && mentionPattern.test(text);
  });
}
