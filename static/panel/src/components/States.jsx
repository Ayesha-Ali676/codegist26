import React from 'react';

/**
 * Shared loading, empty, and error UI states.
 * OWNER: Shiza
 */
export function LoadingState({ message = 'Running verification pipeline...' }) {
  return (
    <div className="verdict-card" style={{ textAlign: 'center', padding: 'var(--space-5)' }}>
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>Verifying Issue</div>
      <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>{message}</div>
    </div>
  );
}

export function EmptyState({ issueKey, onRun, disabled }) {
  return (
    <div className="verdict-card" style={{ textAlign: 'center', padding: 'var(--space-5)' }}>
      <div style={{ fontWeight: 700, marginBottom: '6px' }}>No Verdict Yet for {issueKey}</div>
      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '12px' }}>
        Check whether acceptance criteria, PR diffs, and tests match before marking Done.
      </div>
      <button
        type="button"
        className="verdict-btn verdict-btn-primary"
        onClick={onRun}
        disabled={disabled}
      >
        Run Verdict
      </button>
    </div>
  );
}

export function ErrorState({ message = 'Verification failed.', onRetry }) {
  return (
    <div
      className="verdict-card"
      style={{
        borderColor: 'var(--verdict-contradicted-border)',
        background: 'var(--verdict-contradicted-bg)',
        color: 'var(--verdict-contradicted-text)',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>Verification Error</div>
      <div style={{ fontSize: '13px', marginBottom: '10px' }}>{message}</div>
      {onRetry && (
        <button type="button" className="verdict-btn" onClick={onRetry}>
          Retry Verification
        </button>
      )}
    </div>
  );
}
