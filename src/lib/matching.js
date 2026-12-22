import { keywords, overlap, sameWord } from './text.js';

const MAX_TERMS = 6;
const MAX_CANDIDATES = 5;
// A ticket must cover at least half of what was promised.
const MIN_SCORE = 0.5;

/** Words to search Jira for. */
export function searchTerms(promise) {
  return keywords(promise.text).slice(0, MAX_TERMS);
}

/**
 * Builds the Jira search. Terms contain only letters and digits, so they cannot
 * break out of the quotes and change the query.
 *
 * @returns {string|null} null when the promise has no searchable words.
 */
export function buildSearchJql(promise) {
  const terms = searchTerms(promise);
  if (terms.length === 0) return null;
  // Only summaries are compared below, so searching descriptions would just add
  // noise and could push the right ticket off the first page of results.
  const clauses = terms.map((term) => `summary ~ "${term}*"`);
  return `(${clauses.join(' OR ')}) ORDER BY updated DESC`;
}

/**
 * Decides whether a ticket is close enough to suggest. A wrong suggestion is
 * worse than none, because one click links it.
 */
function isRelated(words, summary, score) {
  if (score < MIN_SCORE) return false;
  const shared = words.filter((word) => summary.some((other) => sameWord(word, other))).length;
  // One shared word proves little ("priority" is in many tickets), unless the
  // ticket is about hardly anything else.
  return shared >= 2 || overlap(summary, words) > 0.5;
}

/** Orders tickets by how well their summary covers the promise, best first. */
export function rankCandidates(promise, issues) {
  const words = keywords(promise.text);
  const customer = keywords(promise.customer);
  return issues
    .map((issue) => {
      const allWords = keywords(issue.summary);
      // Naming the customer is a hint, never enough to suggest a ticket alone.
      const bonus = customer.length > 0 && overlap(customer, allWords) === 1 ? 0.1 : 0;
      const summary = allWords.filter((word) => !customer.includes(word));
      const score = overlap(words, summary);
      return { issue, isMatch: isRelated(words, summary, score), total: score + bonus };
    })
    .filter(({ isMatch }) => isMatch)
    .sort((a, b) => b.total - a.total)
    .slice(0, MAX_CANDIDATES)
    .map(({ issue }) => issue);
}
