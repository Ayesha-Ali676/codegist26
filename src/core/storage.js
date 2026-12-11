/**
 * Forge KVS Storage wrapper for Verdict runs and admin settings.
 * Validates every verdict object against src/shared/schema.js before saving.
 * OWNER: Ayesha
 */

import { kvs } from '@forge/kvs';
import { DEFAULT_SETTINGS } from '../shared/constants.js';
import { assertValidVerdict } from '../shared/schema.js';

const LATEST_PREFIX = 'verdict:latest:';
const RUN_PREFIX = 'verdict:run:';
const SETTINGS_KEY = 'verdict:settings';

/**
 * Validates and persists a verdict by both runId and latest issueKey pointer.
 * @param {object} verdict
 * @returns {Promise<object>}
 */
export async function saveVerdict(verdict) {
  const validated = assertValidVerdict(verdict);

  // TODO(Ayesha): Add retention pruning and run history list per issueKey.
  await Promise.all([
    kvs.set(`${RUN_PREFIX}${validated.runId}`, validated),
    kvs.set(`${LATEST_PREFIX}${validated.issueKey}`, validated),
  ]);

  return validated;
}

/**
 * Retrieves the latest stored verdict for a Jira issueKey.
 * @param {string} issueKey
 * @returns {Promise<object|null>}
 */
export async function getLatestVerdict(issueKey) {
  if (!issueKey) {
    return null;
  }
  return (await kvs.get(`${LATEST_PREFIX}${issueKey}`)) ?? null;
}

/**
 * Retrieves a specific verdict run by runId.
 * @param {string} runId
 * @returns {Promise<object|null>}
 */
export async function getVerdictByRunId(runId) {
  if (!runId) {
    return null;
  }
  return (await kvs.get(`${RUN_PREFIX}${runId}`)) ?? null;
}

/**
 * Retrieves global Verdict admin settings with defaults applied.
 * @returns {Promise<object>}
 */
export async function getSettings() {
  const stored = await kvs.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored || {}) };
}

/**
 * Persists global Verdict admin settings.
 * @param {object} nextSettings
 * @returns {Promise<object>}
 */
export async function saveSettings(nextSettings) {
  // TODO(Ayesha): Validate settings types and project-level overrides.
  const merged = { ...DEFAULT_SETTINGS, ...(nextSettings || {}) };
  await kvs.set(SETTINGS_KEY, merged);
  return merged;
}
