import api, { route } from '@forge/api';
import { buildSearchJql, rankCandidates } from './matching.js';

/** Every call runs as the current user, so Jira enforces their permissions. */

const FIELDS = ['summary', 'duedate', 'assignee', 'status', 'resolution'];
const HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

function toIssue(raw) {
  const { fields } = raw;
  return {
    id: String(raw.id),
    key: raw.key,
    summary: fields.summary,
    dueDate: fields.duedate ?? null,
    assignee: fields.assignee?.displayName ?? null,
    statusName: fields.status?.name ?? '',
    statusCategory: fields.status?.statusCategory?.key ?? '',
    resolution: fields.resolution?.name ?? null,
  };
}

/** Collects Jira's own explanation, which is more useful than a status code. */
async function readError(response) {
  const body = await response.json().catch(() => ({}));
  const messages = [...(body.errorMessages ?? []), ...Object.values(body.errors ?? {})];
  return { fields: Object.keys(body.errors ?? {}), message: messages.join(' ') };
}

/** @returns {Promise<object|null>} null when the ticket is gone or hidden from this user. */
export async function getIssue(idOrKey) {
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${idOrKey}?fields=${FIELDS.join(',')}`);
  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error(`Jira returned ${response.status} for ticket ${idOrKey}`);
  return toIssue(await response.json());
}

/** Finds tickets that look related to a promise, best first. */
export async function findCandidates(promise) {
  const jql = buildSearchJql(promise);
  if (!jql) return [];
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ jql, fields: FIELDS, maxResults: 100 }),
  });
  if (!response.ok) {
    const { message } = await readError(response);
    throw new Error(`Jira search failed (${response.status}). ${message}`);
  }
  const { issues = [] } = await response.json();
  return rankCandidates(promise, issues.map(toIssue));
}

/** Lists projects this person can create tickets in. */
export async function listProjects() {
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/project/search?action=create&maxResults=50&orderBy=name`);
  if (!response.ok) throw new Error(`Jira returned ${response.status} when listing projects`);
  const { values = [] } = await response.json();
  return values.map(({ id, key, name }) => ({ id: String(id), key, name }));
}

/** Prefers a plain task, then any standard type. Skips subtasks and epics. */
async function pickIssueTypeId(projectId) {
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes`);
  if (!response.ok) throw new Error(`Jira returned ${response.status} when reading ticket types`);
  const { issueTypes = [] } = await response.json();
  const standard = issueTypes.filter((type) => !type.subtask && (type.hierarchyLevel ?? 0) === 0);
  const chosen = standard.find((type) => type.name.toLowerCase() === 'task') ?? standard[0];
  if (!chosen) throw new Error('You cannot create tickets in that project.');
  return chosen.id;
}

/**
 * The description links to the notes but leaves out the quote, because people
 * who can see the ticket may not be allowed to read the notes.
 */
function buildDescription(promise, pageUrl) {
  const text = (value, marks) => ({ type: 'text', text: value, ...(marks && { marks }) });
  const deadline = promise.dueDate ? `Promised for ${promise.dueDate}. ` : '';
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          text(`This was promised to a customer. ${deadline}See the `),
          pageUrl
            ? text('call notes', [{ type: 'link', attrs: { href: pageUrl } }])
            : text('call notes'),
          text(' in Confluence.'),
        ],
      },
    ],
  };
}

function postIssue(fields) {
  return api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ fields }),
  });
}

/**
 * Creates a ticket for a promise.
 *
 * @returns {Promise<{issue: {id: string, key: string}, dueDateSkipped: boolean}>}
 */
export async function createIssue(promise, projectId, pageUrl) {
  const fields = {
    project: { id: projectId },
    issuetype: { id: await pickIssueTypeId(projectId) },
    summary: promise.customer ? `${promise.text} (${promise.customer})` : promise.text,
    description: buildDescription(promise, pageUrl),
    ...(promise.dueDate && { duedate: promise.dueDate }),
  };

  let dueDateSkipped = false;
  let response = await postIssue(fields);
  if (response.status === 400) {
    const error = await readError(response);
    const onlyDueDateFailed = error.fields.length === 1 && error.fields[0] === 'duedate';
    if (!onlyDueDateFailed) throw new Error(error.message || 'Jira rejected the ticket.');
    // Some projects leave the due date off the create form. A ticket without
    // it is still useful, and the screen will show "Not scheduled".
    delete fields.duedate;
    dueDateSkipped = true;
    response = await postIssue(fields);
  }
  if (!response.ok) {
    const { message } = await readError(response);
    throw new Error(message || `Jira returned ${response.status} when creating the ticket`);
  }
  const created = await response.json();
  return { issue: { id: String(created.id), key: created.key }, dueDateSkipped };
}
