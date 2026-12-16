"""Unit tests for Verdict's automated Gold Test Set evaluation framework."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import run_gold_evaluation as eval_mod  # noqa: E402
from verdict.services import CallableModelAdapter  # noqa: E402


def test_offline_evaluation_skips_contract_metric_without_circular_mock() -> None:
    report = eval_mod.evaluate_gold_set(REPO_ROOT / "gold_test_set" / "cases.json")
    metrics = report["metrics"]

    assert report["evaluationMode"] == "offline_deterministic_baseline"
    assert metrics["totalCases"] == 20
    assert metrics["correctVerdictCount"] == 20
    assert metrics["incorrectVerdictCount"] == 0
    assert metrics["overallAccuracy"] == 1.0
    assert metrics["contractAgentClaimAccuracy"] is None
    assert "requires a live ModelProvider" in (metrics["contractAgentNote"] or "")
    assert metrics["tamperDetectionPrecision"] == 1.0
    assert metrics["tamperDetectionRecall"] == 1.0
    assert metrics["tamperFalsePositives"] == 0
    assert metrics["tamperFalseNegatives"] == 0
    assert metrics["skepticChallengeAccuracy"] == 1.0


def test_evaluation_detects_failures_and_reports_diagnostics(tmp_path: Path) -> None:
    bad_dataset = {
        "isSynthetic": True,
        "cases": [
            {
                "caseId": "FAIL-01",
                "title": "Intentional mismatch case",
                "category": "positive_strong_evidence",
                "isSynthetic": True,
                "context": {
                    "issueKey": "SYN-999",
                    "runId": "r-1",
                    "summary": "Test",
                    "acceptanceCriteria": ["Works"],
                    "prDiff": "",
                },
                "expectedContractClaims": [
                    {"id": "c1", "text": "Works", "source": "jira", "testable": True}
                ],
                "exampleAuditorVerdicts": [
                    {"id": "c1", "text": "Works", "verdict": "Unverified", "evidence": []}
                ],
                "expectedSkepticChallenges": [
                    {"id": "c1", "verdict": "Unverified", "skepticNote": None}
                ],
                "expectedTamper": {
                    "tamperDetected": True,
                    "tamperFlags": ["expected flag missing"],
                    "insufficientEvidence": [],
                },
                "expectedFinalVerdict": {
                    "issueKey": "SYN-999",
                    "runId": "r-1",
                    "status": "done",
                    "gate": "warn",
                    "claims": [{"id": "c1", "verdict": "Verified"}],
                    "tamperFlags": ["expected flag missing"],
                    "specDefects": [],
                },
                "expectedConfidenceCategory": "high",
                "explanation": "Negative control for evaluation failure detection.",
            }
        ],
    }
    cases_file = tmp_path / "bad_cases.json"
    cases_file.write_text(json.dumps(bad_dataset), encoding="utf-8")

    # Live adapter returning mismatched claim count & wrong verdict
    live_adapter = CallableModelAdapter(
        model_fn=lambda req: (
            {"claims": []}
            if req["task"] == "extract_contract_claims"
            else {"challenges": [{"id": "c1", "verdict": "Unverified", "skepticNote": None}]}
        )
    )

    report = eval_mod.evaluate_gold_set(cases_file, live_provider=live_adapter)
    m = report["metrics"]
    assert m["correctVerdictCount"] == 0
    assert m["incorrectVerdictCount"] == 1
    assert m["tamperFalseNegatives"] == 1
    assert m["tamperDetectionRecall"] == 0.0
    assert m["tamperDetectionPrecision"] is None
    assert m["contractAgentClaimAccuracy"] == 0.0
    assert len(report["failedCases"]) == 1

    md = eval_mod.render_markdown_report(report)
    assert "FAIL-01" in md
    assert "TamperDetection false negative" in md


def test_write_reports_creates_json_and_markdown(tmp_path: Path) -> None:
    report = eval_mod.evaluate_gold_set(REPO_ROOT / "gold_test_set" / "cases.json")
    json_path, md_path = eval_mod.write_reports(report, tmp_path)

    assert json_path.exists()
    assert md_path.exists()
    loaded = json.loads(json_path.read_text(encoding="utf-8"))
    assert loaded["metrics"]["totalCases"] == 20
    assert "Verdict Gold Test Set Evaluation Report" in md_path.read_text(encoding="utf-8")


def test_load_custom_provider_requires_colon() -> None:
    with pytest.raises(ValueError):
        eval_mod._load_custom_provider("invalid_spec_without_colon")

