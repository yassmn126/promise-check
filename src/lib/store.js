import { kvs } from '@forge/kvs';

/**
 * Saved data. Forge keeps it separate for every site.
 *
 *   page:<pageId>              promises found on a page
 *   issue:<issueId>            which promises link to a ticket, for the Jira panel
 *   claim:<pageId>:<promiseId> short lock that stops a double click making two tickets
 *
 * Quotes are only stored under the page, so a reader must pass the page's own
 * permission check before the app can return one.
 */

const pageKey = (pageId) => `page:${pageId}`;
const issueKey = (issueId) => `issue:${issueId}`;
const claimKey = (pageId, promiseId) => `claim:${pageId}:${promiseId}`;

// Longer than a Forge function can run, so an older claim belongs to a request
// that has already failed.
const CLAIM_LIFETIME_MS = 60 * 1000;

/** @returns {Promise<{checkedAt: string, promises: object[]} | undefined>} */
export function loadPage(pageId) {
  return kvs.get(pageKey(pageId));
}

export function savePage(pageId, record) {
  return kvs.set(pageKey(pageId), record);
}

/** @returns {Promise<{pageId: string, promiseId: string}[]>} */
export async function loadIssueRefs(issueId) {
  return (await kvs.get(issueKey(issueId))) ?? [];
}

const isSameRef = (ref, pageId, promiseId) => ref.pageId === pageId && ref.promiseId === promiseId;

async function removeIssueRef(issueId, pageId, promiseId) {
  const refs = await loadIssueRefs(issueId);
  const remaining = refs.filter((ref) => !isSameRef(ref, pageId, promiseId));
  if (remaining.length > 0) await kvs.set(issueKey(issueId), remaining);
  else await kvs.delete(issueKey(issueId));
}

async function addIssueRef(issueId, pageId, promiseId) {
  const refs = await loadIssueRefs(issueId);
  if (refs.some((ref) => isSameRef(ref, pageId, promiseId))) return;
  await kvs.set(issueKey(issueId), [...refs, { pageId, promiseId }]);
}

/**
 * Links a promise to a ticket, or removes the link when `issue` is null.
 *
 * @returns {Promise<object|null>} the updated promise, or null when it no longer exists.
 */
export async function linkPromise(pageId, promiseId, issue) {
  const record = await loadPage(pageId);
  const promise = record?.promises.find((item) => item.id === promiseId);
  if (!promise) return null;

  const previousIssueId = promise.issueId;
  promise.issueKey = issue?.key ?? null;
  promise.issueId = issue?.id ?? null;
  await savePage(pageId, record);

  if (previousIssueId && previousIssueId !== issue?.id) {
    await removeIssueRef(previousIssueId, pageId, promiseId);
  }
  if (issue) await addIssueRef(issue.id, pageId, promiseId);
  return promise;
}

/**
 * Reserves a promise while its ticket is being created.
 *
 * @returns {Promise<boolean>} false when another request holds the claim.
 */
export async function claimPromise(pageId, promiseId) {
  const key = claimKey(pageId, promiseId);
  const existing = await kvs.get(key);
  // Forge can take hours to remove expired values, so check the age here too.
  if (existing && Date.now() - existing.at > CLAIM_LIFETIME_MS) await kvs.delete(key);

  try {
    await kvs.set(
      key,
      { at: Date.now() },
      { keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'MINUTES', value: 5 } },
    );
    return true;
  } catch (error) {
    // Only treat this as "taken" if the claim is really there. Any other
    // storage failure should be reported, not hidden.
    if (await kvs.get(key)) return false;
    throw error;
  }
}

export function releaseClaim(pageId, promiseId) {
  return kvs.delete(claimKey(pageId, promiseId));
}
