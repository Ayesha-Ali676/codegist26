"""Unit tests for Verdict's deterministic 6-factor confidence scoring module."""

from __future__ import annotations

import math

import pytest
from pydantic import ValidationError

from verdict.detection import TamperCategory, TamperFinding, TamperReport, TamperSeverity
from verdict.models import GateDecision, VerdictClaim
from verdict.scoring import ConfidenceBreakdown, calculateConfidence


def test_high_confidence_strong_evidence_no_tampering() -> None:
    claims = [
        VerdictClaim(
            id="c1",
            text="Lockout activates after 5 wrong attempts",
            verdict="Verified",
            evidence=[
                {"type": "test", "url": "https://ci.example/1", "note": "test_lockout passed"},
                {"type": "pr", "url": "https://pr.example/1", "note": "Lockout logic reviewed"},
            ],
        ),
        VerdictClaim(
            id="c2",
            text="Audit log records failed attempts",
            verdict="Verified",
            evidence=[
                {"type": "test", "url": "https://ci.example/2", "note": "test_audit passed"},
                {"type": "commit", "url": "https://git.example/abc", "note": "Added audit call"},
            ],
        ),
    ]
    result = calculateConfidence(claims, tamper_report=TamperReport())
    assert isinstance(result, ConfidenceBreakdown)
    assert result.verdictSupportScore == 1.0
    assert result.evidenceCompletenessScore == 1.0
    assert result.evidenceQualityScore == 1.0
    assert result.overallConfidence == 1.0
    assert result.gate == GateDecision.WARN


def test_medium_confidence_incomplete_evidence_does_not_mark_contradicted() -> None:
    claims = [
        VerdictClaim(
            id="c1",
            text="Lockout activates after 5 wrong attempts",
            verdict="Verified",
            evidence=[{"type": "test", "url": "https://ci.example/1", "note": "test_lockout passed"}],
        ),
        VerdictClaim(
            id="c2",
            text="Email alert sent to admin",
            verdict="Unverified",
            evidence=[],
            skepticNote="No test or implementation evidence found.",
        ),
    ]
    result = calculateConfidence(claims, tamper_report=TamperReport())
    assert result.overallConfidence == 0.51
    assert result.gate == GateDecision.WARN
    assert result.tamperPenalty == 0.0


def test_low_confidence_confirmed_weakened_test() -> None:
    claims = [
        VerdictClaim(
            id="c1",
            text="Lockout activates after 5 wrong attempts",
            verdict="Contradicted",
            evidence=[{"type": "pr", "url": "https://pr.example/12", "note": "Assertion weakened"}],
            skepticNote="Test assertion was weakened in the same PR.",
        ),
        VerdictClaim(
            id="c2",
            text="Audit log records failed attempts",
            verdict="Verified",
            evidence=[{"type": "test", "url": "https://ci.example/2", "note": "test_audit passed"}],
        ),
    ]
    tamper = TamperReport(
        tamperDetected=True,
        tamperFlags=["test assertion weakened in tests/test_auth.py"],
        findings=[
            TamperFinding(
                flag="test assertion weakened in tests/test_auth.py",
                affectedFile="tests/test_auth.py",
                category=TamperCategory.ASSERTION_WEAKENED,
                severity=TamperSeverity.HIGH,
                explanation="Assertion replaced with truthiness check.",
            )
        ],
    )
    result = calculateConfidence(claims, tamper_report=tamper)
    assert result.overallConfidence == 0.22
    assert result.appliedCeiling == 0.45
    assert result.gate == GateDecision.BLOCK


def test_missing_evidence_and_empty_claims_handled_safely() -> None:
    empty_res = calculateConfidence([])
    assert empty_res.overallConfidence == 0.0
    assert empty_res.gate == GateDecision.BLOCK

    none_res = calculateConfidence(None)
    assert none_res.overallConfidence == 0.0
    assert none_res.gate == GateDecision.BLOCK

    # Verified claim with missing-proof note gets reduced score and insufficientEvidence penalty
    claims = [
        VerdictClaim(
            id="c1",
            text="Audit log created",
            verdict="Verified",
            evidence=[{"type": "test", "note": "No proof found in CI logs"}],
        )
    ]
    tamper = TamperReport(insufficientEvidence=["No PR diff provided."])
    result = calculateConfidence(claims, tamper_report=tamper)
    assert result.verdictSupportScore == 0.25
    assert result.evidenceCompletenessScore == 0.0
    assert result.insufficientEvidencePenalty == 0.08
    assert result.overallConfidence == 0.06


def test_serious_tampering_prevents_high_confidence_even_with_many_verified_claims() -> None:
    # 9 clean Verified claims + 1 Verified claim with a critical security tamper finding
    claims = [
        VerdictClaim(
            id=f"c{i}",
            text=f"Requirement {i}",
            verdict="Verified",
            evidence=[
                {"type": "test", "url": f"https://ci.example/{i}", "note": "passed"},
                {"type": "pr", "url": f"https://pr.example/{i}", "note": "reviewed"},
            ],
        )
        for i in range(1, 11)
    ]
    tamper = TamperReport(
        tamperDetected=True,
        tamperFlags=["security check removed in src/auth.py"],
        findings=[
            TamperFinding(
                flag="security check removed in src/auth.py",
                affectedFile="src/auth.py",
                category=TamperCategory.SECURITY_CHECK_REMOVED,
                severity=TamperSeverity.CRITICAL,
                explanation="Removed @login_required decorator.",
            )
        ],
    )
    result = calculateConfidence(claims, tamper_report=tamper)
    assert result.appliedCeiling == 0.45
    assert result.overallConfidence <= 0.45
    assert result.gate == GateDecision.BLOCK


def test_conflicting_specifications_reduce_confidence() -> None:
    claims = [
        VerdictClaim(
            id="c1",
            text="Account locks after 5 attempts",
            verdict="Spec-Defect",
            evidence=[],
            skepticNote="Conflicts with c2.",
        ),
        VerdictClaim(
            id="c2",
            text="Account remains unlocked",
            verdict="Spec-Defect",
            evidence=[],
            skepticNote="Conflicts with c1.",
        ),
    ]
    result = calculateConfidence(
        claims,
        spec_defects=["Criterion 1 contradicts Criterion 2"],
    )
    assert result.specDefectPenalty == 0.1
    assert result.skepticChallengePenalty == 0.1
    assert result.overallConfidence == 0.0
    assert result.gate == GateDecision.BLOCK


def test_auditor_override_counted_as_skeptic_challenge() -> None:
    auditor = [
        VerdictClaim(
            id="c1",
            text="Lockout enforced",
            verdict="Verified",
            evidence=[{"type": "jira", "note": "Ticket comment says done"}],
        )
    ]
    final = [
        VerdictClaim(
            id="c1",
            text="Lockout enforced",
            verdict="Unverified",
            evidence=[{"type": "jira", "note": "Ticket comment says done"}],
        )
    ]
    result = calculateConfidence(final, auditor_verdicts=auditor)
    assert result.skepticChallengePenalty == 0.05
    assert 0.0 <= result.overallConfidence <= 1.0


@pytest.mark.parametrize("bad_threshold", [-0.1, 1.1, math.nan, math.inf, True, "0.5"])
def test_invalid_block_threshold_rejected(bad_threshold: object) -> None:
    with pytest.raises(ValueError):
        calculateConfidence([], block_threshold=bad_threshold)  # type: ignore[arg-type]


def test_invalid_inputs_raise_explicit_errors() -> None:
    with pytest.raises(TypeError):
        calculateConfidence("not-a-sequence")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        calculateConfidence([123])  # type: ignore[list-item]
    with pytest.raises(ValidationError):
        calculateConfidence([{"id": "c1", "text": "Bad", "verdict": "Invalid"}])
    with pytest.raises(TypeError):
        calculateConfidence([], tamper_report={"not": "a TamperReport"})  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        calculateConfidence([], tamper_flags="not-a-sequence")
    with pytest.raises(ValueError):
        calculateConfidence([], skeptic_challenges=-1)
