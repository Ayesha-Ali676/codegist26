/**
 * Contract Agent: extracts verifiable claims from Jira & Confluence and detects Spec-Defects.
 * OWNER: Hina
 */

import { invokeRovoModel } from './model.js';

/**
 * Extracts normalized requirement claims and any internal spec contradictions.
 * @param {object} context
 * @returns {Promise<{ claims: Array<{ id: string, text: string }>, specDefects: string[] }>}
 */
export async function runContractAgent(context) {
  // TODO(Hina): Replace stub extraction with Rovo prompt via invokeRovoModel to parse Confluence + Jira specs and detect contradictory criteria.
  const criteria = context?.issue?.acceptanceCriteria;
  await invokeRovoModel({
    role: 'contract',
    prompt: 'Extract atomic verifiable claims and identify contradictory criteria.',
    payload: {
      summary: context?.issue?.summary,
      criteria,
      specTitle: context?.confluenceSpec?.title,
    },
  });

  if (Array.isArray(criteria) && criteria.length > 0) {
    return {
      claims: criteria.map((text, idx) => ({
        id: `c${idx + 1}`,
        text,
      })),
      specDefects: [],
    };
  }

  return {
    claims: [
      {
        id: 'c1',
        text: context?.issue?.summary || 'Issue satisfies linked specification',
      },
    ],
    specDefects: [],
  };
}
