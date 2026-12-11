/**
 * Confluence REST API integration (only Atlassian caller for Confluence).
 * OWNER: Ayesha
 */

import api, { route } from '@forge/api';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sampleContext = require('../shared/fixtures/context.sample.json');

/**
 * Fetches a Confluence specification page by page ID.
 * @param {string} pageId
 * @returns {Promise<object|null>}
 */
export async function fetchConfluenceSpec(pageId) {
  // TODO(Ayesha): Fetch page content and version history via api.asApp().requestConfluence(route`...`).
  void api;
  void route;

  if (!pageId) {
    return null;
  }

  return {
    ...sampleContext.confluenceSpec,
    pageId,
  };
}

/**
 * Creates or updates a Confluence evidence ledger page for a verified issue.
 * @param {object} params
 * @param {string} params.spaceKey
 * @param {string} params.title
 * @param {string} params.bodyHtml
 * @returns {Promise<{ pageId: string, url: string, title: string }>}
 */
export async function upsertLedgerPage({ spaceKey, title, bodyHtml }) {
  // TODO(Ayesha): Create/update Confluence page via api.asApp().requestConfluence(route`...`).
  void bodyHtml;

  const targetSpace = spaceKey || 'ENG';
  return {
    pageId: 'stub-ledger-9901',
    title,
    url: `https://verdict-demo.atlassian.net/wiki/spaces/${targetSpace}/pages/stub-ledger-9901`,
  };
}
