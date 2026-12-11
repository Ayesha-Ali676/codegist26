/**
 * Custom UI Resolver — the UI's ONLY backend door.
 * Never runs the verification pipeline synchronously inside a resolver.
 * OWNER: Ayesha
 */

import ResolverImport from '@forge/resolver';
import { runVerdict } from '../core/runVerdict.js';
import { getLatestVerdict, getSettings, getVerdictByRunId, saveSettings } from '../core/storage.js';
import { writeEvidenceLedger } from '../core/ledger.js';
import { seedSampleProject } from '../core/sampleProject.js';

const Resolver = ResolverImport?.default || ResolverImport;
const resolver = new Resolver();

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

  return getLatestVerdict(issueKey);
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
 * Updates Verdict admin settings.
 */
resolver.define('saveSettings', async ({ payload }) => {
  return saveSettings(payload);
});

/**
 * Seeds sample Jira/Confluence data for demo or judge evaluation.
 */
resolver.define('seedSampleProject', async ({ payload }) => {
  // TODO(Ayesha): Gate sample seeding behind Jira admin permission checks.
  return seedSampleProject(payload);
});

export const resolverHandler = resolver.getDefinitions();
