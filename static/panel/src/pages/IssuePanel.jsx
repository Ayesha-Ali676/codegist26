import React, { useEffect, useRef, useState } from 'react';
import { getVerdict, runVerdict, writeLedger } from '../api.js';
import VerdictPanel from '../components/VerdictPanel.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/States.jsx';

const POLL_INTERVAL_MS = 1200;

/**
 * Jira Issue Panel page. Polls getVerdict until status is "done" or "error".
 * OWNER: Shiza
 */
export default function IssuePanel({ issueKey = 'PROJ-12', scenarioKey = '' }) {
  const [verdict, setVerdict] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [ledgerResult, setLedgerResult] = useState(null);
  const [writingLedger, setWritingLedger] = useState(false);
  const pollRef = useRef(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const loadLatest = async () => {
    setLoading(true);
    setError('');
    try {
      const latest = await getVerdict(issueKey);
      setVerdict(latest);
      if (latest?.status === 'running') {
        startPolling(latest.runId);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load Verdict.');
    } finally {
      setLoading(false);
    }
  };

  const startPolling = (runId) => {
    stopPolling();
    setRunning(true);
    pollRef.current = setInterval(async () => {
      try {
        const next = await getVerdict(issueKey, runId);
        if (!next || next.status === 'running') {
          return;
        }
        stopPolling();
        setRunning(false);
        setVerdict(next);
        if (next.status === 'error') {
          setError(next.specDefects?.[0] || 'Verification job ended in error.');
        }
      } catch (err) {
        stopPolling();
        setRunning(false);
        setError(err?.message || 'Failed while polling Verdict status.');
      }
    }, POLL_INTERVAL_MS);
  };

  useEffect(() => {
    loadLatest();
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueKey, scenarioKey]);

  const handleRun = async () => {
    setError('');
    setLedgerResult(null);
    setRunning(true);
    try {
      const queued = await runVerdict(issueKey);
      startPolling(queued.runId);
    } catch (err) {
      setRunning(false);
      setError(err?.message || 'Could not queue verification.');
    }
  };

  const handleWriteLedger = async () => {
    setWritingLedger(true);
    try {
      const res = await writeLedger(issueKey);
      setLedgerResult(res);
    } catch (err) {
      setError(err?.message || 'Failed to publish Confluence ledger.');
    } finally {
      setWritingLedger(false);
    }
  };

  if (loading) {
    return <LoadingState message={`Loading Verdict for ${issueKey}...`} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={handleRun} />;
  }

  if (running && (!verdict || verdict.status === 'running')) {
    return (
      <LoadingState
        message={`Queued async verification for ${issueKey}. Checking Jira, Confluence, and Bitbucket PR...`}
      />
    );
  }

  if (!verdict) {
    return <EmptyState issueKey={issueKey} onRun={handleRun} disabled={running} />;
  }

  return (
    <VerdictPanel
      verdict={verdict}
      onRun={handleRun}
      onWriteLedger={handleWriteLedger}
      isRunning={running}
      isWritingLedger={writingLedger}
      ledgerResult={ledgerResult}
    />
  );
}
