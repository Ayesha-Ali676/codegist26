"""Unit tests for Verdict's Contract Agent (runContractAgent)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from verdict.agents import (
    ContractAgentError,
    load_contract_agent_prompt,
    normalize_contract_context,
    runContractAgent,
)
from verdict.models import ContractClaim
from verdict.services import CallableModelAdapter, MockModelProvider

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_provider(claims_payload: dict[str, Any]) -> MockModelProvider:
    return MockModelProvider(responses_by_task={"extract_contract_claims": claims_payload})


def test_prompt_is_loaded_from_external_markdown_file() -> None:
    prompt = load_contract_agent_prompt()
    assert "Contract Agent" in prompt
    assert "Do not assign verdicts" in prompt


def test_clear_requirements_extraction_and_source_preservation() -> None:
    context = {
        "issueKey": "PROJ-10",
        "summary": "Password reset expiry",
        "description": "Reset tokens must expire quickly for security.",
        "acceptanceCriteria": [
            "Reset token expires 15 minutes after creation.",
            "Expired token returns HTTP 410 Gone.",
        ],
        "confluenceSpec": "Auth Spec §4.1: Reset links are single-use.",
        "prDiff": "diff --git a/auth.py b/auth.py ...",
        "commits": [{"sha": "deadbeef", "message": "Implement reset"}],
        "testResults": {"passed": 10, "failed": 0},
    }

    captured_requests: list[dict[str, Any]] = []

    def inspect_model_fn(req: dict[str, Any]) -> dict[str, Any]:
        captured_requests.append(req)
        return {
            "claims": [
                {
                    "id": "c1",
                    "text": "Password reset token expires 15 minutes after creation.",
                    "source": "jira",
                    "sourceRef": "PROJ-10 AC-1",
                    "testable": True,
                },
                {
                    "id": "c2",
                    "text": "Expired password reset token returns HTTP 410 Gone.",
                    "source": "jira",
                    "sourceRef": "PROJ-10 AC-2",
                    "testable": True,
                },
                {
                    "id": "c3",
                    "text": "Password reset links are single-use.",
                    "source": "confluence",
                    "sourceRef": "Auth Spec §4.1",
                    "testable": True,
                },
            ],
            "specDefects": [],
        }

    adapter = CallableModelAdapter(model_fn=inspect_model_fn)
    claims = runContractAgent(context, model_provider=adapter)

    assert len(claims) == 3
    assert all(isinstance(c, ContractClaim) for c in claims)
    assert [c.id for c in claims] == ["c1", "c2", "c3"]
    assert claims[0].source == "jira"
    assert claims[2].source == "confluence"
    assert claims[2].sourceRef == "Auth Spec §4.1"

    # Ensure PR diff, commits, and test results are NOT sent to Contract Agent
    sent_payload = captured_requests[0]["user_payload"]
    assert "prDiff" not in sent_payload
    assert "commits" not in sent_payload
    assert "testResults" not in sent_payload
    assert sent_payload["hasMissingAcceptanceCriteria"] is False


def test_ambiguous_requirements_flagged_as_untestable() -> None:
    context = {
        "issueKey": "PROJ-11",
        "summary": "Improve dashboard UX",
        "description": "Make the dashboard fast and intuitive for users.",
        "acceptanceCriteria": ["Dashboard loads fast."],
    }
    provider = _make_provider(
        {
            "claims": [
                {
                    "id": "c1",
                    "text": "Dashboard loads fast.",
                    "source": "jira",
                    "sourceRef": "PROJ-11 AC-1",
                    "testable": False,
                    "specDefect": "Ambiguous: 'fast' has no numeric latency target.",
                }
            ],
            "specDefects": ["PROJ-11 AC-1 lacks measurable performance threshold."],
        }
    )

    claims = runContractAgent(context, model_provider=provider)
    assert len(claims) == 1
    assert claims[0].testable is False
    assert claims[0].specDefect is not None
    assert "fast" in claims[0].specDefect


def test_conflicting_requirements_between_jira_and_confluence_preserved() -> None:
    sample_input = json.loads(
        (REPO_ROOT / "examples" / "contract_agent_input.json").read_text(encoding="utf-8")
    )
    sample_output = json.loads(
        (REPO_ROOT / "examples" / "contract_agent_output.json").read_text(encoding="utf-8")
    )
    provider = _make_provider(
        {
            "claims": sample_output,
            "specDefects": ["Criterion PROJ-12 AC-1 contradicts Authentication Spec §3.2."],
        }
    )

    claims = runContractAgent(sample_input, model_provider=provider)
    assert len(claims) == 5
    by_id = {c.id: c for c in claims}
    assert by_id["c1"].conflictsWith == ["c4"]
    assert by_id["c4"].conflictsWith == ["c1"]
    assert by_id["c1"].source == "jira"
    assert by_id["c4"].source == "confluence"
    assert by_id["c3"].testable is False


def test_missing_acceptance_criteria_is_signaled_without_inventing_details() -> None:
    context = {
        "issue": {
            "key": "PROJ-15",
            "summary": "Export audit log as CSV",
            "description": "Admins need a CSV export button on the audit page.",
        },
        "confluence": {"text": ""},
    }
    normalized = normalize_contract_context(context)
    assert normalized.issueKey == "PROJ-15"
    assert normalized.acceptanceCriteria == []
    assert normalized.hasMissingAcceptanceCriteria is True

    provider = _make_provider(
        {
            "claims": [
                {
                    "id": "c1",
                    "text": "Audit page provides a CSV export option for admins.",
                    "source": "jira",
                    "sourceRef": "PROJ-15 description",
                    "testable": False,
                    "specDefect": "Missing acceptance criteria: CSV columns and permissions are unspecified.",
                }
            ],
            "specDefects": ["Missing acceptance criteria in PROJ-15."],
        }
    )
    claims = runContractAgent(context, model_provider=provider)
    assert len(claims) == 1
    assert claims[0].testable is False
    assert "Missing acceptance criteria" in (claims[0].specDefect or "")


@pytest.mark.parametrize(
    "empty_ctx",
    [
        None,
        {},
        {"issueKey": "PROJ-16", "summary": "   ", "description": "", "acceptanceCriteria": []},
        {"issue": {}, "confluence": {}},
    ],
)
def test_empty_context_returns_empty_list_without_calling_model(
    empty_ctx: dict[str, Any] | None,
) -> None:
    called = False

    def fail_if_called(_req: dict[str, Any]) -> dict[str, Any]:
        nonlocal called
        called = True
        return {}

    adapter = CallableModelAdapter(model_fn=fail_if_called)
    claims = runContractAgent(empty_ctx, model_provider=adapter)
    assert claims == []
    assert called is False


def test_invalid_ai_output_retries_and_recovers() -> None:
    context = {"issueKey": "PROJ-20", "summary": "MFA login", "acceptanceCriteria": ["Require 6-digit OTP"]}
    attempts = 0
    observed_feedback: list[str] = []

    def flaky_model(req: dict[str, Any]) -> dict[str, Any] | str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return "not valid json"
        if attempts == 2:
            observed_feedback.append(req["user_payload"].get("retryFeedback", ""))
            # Invalid: injects Auditor 'verdict' field onto ContractClaim
            return {
                "claims": [
                    {
                        "id": "c1",
                        "text": "Require 6-digit OTP",
                        "verdict": "Verified",
                    }
                ]
            }
        observed_feedback.append(req["user_payload"].get("retryFeedback", ""))
        return {
            "claims": [
                {
                    "id": "c1",
                    "text": "Login requires a 6-digit OTP.",
                    "source": "jira",
                    "sourceRef": "PROJ-20 AC-1",
                }
            ]
        }

    adapter = CallableModelAdapter(model_fn=flaky_model)
    claims = runContractAgent(context, model_provider=adapter, max_retries=2)

    assert attempts == 3
    assert len(observed_feedback) == 2
    assert "Previous output failed schema validation" in observed_feedback[0]
    assert len(claims) == 1
    assert claims[0].id == "c1"


@pytest.mark.parametrize(
    "bad_payload",
    [
        {},
        {"claims": "not-a-list"},
        {"claims": [{"id": "c1", "text": "Duplicate"}, {"id": "c1", "text": "Duplicate 2"}]},
        {"claims": [{"id": "c1", "text": "Self conflict", "conflictsWith": ["c1"]}]},
        {"claims": [{"id": "c1", "text": "Dangling conflict", "conflictsWith": ["c99"]}]},
        {"claims": [{"id": "", "text": "Empty id"}]},
    ],
)
def test_invalid_ai_output_exhausting_retries_raises_contract_agent_error(
    bad_payload: dict[str, Any],
) -> None:
    context = {"issueKey": "PROJ-21", "summary": "Test", "acceptanceCriteria": ["Must work"]}
    provider = _make_provider(bad_payload)

    with pytest.raises(ContractAgentError):
        runContractAgent(context, model_provider=provider, max_retries=1)


def test_multiple_requirements_preserve_unique_ids_and_order() -> None:
    context = {
        "issueKey": "PROJ-30",
        "summary": "Billing webhook handling",
        "acceptanceCriteria": "1. Verify HMAC signature.\n2. Return 200 within 2s.\n3. Deduplicate event IDs.",
        "confluenceSpec": "Billing Spec §1: Reject unsigned payloads with HTTP 401.",
    }
    provider = _make_provider(
        {
            "claims": [
                {"id": "c1", "text": "Verify webhook HMAC signature.", "source": "jira", "sourceRef": "PROJ-30 AC-1"},
                {"id": "c2", "text": "Return HTTP 200 within 2 seconds.", "source": "jira", "sourceRef": "PROJ-30 AC-2"},
                {"id": "c3", "text": "Deduplicate incoming webhook event IDs.", "source": "jira", "sourceRef": "PROJ-30 AC-3"},
                {"id": "c4", "text": "Reject unsigned payloads with HTTP 401.", "source": "confluence", "sourceRef": "Billing Spec §1"},
            ]
        }
    )

    claims = runContractAgent(context, model_provider=provider)
    assert [c.id for c in claims] == ["c1", "c2", "c3", "c4"]
    assert len({c.id for c in claims}) == 4
    assert [c.source for c in claims] == ["jira", "jira", "jira", "confluence"]


def test_negative_max_retries_rejected() -> None:
    with pytest.raises(ValueError):
        runContractAgent({"summary": "X"}, max_retries=-1)
