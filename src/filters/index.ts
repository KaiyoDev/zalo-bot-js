import type { Message } from "../models/Message";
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
 * Call it with no argument and the names come from the bot the update was
 * parsed with (`getMe()` result): its display name and its account name. Before
 * that handshake has run there is no name to compare, so any `@mention` matches
 * rather than nothing. Pass a name only for a `Message` that is not bound to a
 * bot, and pass the name as it appears in the group — the **display name**
 * (`Bot icheck`), which may contain a space. A photo or file carries the mention
 * in `caption`, so both fields are checked.
 *
 * ```ts
 * app.addMessage(mentionFilter(), handler);
 * ```
 */
export function mentionFilter(botName?: string): Filter {
  const fixed = botName ? [mentionPatternFor(botName)] : undefined;

  return createFilter((update) => {
    const message = update.message;
    if (!message) {
      return false;
    }

    const patterns = fixed ?? botMentionPatterns(message);
    return [message.text, message.caption].some(
      (value) => typeof value === "string" && patterns.some((pattern) => pattern.test(value)),
    );
  });
}

const patternCache = new Map<string, RegExp>();

/** Any `@name` mention, used when the bot's own names are not known yet. */
const GENERIC_MENTION = /(^|\s)@\S+/;

function mentionPatternFor(name: string): RegExp {
  const cached = patternCache.get(name);
  if (cached) {
    return cached;
  }

  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`@${escapedName}(?![\\w.])`, "i");
  patternCache.set(name, pattern);
  return pattern;
}

function botMentionPatterns(message: Message): RegExp[] {
  const cachedUser = message.bot?.cachedUser;
  const names = [cachedUser?.displayName, cachedUser?.accountName].filter(
    (name): name is string => typeof name === "string" && name.length > 0,
  );

  if (names.length === 0) {
    // No `getMe()` yet, so no name to compare against. Matching nothing here
    // would drop every group message without a word of warning, so any leading
    // `@mention` counts until the names are known.
    return [GENERIC_MENTION];
  }

  return names.map(mentionPatternFor);
}
