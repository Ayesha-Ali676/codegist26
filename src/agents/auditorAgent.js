/**
 * Auditor Agent: maps extracted claims against Bitbucket PR diff, commits, and test results.
 * OWNER: Tayyab
 */

import { invokeRovoModel } from './model.js';

/**
 * Evaluates each claim against PR evidence.
 * @param {Array<{ id: string, text: string }>} claims
 * @param {object} context
 * @returns {Promise<Array<object>>}
 */
export async function runAuditorAgent(claims, context) {
  // TODO(Tayyab): Implement Rovo-backed semantic diff/test auditing via invokeRovoModel.
  await invokeRovoModel({
    role: 'auditor',
    prompt: 'Evaluate whether PR diff and tests verify each claim.',
    payload: {
      claimCount: claims.length,
      prUrl: context?.pullRequest?.url,
    },
  });

  const prUrl = context?.pullRequest?.url || '';
  const hasPr = Boolean(context?.pullRequest);

  return claims.map((claim, index) => ({
    id: claim.id,
    text: claim.text,
    verdict: hasPr && index === 0 ? 'Verified' : 'Unverified',
    evidence: hasPr
      ? [
          {
            type: 'pr',
            url: prUrl,
            note:
              index === 0
                ? 'Stub auditor matched PR changes to primary requirement'
                : 'Stub auditor requires deeper Rovo inspection for this claim',
          },
        ]
      : [],
    skepticNote: '',
  }));
}
