import { nameToRegexSource } from "../models/Update";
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
  if (botName !== undefined && botName.trim().length === 0) {
    throw new Error(
      "mentionFilter() was given an empty name. Call it with no argument to use the bot's own names, or pass the name shown in the group.",
    );
  }

  const fixed = botName === undefined ? undefined : [mentionPatternFor(botName)];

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

/** Bounded so dynamic names cannot grow it without limit. */
const patternCache = new Map<string, RegExp>();
const PATTERN_CACHE_LIMIT = 50;

/** Any `@name` mention, used when the bot's own names are not known yet. */
const GENERIC_MENTION = /(^|\s)@\S+/u;

function mentionPatternFor(name: string): RegExp {
  const cached = patternCache.get(name);
  if (cached) {
    return cached;
  }

  // \p{L}/\p{N} instead of \w: the latter is ASCII-only, so a name ending in a
  // Vietnamese letter used to match `@Botọ` and names with `-` slipped through.
  const pattern = new RegExp(`@${nameToRegexSource(name)}(?![\\p{L}\\p{N}_.-])`, "iu");

  if (patternCache.size >= PATTERN_CACHE_LIMIT) {
    const oldest = patternCache.keys().next();
    if (!oldest.done) {
      patternCache.delete(oldest.value);
    }
  }
  patternCache.set(name, pattern);
  return pattern;
}

function botMentionPatterns(message: Message): RegExp[] {
  const cachedUser = message.bot?.cachedUser;
  const names = [cachedUser?.displayName, cachedUser?.accountName].filter(
    (name): name is string => typeof name === "string" && name.trim().length > 0,
  );

  if (names.length === 0) {
    // No `getMe()` yet, so no name to compare against. Matching nothing here
    // would drop every group message without a word of warning, so any leading
    // `@mention` counts until the names are known.
    return [GENERIC_MENTION];
  }

  return names.map(mentionPatternFor);
}
