"""Unit tests for Verdict's official shared data contract."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from pydantic import ValidationError

from verdict.models import (
    ClaimVerdict,
    ContractAgentOutput,
    ContractClaim,
    EvidenceItem,
    GateDecision,
    VerdictClaim,
    VerdictResult,
    VerdictStatus,
    build_verdict_json_schema,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _valid_verdict_payload() -> dict:
    return {
        "issueKey": "PROJ-12",
        "runId": "run-001",
        "status": "done",
        "overallConfidence": 0.62,
        "gate": "warn",
        "claims": [
            {
                "id": "c1",
                "text": "Login fails after 5 wrong attempts",
                "verdict": "Contradicted",
                "evidence": [
                    {
                        "type": "pr",
                        "url": "https://example.com/pr/12",
                        "note": "Test removed",
                    }
                ],
                "skepticNote": "Test assertion was weakened in the same PR",
            }
        ],
        "tamperFlags": ["tests modified in same PR"],
        "specDefects": ["Criterion 2 contradicts criterion 4"],
    }


def test_sample_verdict_json_matches_contract() -> None:
    sample_path = REPO_ROOT / "examples" / "sample_verdict.json"
    raw = json.loads(sample_path.read_text(encoding="utf-8"))

    model = VerdictResult.model_validate(raw)
    assert model.issueKey == "PROJ-12"
    assert model.status == VerdictStatus.DONE.value
    assert model.gate == GateDecision.WARN.value
    assert model.overallConfidence == 0.62
    assert model.claims[0].verdict == ClaimVerdict.CONTRADICTED.value
    assert model.to_contract_dict() == raw


def test_sample_contract_claims_json_matches_contract() -> None:
    sample_path = REPO_ROOT / "examples" / "sample_contract_claims.json"
    raw = json.loads(sample_path.read_text(encoding="utf-8"))

    output = ContractAgentOutput.model_validate(raw)
    assert len(output.claims) == 2
    assert output.claims[0].id == "c1"
    assert output.claims[1].conflictsWith == ["c1"]
    assert output.specDefects == ["Criterion 2 contradicts criterion 4"]


def test_verdict_schema_file_matches_generated_schema() -> None:
    schema_path = REPO_ROOT / "schemas" / "verdict_schema.json"
    on_disk = json.loads(schema_path.read_text(encoding="utf-8"))
    assert on_disk == build_verdict_json_schema()


@pytest.mark.parametrize("status", ["running", "done", "error"])
def test_valid_statuses_accepted(status: str) -> None:
    payload = _valid_verdict_payload()
    payload["status"] = status
    model = VerdictResult.model_validate(payload)
    assert model.status == status


@pytest.mark.parametrize("bad_status", ["pending", "complete", "DONE", "", 123])
def test_invalid_status_rejected(bad_status: object) -> None:
    payload = _valid_verdict_payload()
    payload["status"] = bad_status
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


@pytest.mark.parametrize("gate", ["warn", "block"])
def test_valid_gates_accepted(gate: str) -> None:
    payload = _valid_verdict_payload()
    payload["gate"] = gate
    model = VerdictResult.model_validate(payload)
    assert model.gate == gate


@pytest.mark.parametrize("bad_gate", ["pass", "allow", "WARN", "", None])
def test_invalid_gate_rejected(bad_gate: object) -> None:
    payload = _valid_verdict_payload()
    payload["gate"] = bad_gate
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


@pytest.mark.parametrize("verdict_value", ["Verified", "Unverified", "Contradicted", "Spec-Defect"])
def test_valid_claim_verdicts_accepted(verdict_value: str) -> None:
    payload = _valid_verdict_payload()
    payload["claims"][0]["verdict"] = verdict_value
    model = VerdictResult.model_validate(payload)
    assert model.claims[0].verdict == verdict_value


@pytest.mark.parametrize("bad_verdict", ["verified", "Passed", "Failed", "SpecDefect", ""])
def test_invalid_claim_verdict_rejected(bad_verdict: str) -> None:
    payload = _valid_verdict_payload()
    payload["claims"][0]["verdict"] = bad_verdict
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


@pytest.mark.parametrize("score", [0, 0.0, 0.5, 1, 1.0])
def test_confidence_boundaries_accepted(score: float) -> None:
    payload = _valid_verdict_payload()
    payload["overallConfidence"] = score
    model = VerdictResult.model_validate(payload)
    assert 0.0 <= model.overallConfidence <= 1.0


@pytest.mark.parametrize("bad_score", [-0.01, 1.01, -1, 2, math.nan, math.inf, -math.inf, True, False, "0.5"])
def test_confidence_out_of_bounds_or_invalid_type_rejected(bad_score: object) -> None:
    payload = _valid_verdict_payload()
    payload["overallConfidence"] = bad_score
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


@pytest.mark.parametrize("missing_key", ["issueKey", "runId", "status", "overallConfidence", "gate", "claims"])
def test_missing_required_top_level_fields_rejected(missing_key: str) -> None:
    payload = _valid_verdict_payload()
    del payload[missing_key]
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


def test_optional_fields_handled_clearly() -> None:
    minimal = VerdictResult.model_validate(
        {
            "issueKey": "PROJ-99",
            "runId": "run-002",
            "status": "done",
            "overallConfidence": 1.0,
            "gate": "warn",
            "claims": [
                {
                    "id": "c1",
                    "text": "User can sign out",
                    "verdict": "Verified",
                    "evidence": [{"type": "test", "note": "Logout test passed"}],
                }
            ],
        }
    )
    assert minimal.tamperFlags == []
    assert minimal.specDefects == []
    assert minimal.errorMessage is None
    assert minimal.claims[0].skepticNote is None
    assert minimal.claims[0].evidence[0].url is None

    serialized = minimal.to_contract_dict()
    assert "errorMessage" not in serialized
    assert "skepticNote" not in serialized["claims"][0]
    assert "url" not in serialized["claims"][0]["evidence"][0]


def test_whitespace_only_required_strings_rejected() -> None:
    payload = _valid_verdict_payload()
    payload["issueKey"] = "   "
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)

    with pytest.raises(ValidationError):
        EvidenceItem(type="pr", note="   ")


def test_duplicate_claim_ids_rejected() -> None:
    payload = _valid_verdict_payload()
    payload["claims"].append(dict(payload["claims"][0]))
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


def test_contract_claim_rejects_verdict_fields() -> None:
    claim = ContractClaim(id="c1", text="Password reset token expires in 15 minutes")
    assert claim.source == "jira"
    assert claim.testable is True
    assert claim.conflictsWith == []

    with pytest.raises(ValidationError):
        ContractClaim.model_validate(
            {
                "id": "c1",
                "text": "Password reset token expires in 15 minutes",
                "verdict": "Verified",
            }
        )


def test_unknown_top_level_field_rejected() -> None:
    payload = _valid_verdict_payload()
    payload["unexpectedField"] = "oops"
    with pytest.raises(ValidationError):
        VerdictResult.model_validate(payload)


def test_verdict_claim_requires_id_text_and_verdict() -> None:
    with pytest.raises(ValidationError):
        VerdictClaim.model_validate({"id": "c1", "text": "Missing verdict"})

