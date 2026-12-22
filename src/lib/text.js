/** Small text helpers shared by the quote check and the ticket matching. */

/**
 * Makes two pieces of text comparable. Language models often swap curly quotes
 * for straight ones or change spacing, which should not count as inventing a
 * quote. Changing the words still does.
 */
export function normalise(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Words that appear in most promises and most tickets, so they say nothing
// about whether the two are related.
const COMMON_WORDS = new Set(
  (
    'a an and any are as at be before by can could for from get give have help in into is it its ' +
    'of on or our out so that the their them they this to up us was we will with would you your ' +
    'add build deliver delivered enable ensure implement launch make provide release roll send set ' +
    'share ship support customer customers client new end start week month quarter ' +
    'january february march april may june july august september october november december ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec'
  ).split(' '),
);

/** Returns the distinct meaningful words of a text, in order. */
export function keywords(value) {
  // \p{L} and \p{N} keep letters and digits of every language.
  const words = normalise(value).match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words)].filter(
    (word) => word.length > 1 && !COMMON_WORDS.has(word) && !/^\d+$/.test(word),
  );
}

/**
 * True for equal words and for simple endings of the same word: log, logs,
 * logging. Sharing the first letters is not enough, or "log" would match "login".
 */
export function sameWord(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 3 || !long.startsWith(short)) return false;
  const doubled = short.at(-1);
  const endings = ['s', 'es', 'd', 'ed', 'ing', `${doubled}ed`, `${doubled}ing`];
  return endings.includes(long.slice(short.length));
}

/** Share of `wanted` words that also appear in `available`, from 0 to 1. */
export function overlap(wanted, available) {
  if (wanted.length === 0) return 0;
  const found = wanted.filter((word) => available.some((other) => sameWord(word, other)));
  return found.length / wanted.length;
}
