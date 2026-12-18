/**
 * Confluence Evidence Ledger writer.
 * Formats a Verdict report and delegates API writes to src/integrations/confluence.js.
 * OWNER: Ayesha
 */

import { findDefaultSpaceKey, upsertLedgerPage } from '../integrations/confluence.js';
import { getSettings, getVerdict, saveVerdict } from './storage.js';

/**
 * Derives a human-readable overall verdict label from claims and gate decision.
 * @param {object} verdict
 * @returns {string}
 */
function deriveOverallVerdict(verdict) {
  const claims = Array.isArray(verdict?.claims) ? verdict.claims : [];
  if (claims.some((c) => c.verdict === 'Spec-Defect') || verdict?.specDefects?.length > 0) {
    return 'Spec-Defect';
  }
  if (claims.some((c) => c.verdict === 'Contradicted')) {
    return 'Contradicted';
  }
  if (verdict?.gate === 'pass' && claims.length > 0) {
    return 'Verified';
  }
  return 'Unverified';
}

/**
 * Formats a claim's evidence list into Confluence storage XHTML.
 * @param {Array<object>} evidence
 * @returns {string}
 */
function formatEvidenceHtml(evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    return '<em>None</em>';
  }

  return evidence
    .map((ev) => {
      const label = `${escapeHtml(ev.type || 'link')}: ${escapeHtml(ev.note || ev.url || 'evidence')}`;
      if (ev.url) {
        return `<a href="${escapeHtml(ev.url)}">${label}</a>`;
      }
      return label;
    })
    .join('<br/>');
}

/**
 * Formats a flag list section into Confluence storage XHTML.
 * @param {string} heading
 * @param {string[]} items
 * @returns {string}
 */
function formatFlagList(heading, items) {
  if (!Array.isArray(items) || items.length === 0) {
    return `<h3>${escapeHtml(heading)}</h3><p>None</p>`;
  }
  const listItems = items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  return `<h3>${escapeHtml(heading)}</h3><ul>${listItems}</ul>`;
}

/**
 * Builds Confluence storage-format XHTML for an Evidence of Done ledger page.
 * @param {object} verdict
 * @param {string} [timestamp]
 * @returns {string}
 */
export function formatLedgerHtml(verdict, timestamp = new Date().toISOString()) {
  const overallVerdict = deriveOverallVerdict(verdict);
  const confidencePct = Math.round(Number(verdict.overallConfidence ?? 0) * 100);

  const claimRows = (verdict.claims || [])
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.text)}</td><td><strong>${escapeHtml(
          c.verdict
        )}</strong></td><td>${formatEvidenceHtml(c.evidence)}</td><td>${escapeHtml(
          c.skepticNote
        )}</td></tr>`
    )
    .join('');

  return [
    `<h1>Evidence of Done — ${escapeHtml(verdict.issueKey)}</h1>`,
    `<p><strong>Overall Verdict:</strong> ${escapeHtml(
      overallVerdict
    )} | <strong>Confidence:</strong> ${confidencePct}% | <strong>Gate Decision:</strong> ${escapeHtml(
      String(verdict.gate || '').toUpperCase()
    )}</p>`,
    `<h2>Claims &amp; Evidence</h2>`,
    `<table><thead><tr><th>ID</th><th>Claim</th><th>Verdict</th><th>Evidence</th><th>Skeptic Note</th></tr></thead><tbody>${claimRows}</tbody></table>`,
    `<h2>Integrity &amp; Specification Flags</h2>`,
    formatFlagList('Tamper Flags', verdict.tamperFlags),
    formatFlagList('Drift Flags', verdict.driftFlags),
    formatFlagList('Spec Defects', verdict.specDefects),
    `<hr/><p><small>Run ID: <code>${escapeHtml(
      verdict.runId
    )}</code> | Run Timestamp: <code>${escapeHtml(timestamp)}</code></small></p>`,
  ].join('\n');
}

/**
 * Creates or updates the Confluence page titled "Evidence of Done — <issueKey>".
 * Stores the resulting page URL on the verdict record and returns the URL.
 * Idempotent: updates existing page in place if already present.
 * Never throws — returns null and logs on any failure.
 * @param {object} verdictJson
 * @returns {Promise<string|null>}
 */
export async function writeLedger(verdictJson) {
  try {
    if (!verdictJson || typeof verdictJson !== 'object' || !verdictJson.issueKey) {
      console.error('writeLedger called without a valid verdictJson or issueKey');
      return null;
    }

    const settings = await getSettings();
    const title = `Evidence of Done — ${verdictJson.issueKey}`;
    const timestamp = verdictJson.updatedAt || new Date().toISOString();
    const bodyHtml = formatLedgerHtml(verdictJson, timestamp);

    let page = await upsertLedgerPage({
      spaceKey: settings.ledgerSpaceKey,
      title,
      bodyHtml,
    });

    if (!page?.url) {
      const detectedSpace = await findDefaultSpaceKey();
      if (detectedSpace && detectedSpace !== settings.ledgerSpaceKey) {
        page = await upsertLedgerPage({
          spaceKey: detectedSpace,
          title,
          bodyHtml,
        });
      }
    }

    if (!page?.url) {
      console.error(`writeLedger: Confluence upsert returned no URL for ${verdictJson.issueKey}`);
      return null;
    }

    verdictJson.ledgerUrl = page.url;
    await saveVerdict(verdictJson);

    return page.url;
  } catch (error) {
    console.error('writeLedger failed:', error);
    return null;
  }
}

/**
 * Publishes the latest stored Verdict for an issueKey to Confluence.
 * Used by Custom UI resolvers and Rovo actions. Never throws.
 * @param {string} issueKey
 * @returns {Promise<{ url: string, title: string } | null>}
 */
export async function writeEvidenceLedger(issueKey) {
  try {
    const verdict = await getVerdict(issueKey);
    if (!verdict) {
      console.error(`writeEvidenceLedger: No stored verdict found for ${issueKey}`);
      return null;
    }

    const url = await writeLedger(verdict);
    if (!url) {
      return null;
    }

    return {
      url,
      title: `Evidence of Done — ${verdict.issueKey}`,
    };
  } catch (error) {
    console.error('writeEvidenceLedger failed:', error);
    return null;
  }
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
