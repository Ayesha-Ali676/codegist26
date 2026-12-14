import React from 'react';
import Alert from './Alert.jsx';

/**
 * Orange notice for timeline drift (criteria edited after work started, Done before merge, ...).
 * OWNER: Shiza
 */
export default function DriftNotice({ driftFlags = [] }) {
  if (!driftFlags.length) {
    return null;
  }

  return (
    <Alert
      tone="drift"
      icon="clock"
      title={driftFlags.length === 1 ? 'Timeline drift' : `Timeline drift (${driftFlags.length})`}
    >
      The issue's history doesn't line up with how the work was done:
      <ul>
        {driftFlags.map((flag, idx) => (
          <li key={`drift-${idx}`}>{flag}</li>
        ))}
      </ul>
    </Alert>
  );
}
