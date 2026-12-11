import React from 'react';

/**
 * Highlights contradictory or ambiguous specification criteria (Spec-Defects).
 * OWNER: Shiza
 */
export default function SpecDefectNotice({ specDefects = [] }) {
  if (specDefects.length === 0) {
    return null;
  }

  return (
    <div
      style={{
        background: 'var(--verdict-specdefect-bg)',
        border: '1px solid var(--verdict-specdefect-border)',
        color: 'var(--verdict-specdefect-text)',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--space-3)',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>
        Specification Defects Detected ({specDefects.length})
      </div>
      <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
        {specDefects.map((defect, idx) => (
          <li key={`defect-${idx}`}>{defect}</li>
        ))}
      </ul>
    </div>
  );
}
