/**
 * Sample project seeder for judge and hackathon demo setup.
 * OWNER: Ayesha
 */

import { createRequire } from 'node:module';
import { createSampleIssue } from '../integrations/jira.js';
import { upsertLedgerPage } from '../integrations/confluence.js';
import { getSettings, saveVerdict } from './storage.js';

const require = createRequire(import.meta.url);
const sampleContradicted = require('../shared/fixtures/verdict.contradicted.json');

/**
 * Seeds a sample Jira issue, Confluence ledger stub, and stored verdict for quick demos.
 * @param {object} [params]
 * @param {string} [params.projectKey]
 * @returns {Promise<{ issueKey: string, ledgerUrl: string, seeded: boolean }>}
 */
export async function seedSampleProject({ projectKey = 'PROJ' } = {}) {
  // TODO(Ayesha): Create full demo Jira project issues, linked Confluence spec, and Bitbucket PR links.
  const settings = await getSettings();
  const issue = await createSampleIssue(projectKey);

  const verdict = {
    ...sampleContradicted,
    issueKey: issue.key,
  };
  await saveVerdict(verdict);

  const ledger = await upsertLedgerPage({
    spaceKey: settings.ledgerSpaceKey,
    title: `Verdict Sample Spec — ${issue.key}`,
    bodyHtml: '<p>Sample seeded Verdict demonstration issue.</p>',
  });

  return {
    issueKey: issue.key,
    ledgerUrl: ledger.url,
    seeded: true,
  };
}
