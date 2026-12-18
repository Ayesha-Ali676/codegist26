/**
 * Skeptic Agent: challenges optimistic Verified claims using deterministic rules ported
 * from Hina's Skeptic Agent (verdict-hina/src/verdict/agents/skeptic_agent.py) alongside
 * the Rovo model wrapper.
 * OWNER: Hina
 */

import { invokeRovoModel } from './model.js';

const MISSING_PROOF_PATTERN =
  /\b(no proof|missing evidence|not found|no test|none found|unavailable|unverified)\b/i;

function hasSupportingEvidence(claim) {
  const evidence = Array.isArray(claim?.evidence) ? claim.evidence : [];
  if (evidence.length === 0) {
    return false;
  }
  return evidence.some((ev) => !MISSING_PROOF_PATTERN.test(String(ev?.note || '')));
}

/**
 * Reviews audited claims alongside tamper flags and spec defects to surface skepticism notes
 * and downgrade unsupported or tampered Verified claims.
 * @param {object} params
 * @param {Array<object>} params.auditedClaims
 * @param {string[]} params.tamperFlags
 * @param {string[]} params.specDefects
 * @param {object} params.context
 * @returns {Promise<Array<object>>}
 */
export async function runSkepticAgent({
  auditedClaims,
  tamperFlags = [],
  specDefects = [],
  context,
}) {
  await invokeRovoModel({
    role: 'skeptic',
    prompt:
      'Challenge audited claims for weakened assertions, missing negative tests, or spec defects.',
    payload: {
      claims: auditedClaims.length,
      tamperCount: tamperFlags.length,
      specDefectCount: specDefects.length,
    },
  });

  void context;

  return auditedClaims.map((claim) => {
    if (specDefects.length > 0 && claim.verdict === 'Spec-Defect') {
      return {
        ...claim,
        skepticNote:
          claim.skepticNote ||
          `Spec contradiction blocks reliable verification: ${specDefects[0]}.`,
      };
    }

    if (tamperFlags.length > 0 && claim.verdict === 'Verified') {
      return {
        ...claim,
        verdict: 'Contradicted',
        skepticNote: `Tamper signal detected (${tamperFlags[0]}); verification downgraded pending review.`,
      };
    }

    if (claim.verdict === 'Verified' && !hasSupportingEvidence(claim)) {
      return {
        ...claim,
        verdict: 'Unverified',
        skepticNote:
          'Skeptic downgraded Verified to Unverified: no concrete supporting evidence found.',
      };
    }

    if (claim.verdict === 'Contradicted') {
      const tamperSuffix =
        tamperFlags.length > 0 ? ` Tamper signal: ${tamperFlags[0]}.` : '';
      return {
        ...claim,
        skepticNote:
          claim.skepticNote ||
          `Skeptic confirmed contradiction: evidence conflicts with this requirement.${tamperSuffix}`,
      };
    }

    if (claim.verdict === 'Unverified' && !claim.skepticNote) {
      return {
        ...claim,
        skepticNote: 'Insufficient PR or test proof to confirm this requirement.',
      };
    }

    return {
      ...claim,
      skepticNote: claim.skepticNote || 'Skeptic review found supporting evidence intact.',
    };
  });
}
