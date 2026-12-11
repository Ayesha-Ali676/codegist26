import React, { useState } from 'react';
import VerdictBadge from './VerdictBadge.jsx';
import ClaimDetail from './ClaimDetail.jsx';

/**
 * Interactive list of acceptance-criteria claims and their individual verdicts.
 * OWNER: Shiza
 */
export default function ClaimList({ claims = [] }) {
  const [expandedId, setExpandedId] = useState(claims[0]?.id || null);

  if (claims.length === 0) {
    return (
      <div style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
        No acceptance criteria claims were extracted for this run.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      {claims.map((claim) => {
        const isExpanded = expandedId === claim.id;
        return (
          <div key={claim.id} className="verdict-card" style={{ padding: 'var(--space-3)' }}>
            <div
              className="verdict-row"
              style={{ cursor: 'pointer' }}
              onClick={() => setExpandedId(isExpanded ? null : claim.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                  }}
                >
                  {claim.id}
                </span>
                <span style={{ fontWeight: 600 }}>{claim.text}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <VerdictBadge verdict={claim.verdict} />
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {isExpanded ? '▲' : '▼'}
                </span>
              </div>
            </div>
            {isExpanded && <ClaimDetail claim={claim} />}
          </div>
        );
      })}
    </div>
  );
}
