/**
 * Rovo MCP tool handler (`verify_before_done`).
 * Enables external coding agents to self-check a Jira issue before claiming Done.
 * OWNER: Ayesha
 */

import { getVerdict, getVerdictByRunId } from '../core/storage.js';
import { runVerdict } from '../core/runVerdict.js';

const DEFAULT_POLL_ATTEMPTS = 5;
const DEFAULT_POLL_INTERVAL_MS = 300;
const FRESHNESS_WINDOW_MS = 5 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFreshVerdict(verdict) {
  if (!verdict || verdict.status !== 'done') {
    return false;
  }
  if (!verdict.updatedAt) {
    return true;
  }
  const ageMs = Date.now() - Date.parse(verdict.updatedAt);
  return Number.isNaN(ageMs) || ageMs <= FRESHNESS_WINDOW_MS;
}

function formatSummary(verdict) {
  const claims = Array.isArray(verdict.claims) ? verdict.claims : [];
  const failing = claims.filter((c) => c.verdict !== 'Verified');
  const confidencePct = Math.round(Number(verdict.overallConfidence ?? 0) * 100);

  return {
    issueKey: verdict.issueKey,
    runId: verdict.runId,
    status: verdict.status,
    readyToClaimDone: verdict.gate === 'pass',
    gate: verdict.gate,
    overallConfidence: verdict.overallConfidence,
    summary:
      verdict.gate === 'pass'
        ? `Ready for Done (${confidencePct}% confidence, ${claims.length}/${claims.length} claims verified).`
        : `Not ready for Done (gate=${verdict.gate}, ${confidencePct}% confidence, ${failing.length} non-verified claim(s)).`,
    failingClaims: failing.map((c) => ({
      id: c.id,
      text: c.text,
      verdict: c.verdict,
      skepticNote: c.skepticNote,
    })),
    tamperFlags: verdict.tamperFlags || [],
    driftFlags: verdict.driftFlags || [],
    specDefects: verdict.specDefects || [],
    ledgerUrl: verdict.ledgerUrl || null,
  };
}

/**
 * Handles the `verify_before_done` MCP tool invocation.
 * Takes `issueKey`, triggers an async run if none is fresh, polls briefly, and returns
 * a short actionable summary for external coding agents.
 * @param {object} event
 * @param {object} [options]
 * @param {number} [options.maxPolls]
 * @param {number} [options.pollIntervalMs]
 * @returns {Promise<object>}
 */
export async function verifyBeforeDone(event = {}, options = {}) {
  const issueKey = event.issueKey || event?.inputs?.issueKey;
  const prUrl = event.prUrl || event?.inputs?.prUrl;

  if (!issueKey) {
    return {
      readyToClaimDone: false,
      error: 'issueKey is required for verify_before_done',
    };
  }

  const existing = await getVerdict(issueKey);
  if (isFreshVerdict(existing)) {
    return formatSummary(existing);
  }

  const queued =
    existing?.status === 'running'
      ? { issueKey, runId: existing.runId, status: 'running' }
      : await runVerdict({ issueKey, prUrl });

  const maxPolls = options.maxPolls ?? DEFAULT_POLL_ATTEMPTS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  for (let i = 0; i < maxPolls; i += 1) {
    await sleep(pollIntervalMs);
    const current = (await getVerdictByRunId(queued.runId)) || (await getVerdict(issueKey));
    if (current?.status === 'done') {
      return formatSummary(current);
    }
    if (current?.status === 'error') {
      return {
        issueKey,
        runId: queued.runId,
        status: 'error',
        readyToClaimDone: false,
        summary: `Verification failed: ${current.error || current.specDefects?.[0] || 'Unknown error'}`,
      };
    }
  }

  return {
    issueKey,
    runId: queued.runId,
    status: 'running',
    readyToClaimDone: false,
    summary: `Verification queued (${queued.runId}) and still running. Poll again before claiming Done.`,
  };
}
