import React from 'react';
import Alert from './Alert.jsx';

/**
 * Purple notice for contradictory or ambiguous acceptance criteria (Spec-Defects).
 * OWNER: Shiza
 */
export default function SpecDefectNotice({ specDefects = [] }) {
  if (!specDefects.length) {
    return null;
  }

  return (
    <Alert
      tone="specdefect"
      icon="triangle"
      title={
        specDefects.length === 1
          ? 'Specification defect'
          : `Specification defects (${specDefects.length})`
      }
    >
      The acceptance criteria can't all be met as written. Fix the spec before judging the work:
      <ul>
        {specDefects.map((defect, idx) => (
          <li key={`defect-${idx}`}>{defect}</li>
        ))}
      </ul>
    </Alert>
  );
}
