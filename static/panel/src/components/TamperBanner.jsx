import React from 'react';
import Alert from './Alert.jsx';

/**
 * Red banner shown when tests, assertions or criteria were weakened in the same PR.
 * OWNER: Shiza
 */
export default function TamperBanner({ tamperFlags = [] }) {
  if (!tamperFlags.length) {
    return null;
  }

  return (
    <Alert
      tone="danger"
      icon="shield"
      urgent
      title={
        tamperFlags.length === 1
          ? 'Tampering detected'
          : `Tampering detected (${tamperFlags.length})`
      }
    >
      The checks for this issue were weakened in the same change that claims to satisfy them:
      <ul>
        {tamperFlags.map((flag, idx) => (
          <li key={`tamper-${idx}`}>{flag}</li>
        ))}
      </ul>
    </Alert>
  );
}
