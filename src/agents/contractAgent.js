/**
 * Contract Agent: extracts verifiable claims from Jira & Confluence and detects Spec-Defects.
 * OWNER: Hina
 */

import { invokeRovoModel } from './model.js';

/**
 * Lightweight deterministic check for mutually exclusive criteria pairs.
 * @param {Array<{ id: string, text: string }>} claims
 * @returns {{ claims: Array<{ id: string, text: string, specDefect?: boolean }>, specDefects: string[] }}
 */
function detectContradictions(claims) {
  const specDefects = [];
  const defectiveIds = new Set();

  for (let i = 0; i < claims.length; i += 1) {
    for (let j = i + 1; j < claims.length; j += 1) {
      const a = claims[i].text.toLowerCase();
      const b = claims[j].text.toLowerCase();

      const expiryConflict =
        (/expire after|timeout/.test(a) && /indefinitely|never expire/.test(b)) ||
        (/expire after|timeout/.test(b) && /indefinitely|never expire/.test(a));

      const allowBlockConflict =
        (/\bmust allow\b/.test(a) && /\bmust (block|deny|forbid)\b/.test(b)) ||
        (/\bmust allow\b/.test(b) && /\bmust (block|deny|forbid)\b/.test(a));

      if (expiryConflict || allowBlockConflict) {
        defectiveIds.add(claims[i].id);
        defectiveIds.add(claims[j].id);
        specDefects.push(
          `Criterion ${i + 1} (${claims[i].id}) contradicts Criterion ${j + 1} (${claims[j].id})`
        );
      }
    }
  }

  return {
    claims: claims.map((c) => (defectiveIds.has(c.id) ? { ...c, specDefect: true } : c)),
    specDefects,
  };
}

/**
 * Extracts normalized requirement claims and any internal spec contradictions.
 * @param {object} context
 * @returns {Promise<{ claims: Array<{ id: string, text: string, specDefect?: boolean }>, specDefects: string[] }>}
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
      specText: context?.specText ?? context?.confluenceSpec?.bodyText,
      specTitle: context?.confluenceSpec?.title,
    },
  });

  if (Array.isArray(criteria) && criteria.length > 0) {
    const baseClaims = criteria.map((text, idx) => ({
      id: `c${idx + 1}`,
      text,
    }));
    return detectContradictions(baseClaims);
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
