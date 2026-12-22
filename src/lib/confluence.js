import api, { route } from '@forge/api';
import { adfToText } from './page-text.js';

/**
 * Loads a page as the current user, so Confluence applies that person's own
 * permissions. The rest of the app also uses this as its access check.
 *
 * @param {string} pageId
 * @returns {Promise<{id: string, title: string, url: string|null, createdAt: string|null, text: string} | null>}
 *   null when the page does not exist or this user may not open it.
 */
export async function getPage(pageId) {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);

  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Confluence returned ${response.status} for page ${pageId}`);
  }

  const page = await response.json();
  const body = page.body?.atlas_doc_format?.value;
  const { base, webui } = page._links ?? {};
  return {
    id: String(page.id),
    title: page.title,
    url: base && webui ? `${base}${webui}` : null,
    createdAt: page.createdAt?.slice(0, 10) ?? null,
    text: body ? adfToText(JSON.parse(body)) : '',
  };
}
