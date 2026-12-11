/**
 * Shared constants for Verdict.
 * OWNER: Hina
 */

export const VERDICT_STATUSES = Object.freeze(['running', 'done', 'error']);

export const GATE_DECISIONS = Object.freeze(['pass', 'warn', 'block']);

export const CLAIM_VERDICTS = Object.freeze([
  'Verified',
  'Unverified',
  'Contradicted',
  'Spec-Defect',
]);

export const EVIDENCE_TYPES = Object.freeze(['pr', 'commit', 'test', 'jira', 'confluence', 'twg']);

export const QUEUE_NAME = 'verdict-verify-queue';

export const DEFAULT_SETTINGS = Object.freeze({
  ledgerSpaceKey: 'ENG',
  blockOnTamper: true,
  blockOnContradicted: true,
  blockOnSpecDefect: true,
  minConfidenceToPass: 0.75,
});

// TODO(Hina): Refine threshold constants after calibrating against gold cases.
