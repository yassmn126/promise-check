import { createHash } from 'node:crypto';
import { keywords, normalise, overlap } from './text.js';

/**
 * @typedef {object} CustomerPromise
 * @property {string} id
 * @property {string} text      Short description of what was promised.
 * @property {string} customer
 * @property {string} quote     Exact words from the notes.
 * @property {string|null} dueDate  YYYY-MM-DD, or null when none was given.
 * @property {string|null} issueKey Jira ticket a person confirmed.
 * @property {string|null} issueId  Its ID, which survives a move to another project.
 */

const MAX_PROMISES = 50;
// A shorter quote, such as "SSO", would match by accident and prove nothing.
const MIN_QUOTE_LENGTH = 8;
const LIMITS = { text: 200, customer: 100, quote: 600 };

/** Returns a real calendar date as YYYY-MM-DD, or null. */
export function cleanDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  // JavaScript turns 30 February into 2 March, so compare after the round trip.
  const date = new Date(`${match[0]}T00:00:00Z`);
  const isReal = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === match[0];
  return isReal ? match[0] : null;
}

function cleanText(value, limit) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

function makeId(quote, text) {
  return createHash('sha256')
    .update(`${normalise(quote)}|${normalise(text)}`)
    .digest('hex')
    .slice(0, 16);
}

/** True when the page still contains the quote. */
export function isQuoteOnPage(quote, pageText) {
  return normalise(pageText).includes(normalise(quote));
}

/**
 * Checks what the agent extracted against the page itself. Rovo can invent
 * details, so nothing is saved unless its quote really is on the page.
 *
 * @param {string} json JSON array of promises from the agent.
 * @param {string} pageText
 * @returns {{accepted: CustomerPromise[], rejected: {text: string, reason: string}[]}}
 */
export function parsePromises(json, pageText) {
  let items;
  try {
    items = JSON.parse(json);
  } catch {
    return { accepted: [], rejected: [{ text: '', reason: 'The promises were not valid JSON.' }] };
  }
  if (!Array.isArray(items)) {
    return { accepted: [], rejected: [{ text: '', reason: 'The promises must be a JSON array.' }] };
  }

  const accepted = [];
  const rejected = [];
  const seen = new Set();

  for (const item of items) {
    const text = cleanText(item?.text, LIMITS.text);
    // Not shortened: a cut quote could look valid while hiding invented words.
    const quote = cleanText(item?.quote, Infinity);

    if (!text) {
      rejected.push({ text: '', reason: 'It has no description.' });
    } else if (quote.length < MIN_QUOTE_LENGTH) {
      rejected.push({ text, reason: 'The quote is missing or too short.' });
    } else if (quote.length > LIMITS.quote) {
      rejected.push({ text, reason: `The quote is longer than ${LIMITS.quote} characters.` });
    } else if (!isQuoteOnPage(quote, pageText)) {
      rejected.push({ text, reason: 'The quote is not on the page.' });
    } else if (accepted.length >= MAX_PROMISES) {
      rejected.push({ text, reason: `Only ${MAX_PROMISES} promises are allowed per page.` });
    } else {
      const id = makeId(quote, text);
      if (seen.has(id)) continue;
      seen.add(id);
      accepted.push({
        id,
        text,
        customer: cleanText(item.customer, LIMITS.customer),
        quote,
        dueDate: cleanDate(item.dueDate),
        issueKey: null,
        issueId: null,
      });
    }
  }
  return { accepted, rejected };
}

/** Rovo may quote slightly more or less of the same sentence on a second run. */
function quotesOverlap(a, b) {
  const [first, second] = [normalise(a), normalise(b)];
  return first.includes(second) || second.includes(first);
}

/** Finds the saved version of a freshly extracted promise, if there is one. */
function findSaved(promise, saved, fresh) {
  const candidates = saved.filter((other) => quotesOverlap(promise.quote, other.quote));
  const rivals = fresh.filter((other) => quotesOverlap(promise.quote, other.quote));
  // One promise per sentence on both sides: the same one, however it is worded.
  if (candidates.length === 1 && rivals.length === 1) return candidates[0];

  // A sentence can hold several promises, so let the wording decide.
  const words = keywords(promise.text);
  const [best] = candidates
    .map((other) => ({ other, score: overlap(words, keywords(other.text)) }))
    .sort((a, b) => b.score - a.score);
  return best && best.score >= 0.5 ? best.other : undefined;
}

/**
 * Combines a new check with what was saved, so running it again never loses a
 * ticket link that a person confirmed.
 */
export function mergePromises(saved, fresh) {
  const used = new Set();
  const merged = fresh.map((promise) => {
    const available = saved.filter((other) => !used.has(other.id));
    const match = findSaved(promise, available, fresh);
    if (!match) return promise;
    used.add(match.id);
    return { ...promise, id: match.id, issueKey: match.issueKey, issueId: match.issueId };
  });

  // Rovo sometimes misses a promise. Keep it if someone already linked a ticket.
  const missedButLinked = saved.filter((other) => !used.has(other.id) && other.issueKey);
  return [...merged, ...missedButLinked];
}
