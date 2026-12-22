/**
 * Turns Atlassian Document Format (ADF) into plain text.
 *
 * Confluence returns page bodies as a tree of nodes. Rovo needs readable text,
 * and the quote check needs the same text, so both use this one function.
 */

// Nodes that end a line. Without a break, table cells and list items would run
// together and produce words that are not on the page.
const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'listItem',
  'taskItem',
  'decisionItem',
  'tableCell',
  'tableHeader',
  'tableRow',
  'blockquote',
  'codeBlock',
  'panel',
  'rule',
  'expand',
]);

/** Formats an ADF date node, whose timestamp is milliseconds stored as text. */
function formatDateNode(node) {
  const millis = Number(node.attrs?.timestamp);
  return Number.isFinite(millis) ? new Date(millis).toISOString().slice(0, 10) : '';
}

function nodeToText(node) {
  if (!node || typeof node !== 'object') return '';

  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'date':
      return formatDateNode(node);
    case 'mention':
    case 'emoji':
    case 'status':
      return node.attrs?.text ?? '';
    case 'inlineCard':
    case 'blockCard':
      return node.attrs?.url ?? '';
    default: {
      const inner = (node.content ?? []).map(nodeToText).join('');
      return BLOCK_TYPES.has(node.type) ? `${inner}\n` : inner;
    }
  }
}

/**
 * @param {object} adf Parsed ADF document.
 * @returns {string} Text with one line per block and no blank lines.
 */
export function adfToText(adf) {
  return nodeToText(adf)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}
