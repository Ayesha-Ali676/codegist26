/**
 * Forge KVS Storage wrapper for Verdict runs and admin settings.
 * Validates every verdict object against src/shared/schema.js before writing.
 * OWNER: Ayesha
 */

import { kvs } from '@forge/kvs';
import { DEFAULT_SETTINGS } from '../shared/constants.js';
import { assertValidVerdict } from '../shared/schema.js';

const LATEST_PREFIX = 'verdict:latest:';
const RUN_PREFIX = 'verdict:run:';
const SETTINGS_KEY = 'verdict:settings';
const BITBUCKET_TOKEN_KEY = 'bitbucket.token';

/**
 * Validates and persists a verdict by both runId and latest issueKey pointer.
 * Throws if the verdict fails schema validation.
 * @param {object} verdict
 * @returns {Promise<object>}
 */
export async function saveVerdict(verdict) {
  const validated = assertValidVerdict(verdict);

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
export async function getVerdict(issueKey) {
  if (!issueKey) {
    return null;
  }
  return (await kvs.get(`${LATEST_PREFIX}${issueKey}`)) ?? null;
}

/**
 * Alias for getVerdict(issueKey).
 * @param {string} issueKey
 * @returns {Promise<object|null>}
 */
export const getLatestVerdict = getVerdict;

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
  const [stored, bitbucketToken] = await Promise.all([
    kvs.get(SETTINGS_KEY),
    kvs.get(BITBUCKET_TOKEN_KEY),
  ]);

  return {
    ...DEFAULT_SETTINGS,
    ...(stored || {}),
    'bitbucket.token': bitbucketToken ?? stored?.['bitbucket.token'] ?? null,
  };
}

/**
 * Persists global Verdict admin settings.
 * Normalizes confidenceThreshold (default 0.7), gateMode ('warn' | 'block'),
 * auditedProjects (array), and bitbucket.token (stored at key "bitbucket.token").
 * @param {object} nextSettings
 * @returns {Promise<object>}
 */
export async function saveSettings(nextSettings) {
  const current = await getSettings();
  const input = nextSettings && typeof nextSettings === 'object' ? nextSettings : {};

  const rawThreshold = input.confidenceThreshold ?? current.confidenceThreshold;
  const confidenceThreshold =
    typeof rawThreshold === 'number' && !Number.isNaN(rawThreshold)
      ? Math.max(0, Math.min(1, rawThreshold))
      : DEFAULT_SETTINGS.confidenceThreshold;

  const rawGateMode = input.gateMode ?? current.gateMode;
  const gateMode = rawGateMode === 'block' ? 'block' : 'warn';

  const rawProjects = input.auditedProjects ?? current.auditedProjects;
  const auditedProjects = Array.isArray(rawProjects)
    ? rawProjects.filter((p) => typeof p === 'string' && p.trim() !== '')
    : [];

  const hasTokenUpdate = Object.prototype.hasOwnProperty.call(input, BITBUCKET_TOKEN_KEY);
  const tokenValue = hasTokenUpdate ? input[BITBUCKET_TOKEN_KEY] : current[BITBUCKET_TOKEN_KEY];
  const normalizedToken =
    typeof tokenValue === 'string' && tokenValue.trim() !== '' ? tokenValue.trim() : null;

  const merged = {
    ...current,
    ...input,
    confidenceThreshold,
    gateMode,
    auditedProjects,
    [BITBUCKET_TOKEN_KEY]: normalizedToken,
  };

  await kvs.set(SETTINGS_KEY, merged);

  if (hasTokenUpdate) {
    if (normalizedToken) {
      await kvs.set(BITBUCKET_TOKEN_KEY, normalizedToken);
    } else if (typeof kvs.delete === 'function') {
      await kvs.delete(BITBUCKET_TOKEN_KEY);
    } else {
      await kvs.set(BITBUCKET_TOKEN_KEY, null);
    }
  }

  return merged;
}
