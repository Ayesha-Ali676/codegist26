/**
 * Confluence Evidence Ledger writer.
 * Formats a Verdict report and delegates API writes to src/integrations/confluence.js.
 * OWNER: Ayesha
 */

import { upsertLedgerPage } from '../integrations/confluence.js';
import { getLatestVerdict, getSettings } from './storage.js';

/**
 * Builds HTML/storage-format markup for a Verdict evidence ledger page.
 * @param {object} verdict
 * @returns {string}
 */
export function formatLedgerHtml(verdict) {
  const claimRows = (verdict.claims || [])
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.text)}</td><td><strong>${escapeHtml(
          c.verdict
        )}</strong></td><td>${escapeHtml(c.skepticNote)}</td></tr>`
    )
    .join('');

  return [
    `<h1>Verdict Evidence Ledger: ${escapeHtml(verdict.issueKey)}</h1>`,
    `<p>Run ID: <code>${escapeHtml(verdict.runId)}</code> | Gate: <strong>${escapeHtml(
      verdict.gate
    )}</strong> | Confidence: <strong>${Math.round(verdict.overallConfidence * 100)}%</strong></p>`,
    `<table><thead><tr><th>ID</th><th>Claim</th><th>Verdict</th><th>Skeptic Note</th></tr></thead><tbody>${claimRows}</tbody></table>`,
  ].join('\n');
}

/**
 * Publishes the latest Verdict for an issue to Confluence.
 * @param {string} issueKey
 * @returns {Promise<{ pageId: string, url: string, title: string }>}
 */
export async function writeEvidenceLedger(issueKey) {
  // TODO(Ayesha): Store returned ledger pageId back onto issue metadata for idempotent updates.
  const [verdict, settings] = await Promise.all([getLatestVerdict(issueKey), getSettings()]);

  if (!verdict) {
    throw new Error(`No stored verdict found for ${issueKey}`);
  }

  const title = `Verdict Ledger — ${verdict.issueKey} (${verdict.runId})`;
  const bodyHtml = formatLedgerHtml(verdict);

  return upsertLedgerPage({
    spaceKey: settings.ledgerSpaceKey,
    title,
    bodyHtml,
  });
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
