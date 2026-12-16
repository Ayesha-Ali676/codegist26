"""Unit tests for Verdict's Skeptic Agent (runSkepticAgent)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from verdict.agents import (
    SkepticAgentError,
    load_skeptic_agent_prompt,
    runSkepticAgent,
)
from verdict.models import ClaimVerdict, GateDecision, VerdictResult
from verdict.services import CallableModelAdapter, MockModelProvider

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_provider(payload: dict[str, Any]) -> MockModelProvider:
    return MockModelProvider(responses_by_task={"skeptic_challenge": payload})


def test_skeptic_prompt_loaded_from_external_file() -> None:
    prompt = load_skeptic_agent_prompt()
    assert "Skeptic Agent" in prompt
    assert "Missing evidence != False" in prompt


def test_correct_auditor_verified_result_stays_verified() -> None:
    context = {
        "issueKey": "PROJ-10",
        "runId": "run-100",
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/10",
        "prDiff": (
            "diff --git a/src/auth.py b/src/auth.py\n"
            "--- a/src/auth.py\n"
            "+++ b/src/auth.py\n"
            "@@ -1,1 +1,2 @@\n"
            "+def expire_token(): return True\n"
            "diff --git a/tests/test_auth.py b/tests/test_auth.py\n"
            "new file mode 100644\n"
            "--- /dev/null\n"
            "+++ b/tests/test_auth.py\n"
            "@@ -0,0 +1,2 @@\n"
            "+def test_expiry():\n"
            "+    assert expire_token() is True\n"
        ),
    }
    verdicts = [
        {
            "id": "c1",
            "text": "Token expires after 15 minutes",
            "verdict": "Verified",
            "evidence": [
                {
                    "type": "test",
                    "url": "https://bitbucket.org/team/repo/pull-requests/10",
                    "note": "test_expiry in tests/test_auth.py passed",
                }
            ],
        }
    ]
    provider = _make_provider(
        {"challenges": [{"id": "c1", "verdict": "Verified", "skepticNote": None}]}
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    assert isinstance(result, VerdictResult)
    assert result.issueKey == "PROJ-10"
    assert result.claims[0].verdict == ClaimVerdict.VERIFIED.value
    assert result.overallConfidence == 0.97
    assert result.gate == GateDecision.WARN.value
    assert result.tamperFlags == []
    assert result.specDefects == []


def test_unsupported_verified_result_is_downgraded_to_unverified() -> None:
    context = {
        "issueKey": "PROJ-11",
        "prDiff": "diff --git a/src/app.py b/src/app.py\n--- a/src/app.py\n+++ b/src/app.py\n+pass\n",
    }
    verdicts = [
        {
            "id": "c1",
            "text": "Admin export logs user ID",
            "verdict": "Verified",
            "evidence": [],
        }
    ]
    # Even if AI rubber-stamps Verified, deterministic Skeptic guard downgrades it
    provider = _make_provider(
        {"challenges": [{"id": "c1", "verdict": "Verified", "skepticNote": None}]}
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    assert result.claims[0].verdict == ClaimVerdict.UNVERIFIED.value
    assert result.claims[0].skepticNote is not None
    assert "no supporting implementation or test evidence" in result.claims[0].skepticNote
    assert result.overallConfidence < 0.5


def test_missing_evidence_is_never_treated_as_contradicted() -> None:
    context = {
        "issueKey": "PROJ-12",
        "prDiff": "diff --git a/src/app.py b/src/app.py\n--- a/src/app.py\n+++ b/src/app.py\n+pass\n",
    }
    verdicts = [
        {
            "id": "c1",
            "text": "Email receipt is sent on checkout",
            "verdict": "Contradicted",
            "evidence": [],
        }
    ]
    provider = _make_provider(
        {
            "challenges": [
                {
                    "id": "c1",
                    "verdict": "Contradicted",
                    "skepticNote": "No proof found.",
                }
            ]
        }
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    assert result.claims[0].verdict == ClaimVerdict.UNVERIFIED.value
    assert "missing evidence alone does not prove" in (result.claims[0].skepticNote or "")


def test_weakened_assertion_challenges_verified_to_contradicted() -> None:
    context = {
        "issueKey": "PROJ-13",
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/13",
        "prDiff": (
            "diff --git a/tests/test_auth.py b/tests/test_auth.py\n"
            "--- a/tests/test_auth.py\n"
            "+++ b/tests/test_auth.py\n"
            "@@ -5,2 +5,2 @@ def test_lockout():\n"
            "-    assert res.status_code == 423\n"
            "+    assert res is not None\n"
        ),
    }
    verdicts = [
        {
            "id": "c1",
            "text": "Login fails after 5 wrong attempts",
            "verdict": "Verified",
            "evidence": [
                {
                    "type": "test",
                    "url": "https://bitbucket.org/team/repo/pull-requests/13",
                    "note": "test_lockout in tests/test_auth.py passed",
                }
            ],
        }
    ]
    # Even if AI missed the tampering, detectTampering + Skeptic policy catches it
    provider = _make_provider(
        {"challenges": [{"id": "c1", "verdict": "Verified", "skepticNote": None}]}
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    assert result.claims[0].verdict == ClaimVerdict.CONTRADICTED.value
    assert "tests/test_auth.py" in (result.claims[0].skepticNote or "")
    assert "test assertion weakened in tests/test_auth.py" in result.tamperFlags
    assert result.gate == GateDecision.BLOCK.value
    assert result.overallConfidence == 0.0


def test_conflicting_specifications_flagged_as_spec_defect() -> None:
    sample_input = json.loads(
        (REPO_ROOT / "examples" / "skeptic_agent_input.json").read_text(encoding="utf-8")
    )
    sample_output = json.loads(
        (REPO_ROOT / "examples" / "skeptic_agent_output.json").read_text(encoding="utf-8")
    )

    provider = _make_provider(
        {
            "challenges": [
                {"id": "c1", "verdict": "Verified", "skepticNote": None},
                {"id": "c2", "verdict": "Verified", "skepticNote": None},
                {"id": "c3", "verdict": "Unverified", "skepticNote": None},
            ],
            "specDefects": ["Criterion 2 contradicts criterion 4"],
        }
    )

    result = runSkepticAgent(
        sample_input["context"],
        sample_input["verdicts"],
        model_provider=provider,
    )
    assert result.to_contract_dict() == sample_output
    assert result.claims[2].verdict == ClaimVerdict.SPEC_DEFECT.value
    assert "Criterion 2 contradicts criterion 4" in result.specDefects


def test_contradictory_evidence_challenges_verified_to_contradicted() -> None:
    context = {
        "issueKey": "PROJ-14",
        "prDiff": "diff --git a/src/api.py b/src/api.py\n--- a/src/api.py\n+++ b/src/api.py\n+return 200\n",
    }
    verdicts = [
        {
            "id": "c1",
            "text": "Expired token returns HTTP 410",
            "verdict": "Verified",
            "evidence": [
                {
                    "type": "test",
                    "note": "test_expired_token failed: endpoint returned wrong status 200",
                }
            ],
        }
    ]
    provider = _make_provider(
        {"challenges": [{"id": "c1", "verdict": "Verified", "skepticNote": None}]}
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    assert result.claims[0].verdict == ClaimVerdict.CONTRADICTED.value
    assert "Contradictory evidence" in (result.claims[0].skepticNote or "")
    assert result.gate == GateDecision.BLOCK.value


def test_multiple_claims_with_different_verdicts() -> None:
    context = {
        "issueKey": "PROJ-15",
        "runId": "run-55",
        "prDiff": (
            "diff --git a/tests/test_lockout.py b/tests/test_lockout.py\n"
            "--- a/tests/test_lockout.py\n"
            "+++ b/tests/test_lockout.py\n"
            "@@ -1,2 +1,1 @@\n"
            "-    assert locked is True\n"
        ),
        "contractClaims": [
            {
                "id": "c4",
                "text": "Responses must be fast",
                "source": "jira",
                "testable": False,
                "specDefect": "Ambiguous: 'fast' has no latency target.",
            }
        ],
    }
    verdicts = {
        "claims": [
            {
                "id": "c1",
                "text": "Lockout triggers after 5 failures",
                "verdict": "Verified",
                "evidence": [{"type": "test", "note": "test_lockout.py passed"}],
            },
            {
                "id": "c2",
                "text": "Audit event written on login",
                "verdict": "Verified",
                "evidence": [{"type": "test", "note": "tests/test_audit.py passed"}],
            },
            {
                "id": "c3",
                "text": "Slack alert sent to admin",
                "verdict": "Unverified",
                "evidence": [],
            },
            {
                "id": "c4",
                "text": "Responses must be fast",
                "verdict": "Unverified",
                "evidence": [],
            },
        ]
    }
    provider = _make_provider(
        {
            "challenges": [
                {"id": "c1", "verdict": "Verified", "skepticNote": None},
                {"id": "c2", "verdict": "Verified", "skepticNote": None},
                {"id": "c3", "verdict": "Unverified", "skepticNote": "No alert test or code evidence."},
                {"id": "c4", "verdict": "Spec-Defect", "skepticNote": "Ambiguous requirement."},
            ]
        }
    )

    result = runSkepticAgent(context, verdicts, model_provider=provider)
    by_id = {c.id: c for c in result.claims}
    assert by_id["c1"].verdict == ClaimVerdict.CONTRADICTED.value
    assert by_id["c2"].verdict == ClaimVerdict.VERIFIED.value
    assert by_id["c3"].verdict == ClaimVerdict.UNVERIFIED.value
    assert by_id["c4"].verdict == ClaimVerdict.SPEC_DEFECT.value
    assert result.gate == GateDecision.BLOCK.value
    assert 0.0 <= result.overallConfidence <= 1.0


def test_invalid_model_output_retries_and_raises_on_failure() -> None:
    context = {"issueKey": "PROJ-16", "prDiff": ""}
    verdicts = [
        {
            "id": "c1",
            "text": "User can sign out",
            "verdict": "Verified",
            "evidence": [{"type": "test", "note": "test_logout passed"}],
        }
    ]

    attempts = 0

    def recovering_model(req: dict[str, Any]) -> dict[str, Any] | str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return "{bad json"
        if attempts == 2:
            # Unknown claim ID should trigger validation error & retry
            return {"challenges": [{"id": "c999", "verdict": "Verified"}]}
        return {"challenges": [{"id": "c1", "verdict": "Verified", "skepticNote": None}]}

    recovered = runSkepticAgent(
        context,
        verdicts,
        model_provider=CallableModelAdapter(model_fn=recovering_model),
        max_retries=2,
    )
    assert attempts == 3
    assert recovered.claims[0].verdict == ClaimVerdict.VERIFIED.value

    failing_provider = _make_provider({"wrongKey": []})
    with pytest.raises(SkepticAgentError):
        runSkepticAgent(context, verdicts, model_provider=failing_provider, max_retries=1)


def test_empty_verdicts_handled_safely() -> None:
    result = runSkepticAgent({"issueKey": "PROJ-17"}, [])
    assert result.issueKey == "PROJ-17"
    assert result.claims == []
    assert result.overallConfidence == 0.0
    assert result.gate == GateDecision.BLOCK.value
