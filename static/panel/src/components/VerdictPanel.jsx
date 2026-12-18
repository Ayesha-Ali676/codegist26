import React from 'react';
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
  const gate = GATE_COPY[verdict.gate] ? verdict.gate : 'warn';
  const copy = GATE_COPY[gate];
  const tally = tallyClaims(verdict.claims);
  const busy = Boolean(isRunning || isWritingLedger);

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
