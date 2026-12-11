import React from 'react';

/**
 * Visualizes overallConfidence (0..1) and the resulting gate decision.
 * OWNER: Shiza
 */
export default function ConfidenceMeter({ confidence = 0, gate = 'warn' }) {
  const pct = Math.round(Math.max(0, Math.min(1, confidence)) * 100);
  const barColor =
    gate === 'pass'
      ? 'var(--gate-pass)'
      : gate === 'block'
        ? 'var(--gate-block)'
        : 'var(--gate-warn)';

  return (
    <div style={{ minWidth: '200px', flex: '1 1 220px' }}>
      <div className="verdict-row" style={{ marginBottom: '4px', fontSize: '12px' }}>
        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          Overall Confidence
        </span>
        <span style={{ fontWeight: 700, color: barColor }}>
          {pct}% · Gate: {String(gate).toUpperCase()}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{
          height: '8px',
          width: '100%',
          background: 'var(--bg-subtle)',
          borderRadius: 'var(--radius-pill)',
          overflow: 'hidden',
          border: '1px solid var(--border-default)',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: barColor,
            transition: 'width 200ms ease',
          }}
        />
      </div>
    </div>
  );
}
