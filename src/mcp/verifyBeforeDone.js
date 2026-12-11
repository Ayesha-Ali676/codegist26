/**
 * Rovo MCP tool handler (`verify_before_done`).
 * Enables external coding agents to self-check a Jira issue before claiming Done.
 * OWNER: Ayesha
 */

import { getLatestVerdict } from '../core/storage.js';
import { runVerdict } from '../core/runVerdict.js';

/**
 * Handles the `verify_before_done` MCP tool invocation.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function verifyBeforeDone(event = {}) {
  const issueKey = event.issueKey || event?.inputs?.issueKey;
  const prUrl = event.prUrl || event?.inputs?.prUrl;

  if (!issueKey) {
    return {
      readyToClaimDone: false,
      error: 'issueKey is required for verify_before_done',
    };
  }

  // TODO(Ayesha): Trigger async verification when stale or missing and expose polling guidance to MCP clients.
  const latest = await getLatestVerdict(issueKey);
  if (latest && latest.status === 'done') {
    return {
      issueKey,
      readyToClaimDone: latest.gate === 'pass',
      gate: latest.gate,
      overallConfidence: latest.overallConfidence,
      verdict: latest,
    };
  }

  const queued = await runVerdict({ issueKey, prUrl });
  return {
    issueKey,
    readyToClaimDone: false,
    status: queued.status,
    runId: queued.runId,
    message: `Verification queued (${queued.runId}). Poll Verdict status before claiming Done.`,
  };
}
