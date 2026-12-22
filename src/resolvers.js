import { makeResolver } from '@forge/resolver';
import { getPage } from './lib/confluence.js';
import { createIssue, findCandidates, getIssue, listProjects } from './lib/jira.js';
import { withLogging } from './lib/log.js';
import { isQuoteOnPage } from './lib/promises.js';
import { getStatus } from './lib/status.js';
import {
  claimPromise,
  linkPromise,
  loadIssueRefs,
  loadPage,
  releaseClaim,
} from './lib/store.js';

/**
 * Backends for the two screens. The page or ticket always comes from Forge's
 * context, never from the browser's request, so nobody can ask for another one.
 */

const today = () => new Date().toISOString().slice(0, 10);

/** Loads the page the user is on. This doubles as the permission check. */
async function requirePage({ context }) {
  const pageId = context.extension?.content?.id;
  const page = pageId ? await getPage(String(pageId)) : null;
  if (!page) throw new Error('You cannot open this page.');
  return page;
}

async function requirePromise(pageId, promiseId) {
  const record = await loadPage(pageId);
  const promise = record?.promises.find((item) => item.id === promiseId);
  if (!promise) throw new Error('This promise has changed. Refresh and try again.');
  return promise;
}

/**
 * Adds the live ticket, status and, when unlinked, suggested tickets.
 * Pass `knownIssue` when the ticket was just read, to save a Jira call.
 */
async function describePromise(promise, page, knownIssue = null) {
  const isLinked = Boolean(promise.issueId);
  const issue = knownIssue ?? (isLinked ? await getIssue(promise.issueId) : null);
  const linkState = !isLinked ? 'none' : issue ? 'ok' : 'hidden';
  return {
    ...promise,
    issue,
    status: getStatus(promise, issue, linkState, today()),
    candidates: isLinked ? [] : await findCandidates(promise),
    // The notes may have been edited since the promise was found.
    quoteChanged: !isQuoteOnPage(promise.quote, page.text),
  };
}

async function getReview(request) {
  const page = await requirePage(request);
  const record = await loadPage(page.id);
  if (!record) return { checkedAt: null, promises: [] };
  return {
    checkedAt: record.checkedAt,
    promises: await Promise.all(record.promises.map((promise) => describePromise(promise, page))),
  };
}

async function confirmMatch(request) {
  const page = await requirePage(request);
  const { promiseId, issueKey } = request.payload;
  const issue = await getIssue(issueKey);
  if (!issue) throw new Error(`You cannot see ${issueKey}, or it no longer exists.`);
  const promise = await linkPromise(page.id, promiseId, issue);
  if (!promise) throw new Error('This promise has changed. Refresh and try again.');
  return { promise: await describePromise(promise, page, issue) };
}

async function unlink(request) {
  const page = await requirePage(request);
  const promise = await linkPromise(page.id, request.payload.promiseId, null);
  if (!promise) throw new Error('This promise has changed. Refresh and try again.');
  return { promise: await describePromise(promise, page) };
}

async function getProjects(request) {
  await requirePage(request);
  return listProjects();
}

async function createTicket(request) {
  const page = await requirePage(request);
  const { promiseId, projectId } = request.payload;

  if (!(await claimPromise(page.id, promiseId))) {
    throw new Error('A ticket for this promise is already being created.');
  }
  try {
    // Checked after claiming, so a second click sees the first one's ticket.
    const promise = await requirePromise(page.id, promiseId);
    if (promise.issueKey) {
      const existing = await describePromise(promise, page);
      return { key: promise.issueKey, dueDateSkipped: false, promise: existing };
    }

    const { issue, dueDateSkipped } = await createIssue(promise, String(projectId), page.url);
    const linked = await linkPromise(page.id, promiseId, issue);
    if (!linked) {
      throw new Error(`${issue.key} was created, but the promise changed so it was not linked.`);
    }
    return { key: issue.key, dueDateSkipped, promise: await describePromise(linked, page) };
  } finally {
    await releaseClaim(page.id, promiseId);
  }
}

/** For the Jira panel: promises that depend on the ticket being viewed. */
async function getIssuePromises({ context }) {
  const issueId = context.extension?.issue?.id;
  const issue = issueId ? await getIssue(String(issueId)) : null;
  if (!issue) throw new Error('You cannot open this ticket.');

  const refs = await loadIssueRefs(issue.id);
  const results = await Promise.all(
    refs.map(async ({ pageId, promiseId }) => {
      const [record, page] = await Promise.all([loadPage(pageId), getPage(pageId)]);
      const promise = record?.promises.find((item) => item.id === promiseId);
      if (!promise) return null;
      return {
        id: `${pageId}:${promiseId}`,
        customer: promise.customer,
        dueDate: promise.dueDate,
        status: getStatus(promise, issue, 'ok', today()),
        // The wording comes from the notes, so only send it to people who can
        // open them.
        notes: page && {
          text: promise.text,
          quote: promise.quote,
          title: page.title,
          url: page.url,
        },
      };
    }),
  );
  return results.filter(Boolean);
}

export const handler = makeResolver({
  getReview: withLogging('getReview', getReview),
  confirmMatch: withLogging('confirmMatch', confirmMatch),
  unlink: withLogging('unlink', unlink),
  listProjects: withLogging('listProjects', getProjects),
  createTicket: withLogging('createTicket', createTicket),
  getIssuePromises: withLogging('getIssuePromises', getIssuePromises),
});
