/**
 * Confluence REST API integration (only Atlassian caller for Confluence).
 * All functions return null on missing data or error — never throw.
 * OWNER: Ayesha
 */

import api, { route } from '@forge/api';

/**
 * Strips Confluence storage XHTML tags into clean plain text.
 * @param {string} storageHtml
 * @returns {string}
 */
function stripHtmlToPlainText(storageHtml) {
  if (!storageHtml || typeof storageHtml !== 'string') {
    return '';
  }

  return storageHtml
    .replace(/<\/(p|li|h[1-6]|tr|div|br)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Fetches a Confluence page by ID and returns its plain text, or null if unavailable.
 * @param {string} pageId
 * @returns {Promise<string|null>}
 */
async function fetchPagePlainText(pageId) {
  if (!pageId) {
    return null;
  }

  try {
    const res = await api
      .asApp()
      .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, {
        headers: { Accept: 'application/json' },
      });

    if (!res?.ok) {
      return null;
    }

    const page = await res.json();
    const rawHtml = page?.body?.storage?.value || '';
    const text = stripHtmlToPlainText(rawHtml);
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Locates the Confluence spec page linked to a Jira issue and returns its plain text.
 * Checks explicit linked pageIds first, then searches Confluence by issueKey.
 * Returns null if not found or on error — never throws.
 * @param {string} issueKey
 * @param {string[]} [linkedPageIds]
 * @returns {Promise<string|null>}
 */
export async function findSpecPage(issueKey, linkedPageIds = []) {
  if (!issueKey && (!Array.isArray(linkedPageIds) || linkedPageIds.length === 0)) {
    return null;
  }

  try {
    if (Array.isArray(linkedPageIds)) {
      for (const pageId of linkedPageIds) {
        const text = await fetchPagePlainText(pageId);
        if (text) {
          return text;
        }
      }
    }

    if (!issueKey) {
      return null;
    }

    const cql = `text ~ "${issueKey}" AND type = page`;
    const searchRes = await api
      .asApp()
      .requestConfluence(
        route`/wiki/rest/api/content/search?cql=${cql}&limit=1&expand=body.storage`,
        { headers: { Accept: 'application/json' } }
      );

    if (!searchRes?.ok) {
      return null;
    }

    const data = await searchRes.json();
    const firstPage = data?.results?.[0];
    const html = firstPage?.body?.storage?.value || '';
    const text = stripHtmlToPlainText(html);
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Finds an existing Confluence page in a space by exact title.
 * @param {string} spaceKey
 * @param {string} title
 * @returns {Promise<{ id: string, version: number } | null>}
 */
async function findPageByTitle(spaceKey, title) {
  try {
    const res = await api
      .asApp()
      .requestConfluence(
        route`/wiki/rest/api/content?spaceKey=${spaceKey}&title=${title}&expand=version&limit=1`,
        { headers: { Accept: 'application/json' } }
      );

    if (!res?.ok) {
      return null;
    }

    const data = await res.json();
    const page = data?.results?.[0];
    if (!page?.id) {
      return null;
    }

    return {
      id: String(page.id),
      version: Number(page.version?.number ?? 1),
    };
  } catch {
    return null;
  }
}

/**
 * Finds the first available Confluence space key on the site.
 * @returns {Promise<string|null>}
 */
export async function findDefaultSpaceKey() {
  try {
    const res = await api.asApp().requestConfluence(route`/wiki/rest/api/space?limit=1`, {
      headers: { Accept: 'application/json' },
    });
    if (!res?.ok) {
      return null;
    }
    const data = await res.json();
    return data?.results?.[0]?.key || null;
  } catch {
    return null;
  }
}

/**
 * Creates or updates a Confluence evidence ledger page idempotently.
 * If a page with the same title already exists in `spaceKey`, updates it in place.
 * Returns `{ pageId, url, title }` or `null` on failure (never throws).
 * @param {object} params
 * @param {string} params.spaceKey
 * @param {string} params.title
 * @param {string} params.bodyHtml
 * @returns {Promise<{ pageId: string, url: string, title: string } | null>}
 */
export async function upsertLedgerPage({ spaceKey, title, bodyHtml }) {
  const targetSpace = spaceKey || 'ENG';
  if (!title || !bodyHtml) {
    return null;
  }

  try {
    const existing = await findPageByTitle(targetSpace, title);

    const res = existing
      ? await api.asApp().requestConfluence(route`/wiki/rest/api/content/${existing.id}`, {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: existing.id,
            type: 'page',
            title,
            version: { number: existing.version + 1 },
            body: {
              storage: {
                value: bodyHtml,
                representation: 'storage',
              },
            },
          }),
        })
      : await api.asApp().requestConfluence(route`/wiki/rest/api/content`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'page',
            title,
            space: { key: targetSpace },
            body: {
              storage: {
                value: bodyHtml,
                representation: 'storage',
              },
            },
          }),
        });

    if (!res?.ok) {
      return null;
    }

    const page = await res.json();
    const pageId = String(page?.id ?? existing?.id ?? '');
    const base = page?._links?.base || '';
    const webui = page?._links?.webui || '';
    const url = webui ? `${base}${webui}` : null;

    if (!url) {
      return null;
    }

    return {
      pageId,
      title: page?.title || title,
      url,
    };
  } catch (error) {
    console.error('Confluence upsertLedgerPage failed:', error?.message);
    return null;
  }
}
