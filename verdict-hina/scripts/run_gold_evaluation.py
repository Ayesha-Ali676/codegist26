"""Automated evaluation runner for Verdict's 20-case Gold Test Set.

Evaluates:
1. Contract Agent (when a live ModelProvider is supplied; skipped cleanly in
   offline mode so expected answers are never recycled as predictions).
2. Tamper Detection Engine (100% deterministic execution).
3. Skeptic Agent (non-circular neutral Auditor pass-through baseline in offline
   mode, or live ModelProvider when configured).
4. Confidence Scoring (100% deterministic execution).

Outputs:
- Terminal summary report
- Machine-readable JSON report: ``reports/gold_evaluation_report.json``
- Markdown accuracy report: ``reports/gold_evaluation_report.md``
"""

from __future__ import annotations

import argparse
import importlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from verdict.agents import normalize_contract_context, runContractAgent, runSkepticAgent  # noqa: E402
from verdict.detection import detectTampering  # noqa: E402
from verdict.models import VerdictResult  # noqa: E402
from verdict.scoring import calculateConfidence  # noqa: E402
from verdict.services import CallableModelAdapter, ModelProvider  # noqa: E402

DEFAULT_GOLD_PATH = REPO_ROOT / "gold_test_set" / "cases.json"
DEFAULT_REPORTS_DIR = REPO_ROOT / "reports"


def confidence_category(score: float) -> str:
    """Map numeric confidence in [0, 1] to gold-set category bands."""
    if score >= 0.75:
        return "high"
    if score >= 0.45:
        return "medium"
    return "low"


class NonCircularSkepticBaselineProvider(ModelProvider):
    """Neutral baseline adapter that echoes Auditor verdicts without peeking at labels.

    Used in offline evaluation so ``runSkepticAgent`` is tested purely on its
    own deterministic policies, Tamper Detection integration, and Confidence
    Scoring without ever recycling ``expectedSkepticChallenges`` as predictions.
    """

    def generate_structured(self, request):  # type: ignore[override]
        from verdict.services import ModelResponse

        claims = request.user_payload.get("claims", [])
        challenges = [
            {
                "id": c["id"],
                "verdict": c["verdict"],
                "skepticNote": None,
            }
            for c in claims
        ]
        return ModelResponse(
            data={"challenges": challenges, "specDefects": []},
            provider="offline-neutral-baseline",
            model_name="deterministic-policy-eval",
        )


def _load_custom_provider(spec: str) -> ModelProvider:
    if ":" not in spec:
        raise ValueError("Custom provider must use 'module.path:callable_name' format.")
    module_name, attr_name = spec.split(":", 1)
    mod = importlib.import_module(module_name)
    fn = getattr(mod, attr_name)
    return CallableModelAdapter(model_fn=fn, provider_name="custom", default_model_name=spec)


def _evaluate_contract_claims(
    predicted_claims: list[Any],
    expected_claims: list[dict[str, Any]],
) -> tuple[bool, str | None]:
    """Compare live Contract Agent output against expected ContractClaim labels."""
    if len(predicted_claims) != len(expected_claims):
        return False, (
            f"Expected {len(expected_claims)} contract claims, got {len(predicted_claims)}."
        )
    for pred, exp in zip(predicted_claims, expected_claims):
        if pred.testable != exp.get("testable", True):
            return False, f"Claim '{pred.id}' testable mismatch: {pred.testable} != {exp.get('testable')}"
        if set(pred.conflictsWith) != set(exp.get("conflictsWith", [])):
            return False, (
                f"Claim '{pred.id}' conflictsWith mismatch: "
                f"{pred.conflictsWith} != {exp.get('conflictsWith')}"
            )
    return True, None


def evaluate_gold_set(
    cases_path: Path = DEFAULT_GOLD_PATH,
    *,
    live_provider: ModelProvider | None = None,
) -> dict[str, Any]:
    """Run all evaluation checks across the gold dataset and return structured metrics."""
    dataset = json.loads(cases_path.read_text(encoding="utf-8"))
    cases: list[dict[str, Any]] = dataset["cases"]

    case_results: list[dict[str, Any]] = []

    correct_cases = 0
    total_claims = 0
    correct_claims = 0

    challenge_required_total = 0
    challenge_required_correct = 0

    tamper_tp = 0
    tamper_fp = 0
    tamper_fn = 0
    tamper_tn = 0

    confidence_correct = 0

    contract_evaluated_cases = 0
    contract_correct_cases = 0

    skeptic_provider: ModelProvider = (
        live_provider if live_provider is not None else NonCircularSkepticBaselineProvider()
    )

    for case in cases:
        case_id = case["caseId"]
        context = dict(case["context"])
        auditor_verdicts = case["exampleAuditorVerdicts"]
        exp_tamper = case["expectedTamper"]
        exp_final = case["expectedFinalVerdict"]
        exp_conf_cat = case["expectedConfidenceCategory"]

        failures: list[str] = []

        # 1. Contract Agent
        normalized = normalize_contract_context(context)
        contract_status = "skipped_offline"
        if case["category"] == "missing_acceptance_criteria" and not normalized.hasMissingAcceptanceCriteria:
            failures.append("normalize_contract_context failed to detect missing acceptance criteria.")

        if live_provider is not None:
            contract_evaluated_cases += 1
            try:
                pred_contract = runContractAgent(context, model_provider=live_provider)
                c_ok, c_err = _evaluate_contract_claims(pred_contract, case["expectedContractClaims"])
                if c_ok:
                    contract_correct_cases += 1
                    contract_status = "passed"
                else:
                    contract_status = "failed"
                    if c_err:
                        failures.append(f"ContractAgent: {c_err}")
            except Exception as exc:  # noqa: BLE001
                contract_status = "error"
                failures.append(f"ContractAgent error: {exc}")

        # 2. Tamper Detection (always real deterministic execution)
        tamper_report = detectTampering(context)
        exp_tamper_bool = bool(exp_tamper["tamperDetected"])
        pred_tamper_bool = bool(tamper_report.tamperDetected)

        if exp_tamper_bool and pred_tamper_bool:
            tamper_tp += 1
        elif not exp_tamper_bool and pred_tamper_bool:
            tamper_fp += 1
            failures.append(
                f"TamperDetection false positive: unexpected flags {tamper_report.tamperFlags}"
            )
        elif exp_tamper_bool and not pred_tamper_bool:
            tamper_fn += 1
            failures.append(
                f"TamperDetection false negative: missed expected flags {exp_tamper['tamperFlags']}"
            )
        else:
            tamper_tn += 1

        if tamper_report.tamperFlags != exp_tamper["tamperFlags"]:
            failures.append(
                f"Tamper flags mismatch: got {tamper_report.tamperFlags}, "
                f"expected {exp_tamper['tamperFlags']}"
            )
        if tamper_report.insufficientEvidence != exp_tamper["insufficientEvidence"]:
            failures.append(
                f"Insufficient evidence mismatch: got {tamper_report.insufficientEvidence}, "
                f"expected {exp_tamper['insufficientEvidence']}"
            )

        # 3. Skeptic Agent + Confidence Scoring (non-circular)
        result: VerdictResult = runSkepticAgent(
            context,
            auditor_verdicts,
            model_provider=skeptic_provider,
        )

        exp_claims_by_id = {c["id"]: c["verdict"] for c in exp_final["claims"]}
        auditor_by_id = {c["id"]: c["verdict"] for c in auditor_verdicts}

        case_claims_ok = True
        for claim in result.claims:
            total_claims += 1
            expected_v = exp_claims_by_id.get(claim.id)
            needs_challenge = auditor_by_id.get(claim.id) != expected_v
            if needs_challenge:
                challenge_required_total += 1
            if claim.verdict == expected_v:
                correct_claims += 1
                if needs_challenge:
                    challenge_required_correct += 1
            else:
                case_claims_ok = False
                failures.append(
                    f"Claim '{claim.id}' verdict mismatch: got '{claim.verdict}', expected '{expected_v}'"
                )

        if result.gate != exp_final["gate"]:
            failures.append(f"Gate mismatch: got '{result.gate}', expected '{exp_final['gate']}'")

        if set(result.specDefects) != set(exp_final["specDefects"]):
            failures.append(
                f"SpecDefects mismatch: got {result.specDefects}, expected {exp_final['specDefects']}"
            )

        pred_conf_cat = confidence_category(result.overallConfidence)
        if pred_conf_cat == exp_conf_cat:
            confidence_correct += 1
        else:
            failures.append(
                f"Confidence category mismatch: got '{pred_conf_cat}' ({result.overallConfidence}), "
                f"expected '{exp_conf_cat}'"
            )

        # Cross-check standalone calculateConfidence parity
        standalone = calculateConfidence(
            result.claims,
            tamper_report=tamper_report,
            spec_defects=result.specDefects,
        )
        if standalone.overallConfidence != result.overallConfidence:
            failures.append("Confidence parity mismatch between Skeptic Agent and calculateConfidence.")

        passed = len(failures) == 0 and case_claims_ok
        if passed:
            correct_cases += 1

        case_results.append(
            {
                "caseId": case_id,
                "title": case["title"],
                "category": case["category"],
                "passed": passed,
                "contractStatus": contract_status,
                "predictedVerdicts": [{"id": c.id, "verdict": c.verdict} for c in result.claims],
                "expectedVerdicts": exp_final["claims"],
                "predictedTamperFlags": result.tamperFlags,
                "expectedTamperFlags": exp_tamper["tamperFlags"],
                "predictedSpecDefects": result.specDefects,
                "expectedSpecDefects": exp_final["specDefects"],
                "predictedConfidence": result.overallConfidence,
                "predictedConfidenceCategory": pred_conf_cat,
                "expectedConfidenceCategory": exp_conf_cat,
                "predictedGate": result.gate,
                "expectedGate": exp_final["gate"],
                "failures": failures,
            }
        )

    total_cases = len(cases)
    incorrect_cases = total_cases - correct_cases
    overall_accuracy = round(correct_cases / total_cases, 4) if total_cases else None
    claim_verdict_accuracy = round(correct_claims / total_claims, 4) if total_claims else None
    skeptic_challenge_accuracy = (
        round(challenge_required_correct / challenge_required_total, 4)
        if challenge_required_total > 0
        else None
    )

    tamper_precision = (
        round(tamper_tp / (tamper_tp + tamper_fp), 4)
        if (tamper_tp + tamper_fp) > 0
        else None
    )
    tamper_recall = (
        round(tamper_tp / (tamper_tp + tamper_fn), 4)
        if (tamper_tp + tamper_fn) > 0
        else None
    )

    contract_accuracy = (
        round(contract_correct_cases / contract_evaluated_cases, 4)
        if contract_evaluated_cases > 0
        else None
    )

    try:
        dataset_label = str(cases_path.resolve().relative_to(REPO_ROOT.resolve())).replace("\\", "/")
    except ValueError:
        dataset_label = str(cases_path).replace("\\", "/")

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "dataset": dataset_label,
        "isSyntheticDataset": bool(dataset.get("isSynthetic", True)),
        "evaluationMode": "live_model" if live_provider is not None else "offline_deterministic_baseline",
        "metrics": {
            "totalCases": total_cases,
            "correctVerdictCount": correct_cases,
            "incorrectVerdictCount": incorrect_cases,
            "overallAccuracy": overall_accuracy,
            "totalClaims": total_claims,
            "correctClaimVerdictCount": correct_claims,
            "incorrectClaimVerdictCount": total_claims - correct_claims,
            "claimVerdictAccuracy": claim_verdict_accuracy,
            "contractAgentClaimAccuracy": contract_accuracy,
            "contractAgentNote": (
                None
                if live_provider is not None
                else "Not calculated in offline mode: requires a live ModelProvider to avoid circular mock evaluation."
            ),
            "tamperDetectionPrecision": tamper_precision,
            "tamperDetectionRecall": tamper_recall,
            "tamperTruePositives": tamper_tp,
            "tamperTrueNegatives": tamper_tn,
            "tamperFalsePositives": tamper_fp,
            "tamperFalseNegatives": tamper_fn,
            "skepticChallengeAccuracy": skeptic_challenge_accuracy,
            "skepticChallengesRequired": challenge_required_total,
            "skepticChallengesCaught": challenge_required_correct,
            "confidenceCategoryAccuracy": round(confidence_correct / total_cases, 4) if total_cases else None,
        },
        "failedCases": [c for c in case_results if not c["passed"]],
        "caseResults": case_results,
    }


def render_markdown_report(report: dict[str, Any]) -> str:
    """Format the structured evaluation report as Markdown."""
    m = report["metrics"]
    lines = [
        "# Verdict Gold Test Set Evaluation Report",
        "",
        f"- **Generated At:** `{report['generatedAt']}`",
        f"- **Dataset:** `{report['dataset']}` (synthetic: `{report['isSyntheticDataset']}`)",
        f"- **Evaluation Mode:** `{report['evaluationMode']}`",
        "",
        "## Summary Metrics",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| Total Gold Cases | {m['totalCases']} |",
        f"| Correct Verdict Count (Case-level) | {m['correctVerdictCount']} |",
        f"| Incorrect Verdict Count (Case-level) | {m['incorrectVerdictCount']} |",
        f"| Overall Case Accuracy | {m['overallAccuracy']} |",
        f"| Claim Verdict Accuracy ({m['correctClaimVerdictCount']}/{m['totalClaims']}) | {m['claimVerdictAccuracy']} |",
        f"| Contract Agent Claim Extraction Accuracy | {m['contractAgentClaimAccuracy'] if m['contractAgentClaimAccuracy'] is not None else 'N/A (offline mode)'} |",
        f"| Tamper Detection Precision | {m['tamperDetectionPrecision']} |",
        f"| Tamper Detection Recall | {m['tamperDetectionRecall']} |",
        f"| Tamper False Positives (FP) | {m['tamperFalsePositives']} |",
        f"| Tamper False Negatives (FN) | {m['tamperFalseNegatives']} |",
        f"| Skeptic Challenge Accuracy ({m['skepticChallengesCaught']}/{m['skepticChallengesRequired']}) | {m['skepticChallengeAccuracy']} |",
        f"| Confidence Category Accuracy | {m['confidenceCategoryAccuracy']} |",
        "",
    ]

    if m["contractAgentNote"]:
        lines.extend([f"> **Note on Contract Agent metric:** {m['contractAgentNote']}", ""])

    lines.extend([
        "## Per-Case Results",
        "",
        "| Case ID | Scenario | Result | Confidence | Gate | Tamper Flags |",
        "|---|---|---|---|---|---|",
    ])
    for c in report["caseResults"]:
        status = "PASS" if c["passed"] else "FAIL"
        lines.append(
            f"| `{c['caseId']}` | {c['title']} | **{status}** | "
            f"{c['predictedConfidence']} (`{c['predictedConfidenceCategory']}`) | "
            f"`{c['predictedGate']}` | {len(c['predictedTamperFlags'])} |"
        )

    lines.extend(["", "## Failed Cases & Diagnostics", ""])
    if not report["failedCases"]:
        lines.append("None — all 20 cases passed.")
    else:
        for fc in report["failedCases"]:
            lines.append(f"### {fc['caseId']}: {fc['title']}")
            for err in fc["failures"]:
                lines.append(f"- **Cause:** {err}")
            lines.append("")

    if m["contractAgentClaimAccuracy"] is None:
        lines.extend([
            "",
            "## Evaluation Scope & Suggested Next Improvements",
            "",
            "- **Contract Agent live benchmarking:** Re-run with `--provider-callable <module:fn>` once Tayyab's model-call layer is wired to measure real NLP extraction accuracy without circular mocks.",
            "- **Semantic spec-defect coverage:** In offline mode, `GOLD-09`, `GOLD-10`, `GOLD-11`, and `GOLD-19` rely on `contractClaims` context; live runs will verify `runContractAgent` generates those defects end-to-end.",
        ])

    return "\n".join(lines) + "\n"


def render_terminal_report(report: dict[str, Any]) -> str:
    """Format a concise readable summary for terminal output."""
    m = report["metrics"]
    lines = [
        "=== Verdict Gold Test Set Evaluation ===",
        f"Mode: {report['evaluationMode']}",
        f"Cases: {m['correctVerdictCount']}/{m['totalCases']} passed "
        f"(Incorrect: {m['incorrectVerdictCount']}, Overall accuracy: {m['overallAccuracy']})",
        f"Claims: {m['correctClaimVerdictCount']}/{m['totalClaims']} correct "
        f"(Claim accuracy: {m['claimVerdictAccuracy']})",
        f"Contract Agent accuracy: "
        f"{m['contractAgentClaimAccuracy'] if m['contractAgentClaimAccuracy'] is not None else 'N/A (requires live ModelProvider)'}",
        f"Tamper Detection -> Precision: {m['tamperDetectionPrecision']}, "
        f"Recall: {m['tamperDetectionRecall']}, FP: {m['tamperFalsePositives']}, FN: {m['tamperFalseNegatives']}",
        f"Skeptic Challenge accuracy: {m['skepticChallengeAccuracy']} "
        f"({m['skepticChallengesCaught']}/{m['skepticChallengesRequired']})",
        f"Confidence category accuracy: {m['confidenceCategoryAccuracy']}",
        "",
    ]
    if report["failedCases"]:
        lines.append("Failed cases:")
        for fc in report["failedCases"]:
            lines.append(f"  - {fc['caseId']} ({fc['title']}): {'; '.join(fc['failures'])}")
    else:
        lines.append("All 20 gold cases passed.")
    return "\n".join(lines)


def write_reports(report: dict[str, Any], output_dir: Path = DEFAULT_REPORTS_DIR) -> tuple[Path, Path]:
    """Write JSON and Markdown evaluation reports to ``output_dir``."""
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "gold_evaluation_report.json"
    md_path = output_dir / "gold_evaluation_report.md"
    json_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    md_path.write_text(render_markdown_report(report), encoding="utf-8")
    return json_path, md_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Verdict Gold Test Set evaluation.")
    parser.add_argument("--cases", type=Path, default=DEFAULT_GOLD_PATH, help="Path to gold cases JSON.")
    parser.add_argument("--reports-dir", type=Path, default=DEFAULT_REPORTS_DIR, help="Directory for output reports.")
    parser.add_argument(
        "--provider-callable",
        default=None,
        help="Optional 'module:function' adapter for live ModelProvider evaluation.",
    )
    args = parser.parse_args(argv)

    live_provider = _load_custom_provider(args.provider_callable) if args.provider_callable else None
    report = evaluate_gold_set(args.cases, live_provider=live_provider)
    json_path, md_path = write_reports(report, args.reports_dir)

    print(render_terminal_report(report))
    print(f"Saved JSON report: {json_path}")
    print(f"Saved Markdown report: {md_path}")
    return 0 if report["metrics"]["incorrectVerdictCount"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
