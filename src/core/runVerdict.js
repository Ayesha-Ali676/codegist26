/**
 * Entry point for triggering an asynchronous Verdict run.
 * MUST return immediately with { runId, status: "running" } and enqueue the work.
 * NEVER runs the verification pipeline synchronously inside a resolver.
 * OWNER: Ayesha
 */

import { randomUUID } from 'node:crypto';
import { createRunningVerdict } from '../shared/schema.js';
import { enqueueVerification } from './queue.js';
import { saveVerdict } from './storage.js';

/**
 * Creates a running verdict record, queues async execution, and returns immediately.
 * @param {object} params
 * @param {string} params.issueKey
 * @param {string} [params.prUrl]
 * @returns {Promise<{ issueKey: string, runId: string, status: 'running' }>}
 */
export async function runVerdict({ issueKey, prUrl } = {}) {
  if (!issueKey || typeof issueKey !== 'string') {
    throw new Error('issueKey is required to start a Verdict run');
  }

  const runId = `run-${randomUUID().slice(0, 8)}`;
  const initialVerdict = createRunningVerdict(issueKey, runId);

  // Save initial "running" state before pushing so immediate UI polling finds it.
  await saveVerdict(initialVerdict);
  await enqueueVerification({ issueKey, runId, prUrl });

  // TODO(Ayesha): Emit telemetry or audit event when run is queued.
  return {
    issueKey,
    runId,
    status: 'running',
  };
}
