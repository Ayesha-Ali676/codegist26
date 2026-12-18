import React, { useState } from 'react';
import ConfidenceMeter from './ConfidenceMeter.jsx';
import TamperBanner from './TamperBanner.jsx';
import DriftNotice from './DriftNotice.jsx';
import SpecDefectNotice from './SpecDefectNotice.jsx';
import ClaimList from './ClaimList.jsx';
import VerdictBadge from './VerdictBadge.jsx';
import Alert from './Alert.jsx';
import ExternalLink from './ExternalLink.jsx';
import Icon from './Icon.jsx';

const GATE_COPY = {
  pass: {
    icon: 'checkCircle',
    headline: 'Ready for Done',
    subline: 'The evidence supports marking this issue Done.',
  },
  warn: {
    icon: 'errorCircle',
    headline: 'Needs review',
    subline: "Some criteria aren't backed by evidence yet. Check them before marking Done.",
  },
  block: {
    icon: 'cross',
    headline: 'Not ready for Done',
    subline: 'Verdict found problems that should stop this issue from being marked Done.',
  },
};

const TALLY_ORDER = ['Contradicted', 'Spec-Defect', 'Unverified', 'Verified'];

function tallyClaims(claims = []) {
  const counts = {};
  claims.forEach((c) => {
    counts[c.verdict] = (counts[c.verdict] || 0) + 1;
  });
  return TALLY_ORDER.filter((v) => counts[v]).map((v) => ({ verdict: v, count: counts[v] }));
}

/**
 * Main Verdict result: gate headline, confidence, alerts, claims and ledger export.
 * OWNER: Shiza
 */
export default function VerdictPanel({
  verdict,
  onRun,
  onWriteLedger,
  isRunning,
  isWritingLedger = false,
  ledgerResult,
}) {
  const [showPreview, setShowPreview] = useState(false);
  const gate = GATE_COPY[verdict.gate] ? verdict.gate : 'warn';
  const copy = GATE_COPY[gate];
  const tally = tallyClaims(verdict.claims);
  const busy = Boolean(isRunning || isWritingLedger);
  const confidencePct = Math.round(Number(verdict.overallConfidence ?? 0) * 100);

  return (
    <div className="verdict-stack">
      <section
        className={`verdict-card verdict-summary verdict-summary--${gate}`}
        aria-labelledby="verdict-headline"
      >
        <div className="verdict-summary__top">
          <div>
            <div className="verdict-summary__meta">
              <span className="verdict-label">Verdict · {verdict.issueKey}</span>
            </div>
            <h2
              id="verdict-headline"
              className={`verdict-summary__headline verdict-summary__headline--${gate}`}
            >
              <Icon name={copy.icon} size={20} strokeWidth={2} />
              {copy.headline}
            </h2>
            <p className="verdict-summary__subline">{copy.subline}</p>
          </div>
          <span className={`verdict-gate verdict-gate--${gate}`} title="Done-gate decision">
            Gate: {gate}
          </span>
        </div>

        {tally.length > 0 && (
          <div className="verdict-tally" aria-label="Claims by verdict">
            {tally.map(({ verdict: v, count }) => (
              <VerdictBadge key={v} verdict={v} count={count} subtle />
            ))}
          </div>
        )}

        <div className="verdict-summary__body">
          <ConfidenceMeter confidence={verdict.overallConfidence} gate={gate} />
          <div className="verdict-summary__actions">
            {/* aria-disabled (not disabled) so the clicked button keeps keyboard focus while busy */}
            <button
              type="button"
              className="verdict-btn"
              onClick={busy ? undefined : onRun}
              aria-disabled={busy}
            >
              <Icon name={isRunning ? 'spinner' : 'refresh'} size={14} />
              {isRunning ? 'Running…' : 'Re-run'}
            </button>
            <button
              type="button"
              className="verdict-btn"
              onClick={() => setShowPreview((prev) => !prev)}
            >
              <Icon name="document" size={14} />
              {showPreview ? 'Hide ledger preview' : 'Preview ledger'}
            </button>
            <button
              type="button"
              className="verdict-btn verdict-btn-primary"
              onClick={busy ? undefined : onWriteLedger}
              aria-disabled={busy}
            >
              <Icon name={isWritingLedger ? 'spinner' : 'document'} size={14} />
              {isWritingLedger ? 'Publishing…' : 'Write evidence ledger'}
            </button>
          </div>
        </div>

        <div className="verdict-caption">
          Run <code>{verdict.runId}</code>
        </div>
      </section>

      {showPreview && (
        <section className="verdict-card verdict-stack-sm" aria-label="Evidence ledger preview">
          <div className="verdict-row">
            <div>
              <span className="verdict-label">Confluence Page Preview</span>
              <h3 className="verdict-heading" style={{ margin: '2px 0 0' }}>
                Evidence of Done — {verdict.issueKey}
              </h3>
            </div>
            <button
              type="button"
              className="verdict-btn verdict-btn-primary"
              onClick={busy ? undefined : onWriteLedger}
              aria-disabled={busy}
            >
              {isWritingLedger ? 'Publishing…' : 'Publish to Confluence'}
            </button>
          </div>

          <p className="verdict-caption" style={{ margin: 0 }}>
            <strong>Gate:</strong> {String(gate).toUpperCase()} · <strong>Confidence:</strong>{' '}
            {confidencePct}% · <strong>Run ID:</strong> <code>{verdict.runId}</code>
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
              }}
            >
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)' }}>
                  <th style={{ padding: '6px' }}>ID</th>
                  <th style={{ padding: '6px' }}>Claim</th>
                  <th style={{ padding: '6px' }}>Verdict</th>
                  <th style={{ padding: '6px' }}>Skeptic Note</th>
                </tr>
              </thead>
              <tbody>
                {(verdict.claims || []).map((c) => (
                  <tr key={c.id} style={{ borderBottom: '1px solid var(--border-default)' }}>
                    <td style={{ padding: '6px' }}>
                      <code>{c.id}</code>
                    </td>
                    <td style={{ padding: '6px' }}>{c.text}</td>
                    <td style={{ padding: '6px' }}>
                      <VerdictBadge verdict={c.verdict} subtle />
                    </td>
                    <td style={{ padding: '6px' }}>{c.skepticNote || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(verdict.tamperFlags?.length > 0 ||
            verdict.driftFlags?.length > 0 ||
            verdict.specDefects?.length > 0) && (
            <div className="verdict-caption">
              {verdict.tamperFlags?.length > 0 && (
                <div>
                  <strong>Tamper Flags:</strong> {verdict.tamperFlags.join('; ')}
                </div>
              )}
              {verdict.driftFlags?.length > 0 && (
                <div>
                  <strong>Drift Flags:</strong> {verdict.driftFlags.join('; ')}
                </div>
              )}
              {verdict.specDefects?.length > 0 && (
                <div>
                  <strong>Spec Defects:</strong> {verdict.specDefects.join('; ')}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {ledgerResult && (
        <Alert tone="success" icon="checkCircle" title="Evidence ledger published">
          {ledgerResult.url ? (
            <ExternalLink href={ledgerResult.url}>
              {ledgerResult.title || 'Open ledger page'}
            </ExternalLink>
          ) : (
            ledgerResult.title
          )}
        </Alert>
      )}

      <TamperBanner tamperFlags={verdict.tamperFlags} />
      <DriftNotice driftFlags={verdict.driftFlags} />
      <SpecDefectNotice specDefects={verdict.specDefects} />
      <ClaimList key={verdict.runId} claims={verdict.claims} />
    </div>
  );
}
