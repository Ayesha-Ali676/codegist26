/**
 * Confidence & Gate calculator.
 * OWNER: Hina
 */

import { DEFAULT_SETTINGS } from '../shared/constants.js';

/**
 * Computes overallConfidence (0..1) and gate ('pass' | 'warn' | 'block') from pipeline outputs.
 * @param {object} params
 * @param {Array<object>} params.claims
 * @param {string[]} params.tamperFlags
 * @param {string[]} params.driftFlags
 * @param {string[]} params.specDefects
 * @param {object} [params.settings]
 * @returns {{ overallConfidence: number, gate: 'pass' | 'warn' | 'block' }}
 */
export function computeConfidenceAndGate({
  claims = [],
  tamperFlags = [],
  driftFlags = [],
  specDefects = [],
  settings = DEFAULT_SETTINGS,
}) {
  // TODO(Hina): Calibrate claim weighting and penalties against gold evaluation suite.
  const cfg = { ...DEFAULT_SETTINGS, ...settings };

  if (claims.length === 0) {
    return { overallConfidence: 0, gate: 'warn' };
  }

  const weights = {
    Verified: 1,
    Unverified: 0.4,
    Contradicted: 0,
    'Spec-Defect': 0.1,
  };

  const baseSum = claims.reduce((sum, claim) => sum + (weights[claim.verdict] ?? 0), 0);
  let confidence = baseSum / claims.length;

  confidence -= Math.min(0.35, tamperFlags.length * 0.25);
  confidence -= Math.min(0.2, driftFlags.length * 0.1);
  confidence -= Math.min(0.3, specDefects.length * 0.2);

  const overallConfidence = Number(Math.max(0, Math.min(1, confidence)).toFixed(2));

  const hasContradicted = claims.some((c) => c.verdict === 'Contradicted');
  const hasSpecDefect = specDefects.length > 0 || claims.some((c) => c.verdict === 'Spec-Defect');
  const hasUnverified = claims.some((c) => c.verdict === 'Unverified');

  let gate = 'pass';
  const threshold = cfg.confidenceThreshold ?? cfg.minConfidenceToPass ?? 0.7;
  if (
    (cfg.blockOnTamper && tamperFlags.length > 0) ||
    (cfg.blockOnContradicted && hasContradicted) ||
    (cfg.blockOnSpecDefect && hasSpecDefect)
  ) {
    gate = 'block';
  } else if (hasUnverified || driftFlags.length > 0 || overallConfidence < threshold) {
    gate = cfg.gateMode === 'block' ? 'block' : 'warn';
  }

  return { overallConfidence, gate };
}
