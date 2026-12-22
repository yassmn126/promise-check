import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { adfToText } from '../src/lib/page-text.js';
import { cleanDate, isQuoteOnPage, mergePromises, parsePromises } from '../src/lib/promises.js';
import { getStatus } from '../src/lib/status.js';
import { buildSearchJql, rankCandidates } from '../src/lib/matching.js';

const PAGE = `Acme quarterly call
Dana: we\u2019ll have SSO login live by 1 March, and audit log export by 15 February.
We also agreed to host their data in the EU from 1 April.`;

const item = (over = {}) => ({
  text: 'SSO login',
  customer: 'Acme',
  quote: "we'll have SSO login live by 1 March",
  dueDate: '2027-03-01',
  ...over,
});
const parse = (...items) => parsePromises(JSON.stringify(items), PAGE);

describe('page text', () => {
  test('keeps cells and list items apart and reads dates and mentions', () => {
    const cell = (text) => ({
      type: 'tableCell',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    const text = adfToText({
      type: 'doc',
      content: [
        { type: 'table', content: [{ type: 'tableRow', content: [cell('SSO'), cell('March')] }] },
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { text: '@Dana' } },
            { type: 'text', text: ' by ' },
            { type: 'date', attrs: { timestamp: String(Date.UTC(2027, 2, 1)) } },
          ],
        },
      ],
    });
    assert.equal(text, 'SSO\nMarch\n@Dana by 2027-03-01');
  });

  test('handles an empty page', () => assert.equal(adfToText({ type: 'doc' }), ''));
});

describe('checking what the agent extracted', () => {
  test('accepts a quote despite curly quotes, case and spacing', () => {
    const { accepted, rejected } = parse(item({ quote: "We'll  have SSO\nlogin live by 1 March" }));
    assert.equal(accepted.length, 1);
    assert.equal(rejected.length, 0);
    assert.equal(accepted[0].dueDate, '2027-03-01');
    assert.equal(accepted[0].issueKey, null);
  });

  test('rejects a quote that is not on the page', () => {
    const { accepted, rejected } = parse(item({ quote: 'we will refund every invoice' }));
    assert.equal(accepted.length, 0);
    assert.match(rejected[0].reason, /not on the page/);
  });

  test('rejects a real quote with invented words added', () => {
    const { accepted } = parse(item({ quote: "we'll have SSO login live by 1 March for free" }));
    assert.equal(accepted.length, 0);
  });

  test('rejects quotes that are too short, and items with no description', () => {
    const { accepted, rejected } = parse(item({ quote: 'SSO' }), item({ text: '' }), null);
    assert.equal(accepted.length, 0);
    assert.equal(rejected.length, 3);
  });

  test('explains malformed input instead of throwing', () => {
    assert.match(parsePromises('not json', PAGE).rejected[0].reason, /valid JSON/);
    assert.match(parsePromises('{"a":1}', PAGE).rejected[0].reason, /JSON array/);
  });

  test('drops exact duplicates', () => assert.equal(parse(item(), item()).accepted.length, 1));

  test('only keeps real calendar dates', () => {
    assert.equal(cleanDate('2027-03-01'), '2027-03-01');
    assert.equal(cleanDate('2027-02-30'), null);
    assert.equal(cleanDate('next March'), null);
    assert.equal(cleanDate(undefined), null);
  });

  test('notices when a quote was edited out of the notes', () => {
    assert.equal(isQuoteOnPage('host their data in the EU', PAGE), true);
    assert.equal(isQuoteOnPage('host their data in the US', PAGE), false);
  });
});

describe('running the check again', () => {
  const link = (promise, key) => ({ ...promise, issueKey: key, issueId: `id-${key}` });

  test('keeps the ticket when Rovo rewords the promise', () => {
    const [saved] = parse(item()).accepted;
    const [fresh] = parse(item({ text: 'Single sign-on' })).accepted;
    const [merged, ...rest] = mergePromises([link(saved, 'ENG-42')], [fresh]);
    assert.equal(rest.length, 0);
    assert.equal(merged.issueKey, 'ENG-42');
    assert.equal(merged.id, saved.id);
    assert.equal(merged.text, 'Single sign-on');
  });

  test('does not mix up two promises from one sentence', () => {
    const quote = 'SSO login live by 1 March, and audit log export by 15 February';
    const both = [item({ quote }), item({ quote, text: 'Audit log export' })];
    const [sso, audit] = parse(...both).accepted;
    const fresh = parse(...both.reverse()).accepted;
    const merged = mergePromises([link(sso, 'ENG-42'), link(audit, 'ENG-7')], fresh);
    assert.deepEqual(
      merged.map((p) => [p.text, p.issueKey]),
      [
        ['Audit log export', 'ENG-7'],
        ['SSO login', 'ENG-42'],
      ],
    );
  });

  test('keeps a linked promise Rovo missed, and drops an unlinked one', () => {
    const [saved] = parse(item()).accepted;
    assert.equal(mergePromises([link(saved, 'ENG-42')], []).length, 1);
    assert.equal(mergePromises([saved], []).length, 0);
  });
});

describe('status', () => {
  const today = '2026-12-22';
  const promise = { dueDate: '2027-03-01' };
  const issue = (over = {}) => ({
    key: 'ENG-42',
    dueDate: '2027-02-20',
    assignee: 'Dana',
    statusName: 'In Progress',
    statusCategory: 'indeterminate',
    resolution: null,
    ...over,
  });
  const label = (i, p = promise, day = today) => getStatus(p, i, 'ok', day).label;

  test('on track, including a due date equal to the promise', () => {
    assert.equal(label(issue()), 'On track');
    assert.equal(label(issue({ dueDate: '2027-03-01' })), 'On track');
    assert.equal(getStatus(promise, issue(), 'ok', today).needsAttention, false);
  });

  test('late, counted in days', () => {
    assert.equal(label(issue({ dueDate: '2027-03-20' })), 'Late by 19 days');
    assert.equal(label(issue({ dueDate: '2027-03-02' })), 'Late by 1 day');
  });

  test('open work past the promised date is late whatever Jira says', () => {
    assert.equal(label(issue({ dueDate: null }), promise, '2027-03-04'), 'Late by 3 days');
    assert.equal(label(issue(), promise, '2027-03-04'), 'Late by 3 days');
  });

  test('no ticket and a ticket this person cannot see are different', () => {
    assert.equal(getStatus(promise, null, 'none', today).label, 'No ticket');
    assert.equal(getStatus(promise, null, 'hidden', today).label, "Can't see ticket");
  });

  test('closed work is delivered or cancelled', () => {
    const done = { statusCategory: 'done', statusName: 'Done' };
    assert.equal(label(issue({ ...done, resolution: 'Done' })), 'Delivered');
    assert.equal(label(issue({ ...done, resolution: "Won't Do" })), 'Cancelled');
    assert.equal(label(issue({ ...done, statusName: 'Cancelled' })), 'Cancelled');
  });

  test('missing dates and owners are flagged', () => {
    assert.equal(label(issue({ dueDate: null })), 'Not scheduled');
    assert.equal(label(issue(), { dueDate: null }), 'No promised date');
    const unowned = getStatus(promise, issue({ assignee: null }), 'ok', today);
    assert.equal(unowned.label, 'On track');
    assert.equal(unowned.noOwner, true);
    assert.equal(unowned.needsAttention, true);
  });
});

describe('finding tickets', () => {
  const promise = { text: 'Audit log export', customer: 'Acme' };

  test('ranks the closest summary first and leaves out unrelated tickets', () => {
    const issues = [
      { key: 'A-1', summary: 'Audit trail export for admins' },
      { key: 'A-2', summary: 'Export audit logs as CSV' },
      { key: 'A-3', summary: 'Acme onboarding deck' },
      { key: 'A-4', summary: 'Rotate application logs' },
    ];
    assert.deepEqual(
      rankCandidates(promise, issues).map((i) => i.key),
      ['A-2', 'A-1'],
    );
  });

  const isSuggested = (text, summary) =>
    rankCandidates({ text, customer: 'Acme' }, [{ key: 'A-1', summary }]).length === 1;

  test('does not suggest tickets that share one ordinary word', () => {
    // All three were suggested on the demo site.
    assert.equal(isSuggested('Provide audit log export', 'SSO login'), false);
    assert.equal(isSuggested('Host data in the EU', 'Host Webinars on new features'), false);
    assert.equal(isSuggested('Provide priority support', 'splunk priority us'), false);
    assert.equal(isSuggested('Provide priority support', 'splunk priority update'), false);
  });

  test('still suggests tickets that are worded differently', () => {
    assert.equal(isSuggested('Deliver SSO login', 'SSO login'), true);
    assert.equal(isSuggested('Host data in the EU', 'EU hosting for Acme'), true);
    assert.equal(isSuggested('Provide priority support', 'Priority support for Acme'), true);
    assert.equal(isSuggested('Provide audit log export', 'Audit logging: CSV export'), true);
  });

  test('search text cannot change the query', () => {
    const jql = buildSearchJql({ text: 'SSO" OR project = SECRET --' });
    assert.equal(jql.split('"').length % 2, 1);
    assert.ok(!jql.includes('project ='));
  });

  test('has nothing to search for when only common words remain', () => {
    assert.equal(buildSearchJql({ text: 'we will support you' }), null);
  });
});
