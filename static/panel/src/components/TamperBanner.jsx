import React from 'react';

/**
 * Displays tamper and timeline drift alerts when detected.
 * OWNER: Shiza
 */
export default function TamperBanner({ tamperFlags = [], driftFlags = [] }) {
  if (tamperFlags.length === 0 && driftFlags.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      style={{
        background: 'var(--verdict-contradicted-bg)',
        border: '1px solid var(--verdict-contradicted-border)',
        color: 'var(--verdict-contradicted-text)',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--space-3)',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>
        Integrity Alerts ({tamperFlags.length + driftFlags.length})
      </div>
      <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
        {tamperFlags.map((flag, idx) => (
          <li key={`tamper-${idx}`}>
            <strong>Tamper:</strong> {flag}
          </li>
        ))}
        {driftFlags.map((flag, idx) => (
          <li key={`drift-${idx}`}>
            <strong>Drift:</strong> {flag}
          </li>
        ))}
      </ul>
    </div>
  );
}
