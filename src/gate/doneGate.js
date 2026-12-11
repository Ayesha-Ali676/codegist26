/**
 * Jira Workflow Validator ("Done Gate").
 * On a transition to Done, reads the stored verdict and enforces gateMode ("block" | "warn").
 * OWNER: Ayesha
 */

import { getSettings, getVerdict } from '../core/storage.js';

/**
 * Forge jira:workflowValidator handler.
 * @param {object} payload
 * @param {object} [payload.issue]
 * @returns {Promise<{ result: boolean, errorMessage?: string, warning?: string }>}
 */
export async function doneGate({ issue } = {}) {
  const issueKey = issue?.key;
  if (!issueKey) {
    return { result: true, warning: 'Verdict has not run (missing issue key).' };
  }

  const [verdict, settings] = await Promise.all([getVerdict(issueKey), getSettings()]);

  if (!verdict || verdict.status === 'running') {
    return {
      result: true,
      warning: `Verdict has not run yet for ${issueKey}.`,
    };
  }

  const failingClaims = (verdict.claims || []).filter(
    (c) => c.verdict === 'Unverified' || c.verdict === 'Contradicted'
  );

  const hasFailingClaims = failingClaims.length > 0;
  const criteriaSummary = failingClaims
    .map((c) => `${c.id}: "${c.text}" (${c.verdict})`)
    .join('; ');
  const evidenceLink = verdict.ledgerUrl
    ? ` Evidence ledger: ${verdict.ledgerUrl}`
    : ' No Confluence evidence ledger has been published yet.';

  if (settings.gateMode === 'block' && hasFailingClaims) {
    return {
      result: false,
      errorMessage: `Verdict blocked Done transition for ${issueKey}. Failing criteria: ${criteriaSummary}.${evidenceLink}`,
    };
  }

  if (hasFailingClaims) {
    return {
      result: true,
      warning: `Verdict warning for ${issueKey}: ${criteriaSummary}.${evidenceLink}`,
    };
  }

  return { result: true };
}
