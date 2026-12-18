import React, { useEffect, useState } from 'react';
import Icon from './Icon.jsx';

/**
 * Shared loading, running, empty and error states for the issue panel.
 * OWNER: Shiza
 */

// What a verification run reads. Shown as a plain checklist: the backend only reports
// running/done, so no step is ever marked as finished on its own.
const CHECKS = [
  { icon: 'checkCircle', text: 'Jira issue and its acceptance criteria' },
  { icon: 'document', text: 'Linked Confluence spec' },
  { icon: 'pullRequest', text: 'Bitbucket PR, commits and test changes' },
  { icon: 'question', text: 'Contract, Skeptic and Auditor agents weigh the evidence' },
];

/** Grey placeholder in the shape of the verdict panel. */
function PanelSkeleton() {
  return (
    <div className="verdict-stack" aria-hidden="true">
      <div className="verdict-card verdict-stack-sm">
        <div className="verdict-skeleton" style={{ height: 10, width: 90 }} />
        <div className="verdict-skeleton" style={{ height: 22, width: '55%' }} />
        <div className="verdict-skeleton" style={{ height: 12, width: '80%' }} />
        <div className="verdict-inline" style={{ marginTop: 'var(--space-2)' }}>
          <div className="verdict-skeleton" style={{ height: 20, width: 96 }} />
          <div className="verdict-skeleton" style={{ height: 20, width: 80 }} />
        </div>
        <div className="verdict-skeleton" style={{ height: 8, width: '100%', marginTop: 12 }} />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="verdict-card verdict-inline" style={{ padding: 'var(--space-3)' }}>
          <div className="verdict-skeleton" style={{ height: 14, flex: 1 }} />
          <div className="verdict-skeleton" style={{ height: 20, width: 88 }} />
        </div>
      ))}
    </div>
  );
}

/** First load: fetching the latest stored verdict. */
export function LoadingState({ issueKey }) {
  return (
    <div className="verdict-stack" role="status" aria-live="polite">
      <span className="verdict-visually-hidden">Loading Verdict for {issueKey}…</span>
      <PanelSkeleton />
    </div>
  );
}

function useElapsedSeconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds;
}

/** A verification run is queued or in progress. */
export function RunningState({ issueKey }) {
  const seconds = useElapsedSeconds();

  return (
    <div className="verdict-stack">
      <section className="verdict-card verdict-running" role="status" aria-live="polite">
        <div className="verdict-running__head">
          <span className="verdict-running__spinner">
            <Icon name="spinner" size={20} strokeWidth={2} />
          </span>
          <div>
            <h2 className="verdict-heading">Verifying {issueKey}…</h2>
            <div className="verdict-caption">
              {seconds}s elapsed
              {seconds >= 30 ? ' · model runs can take a minute or two' : ''}
            </div>
          </div>
        </div>
        <div className="verdict-label">What Verdict checks</div>
        <ul className="verdict-checklist">
          {CHECKS.map((check) => (
            <li key={check.text} className="verdict-checklist__item">
              <Icon name={check.icon} size={14} />
              {check.text}
            </li>
          ))}
        </ul>
      </section>
      <PanelSkeleton />
    </div>
  );
}

/** No verdict stored for this issue yet. */
export function EmptyState({ issueKey, onRun, disabled }) {
  return (
    <section className="verdict-card verdict-empty">
      <span className="verdict-empty__icon">
        <Icon name="shield" size={28} strokeWidth={1.5} />
      </span>
      <h2 className="verdict-title">No verdict yet for {issueKey}</h2>
      <p className="verdict-body-secondary verdict-empty__text">
        Before this issue is marked Done, Verdict checks every acceptance criterion against the
        spec, the pull request and its tests, and flags weakened tests or edited criteria.
      </p>
      <button
        type="button"
        className="verdict-btn verdict-btn-primary"
        onClick={onRun}
        disabled={disabled}
      >
        <Icon name="play" size={14} />
        Run Verdict
      </button>
    </section>
  );
}

/**
 * Full-panel error, used only when there is no verdict to fall back on.
 * Technical details are tucked away so the headline stays readable.
 */
export function ErrorState({
  title = "Couldn't load Verdict",
  message,
  onRetry,
  retryLabel = 'Try again',
}) {
  return (
    <section className="verdict-card verdict-empty verdict-error" role="alert">
      <span className="verdict-empty__icon verdict-error__icon">
        <Icon name="errorCircle" size={28} strokeWidth={1.5} />
      </span>
      <h2 className="verdict-title">{title}</h2>
      <p className="verdict-body-secondary verdict-empty__text">
        Something went wrong talking to the Verdict backend. Your issue hasn't changed.
      </p>
      {onRetry && (
        <button type="button" className="verdict-btn verdict-btn-primary" onClick={onRetry}>
          <Icon name="refresh" size={14} />
          {retryLabel}
        </button>
      )}
      {message && (
        <details className="verdict-details">
          <summary>Technical details</summary>
          <code>{message}</code>
        </details>
      )}
    </section>
  );
}
