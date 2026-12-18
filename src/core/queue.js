/**
 * Forge Async Events queue producer and consumer for long-running Verdict verification.
 * OWNER: Ayesha
 */

import { Queue } from '@forge/events';
import { QUEUE_NAME } from '../shared/constants.js';
import { getContext } from '../integrations/getContext.js';
import { verify } from '../agents/verify.js';
import { getSettings, saveVerdict } from './storage.js';
import { writeLedger } from './ledger.js';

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
 * Calls getContext(), then verify(), then saveVerdict().
 * On any error, saves a verdict with status "error" and a readable message so the UI never hangs.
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
    const [context, settings] = await Promise.all([
      getContext(issueKey, { prUrl }),
      getSettings(),
    ]);

    const verdict = await verify(context, { issueKey, runId, settings });
    await saveVerdict(verdict);
    // Automatically publish/update Confluence Evidence Ledger (never throws)
    await writeLedger(verdict);
    return { ok: true, issueKey, runId, gate: verdict.gate };
  } catch (error) {
    const readableMessage = error?.message || 'Verification pipeline failed unexpectedly';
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
      specDefects: [`Pipeline execution error: ${readableMessage}`],
      error: readableMessage,
    };

    try {
      await saveVerdict(errorVerdict);
    } catch (saveError) {
      console.error('Failed to persist error verdict:', saveError);
    }

    return { ok: false, issueKey, runId, status: 'error', error: readableMessage };
  }
}
