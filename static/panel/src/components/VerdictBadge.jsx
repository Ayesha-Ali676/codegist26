import React from 'react';

const BADGE_STYLES = {
  Verified: {
    background: 'var(--verdict-verified-bg)',
    color: 'var(--verdict-verified-text)',
    borderColor: 'var(--verdict-verified-border)',
  },
  Unverified: {
    background: 'var(--verdict-unverified-bg)',
    color: 'var(--verdict-unverified-text)',
    borderColor: 'var(--verdict-unverified-border)',
  },
  Contradicted: {
    background: 'var(--verdict-contradicted-bg)',
    color: 'var(--verdict-contradicted-text)',
    borderColor: 'var(--verdict-contradicted-border)',
  },
  'Spec-Defect': {
    background: 'var(--verdict-specdefect-bg)',
    color: 'var(--verdict-specdefect-text)',
    borderColor: 'var(--verdict-specdefect-border)',
  },
};

/**
 * Distinct colour-coded badge for the four Verdict claim outcomes.
 * OWNER: Shiza
 */
export default function VerdictBadge({ verdict }) {
  const style = BADGE_STYLES[verdict] || BADGE_STYLES.Unverified;

  return (
    <span
      style={{
        ...style,
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 10px',
        borderRadius: 'var(--radius-pill)',
        border: `1px solid ${style.borderColor}`,
        fontSize: '12px',
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {verdict}
    </span>
  );
}
