"""Transparent, deterministic confidence scoring module for Verdict.

Computes ``overallConfidence`` in ``[0.0, 1.0]`` and a ``gate`` decision
(``"warn"`` or ``"block"``) using six explicit factors:
1. Auditor / final verdict support (weight 0.55)
2. Evidence completeness (weight 0.20)
3. Evidence quality (weight 0.25)
4. Skeptic challenges (explicit penalty)
5. Tamper detection results (severity penalty + confidence ceiling)
6. Unresolved specification defects (explicit penalty)

All weights, penalties, and ceilings are documented in ``docs/CONFIDENCE_SCORING.md``.
No AI calls are used; scoring is 100% deterministic.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

from pydantic import BaseModel, Field

from verdict.detection.tamper_detector import TamperReport, TamperSeverity
from verdict.models.schema import ClaimVerdict, EvidenceItem, EvidenceType, GateDecision, VerdictClaim

# Positive support weights (sum = 1.00)
WEIGHT_VERDICT_SUPPORT = 0.55
WEIGHT_EVIDENCE_COMPLETENESS = 0.20
WEIGHT_EVIDENCE_QUALITY = 0.25

# Per-verdict support scores
VERDICT_SCORES: dict[str, float] = {
    ClaimVerdict.VERIFIED.value: 1.00,
    ClaimVerdict.UNVERIFIED.value: 0.25,
    ClaimVerdict.SPEC_DEFECT.value: 0.20,
    ClaimVerdict.CONTRADICTED.value: 0.00,
}

# Evidence quality base scores by source type
STRONG_EVIDENCE_TYPES = {
    EvidenceType.TEST.value,
    EvidenceType.CI.value,
    EvidenceType.PR.value,
    EvidenceType.COMMIT.value,
}
STRONG_EVIDENCE_BASE = 0.80
WEAK_EVIDENCE_BASE = 0.55
EVIDENCE_URL_BONUS = 0.10
MULTI_EVIDENCE_BONUS = 0.10

# Penalty parameters
PER_CHALLENGE_PENALTY = 0.05
MAX_CHALLENGE_PENALTY = 0.15

SEVERITY_PENALTIES: dict[str, float] = {
    TamperSeverity.CRITICAL.value: 0.30,
    TamperSeverity.HIGH.value: 0.22,
    TamperSeverity.MEDIUM.value: 0.12,
    TamperSeverity.LOW.value: 0.05,
}
FALLBACK_FLAG_PENALTY = 0.18
MAX_TAMPER_PENALTY = 0.55

PER_SPEC_DEFECT_PENALTY = 0.10
MAX_SPEC_DEFECT_PENALTY = 0.30

INSUFFICIENT_EVIDENCE_PENALTY = 0.08

# Serious unresolved tampering caps confidence so it can never appear high-confidence
SERIOUS_TAMPER_CEILING = 0.45
MEDIUM_TAMPER_CEILING = 0.65

DEFAULT_BLOCK_THRESHOLD = 0.50

_MISSING_PROOF_NOTE_RE = re.compile(
    r"\b(no proof|missing evidence|not found|no test|none found|unavailable|unverified)\b",
    re.IGNORECASE,
)


class ConfidenceBreakdown(BaseModel):
    """Explainable breakdown of every factor contributing to ``overallConfidence``."""

    verdictSupportScore: float = Field(..., ge=0.0, le=1.0)
    evidenceCompletenessScore: float = Field(..., ge=0.0, le=1.0)
    evidenceQualityScore: float = Field(..., ge=0.0, le=1.0)
    weightedSupportScore: float = Field(..., ge=0.0, le=1.0)
    skepticChallengePenalty: float = Field(..., ge=0.0, le=1.0)
    tamperPenalty: float = Field(..., ge=0.0, le=1.0)
    specDefectPenalty: float = Field(..., ge=0.0, le=1.0)
    insufficientEvidencePenalty: float = Field(..., ge=0.0, le=1.0)
    appliedCeiling: float = Field(..., ge=0.0, le=1.0)
    rawScore: float
    overallConfidence: float = Field(..., ge=0.0, le=1.0)
    gate: GateDecision


def _normalize_claims(
    claims: Sequence[VerdictClaim | Mapping[str, Any]] | None,
) -> list[VerdictClaim]:
    if claims is None:
        return []
    if isinstance(claims, (str, bytes)) or not isinstance(claims, Sequence):
        raise TypeError("claims must be a sequence of VerdictClaim or dict objects, or None")

    normalized: list[VerdictClaim] = []
    for item in claims:
        if isinstance(item, VerdictClaim):
            normalized.append(item)
        elif isinstance(item, Mapping):
            normalized.append(VerdictClaim.model_validate(item))
        else:
            raise TypeError(f"Unsupported claim item type: {type(item).__name__}")
    return normalized


def _verdict_str(claim: VerdictClaim) -> str:
    return claim.verdict.value if isinstance(claim.verdict, ClaimVerdict) else str(claim.verdict)


def _is_supporting_evidence(item: EvidenceItem) -> bool:
    return not bool(_MISSING_PROOF_NOTE_RE.search(item.note))


def _score_claim_verdict(claim: VerdictClaim) -> float:
    verdict = _verdict_str(claim)
    if verdict == ClaimVerdict.VERIFIED.value:
        has_support = any(_is_supporting_evidence(ev) for ev in claim.evidence)
        return 1.00 if has_support else VERDICT_SCORES[ClaimVerdict.UNVERIFIED.value]
    return VERDICT_SCORES.get(verdict, 0.0)


def _score_claim_evidence_quality(claim: VerdictClaim) -> float:
    if _verdict_str(claim) == ClaimVerdict.CONTRADICTED.value:
        return 0.0

    supporting = [ev for ev in claim.evidence if _is_supporting_evidence(ev)]
    if not supporting:
        return 0.0

    types = {
        ev.type.value if isinstance(ev.type, EvidenceType) else str(ev.type)
        for ev in supporting
    }
    base = STRONG_EVIDENCE_BASE if (types & STRONG_EVIDENCE_TYPES) else WEAK_EVIDENCE_BASE
    url_bonus = EVIDENCE_URL_BONUS if any(bool(ev.url) for ev in supporting) else 0.0
    multi_bonus = MULTI_EVIDENCE_BONUS if (len(supporting) >= 2 or len(types) >= 2) else 0.0
    return min(1.0, base + url_bonus + multi_bonus)


def _count_skeptic_challenges(
    final_claims: list[VerdictClaim],
    auditor_claims: list[VerdictClaim],
    explicit_count: int | None,
) -> int:
    if explicit_count is not None:
        if isinstance(explicit_count, bool) or not isinstance(explicit_count, int) or explicit_count < 0:
            raise ValueError("skeptic_challenges must be a non-negative integer")
        return explicit_count

    auditor_by_id = {c.id: _verdict_str(c) for c in auditor_claims}
    challenged = 0
    for claim in final_claims:
        final_v = _verdict_str(claim)
        prior_v = auditor_by_id.get(claim.id)
        was_overridden = prior_v is not None and prior_v != final_v
        has_unresolved_challenge = bool(claim.skepticNote) and final_v != ClaimVerdict.VERIFIED.value
        if was_overridden or has_unresolved_challenge:
            challenged += 1
    return challenged


def calculateConfidence(
    claims: Sequence[VerdictClaim | Mapping[str, Any]] | None,
    *,
    tamper_report: TamperReport | None = None,
    tamper_flags: Sequence[str] | None = None,
    spec_defects: Sequence[str] | None = None,
    auditor_verdicts: Sequence[VerdictClaim | Mapping[str, Any]] | None = None,
    skeptic_challenges: int | None = None,
    block_threshold: float = DEFAULT_BLOCK_THRESHOLD,
) -> ConfidenceBreakdown:
    """Compute a deterministic confidence score in ``[0.0, 1.0]`` and gate decision."""
    if isinstance(block_threshold, bool) or not isinstance(block_threshold, (int, float)):
        raise ValueError("block_threshold must be numeric between 0.0 and 1.0")
    threshold = float(block_threshold)
    if not math.isfinite(threshold) or threshold < 0.0 or threshold > 1.0:
        raise ValueError("block_threshold must be a finite number between 0.0 and 1.0")

    if tamper_report is not None and not isinstance(tamper_report, TamperReport):
        raise TypeError("tamper_report must be a TamperReport instance or None")
    if tamper_flags is not None and (
        isinstance(tamper_flags, (str, bytes)) or not isinstance(tamper_flags, Sequence)
    ):
        raise TypeError("tamper_flags must be a sequence of strings or None")
    if spec_defects is not None and (
        isinstance(spec_defects, (str, bytes)) or not isinstance(spec_defects, Sequence)
    ):
        raise TypeError("spec_defects must be a sequence of strings or None")
    if skeptic_challenges is not None and (
        isinstance(skeptic_challenges, bool)
        or not isinstance(skeptic_challenges, int)
        or skeptic_challenges < 0
    ):
        raise ValueError("skeptic_challenges must be a non-negative integer")

    normalized_claims = _normalize_claims(claims)
    normalized_auditor = _normalize_claims(auditor_verdicts)

    if not normalized_claims:
        return ConfidenceBreakdown(
            verdictSupportScore=0.0,
            evidenceCompletenessScore=0.0,
            evidenceQualityScore=0.0,
            weightedSupportScore=0.0,
            skepticChallengePenalty=0.0,
            tamperPenalty=0.0,
            specDefectPenalty=0.0,
            insufficientEvidencePenalty=0.0,
            appliedCeiling=1.0,
            rawScore=0.0,
            overallConfidence=0.0,
            gate=GateDecision.BLOCK,
        )

    total = len(normalized_claims)

    # 1. Verdict support
    verdict_avg = sum(_score_claim_verdict(c) for c in normalized_claims) / total

    # 2. Evidence completeness (claims with valid supporting evidence and not Contradicted)
    claims_with_support = sum(
        1
        for c in normalized_claims
        if _verdict_str(c) != ClaimVerdict.CONTRADICTED.value
        and any(_is_supporting_evidence(ev) for ev in c.evidence)
    )
    completeness_ratio = claims_with_support / total

    # 3. Evidence quality
    quality_avg = sum(_score_claim_evidence_quality(c) for c in normalized_claims) / total

    weighted_support = (
        WEIGHT_VERDICT_SUPPORT * verdict_avg
        + WEIGHT_EVIDENCE_COMPLETENESS * completeness_ratio
        + WEIGHT_EVIDENCE_QUALITY * quality_avg
    )

    # 4. Skeptic challenges
    challenge_count = _count_skeptic_challenges(normalized_claims, normalized_auditor, skeptic_challenges)
    challenge_penalty = min(MAX_CHALLENGE_PENALTY, challenge_count * PER_CHALLENGE_PENALTY)

    # 5. Tamper detection results & ceiling
    has_serious_tamper = False
    has_medium_tamper = False
    if tamper_report is not None and tamper_report.findings:
        severities = [
            f.severity.value if hasattr(f.severity, "value") else str(f.severity)
            for f in tamper_report.findings
        ]
        tamper_penalty = min(
            MAX_TAMPER_PENALTY,
            sum(SEVERITY_PENALTIES.get(sev, FALLBACK_FLAG_PENALTY) for sev in severities),
        )
        has_serious_tamper = any(
            sev in {TamperSeverity.CRITICAL.value, TamperSeverity.HIGH.value}
            for sev in severities
        )
        has_medium_tamper = any(sev == TamperSeverity.MEDIUM.value for sev in severities)
    else:
        raw_flags = [
            str(flag).strip()
            for flag in (tamper_flags if tamper_flags is not None else (tamper_report.tamperFlags if tamper_report else []))
            if str(flag).strip()
        ]
        tamper_penalty = min(MAX_TAMPER_PENALTY, len(raw_flags) * FALLBACK_FLAG_PENALTY)
        has_serious_tamper = len(raw_flags) > 0

    ceiling = 1.0
    if has_serious_tamper:
        ceiling = SERIOUS_TAMPER_CEILING
    elif has_medium_tamper:
        ceiling = MEDIUM_TAMPER_CEILING

    # 6. Unresolved specification defects
    unique_defects = {str(d).strip() for d in (spec_defects or []) if str(d).strip()}
    spec_penalty = min(MAX_SPEC_DEFECT_PENALTY, len(unique_defects) * PER_SPEC_DEFECT_PENALTY)

    # Insufficient comparison data penalty
    insufficient_penalty = (
        INSUFFICIENT_EVIDENCE_PENALTY
        if (tamper_report is not None and len(tamper_report.insufficientEvidence) > 0)
        else 0.0
    )

    raw_score = weighted_support - (
        challenge_penalty + tamper_penalty + spec_penalty + insufficient_penalty
    )
    clamped = round(min(ceiling, max(0.0, raw_score)), 2)

    has_contradicted = any(
        _verdict_str(c) == ClaimVerdict.CONTRADICTED.value for c in normalized_claims
    )
    gate = (
        GateDecision.BLOCK
        if (has_contradicted or has_serious_tamper or clamped < threshold)
        else GateDecision.WARN
    )

    return ConfidenceBreakdown(
        verdictSupportScore=round(verdict_avg, 4),
        evidenceCompletenessScore=round(completeness_ratio, 4),
        evidenceQualityScore=round(quality_avg, 4),
        weightedSupportScore=round(weighted_support, 4),
        skepticChallengePenalty=round(challenge_penalty, 4),
        tamperPenalty=round(tamper_penalty, 4),
        specDefectPenalty=round(spec_penalty, 4),
        insufficientEvidencePenalty=round(insufficient_penalty, 4),
        appliedCeiling=ceiling,
        rawScore=round(raw_score, 4),
        overallConfidence=clamped,
        gate=gate,
    )
