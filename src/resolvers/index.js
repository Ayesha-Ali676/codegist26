/**
 * Custom UI Resolver — the UI's ONLY backend door.
 * Never runs the verification pipeline synchronously inside a resolver.
 * Enforces Jira administrator permission on settings and sample-project resolvers.
 * OWNER: Ayesha
 */

import ResolverImport from '@forge/resolver';
import { runVerdict } from '../core/runVerdict.js';
import { getSettings, getVerdict, getVerdictByRunId, saveSettings } from '../core/storage.js';
import { writeEvidenceLedger } from '../core/ledger.js';
import { createSampleProject } from '../core/sampleProject.js';
import { isSiteAdmin } from '../integrations/jira.js';

const Resolver = ResolverImport?.default || ResolverImport;
const resolver = new Resolver();

async function requireAdmin() {
  const allowed = await isSiteAdmin();
  if (!allowed) {
    throw new Error('Forbidden: Jira administrator permission is required for this action.');
  }
}

/**
 * Starts an async verification run and immediately returns { issueKey, runId, status: "running" }.
 */
resolver.define('runVerdict', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  const prUrl = payload?.prUrl;
  return runVerdict({ issueKey, prUrl });
});

/**
 * Polls for the latest verdict by runId or issueKey.
 */
resolver.define('getVerdict', async ({ payload, context }) => {
  const runId = payload?.runId;
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;

  if (runId) {
    const byRun = await getVerdictByRunId(runId);
    if (byRun) {
      return byRun;
    }
  }

  return getVerdict(issueKey);
});

/**
 * Publishes the latest Verdict to a Confluence Evidence Ledger page.
 */
resolver.define('writeLedger', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  return writeEvidenceLedger(issueKey);
});

/**
 * Returns Verdict admin settings.
 */
resolver.define('getSettings', async () => {
  return getSettings();
});

/**
 * Updates Verdict admin settings (Jira admin only).
 */
resolver.define('saveSettings', async ({ payload }) => {
  await requireAdmin();
  return saveSettings(payload);
});

/**
 * Provisions DEMO-1..DEMO-4, Confluence specs, and demo evidence (Jira admin only).
 */
resolver.define('createSampleProject', async ({ payload }) => {
  await requireAdmin();
  return createSampleProject(payload);
});

/**
 * Alias kept for UI compatibility (Jira admin only).
 */
resolver.define('seedSampleProject', async ({ payload }) => {
  await requireAdmin();
  return createSampleProject(payload);
});

export const resolverHandler = resolver.getDefinitions();
export { requireAdmin };
