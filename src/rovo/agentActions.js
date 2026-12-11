/**
 * Rovo Agent action handlers for Verdict Auditor.
 * OWNER: Ayesha
 */

import { runVerdict } from '../core/runVerdict.js';
import { getLatestVerdict } from '../core/storage.js';
import { writeEvidenceLedger } from '../core/ledger.js';

/**
 * Rovo action: queues a Verdict verification run for an issue.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoRunVerdict(event = {}) {
  // TODO(Ayesha): Extract issueKey from Rovo context if not passed explicitly.
  const issueKey = event.issueKey || event?.inputs?.issueKey;
  return runVerdict({ issueKey });
}

/**
 * Rovo action: retrieves the latest Verdict status and summary for an issue.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoGetVerdict(event = {}) {
  const issueKey = event.issueKey || event?.inputs?.issueKey;
  const verdict = await getLatestVerdict(issueKey);

  if (!verdict) {
    return {
      issueKey,
      found: false,
      message: `No Verdict run found for ${issueKey}. Run verification first.`,
    };
  }

  return {
    issueKey,
    found: true,
    verdict,
  };
}

/**
 * Rovo action: writes or updates the Confluence evidence ledger for an issue.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function rovoWriteLedger(event = {}) {
  const issueKey = event.issueKey || event?.inputs?.issueKey;
  return writeEvidenceLedger(issueKey);
}
