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
 * Helper that calls Confluence asApp first, and falls back to asUser when asApp
 * lacks space permissions (common on user-created spaces).
 * @param {object} routeUrl
 * @param {object} options
 * @returns {Promise<Response|null>}
 */
async function callConfluence(routeUrl, options) {
  let res = null;
  try {
    res = await api.asApp().requestConfluence(routeUrl, options);
    if (res?.ok) {
      return res;
    }
  } catch (err) {
    console.warn('Confluence asApp call threw:', err?.message);
  }

  try {
    if (typeof api.asUser === 'function') {
      const userRes = await api.asUser().requestConfluence(routeUrl, options);
      if (userRes?.ok) {
        return userRes;
      }
      const errText = typeof userRes?.text === 'function' ? await userRes.text() : '';
      console.error(
        `Confluence asUser failed (${userRes?.status}):`,
        errText.slice(0, 300)
      );
      return userRes;
    }
  } catch (err) {
    console.warn('Confluence asUser fallback unavailable:', err?.message);
  }

  if (res && !res.ok) {
    const errText = typeof res?.text === 'function' ? await res.text() : '';
    console.error(`Confluence asApp failed (${res.status}):`, errText.slice(0, 300));
  }
  return res;
}

/**
 * Resolves a Confluence space key (e.g. "ENG") to its numeric v2 spaceId.
 * Falls back to the first accessible space if the requested key is not found.
 * @param {string} [spaceKey]
 * @returns {Promise<{ id: string, key: string } | null>}
 */
async function resolveSpace(spaceKey) {
  try {
    if (spaceKey) {
      const res = await callConfluence(
        route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`,
        { headers: { Accept: 'application/json' } }
      );
      if (res?.ok) {
        const data = await res.json();
        const match = data?.results?.[0];
        if (match?.id) {
          return { id: String(match.id), key: match.key || spaceKey };
        }
      }
    }

    const fallbackRes = await callConfluence(route`/wiki/api/v2/spaces?limit=10`, {
      headers: { Accept: 'application/json' },
    });
    if (!fallbackRes?.ok) {
      return null;
    }
    const fallbackData = await fallbackRes.json();
    const results = Array.isArray(fallbackData?.results) ? fallbackData.results : [];
    const globalSpace = results.find((s) => s.type === 'global') || results[0];
    if (!globalSpace?.id) {
      return null;
    }
    return { id: String(globalSpace.id), key: globalSpace.key || spaceKey || 'ENG' };
  } catch {
    return null;
  }
}

/**
 * Finds an existing Confluence page in a space by exact title (Confluence v2 API).
 * @param {string} spaceId
 * @param {string} title
 * @returns {Promise<{ id: string, version: number } | null>}
 */
async function findPageByTitle(spaceId, title) {
  try {
    const res = await callConfluence(
      route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&limit=1`,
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
 * Finds the first available Confluence space key on the site (Confluence v2 API).
 * @returns {Promise<string|null>}
 */
export async function findDefaultSpaceKey() {
  const space = await resolveSpace();
  return space?.key || null;
}

/**
 * Creates or updates a Confluence evidence ledger page idempotently using Confluence v2 API.
 * If a page with the same title already exists in the space, updates it in place.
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
    const space = await resolveSpace(targetSpace);
    if (!space?.id) {
      console.error(`Confluence upsertLedgerPage: could not resolve spaceId for ${targetSpace}`);
      return null;
    }

    const existing = await findPageByTitle(space.id, title);

    const res = existing
      ? await callConfluence(route`/wiki/api/v2/pages/${existing.id}`, {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: existing.id,
            status: 'current',
            title,
            body: {
              representation: 'storage',
              value: bodyHtml,
            },
            version: {
              number: existing.version + 1,
              message: 'Updated by Verdict',
            },
          }),
        })
      : await callConfluence(route`/wiki/api/v2/pages`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            spaceId: space.id,
            status: 'current',
            title,
            body: {
              representation: 'storage',
              value: bodyHtml,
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
