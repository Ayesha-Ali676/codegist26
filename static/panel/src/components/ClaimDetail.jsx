import React from 'react';

/**
 * Expanded evidence and skeptic challenge view for a single claim.
 * OWNER: Shiza
 */
export default function ClaimDetail({ claim }) {
  if (!claim) {
    return null;
  }

  return (
    <div
      style={{
        marginTop: 'var(--space-2)',
        paddingTop: 'var(--space-2)',
        borderTop: '1px solid var(--border-default)',
        fontSize: '13px',
      }}
    >
      {claim.skepticNote && (
        <div
          style={{
            background: 'var(--bg-subtle)',
            padding: 'var(--space-2)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: 'var(--space-2)',
          }}
        >
          <strong>Skeptic Note:</strong> {claim.skepticNote}
        </div>
      )}

      <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
        Evidence ({claim.evidence?.length || 0})
      </div>

      {(!claim.evidence || claim.evidence.length === 0) && (
        <div style={{ color: 'var(--text-muted)' }}>No linked PR or test evidence recorded.</div>
      )}

      {claim.evidence && claim.evidence.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: '18px' }}>
          {claim.evidence.map((ev, idx) => (
            <li key={`${claim.id}-ev-${idx}`} style={{ marginBottom: '4px' }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  textTransform: 'uppercase',
                  background: 'var(--bg-subtle)',
                  padding: '1px 6px',
                  borderRadius: 'var(--radius-sm)',
                  marginRight: '6px',
                }}
              >
                {ev.type}
              </span>
              <span>{ev.note}</span>
              {ev.url && (
                <>
                  {' '}
                  <a href={ev.url} target="_blank" rel="noreferrer">
                    View
                  </a>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
