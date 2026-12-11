/**
 * Rovo Agent action handlers for Verdict Auditor.
 * Reads stored verdicts from Forge storage only — never calls Atlassian APIs directly.
 * OWNER: Ayesha
 */

import { runVerdict } from '../core/runVerdict.js';
import { getVerdict } from '../core/storage.js';
import { writeEvidenceLedger } from '../core/ledger.js';

function extractIssueKey(event = {}) {
  return (
    event.issueKey ||
    event?.inputs?.issueKey ||
    event?.context?.jira?.issueKey ||
    event?.context?.extension?.issue?.key ||
    null
  );
}

/**
 * Formats a stored verdict into a plain-language explanation for Rovo Chat.
 * @param {object} verdict
 * @returns {string}
 */
function explainVerdict(verdict) {
  if (verdict.status === 'running') {
    return `Verification for ${verdict.issueKey} (run ${verdict.runId}) is still running. Ask again in a moment for the final results.`;
  }

  if (verdict.status === 'error') {
    return `Verification for ${verdict.issueKey} failed: ${verdict.error || verdict.specDefects?.[0] || 'Unknown error'}.`;
  }

  const confidencePct = Math.round(Number(verdict.overallConfidence ?? 0) * 100);
  const claims = Array.isArray(verdict.claims) ? verdict.claims : [];
  const verifiedCount = claims.filter((c) => c.verdict === 'Verified').length;

  const lines = [
    `${verdict.issueKey} has gate "${verdict.gate}" with ${confidencePct}% confidence (${verifiedCount}/${claims.length} claims verified).`,
  ];

  for (const claim of claims) {
    const note = claim.skepticNote ? ` — ${claim.skepticNote}` : '';
    lines.push(`• [${claim.verdict}] ${claim.text}${note}`);
  }

  if (verdict.tamperFlags?.length > 0) {
    lines.push(`Tamper alerts: ${verdict.tamperFlags.join('; ')}.`);
  }
  if (verdict.driftFlags?.length > 0) {
    lines.push(`Drift alerts: ${verdict.driftFlags.join('; ')}.`);
  }
  if (verdict.specDefects?.length > 0) {
    lines.push(`Spec defects: ${verdict.specDefects.join('; ')}.`);
  }
  if (verdict.ledgerUrl) {
    lines.push(`Evidence ledger: ${verdict.ledgerUrl}`);
  }

  return lines.join('\n');
}

/**
 * Rovo action: queues an async Verdict verification run for an issue.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoRunVerdict(event = {}) {
  const issueKey = extractIssueKey(event);
  if (!issueKey) {
    return {
      ok: false,
      message: 'Please provide a Jira issue key (for example, PROJ-12) to run Verdict.',
    };
  }

  const queued = await runVerdict({ issueKey });
  return {
    ...queued,
    message: `Started Verdict verification for ${issueKey} (run ${queued.runId}). Ask me for the status in a few seconds.`,
  };
}

/**
 * Rovo action: reads the stored Verdict from storage only and explains it in plain language.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoGetVerdict(event = {}) {
  const issueKey = extractIssueKey(event);
  if (!issueKey) {
    return {
      found: false,
      message: 'Please provide a Jira issue key to look up its stored Verdict.',
    };
  }

  const verdict = await getVerdict(issueKey);
  if (!verdict) {
    return {
      issueKey,
      found: false,
      message: `No Verdict has been run yet for ${issueKey}. Ask me to run Verdict first.`,
    };
  }

  return {
    issueKey,
    found: true,
    explanation: explainVerdict(verdict),
    verdict,
  };
}

/**
 * Rovo action: writes or updates the Confluence evidence ledger for an issue.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoWriteLedger(event = {}) {
  const issueKey = extractIssueKey(event);
  if (!issueKey) {
    return {
      ok: false,
      message: 'Please provide a Jira issue key to publish its Confluence evidence ledger.',
    };
  }

  const result = await writeEvidenceLedger(issueKey);
  if (!result?.url) {
    return {
      ok: false,
      issueKey,
      message: `Could not publish an evidence ledger for ${issueKey}. Ensure Verdict has run and Confluence is configured.`,
    };
  }

  return {
    ok: true,
    issueKey,
    ...result,
    message: `Published Confluence evidence ledger for ${issueKey}: ${result.url}`,
  };
}
