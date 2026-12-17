import React, { useMemo, useState } from 'react';
import VerdictBadge from './VerdictBadge.jsx';
import ClaimDetail from './ClaimDetail.jsx';
import Icon from './Icon.jsx';

// Problems first; Array.prototype.sort is stable, so ticket order is kept within a group.
const SEVERITY = { Contradicted: 0, 'Spec-Defect': 1, Unverified: 2, Verified: 3 };
const AUTO_OPEN = new Set(['Contradicted', 'Spec-Defect']);
const MODIFIERS = {
  Verified: 'verified',
  Unverified: 'unverified',
  Contradicted: 'contradicted',
  'Spec-Defect': 'specdefect',
};

function severityOf(claim) {
  return SEVERITY[claim.verdict] ?? SEVERITY.Unverified;
}

/**
 * Acceptance-criteria claims, most severe first. Contradicted and Spec-Defect claims start open.
 * Remount (key on runId) to reset the open state for a new run.
 * OWNER: Shiza
 */
export default function ClaimList({ claims = [] }) {
  const sorted = useMemo(() => [...claims].sort((a, b) => severityOf(a) - severityOf(b)), [claims]);
  const [openIds, setOpenIds] = useState(
    () => new Set(claims.filter((c) => AUTO_OPEN.has(c.verdict)).map((c) => c.id))
  );

  if (sorted.length === 0) {
    return (
      <div className="verdict-card verdict-body-secondary">
        No acceptance criteria were found for this issue, so there was nothing to verify.
      </div>
    );
  }

  const allOpen = sorted.every((c) => openIds.has(c.id));

  const toggle = (id) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    setOpenIds(allOpen ? new Set() : new Set(sorted.map((c) => c.id)));
  };

  return (
    <section className="verdict-stack-sm" aria-labelledby="verdict-claims-heading">
      <div className="verdict-claims__header">
        <h3 className="verdict-heading" id="verdict-claims-heading">
          Acceptance criteria ({sorted.length})
        </h3>
        <button type="button" className="verdict-btn verdict-btn-subtle" onClick={toggleAll}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      {sorted.map((claim) => {
        const isOpen = openIds.has(claim.id);
        const modifier = MODIFIERS[claim.verdict] || 'unverified';
        const detailId = `verdict-claim-${claim.id}-detail`;

        return (
          <article key={claim.id} className={`verdict-claim verdict-claim--${modifier}`}>
            <button
              type="button"
              className="verdict-claim__toggle"
              aria-expanded={isOpen}
              aria-controls={detailId}
              onClick={() => toggle(claim.id)}
            >
              <span
                className={`verdict-claim__chevron${isOpen ? ' verdict-claim__chevron--open' : ''}`}
              >
                <Icon name="chevronRight" />
              </span>
              <span className="verdict-claim__id">{claim.id}</span>
              <span className="verdict-claim__text">{claim.text}</span>
              <span className="verdict-claim__badge">
                <VerdictBadge verdict={claim.verdict} />
              </span>
            </button>
            {/* Always rendered (hidden when closed) so aria-controls points at a real element. */}
            <div id={detailId} hidden={!isOpen}>
              {isOpen && <ClaimDetail claim={claim} />}
            </div>
          </article>
        );
      })}
    </section>
  );
}
