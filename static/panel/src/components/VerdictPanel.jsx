import React from 'react';
import ConfidenceMeter from './ConfidenceMeter.jsx';
import TamperBanner from './TamperBanner.jsx';
import SpecDefectNotice from './SpecDefectNotice.jsx';
import ClaimList from './ClaimList.jsx';

/**
 * Main Verdict results container combining confidence, alerts, claims, and ledger export.
 * OWNER: Shiza
 */
export default function VerdictPanel({
  verdict,
  onRun,
  onWriteLedger,
  isRunning,
  ledgerResult,
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div className="verdict-card">
        <div className="verdict-row">
          <div>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>
              Verdict · {verdict.issueKey}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Run <code>{verdict.runId}</code>
            </div>
          </div>
          <ConfidenceMeter confidence={verdict.overallConfidence} gate={verdict.gate} />
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button
              type="button"
              className="verdict-btn"
              onClick={onWriteLedger}
              disabled={isRunning}
            >
              Write Evidence Ledger
            </button>
            <button
              type="button"
              className="verdict-btn verdict-btn-primary"
              onClick={onRun}
              disabled={isRunning}
            >
              {isRunning ? 'Running...' : 'Re-run Verdict'}
            </button>
          </div>
        </div>

        {ledgerResult?.url && (
          <div style={{ marginTop: 'var(--space-2)', fontSize: '12px', color: 'var(--gate-pass)' }}>
            Evidence ledger published:{' '}
            <a href={ledgerResult.url} target="_blank" rel="noreferrer">
              {ledgerResult.title}
            </a>
          </div>
        )}
      </div>

      <TamperBanner tamperFlags={verdict.tamperFlags} driftFlags={verdict.driftFlags} />
      <SpecDefectNotice specDefects={verdict.specDefects} />
      <ClaimList claims={verdict.claims} />
    </div>
  );
}
