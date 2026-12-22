import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

/**
 * Runs the real actions and resolvers against small stand-ins for Forge
 * storage, Confluence and Jira.
 */

const PAGE_TEXT = 'We promised Acme that SSO login will be ready by 1 March 2027.';
const QUOTE = 'SSO login will be ready by 1 March 2027';

let storage;
let tickets;
let canReadPage;
let failNextCreate;

const reply = (status, body) => ({
  status,
  ok: status < 400,
  json: async () => structuredClone(body),
});

function requestConfluence() {
  if (!canReadPage) return reply(404, {});
  const document = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: PAGE_TEXT }] }],
  };
  return reply(200, {
    id: '123',
    title: 'Acme call',
    createdAt: '2026-12-01T10:00:00Z',
    body: { atlas_doc_format: { value: JSON.stringify(document) } },
    _links: { base: 'https://example.test/wiki', webui: '/pages/123' },
  });
}

function requestJira(path, options = {}) {
  if (path.startsWith('/rest/api/3/issue/createmeta/')) {
    return reply(200, { issueTypes: [{ id: '1', name: 'Task', subtask: false }] });
  }
  if (path === '/rest/api/3/issue' && options.method === 'POST') {
    if (failNextCreate) {
      const errors = failNextCreate;
      failNextCreate = null;
      return reply(400, { errors });
    }
    const { fields } = JSON.parse(options.body);
    const id = String(tickets.length + 1);
    const ticket = {
      id,
      key: `ENG-${id}`,
      fields: {
        summary: fields.summary,
        duedate: fields.duedate ?? null,
        assignee: { displayName: 'Sam' },
        status: { name: 'To Do', statusCategory: { key: 'new' } },
        resolution: null,
      },
    };
    tickets.push(ticket);
    return reply(201, { id, key: ticket.key });
  }
  if (path === '/rest/api/3/search/jql') return reply(200, { issues: tickets });
  const idOrKey = /^\/rest\/api\/3\/issue\/([^?]+)/.exec(path)?.[1];
  const found = tickets.find((ticket) => ticket.id === idOrKey || ticket.key === idOrKey);
  return found ? reply(200, found) : reply(404, {});
}

mock.module('@forge/api', {
  defaultExport: {
    asUser: () => ({
      requestConfluence: async (path) => requestConfluence(path),
      requestJira: async (path, options) => requestJira(path, options),
    }),
  },
  namedExports: { route: (parts, ...values) => String.raw({ raw: parts }, ...values) },
});

mock.module('@forge/kvs', {
  namedExports: {
    kvs: {
      get: async (key) => structuredClone(storage.get(key)),
      delete: async (key) => void storage.delete(key),
      set: async (key, value, options) => {
        if (options?.keyPolicy === 'FAIL_IF_EXISTS' && storage.has(key)) throw new Error('exists');
        storage.set(key, structuredClone(value));
      },
    },
  },
});

const { readCallNotes, savePromises, resolver } = await import('../src/index.js');

const agentContext = { confluence: { contentId: '123' } };
const save = (promises, context = agentContext) =>
  savePromises({ promisesJson: JSON.stringify(promises), context });
const onPage = (functionKey, payload) =>
  resolver({ call: { functionKey, payload }, context: { extension: { content: { id: '123' } } } });
const onTicket = (id) =>
  resolver({
    call: { functionKey: 'getIssuePromises' },
    context: { extension: { issue: { id } } },
  });

const SSO = { text: 'Deliver SSO login', customer: 'Acme', quote: QUOTE, dueDate: '2027-03-01' };

async function saveSso() {
  await save([SSO]);
  const { promises } = await onPage('getReview');
  return promises[0].id;
}

beforeEach(() => {
  storage = new Map();
  tickets = [];
  canReadPage = true;
  failNextCreate = null;
});

test('the page being viewed wins over an ID supplied by the model', async () => {
  const result = await readCallNotes({ pageId: '999', context: agentContext });
  assert.equal(result.pageId, '123');
  assert.equal(result.text.trim(), PAGE_TEXT);
});

test('actions refuse a page the user cannot open', async () => {
  canReadPage = false;
  assert.ok((await readCallNotes({ context: agentContext })).error);
  assert.ok((await save([SSO])).error);
  assert.equal(storage.size, 0);
});

test('an invented quote is not saved and does not wipe earlier results', async () => {
  await saveSso();
  const result = await save([{ ...SSO, quote: 'We will refund you in full' }]);
  assert.equal(result.saved, 0);
  assert.equal(result.rejected.length, 1);
  assert.equal((await onPage('getReview')).promises.length, 1);
});

test('the review is empty before the first check', async () => {
  assert.deepEqual(await onPage('getReview'), { checkedAt: null, promises: [] });
});

test('creating a ticket links it and shows live status', async () => {
  const promiseId = await saveSso();
  const created = await onPage('createTicket', { promiseId, projectId: '10' });
  assert.equal(created.key, 'ENG-1');

  let [promise] = (await onPage('getReview')).promises;
  assert.equal(promise.status.label, 'On track');

  tickets[0].fields.duedate = '2027-03-20';
  [promise] = (await onPage('getReview')).promises;
  assert.equal(promise.status.label, 'Late by 19 days');
});

test('each change returns the updated row, so the screen need not reload', async () => {
  const promiseId = await saveSso();
  const created = await onPage('createTicket', { promiseId, projectId: '10' });
  assert.equal(created.promise.status.label, 'On track');
  assert.equal(created.promise.issue.key, 'ENG-1');

  const unlinked = await onPage('unlink', { promiseId });
  assert.equal(unlinked.promise.status.label, 'No ticket');
  assert.deepEqual(unlinked.promise.candidates.map(({ key }) => key), ['ENG-1']);

  const linked = await onPage('confirmMatch', { promiseId, issueKey: 'ENG-1' });
  assert.equal(linked.promise.issueKey, 'ENG-1');
  assert.deepEqual(linked.promise, (await onPage('getReview')).promises[0]);
});

test('clicking create twice makes one ticket', async () => {
  const promiseId = await saveSso();
  const payload = { promiseId, projectId: '10' };
  await Promise.allSettled([onPage('createTicket', payload), onPage('createTicket', payload)]);
  await onPage('createTicket', payload);
  assert.equal(tickets.length, 1);
});

test('a failed create can be tried again', async () => {
  const promiseId = await saveSso();
  const payload = { promiseId, projectId: '10' };
  failNextCreate = { components: 'Component is required.' };
  await assert.rejects(onPage('createTicket', payload), /Component is required/);
  assert.equal((await onPage('createTicket', payload)).key, 'ENG-1');
});

test('a project without a due date field still gets a ticket', async () => {
  const promiseId = await saveSso();
  failNextCreate = { duedate: 'Field cannot be set.' };
  const created = await onPage('createTicket', { promiseId, projectId: '10' });
  assert.equal(created.dueDateSkipped, true);
  assert.equal((await onPage('getReview')).promises[0].status.label, 'Not scheduled');
});

test('the ticket panel hides the wording from people who cannot open the notes', async () => {
  const promiseId = await saveSso();
  await onPage('createTicket', { promiseId, projectId: '10' });
  assert.equal((await onTicket('1'))[0].notes.quote, QUOTE);

  canReadPage = false;
  const [hidden] = await onTicket('1');
  assert.equal(hidden.notes, null);
  assert.ok(!JSON.stringify(hidden).includes('SSO'));
});

test('removing a link clears the ticket panel', async () => {
  const promiseId = await saveSso();
  await onPage('createTicket', { promiseId, projectId: '10' });
  await onPage('unlink', { promiseId });
  assert.deepEqual(await onTicket('1'), []);
  assert.equal((await onPage('getReview')).promises[0].status.label, 'No ticket');
});

test('a saved ticket link survives a second check', async () => {
  const promiseId = await saveSso();
  await onPage('createTicket', { promiseId, projectId: '10' });
  await save([{ ...SSO, text: 'Ship single sign-on' }]);
  assert.equal((await onPage('getReview')).promises[0].issueKey, 'ENG-1');
});
