/**
 * Shared Verdict data contract and runtime validator.
 * OWNER: Hina
 */

import { CLAIM_VERDICTS, GATE_DECISIONS, VERDICT_STATUSES } from './constants.js';

/**
 * Canonical verdict shape for documentation and initialization.
 */
export const VERDICT_EXAMPLE = {
  issueKey: 'PROJ-12',
  runId: 'run-001',
  status: 'done',
  overallConfidence: 0.62,
  gate: 'block',
  claims: [
    {
      id: 'c1',
      text: 'Login fails after 5 wrong attempts',
      verdict: 'Contradicted',
      evidence: [
        {
          type: 'pr',
          url: 'https://bitbucket.org/verdict-demo/auth-service/pull-requests/42',
          note: 'test removed',
        },
      ],
      skepticNote: 'Test assertion was weakened in the same PR',
    },
  ],
  tamperFlags: ['tests modified in same PR'],
  driftFlags: ['acceptance criteria edited after work started'],
  specDefects: ['Criterion 2 contradicts criterion 4'],
};

/**
 * Validates a verdict object against the shared Verdict contract.
 * @param {unknown} verdict
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validate(verdict) {
  const errors = [];

  if (!verdict || typeof verdict !== 'object' || Array.isArray(verdict)) {
    return { valid: false, errors: ['Verdict must be a non-null object'] };
  }

  if (typeof verdict.issueKey !== 'string' || verdict.issueKey.trim() === '') {
    errors.push('issueKey must be a non-empty string');
  }

  if (typeof verdict.runId !== 'string' || verdict.runId.trim() === '') {
    errors.push('runId must be a non-empty string');
  }

  if (!VERDICT_STATUSES.includes(verdict.status)) {
    errors.push(`status must be one of: ${VERDICT_STATUSES.join(', ')}`);
  }

  if (
    typeof verdict.overallConfidence !== 'number' ||
    Number.isNaN(verdict.overallConfidence) ||
    verdict.overallConfidence < 0 ||
    verdict.overallConfidence > 1
  ) {
    errors.push('overallConfidence must be a number between 0 and 1');
  }

  if (!GATE_DECISIONS.includes(verdict.gate)) {
    errors.push(`gate must be one of: ${GATE_DECISIONS.join(', ')}`);
  }

  if (!Array.isArray(verdict.claims)) {
    errors.push('claims must be an array');
  } else {
    verdict.claims.forEach((claim, index) => {
      const prefix = `claims[${index}]`;
      if (!claim || typeof claim !== 'object' || Array.isArray(claim)) {
        errors.push(`${prefix} must be an object`);
        return;
      }
      if (typeof claim.id !== 'string' || claim.id.trim() === '') {
        errors.push(`${prefix}.id must be a non-empty string`);
      }
      if (typeof claim.text !== 'string' || claim.text.trim() === '') {
        errors.push(`${prefix}.text must be a non-empty string`);
      }
      if (!CLAIM_VERDICTS.includes(claim.verdict)) {
        errors.push(`${prefix}.verdict must be one of: ${CLAIM_VERDICTS.join(', ')}`);
      }
      if (!Array.isArray(claim.evidence)) {
        errors.push(`${prefix}.evidence must be an array`);
      } else {
        claim.evidence.forEach((ev, evIndex) => {
          const evPrefix = `${prefix}.evidence[${evIndex}]`;
          if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
            errors.push(`${evPrefix} must be an object`);
            return;
          }
          if (typeof ev.type !== 'string' || ev.type.trim() === '') {
            errors.push(`${evPrefix}.type must be a non-empty string`);
          }
          if (typeof ev.url !== 'string') {
            errors.push(`${evPrefix}.url must be a string`);
          }
          if (typeof ev.note !== 'string') {
            errors.push(`${evPrefix}.note must be a string`);
          }
        });
      }
      if (typeof claim.skepticNote !== 'string') {
        errors.push(`${prefix}.skepticNote must be a string`);
      }
    });
  }

  ['tamperFlags', 'driftFlags', 'specDefects'].forEach((field) => {
    if (!Array.isArray(verdict[field])) {
      errors.push(`${field} must be an array`);
    } else if (!verdict[field].every((item) => typeof item === 'string')) {
      errors.push(`${field} must contain only strings`);
    }
  });

  // TODO(Hina): Add stricter evidence type and URL format checks once integration shapes stabilize.
  return { valid: errors.length === 0, errors };
}

/**
 * Validates and throws an Error with details if invalid.
 * @param {unknown} verdict
 * @returns {object}
 */
export function assertValidVerdict(verdict) {
  const result = validate(verdict);
  if (!result.valid) {
    throw new Error(`Invalid Verdict payload: ${result.errors.join('; ')}`);
  }
  return verdict;
}

/**
 * Builds an initial running verdict placeholder that satisfies the schema.
 * @param {string} issueKey
 * @param {string} runId
 * @returns {object}
 */
export function createRunningVerdict(issueKey, runId) {
  return {
    issueKey,
    runId,
    status: 'running',
    overallConfidence: 0,
    gate: 'warn',
    claims: [],
    tamperFlags: [],
    driftFlags: [],
    specDefects: [],
  };
}
