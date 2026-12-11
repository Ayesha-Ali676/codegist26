/**
 * Forge Async Events queue producer and consumer for long-running Verdict verification.
 * OWNER: Ayesha
 */

import { InvocationError, Queue } from '@forge/events';
import { QUEUE_NAME } from '../shared/constants.js';
import { getContext } from '../integrations/getContext.js';
import { verify } from '../agents/verify.js';
import { getSettings, saveVerdict } from './storage.js';

const verifyQueue = new Queue({ key: QUEUE_NAME });

/**
 * Pushes a verification job onto the Forge Async Events queue.
 * @param {object} job
 * @param {string} job.issueKey
 * @param {string} job.runId
 * @param {string} [job.prUrl]
 * @returns {Promise<{ jobId: string }>}
 */
export async function enqueueVerification({ issueKey, runId, prUrl }) {
  // TODO(Ayesha): Handle rate limits or batching options if bulk verification is triggered.
  const result = await verifyQueue.push({
    body: {
      issueKey,
      runId,
      prUrl: prUrl || null,
    },
  });

  return { jobId: result?.jobId || runId };
}

/**
 * Async queue consumer handler registered in manifest.yml.
 * Runs the verification pipeline outside the 25s resolver timeout and saves the result.
 * @param {object} event
 * @returns {Promise<object>}
 */
export async function queueConsumer(event) {
  const { issueKey, runId, prUrl } = event?.body || {};

  if (!issueKey || !runId) {
    console.error('Queue event missing issueKey or runId:', event);
    return { ok: false, reason: 'invalid_payload' };
  }

  try {
    // TODO(Ayesha): Optionally auto-write Confluence ledger when settings enable auto-publish.
    const [context, settings] = await Promise.all([
      getContext(issueKey, { prUrl }),
      getSettings(),
    ]);

    const verdict = await verify(context, { issueKey, runId, settings });
    await saveVerdict(verdict);
    return { ok: true, issueKey, runId, gate: verdict.gate };
  } catch (error) {
    console.error(`Verdict queue consumer failed for ${issueKey} (${runId}):`, error);

    const errorVerdict = {
      issueKey,
      runId,
      status: 'error',
      overallConfidence: 0,
      gate: 'warn',
      claims: [],
      tamperFlags: [],
      driftFlags: [],
      specDefects: [`Pipeline execution error: ${error?.message || 'Unknown error'}`],
    };

    try {
      await saveVerdict(errorVerdict);
    } catch (saveError) {
      console.error('Failed to persist error verdict:', saveError);
    }

    return new InvocationError(error?.message || 'Verdict verification failed');
  }
}
