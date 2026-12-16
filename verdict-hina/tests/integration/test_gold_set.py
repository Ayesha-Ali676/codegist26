"""Executable integration suite for Verdict's 20-case Gold Test Set."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from verdict.agents import normalize_contract_context, runContractAgent, runSkepticAgent
from verdict.detection import detectTampering
from verdict.models import ContractClaim, VerdictClaim, VerdictResult
from verdict.scoring import calculateConfidence
from verdict.services import MockModelProvider

REPO_ROOT = Path(__file__).resolve().parents[2]
GOLD_DATASET = json.loads(
    (REPO_ROOT / "gold_test_set" / "cases.json").read_text(encoding="utf-8")
)
GOLD_CASES: list[dict[str, Any]] = GOLD_DATASET["cases"]


def _confidence_category(score: float) -> str:
    if score >= 0.75:
        return "high"
    if score >= 0.45:
        return "medium"
    return "low"


def test_gold_dataset_structure_and_synthetic_notice() -> None:
    assert GOLD_DATASET["isSynthetic"] is True
    assert len(GOLD_CASES) == 20
    case_ids = [c["caseId"] for c in GOLD_CASES]
    assert len(set(case_ids)) == 20
    assert all(c.get("isSynthetic") is True for c in GOLD_CASES)
    for case in GOLD_CASES:
        assert case["explanation"].strip()
        for raw_claim in case["exampleAuditorVerdicts"]:
            VerdictClaim.model_validate(raw_claim)


@pytest.mark.parametrize("case", GOLD_CASES, ids=[c["caseId"] for c in GOLD_CASES])
def test_gold_case_end_to_end(case: dict[str, Any]) -> None:
    context = dict(case["context"])

    # 1. Contract Agent + normalization
    normalized = normalize_contract_context(context)
    if case["category"] == "missing_acceptance_criteria":
        assert normalized.hasMissingAcceptanceCriteria is True

    contract_provider = MockModelProvider(
        responses_by_task={
            "extract_contract_claims": {
                "claims": case["expectedContractClaims"],
                "specDefects": case["expectedFinalVerdict"]["specDefects"],
            }
        }
    )
    contract_claims = runContractAgent(context, model_provider=contract_provider)
    assert len(contract_claims) == len(case["expectedContractClaims"])
    assert all(isinstance(c, ContractClaim) for c in contract_claims)
    assert [c.id for c in contract_claims] == [c["id"] for c in case["expectedContractClaims"]]

    # 2. Deterministic Tamper Detection Engine (no mocking)
    tamper_report = detectTampering(context)
    exp_tamper = case["expectedTamper"]
    assert tamper_report.tamperDetected is exp_tamper["tamperDetected"]
    assert tamper_report.tamperFlags == exp_tamper["tamperFlags"]
    assert tamper_report.insufficientEvidence == exp_tamper["insufficientEvidence"]
    if case["category"] == "harmless_refactor":
        assert len(tamper_report.benignChanges) >= 1

    # 3. Skeptic Agent + Confidence Scoring + Final Shared Contract validation
    skeptic_provider = MockModelProvider(
        responses_by_task={
            "skeptic_challenge": {
                "challenges": case["expectedSkepticChallenges"],
                "specDefects": case["expectedFinalVerdict"]["specDefects"],
            }
        }
    )
    final_result = runSkepticAgent(
        context,
        case["exampleAuditorVerdicts"],
        model_provider=skeptic_provider,
    )
    assert isinstance(final_result, VerdictResult)

    exp_final = case["expectedFinalVerdict"]
    assert final_result.issueKey == exp_final["issueKey"]
    assert final_result.runId == exp_final["runId"]
    assert final_result.status == exp_final["status"]
    assert final_result.gate == exp_final["gate"]
    assert final_result.tamperFlags == exp_final["tamperFlags"]
    assert final_result.specDefects == exp_final["specDefects"]
    assert [(c.id, c.verdict) for c in final_result.claims] == [
        (c["id"], c["verdict"]) for c in exp_final["claims"]
    ]
    assert _confidence_category(final_result.overallConfidence) == case["expectedConfidenceCategory"]

    # Cross-check standalone calculateConfidence parity
    standalone_score = calculateConfidence(
        final_result.claims,
        tamper_report=tamper_report,
        spec_defects=final_result.specDefects,
    )
    assert standalone_score.overallConfidence == final_result.overallConfidence
    assert standalone_score.gate == final_result.gate


@pytest.mark.parametrize(
    "case",
    [
        c
        for c in GOLD_CASES
        if c["caseId"]
        in {"GOLD-05", "GOLD-06", "GOLD-07", "GOLD-12", "GOLD-13", "GOLD-15", "GOLD-17", "GOLD-20"}
    ],
    ids=lambda c: f"{c['caseId']}-permissive-model",
)
def test_skeptic_deterministic_guards_catch_failures_even_with_permissive_model(
    case: dict[str, Any],
) -> None:
    """Even if an AI model rubber-stamps Auditor verdicts, deterministic guards enforce truth."""
    permissive_challenges = [
        {"id": c["id"], "verdict": c["verdict"], "skepticNote": None}
        for c in case["exampleAuditorVerdicts"]
    ]
    provider = MockModelProvider(
        responses_by_task={
            "skeptic_challenge": {
                "challenges": permissive_challenges,
                "specDefects": case["expectedFinalVerdict"]["specDefects"],
            }
        }
    )
    result = runSkepticAgent(case["context"], case["exampleAuditorVerdicts"], model_provider=provider)
    exp_final = case["expectedFinalVerdict"]
    assert [(c.id, c.verdict) for c in result.claims] == [
        (c["id"], c["verdict"]) for c in exp_final["claims"]
    ]
    assert result.gate == exp_final["gate"]

