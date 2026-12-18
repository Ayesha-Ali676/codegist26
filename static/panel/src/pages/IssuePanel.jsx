import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getVerdict, runVerdict, writeLedger } from '../api.js';
import VerdictPanel from '../components/VerdictPanel.jsx';
import Alert from '../components/Alert.jsx';
import { EmptyState, ErrorState, LoadingState, RunningState } from '../components/States.jsx';

const POLL_INTERVAL_MS = 2000;

// Stop waiting after 2 minutes. Dev server only: ?pollTimeout=<seconds> shortens it for testing.
const devPollTimeout =
  import.meta.env.DEV && typeof window !== 'undefined'
    ? Number(new URLSearchParams(window.location.search).get('pollTimeout')) * 1000
    : 0;
const POLL_TIMEOUT_MS = devPollTimeout > 0 ? devPollTimeout : 120000;

function messageOf(err, fallback) {
  return (err && typeof err.message === 'string' && err.message) || fallback;
}

/**
 * Jira Issue Panel page.
 *
 * Flow: load the latest verdict → (Run) queue a run → poll getVerdict every 2s until the run
 * is done or errors, giving up after 2 minutes. A failed run, timeout or ledger error is shown
 * as a banner above the last good verdict instead of replacing it.
 * OWNER: Shiza
 */
export default function IssuePanel({ issueKey = 'PROJ-12', scenarioKey = '' }) {
  const [verdict, setVerdict] = useState(null); // last completed ("done") verdict
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(''); // initial load failed, nothing to show
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState(null); // { kind: 'runError' | 'timeout' | 'ledgerError', message, runId? }
  const [ledgerResult, setLedgerResult] = useState(null);
  const [writingLedger, setWritingLedger] = useState(false);

  // Each poll loop gets a token; bumping it cancels the loop (new run, unmount, issue change).
  const pollToken = useRef(0);

  // Returns the new token so async callers can check it after an await and drop stale results.
  const stopPolling = useCallback(() => {
    pollToken.current += 1;
    return pollToken.current;
  }, []);

  const poll = useCallback(
    (runId) => {
      const token = ++pollToken.current;
      const deadline = Date.now() + POLL_TIMEOUT_MS;
      setRunning(true);

      // setTimeout chain (not setInterval) so a slow request never overlaps the next one.
      const tick = async () => {
        if (token !== pollToken.current) {
          return;
        }
        try {
          const next = await getVerdict(issueKey, runId);
          if (token !== pollToken.current) {
            return;
          }
          if (next?.status === 'done') {
            setVerdict(next);
            setRunning(false);
            return;
          }
          if (next?.status === 'error') {
            setRunning(false);
            setNotice({
              kind: 'runError',
              message: next.error || next.specDefects?.[0] || 'The verification run failed.',
            });
            return;
          }
          if (Date.now() >= deadline) {
            setRunning(false);
            setNotice({ kind: 'timeout', runId });
            return;
          }
          setTimeout(tick, POLL_INTERVAL_MS);
        } catch (err) {
          if (token !== pollToken.current) {
            return;
          }
          setRunning(false);
          setNotice({
            kind: 'runError',
            message: messageOf(err, 'Lost contact while checking the run.'),
          });
        }
      };

      setTimeout(tick, POLL_INTERVAL_MS);
    },
    [issueKey]
  );

  const loadLatest = useCallback(async () => {
    const token = stopPolling();
    setLoading(true);
    setLoadError('');
    setNotice(null);
    setLedgerResult(null);
    setRunning(false);
    try {
      const latest = await getVerdict(issueKey);
      if (token !== pollToken.current) {
        return; // a newer load, a run or unmount superseded this one
      }
      if (latest?.status === 'running') {
        setVerdict(null);
        poll(latest.runId);
      } else if (latest?.status === 'error') {
        setVerdict(null);
        setNotice({
          kind: 'runError',
          message: latest.error || latest.specDefects?.[0] || 'The last verification run failed.',
        });
      } else if (latest?.status === 'done') {
        setVerdict(latest);
      } else {
        setVerdict(null);
      }
    } catch (err) {
      if (token !== pollToken.current) {
        return;
      }
      setVerdict(null);
      setLoadError(messageOf(err, 'Unable to load Verdict.'));
    }
    setLoading(false);
  }, [issueKey, poll, stopPolling]);

  useEffect(() => {
    loadLatest();
    return stopPolling;
    // scenarioKey only changes in MOCK mode, to reload when the fixture switcher changes.
  }, [loadLatest, stopPolling, scenarioKey]);

  const handleRun = async () => {
    const token = stopPolling();
    setNotice(null);
    setLedgerResult(null);
    setLoadError('');
    setRunning(true);
    try {
      const queued = await runVerdict(issueKey);
      if (token !== pollToken.current) {
        return; // issue or scenario changed, or the panel unmounted, while queuing
      }
      if (!queued?.runId) {
        throw new Error('The backend did not return a run id.');
      }
      poll(queued.runId);
    } catch (err) {
      if (token !== pollToken.current) {
        return;
      }
      setRunning(false);
      setNotice({ kind: 'runError', message: messageOf(err, 'Could not start verification.') });
    }
  };

  const handleKeepWaiting = () => {
    const runId = notice?.runId;
    setNotice(null);
    if (runId) {
      poll(runId);
    }
  };

  const handleWriteLedger = async () => {
    setNotice(null);
    setWritingLedger(true);
    try {
      setLedgerResult(await writeLedger(issueKey));
    } catch (err) {
      setNotice({
        kind: 'ledgerError',
        message: messageOf(err, 'Could not publish the Confluence ledger.'),
      });
    } finally {
      setWritingLedger(false);
    }
  };

  if (loading) {
    return <LoadingState issueKey={issueKey} />;
  }

  // Take over the whole panel only when there is no earlier verdict to keep on screen;
  // otherwise VerdictPanel stays visible and its Re-run button shows "Running…".
  if (running && !verdict) {
    return <RunningState issueKey={issueKey} />;
  }

  if (loadError) {
    return <ErrorState message={loadError} onRetry={loadLatest} />;
  }

  const noticeBanner = notice && (
    <NoticeBanner
      notice={notice}
      hasPrevious={Boolean(verdict)}
      onRun={handleRun}
      onKeepWaiting={handleKeepWaiting}
      onRetryLedger={handleWriteLedger}
    />
  );

  if (!verdict) {
    return (
      <div className="verdict-stack">
        {noticeBanner}
        <EmptyState issueKey={issueKey} onRun={handleRun} disabled={running} />
      </div>
    );
  }

  return (
    <div className="verdict-stack">
      {/* Always mounted, so screen readers announce when a re-run or ledger publish starts. */}
      <span className="verdict-visually-hidden" role="status" aria-live="polite">
        {running ? `Verifying ${issueKey}. The previous result stays shown until it finishes.` : ''}
        {writingLedger ? 'Publishing the evidence ledger.' : ''}
      </span>
      {noticeBanner}
      <VerdictPanel
        verdict={verdict}
        onRun={handleRun}
        onWriteLedger={handleWriteLedger}
        isRunning={running}
        isWritingLedger={writingLedger}
        ledgerResult={ledgerResult}
      />
    </div>
  );
}

function NoticeBanner({ notice, hasPrevious, onRun, onKeepWaiting, onRetryLedger }) {
  const previousNote = hasPrevious ? ' The result below is from the previous run.' : '';
  if (notice.kind === 'timeout') {
    return (
      <Alert
        tone="info"
        icon="clock"
        title="This is taking longer than expected"
        actions={
          <>
            <button
              type="button"
              className="verdict-btn verdict-btn-primary"
              onClick={onKeepWaiting}
            >
              Keep waiting
            </button>
            <button type="button" className="verdict-btn" onClick={onRun}>
              Start a new run
            </button>
          </>
        }
      >
        The run is still going after 2 minutes and may still finish on its own.
        {previousNote}
      </Alert>
    );
  }

  const isLedger = notice.kind === 'ledgerError';
  return (
    <Alert
      tone="danger"
      icon="errorCircle"
      urgent
      title={isLedger ? "Couldn't publish the evidence ledger" : 'Verification failed'}
      actions={
        <button type="button" className="verdict-btn" onClick={isLedger ? onRetryLedger : onRun}>
          {isLedger ? 'Try again' : 'Run again'}
        </button>
      }
    >
      {isLedger
        ? 'The verdict is unchanged; the ledger page could not be written.'
        : `This run did not finish.${previousNote}`}
      <details className="verdict-details">
        <summary>Technical details</summary>
        <code>{notice.message}</code>
      </details>
    </Alert>
  );
}
