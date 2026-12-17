import React from 'react';
import Icon, { EVIDENCE_ICONS } from './Icon.jsx';
import ExternalLink from './ExternalLink.jsx';

const EVIDENCE_LABELS = {
  pr: 'PR',
  commit: 'Commit',
  test: 'Test',
  jira: 'Jira',
  confluence: 'Spec',
  twg: 'Graph',
};

/**
 * Expanded view of one claim: the Skeptic Agent's challenge and the evidence behind the verdict.
 * OWNER: Shiza
 */
export default function ClaimDetail({ claim }) {
  if (!claim) {
    return null;
  }

  const evidence = Array.isArray(claim.evidence) ? claim.evidence : [];

  return (
    <div className="verdict-claim__detail">
      {claim.skepticNote && (
        <div className="verdict-skeptic">
          <span className="verdict-skeptic__icon">
            <Icon name="question" />
          </span>
          <div>
            <span className="verdict-label">Skeptic challenge</span>
            <div>{claim.skepticNote}</div>
          </div>
        </div>
      )}

      <div className="verdict-stack-sm">
        <span className="verdict-label">Evidence ({evidence.length})</span>
        {evidence.length === 0 ? (
          <div className="verdict-body-secondary">No linked PR, commit or test evidence.</div>
        ) : (
          <ul className="verdict-evidence">
            {evidence.map((ev, idx) => (
              <li key={`${claim.id}-ev-${idx}`} className="verdict-evidence__item">
                <span className="verdict-chip verdict-evidence__chip">
                  <Icon name={EVIDENCE_ICONS[ev.type] || 'info'} size={12} />
                  {EVIDENCE_LABELS[ev.type] || ev.type}
                </span>
                <span className="verdict-evidence__note">{ev.note}</span>
                <ExternalLink
                  href={ev.url}
                  label={`Open ${EVIDENCE_LABELS[ev.type] || ev.type} evidence for ${claim.id}`}
                >
                  Open
                </ExternalLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
