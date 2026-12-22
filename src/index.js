import { getPage } from './lib/confluence.js';
import { logAction } from './lib/log.js';
import { mergePromises, parsePromises } from './lib/promises.js';
import { loadPage, savePage } from './lib/store.js';

export { handler as resolver } from './resolvers.js';

/**
 * Rovo actions. The agent can read notes and save what it found, and nothing
 * else. Linking and creating tickets only happens on the review screen, so the
 * agent cannot skip a person's approval.
 */

const NO_PAGE = {
  error: 'No page found. Ask the user to open the call notes page in Confluence and try again.',
};
const NO_ACCESS = { error: 'This user cannot open that page, or it does not exist.' };

/**
 * Picks the page to work on. The page the user is viewing comes from Forge and
 * is reliable, so it wins over the ID supplied by the language model.
 */
function resolvePageId(payload) {
  const candidate = payload.context?.confluence?.contentId ?? payload.pageId;
  return /^\d+$/.test(String(candidate ?? '')) ? String(candidate) : null;
}

/** Returns the text of the call notes. */
export async function readCallNotes(payload) {
  const pageId = resolvePageId(payload);
  logAction('read-call-notes', { pageId });
  if (!pageId) return NO_PAGE;

  const page = await getPage(pageId);
  if (!page) return NO_ACCESS;

  return {
    pageId: page.id,
    title: page.title,
    // Lets the agent work out dates such as "end of March".
    pageCreated: page.createdAt,
    today: new Date().toISOString().slice(0, 10),
    text: page.text,
  };
}

/** Checks the extracted promises against the page and saves the real ones. */
export async function savePromises(payload) {
  const pageId = resolvePageId(payload);
  if (!pageId) return NO_PAGE;

  // Read the page again rather than trusting text passed back by the agent.
  const page = await getPage(pageId);
  if (!page) return NO_ACCESS;

  const { accepted, rejected } = parsePromises(payload.promisesJson, page.text);
  logAction('save-promises', { pageId, accepted: accepted.length, rejected: rejected.length });
  // When every item was refused the agent made a mistake. Keep what was saved
  // before and let it try again.
  if (accepted.length === 0 && rejected.length > 0) {
    return { saved: 0, rejected, hint: 'Nothing was saved. Fix these problems and try once more.' };
  }

  const previous = await loadPage(pageId);
  const promises = mergePromises(previous?.promises ?? [], accepted);
  await savePage(pageId, { checkedAt: new Date().toISOString(), promises });

  return {
    saved: accepted.length,
    rejected,
    promises: accepted.map(({ text, customer, dueDate }) => ({ text, customer, dueDate })),
    nextStep: 'Tell the user to open Promise Check under the page title to review them.',
  };
}
