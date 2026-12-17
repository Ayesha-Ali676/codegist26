import React, { useId } from 'react';

const GATE_FILL = {
  pass: 'var(--gate-pass)',
  warn: 'var(--gate-warn)',
  block: 'var(--gate-block)',
};

/**
 * Visualizes overallConfidence (0..1), coloured by the gate decision.
 * The percentage is always shown as text too, so the bar is never the only cue.
 * OWNER: Shiza
 */
export default function ConfidenceMeter({ confidence = 0, gate = 'warn' }) {
  const labelId = useId();
  const safeGate = GATE_FILL[gate] ? gate : 'warn';
  const value = typeof confidence === 'number' && !Number.isNaN(confidence) ? confidence : 0;
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);

  return (
    <div className="verdict-confidence">
      <div className="verdict-confidence__row">
        <span className="verdict-label" id={labelId}>
          Confidence
        </span>
        <span className={`verdict-confidence__value verdict-confidence__value--${safeGate}`}>
          {pct}%
        </span>
      </div>
      <div
        className="verdict-meter"
        role="meter"
        aria-labelledby={labelId}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${pct}% confidence`}
      >
        <div
          className="verdict-meter__fill"
          style={{ width: `${pct}%`, background: GATE_FILL[safeGate] }}
        />
      </div>
    </div>
  );
}
