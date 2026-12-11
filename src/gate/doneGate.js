/**
 * Jira Workflow Validator ("Done Gate").
 * Blocks transition to Done when Verdict detects contradictions, tampering, or spec defects.
 * OWNER: Ayesha
 */

import { getLatestVerdict, getSettings } from '../core/storage.js';

/**
 * Forge jira:workflowValidator handler.
 * @param {object} payload
 * @param {object} payload.issue
 * @returns {Promise<{ result: boolean, errorMessage?: string }>}
 */
export async function doneGate({ issue } = {}) {
  const issueKey = issue?.key;
  if (!issueKey) {
    return { result: true };
  }

  // TODO(Ayesha): Support project-level opt-in and configurable handling when no Verdict run exists yet.
  const [verdict, settings] = await Promise.all([getLatestVerdict(issueKey), getSettings()]);

  if (!verdict || verdict.status === 'running') {
    return { result: true };
  }

  const shouldBlock =
    verdict.gate === 'block' ||
    (settings.blockOnTamper && verdict.tamperFlags?.length > 0) ||
    (settings.blockOnSpecDefect && verdict.specDefects?.length > 0);

  if (shouldBlock) {
    return {
      result: false,
      errorMessage: `Verdict blocked Done transition for ${issueKey} (confidence ${Math.round(
        verdict.overallConfidence * 100
      )}%). Open the Verdict panel to inspect flagged claims or tampering.`,
    };
  }

  return { result: true };
}
