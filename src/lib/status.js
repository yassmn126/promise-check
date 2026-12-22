/**
 * Compares a promise with its Jira ticket. This is plain date arithmetic on
 * live data, so the language model never decides whether a promise is safe.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_DELIVERED =
  /won'?t|will not|cancel|declin|duplicate|reject|obsolete|abandon|cannot reproduce/i;

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function lateLabel(days) {
  return `Late by ${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * @param {{dueDate: string|null}} promise
 * @param {object|null} issue Ticket from jira.js, or null.
 * @param {'none'|'ok'|'hidden'} linkState `hidden` means a ticket is linked but
 *   was deleted or this person may not see it.
 * @param {string} today YYYY-MM-DD
 * @returns {{kind: string, label: string, daysLate: number, noOwner: boolean, needsAttention: boolean}}
 */
export function getStatus(promise, issue, linkState, today) {
  const result = (kind, label, { daysLate = 0, noOwner = false } = {}) => ({
    kind,
    label,
    daysLate,
    noOwner,
    needsAttention: noOwner || !['onTrack', 'delivered'].includes(kind),
  });

  if (linkState === 'hidden') return result('hidden', "Can't see ticket");
  if (linkState === 'none' || !issue) return result('noTicket', 'No ticket');

  if (issue.statusCategory === 'done') {
    const closedAs = `${issue.resolution ?? ''} ${issue.statusName ?? ''}`;
    return NOT_DELIVERED.test(closedAs)
      ? result('cancelled', 'Cancelled')
      : result('delivered', 'Delivered');
  }

  const noOwner = !issue.assignee;
  if (!promise.dueDate) return result('undated', 'No promised date', { noOwner });

  // Open work cannot finish before today, even if its Jira due date has passed.
  const earliestFinish = issue.dueDate && issue.dueDate > today ? issue.dueDate : today;
  const daysLate = daysBetween(promise.dueDate, earliestFinish);
  if (daysLate > 0) return result('late', lateLabel(daysLate), { daysLate, noOwner });

  // "On track" would be a guess when nobody has planned a date.
  if (!issue.dueDate) return result('unscheduled', 'Not scheduled', { noOwner });
  return result('onTrack', 'On track', { noOwner });
}
