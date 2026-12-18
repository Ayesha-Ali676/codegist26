/**
 * Transparent, deterministic 6-factor Confidence & Gate calculator
 * ported from Hina's Confidence Scoring engine (verdict-hina/src/verdict/scoring/confidence.py).
 *
 * Factors:
 * 1. Verdict support (weight 0.55)
 * 2. Evidence completeness (weight 0.20)
 * 3. Evidence quality (weight 0.25)
 * 4. Skeptic challenge penalty (up to 0.15)
 * 5. Tamper penalty (up to 0.55) + serious tamper ceiling (0.45)
 * 6. Spec defect penalty (up to 0.30) + drift penalty (up to 0.20)
 * OWNER: Hina
 */

import { DEFAULT_SETTINGS } from '../shared/constants.js';

const WEIGHT_VERDICT_SUPPORT = 0.55;
const WEIGHT_EVIDENCE_COMPLETENESS = 0.2;
const WEIGHT_EVIDENCE_QUALITY = 0.25;

const VERDICT_SCORES = {
  Verified: 1.0,
  Unverified: 0.25,
  'Spec-Defect': 0.2,
  Contradicted: 0.0,
};

const STRONG_EVIDENCE_TYPES = new Set(['test', 'ci', 'pr', 'commit']);
const MISSING_PROOF_PATTERN =
  /\b(no proof|missing evidence|not found|no test|none found|unavailable|unverified)\b/i;

const SERIOUS_TAMPER_CEILING = 0.45;

function isSupportingEvidence(ev) {
  if (!ev || typeof ev !== 'object') {
    return false;
  }
  return !MISSING_PROOF_PATTERN.test(String(ev.note || ''));
}

function scoreClaimVerdict(claim) {
  const verdict = claim?.verdict;
  if (verdict === 'Verified') {
    const hasSupport = (claim.evidence || []).some(isSupportingEvidence);
    return hasSupport ? 1.0 : VERDICT_SCORES.Unverified;
  }
  return VERDICT_SCORES[verdict] ?? 0.0;
}

function scoreClaimEvidenceQuality(claim) {
  if (claim?.verdict === 'Contradicted') {
    return 0.0;
  }
  const supporting = (claim?.evidence || []).filter(isSupportingEvidence);
  if (supporting.length === 0) {
    return 0.0;
  }
  const types = new Set(supporting.map((e) => String(e.type || '').toLowerCase()));
  const hasStrong = [...types].some((t) => STRONG_EVIDENCE_TYPES.has(t));
  const base = hasStrong ? 0.8 : 0.55;
  const urlBonus = supporting.some((e) => Boolean(e.url)) ? 0.1 : 0.0;
  const multiBonus = supporting.length >= 2 || types.size >= 2 ? 0.1 : 0.0;
  return Math.min(1.0, base + urlBonus + multiBonus);
}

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
  const cfg = { ...DEFAULT_SETTINGS, ...settings };

  if (claims.length === 0) {
    return { overallConfidence: 0, gate: 'warn' };
  }

  const total = claims.length;

  // 1. Verdict support
  const verdictAvg = claims.reduce((sum, c) => sum + scoreClaimVerdict(c), 0) / total;

  // 2. Evidence completeness
  const supportedCount = claims.filter(
    (c) => c.verdict !== 'Contradicted' && (c.evidence || []).some(isSupportingEvidence)
  ).length;
  const completenessRatio = supportedCount / total;

  // 3. Evidence quality
  const qualityAvg = claims.reduce((sum, c) => sum + scoreClaimEvidenceQuality(c), 0) / total;

  const weightedSupport =
    WEIGHT_VERDICT_SUPPORT * verdictAvg +
    WEIGHT_EVIDENCE_COMPLETENESS * completenessRatio +
    WEIGHT_EVIDENCE_QUALITY * qualityAvg;

  // 4. Skeptic challenge penalty (unresolved challenges on non-Verified claims)
  const challengeCount = claims.filter(
    (c) => Boolean(c.skepticNote) && c.verdict !== 'Verified'
  ).length;
  const challengePenalty = Math.min(0.15, challengeCount * 0.05);

  // 5. Tamper penalty & ceiling
  const tamperPenalty = Math.min(0.55, tamperFlags.length * 0.18);
  const ceiling = tamperFlags.length > 0 ? SERIOUS_TAMPER_CEILING : 1.0;

  // 6. Spec defect & drift penalties
  const specPenalty = Math.min(0.3, specDefects.length * 0.1);
  const driftPenalty = Math.min(0.2, driftFlags.length * 0.1);

  const rawScore = weightedSupport - (challengePenalty + tamperPenalty + specPenalty + driftPenalty);
  const overallConfidence = Number(Math.min(ceiling, Math.max(0, rawScore)).toFixed(2));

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
