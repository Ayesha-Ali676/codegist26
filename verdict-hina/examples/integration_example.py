r"""Runnable integration example showing how Tayyab's verify(context) connects
to Hina's modules (runContractAgent and runSkepticAgent) via CallableModelAdapter.

Note: The Auditor step below uses a local placeholder function purely to
demonstrate data flow; Tayyab owns the real runAuditorAgent(context, claims)
and verify(context) implementations.

Run in Windows PowerShell:
    & "$env:LOCALAPPDATA\Python\bin\python.exe" examples/integration_example.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from verdict import (  # noqa: E402
    CallableModelAdapter,
    VerdictResult,
    runContractAgent,
    runSkepticAgent,
)


def example_tayyab_model_layer(request: dict[str, Any]) -> dict[str, Any]:
    """Simulated model-call layer matching ModelRequest -> dict contract."""
    task = request["task"]
    if task == "extract_contract_claims":
        return {
            "claims": [
                {
                    "id": "c1",
                    "text": "Login locks account for 15 minutes after 5 failed attempts.",
                    "source": "jira",
                    "sourceRef": "PROJ-12 AC-1",
                    "testable": True,
                },
                {
                    "id": "c2",
                    "text": "Failed login writes an audit log entry.",
                    "source": "jira",
                    "sourceRef": "PROJ-12 AC-2",
                    "testable": True,
                },
            ],
            "specDefects": [],
        }

    if task == "skeptic_challenge":
        return {
            "challenges": [
                {"id": "c1", "verdict": "Verified", "skepticNote": None},
                {"id": "c2", "verdict": "Verified", "skepticNote": None},
            ],
            "specDefects": [],
        }

    return {}


def placeholder_auditor_step(claims: list[Any]) -> list[dict[str, Any]]:
    """Placeholder representing Tayyab's runAuditorAgent(context, claims) output."""
    return [
        {
            "id": claims[0].id,
            "text": claims[0].text,
            "verdict": "Verified",
            "evidence": [
                {
                    "type": "test",
                    "url": "https://synthetic.verdict.local/ci/42",
                    "note": "test_lockout in tests/test_auth.py passed",
                }
            ],
        },
        {
            "id": claims[1].id,
            "text": claims[1].text,
            "verdict": "Verified",
            "evidence": [],
        },
    ]


def example_verify_flow(context: dict[str, Any]) -> dict[str, Any]:
    """Demonstrates how verify(context) chains Hina's modules with Tayyab's."""
    adapter = CallableModelAdapter(
        model_fn=example_tayyab_model_layer,
        provider_name="tayyab-model-layer",
        default_model_name="demo-adapter",
    )

    # Step 1 (Hina): Extract structured testable claims from ticket & spec
    contract_claims = runContractAgent(context, model_provider=adapter)

    # Step 2 (Tayyab): Audit each claim against PR/commits/tests (placeholder here)
    auditor_verdicts = placeholder_auditor_step(contract_claims)

    # Step 3 (Hina): Challenge verdicts, run tamper detection, compute confidence
    final_verdict: VerdictResult = runSkepticAgent(
        context,
        auditor_verdicts,
        model_provider=adapter,
    )
    return final_verdict.to_contract_dict()


if __name__ == "__main__":
    sample_context = {
        "issueKey": "PROJ-12",
        "runId": "run-integration-demo",
        "summary": "Account lockout and audit logging",
        "acceptanceCriteria": [
            "Login locks account for 15 minutes after 5 failed attempts.",
            "Failed login writes an audit log entry.",
        ],
        "confluenceSpec": "Auth Spec §3: Lock after 5 failed attempts and log userId.",
        "prUrl": "https://synthetic.verdict.local/pr/12",
        "prDiff": (
            "diff --git a/tests/test_auth.py b/tests/test_auth.py\n"
            "--- a/tests/test_auth.py\n"
            "+++ b/tests/test_auth.py\n"
            "@@ -5,2 +5,2 @@ def test_lockout():\n"
            "-    assert res.status_code == 423\n"
            "+    assert res is not None\n"
        ),
    }

    output = example_verify_flow(sample_context)
    print(json.dumps(output, indent=2))
