"""Skeptic Agent implementation for Verdict.

Implements ``runSkepticAgent(context, verdicts)`` per Section 5 and Section 8 of
``Verdict Team Plan and Work Split2.0.pdf``.

Responsibilities:
- Independently challenge every Auditor verdict using a configurable ``ModelProvider``.
- Consume deterministic findings from ``detectTampering(context)``.
- Enforce non-negotiable verification invariants (e.g., missing evidence cannot
  remain ``Verified`` or be treated as ``Contradicted``; confirmed test tampering
  undermines ``Verified`` claims; conflicts/ambiguities yield ``Spec-Defect``).
- Compute ``overallConfidence`` and ``gate`` using ``calculateConfidence``.
- Return a validated ``VerdictResult`` matching the frozen shared data contract.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from verdict.detection.tamper_detector import (
    TamperCategory,
    TamperFinding,
    TamperReport,
    detectTampering,
)
from verdict.models.schema import (
    ClaimVerdict,
    EvidenceItem,
    VerdictClaim,
    VerdictResult,
    VerdictStatus,
)
from verdict.scoring.confidence import calculateConfidence
from verdict.services.model_provider import (
    ModelProvider,
    ModelProviderError,
    ModelRequest,
    create_model_provider,
)

PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / "skeptic_agent_prompt.md"

_MISSING_PROOF_RE = re.compile(
    r"\b(no proof|missing evidence|not found|no test|none found|unavailable|unverified)\b",
    re.IGNORECASE,
)

_CONTRADICTION_RE = re.compile(
    r"\b(fail(ed|s|ing)?|contradict(s|ed)?|violat(es|ed)|broken|mismatch|not enforced|bypassed|wrong status)\b",
    re.IGNORECASE,
)

_TAMPER_AFFECTING_VERIFICATION = {
    TamperCategory.TEST_FILE_DELETED,
    TamperCategory.ASSERTION_REMOVED,
    TamperCategory.ASSERTION_WEAKENED,
    TamperCategory.SECURITY_CHECK_REMOVED,
    TamperCategory.VALIDATION_WEAKENED,
}


class SkepticAgentError(RuntimeError):
    """Raised when the Skeptic Agent cannot produce valid challenge output."""


class ClaimChallenge(BaseModel):
    """Structured challenge decision for a single claim from the model adapter."""

    model_config = ConfigDict(extra="forbid", use_enum_values=True)

    id: str = Field(..., min_length=1)
    verdict: ClaimVerdict
    skepticNote: str | None = None

    @field_validator("id", mode="before")
    @classmethod
    def _clean_id(cls, value: Any) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError("challenge id must be a non-empty string")
        return value.strip()

    @field_validator("skepticNote", mode="before")
    @classmethod
    def _clean_note(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("skepticNote must be a string or null")
        return value.strip() or None


class SkepticModelOutput(BaseModel):
    """Validated JSON response returned by the configured model provider."""

    model_config = ConfigDict(extra="forbid")

    challenges: list[ClaimChallenge] = Field(default_factory=list)
    specDefects: list[str] = Field(default_factory=list)

    @field_validator("specDefects", mode="after")
    @classmethod
    def _clean_defects(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for item in value:
            text = item.strip()
            if not text:
                raise ValueError("specDefects entries must not be empty")
            cleaned.append(text)
        return cleaned


@lru_cache(maxsize=1)
def load_skeptic_agent_prompt() -> str:
    """Load the Skeptic Agent system prompt from disk."""
    return PROMPT_PATH.read_text(encoding="utf-8").strip()


def _normalize_context(context: Mapping[str, Any] | BaseModel | None) -> dict[str, Any]:
    if context is None:
        return {}
    if isinstance(context, BaseModel):
        return context.model_dump()
    if isinstance(context, Mapping):
        return dict(context)
    raise TypeError("context must be a mapping, Pydantic BaseModel, or None")


def _normalize_verdicts(
    verdicts: Sequence[VerdictClaim | Mapping[str, Any]] | Mapping[str, Any] | BaseModel | None,
) -> tuple[list[VerdictClaim], dict[str, Any]]:
    """Normalize Auditor output into a list of ``VerdictClaim`` and optional metadata."""
    if verdicts is None:
        return [], {}

    metadata: dict[str, Any] = {}
    raw_items: Any
    if isinstance(verdicts, BaseModel):
        dumped = verdicts.model_dump()
        metadata = dumped
        raw_items = dumped.get("claims") if "claims" in dumped else dumped.get("verdicts", [])
    elif isinstance(verdicts, Mapping):
        metadata = dict(verdicts)
        raw_items = verdicts.get("claims") if "claims" in verdicts else verdicts.get("verdicts", [])
    elif isinstance(verdicts, Sequence) and not isinstance(verdicts, (str, bytes)):
        raw_items = list(verdicts)
    else:
        raise TypeError("verdicts must be a sequence of claims, a mapping, a BaseModel, or None")

    if not isinstance(raw_items, list):
        raise ValueError("verdicts claims list must be a list")

    normalized_claims: list[VerdictClaim] = []
    for item in raw_items:
        if isinstance(item, VerdictClaim):
            normalized_claims.append(item)
        elif isinstance(item, Mapping):
            normalized_claims.append(VerdictClaim.model_validate(item))
        elif isinstance(item, BaseModel):
            normalized_claims.append(VerdictClaim.model_validate(item.model_dump()))
        else:
            raise TypeError(f"Unsupported verdict claim item type: {type(item).__name__}")

    seen_ids: set[str] = set()
    for claim in normalized_claims:
        if claim.id in seen_ids:
            raise ValueError(f"Duplicate claim id '{claim.id}' in verdicts")
        seen_ids.add(claim.id)

    return normalized_claims, metadata


def _validate_skeptic_model_output(
    payload: dict[str, Any],
    expected_claim_ids: list[str],
) -> SkepticModelOutput:
    if not isinstance(payload, dict) or "challenges" not in payload:
        raise ValueError("Model response must be a JSON object containing a 'challenges' list.")
    if not isinstance(payload["challenges"], list):
        raise ValueError("Model response field 'challenges' must be a list.")

    parsed = SkepticModelOutput.model_validate(payload)
    expected_set = set(expected_claim_ids)
    seen: set[str] = set()
    for challenge in parsed.challenges:
        if challenge.id not in expected_set:
            raise ValueError(f"Model returned unknown claim id '{challenge.id}'.")
        if challenge.id in seen:
            raise ValueError(f"Model returned duplicate challenge for claim id '{challenge.id}'.")
        seen.add(challenge.id)

    return parsed


def _invoke_skeptic_model(
    provider: ModelProvider,
    context_dict: dict[str, Any],
    claims: list[VerdictClaim],
    tamper_report: TamperReport,
    max_retries: int,
) -> SkepticModelOutput:
    if not claims:
        return SkepticModelOutput()

    system_prompt = load_skeptic_agent_prompt()
    output_schema = SkepticModelOutput.model_json_schema()
    expected_ids = [c.id for c in claims]

    base_payload: dict[str, Any] = {
        "issueKey": context_dict.get("issueKey") or context_dict.get("issue", {}).get("key", ""),
        "claims": [c.model_dump(mode="json") for c in claims],
        "tamperReport": tamper_report.model_dump(mode="json"),
        "contractClaims": context_dict.get("contractClaims", []),
        "specDefects": context_dict.get("specDefects", []),
        "testResults": context_dict.get("testResults"),
    }

    last_error: Exception | None = None
    for attempt in range(max_retries + 1):
        payload = dict(base_payload)
        if last_error is not None:
            payload["retryFeedback"] = (
                f"Previous output failed validation (attempt {attempt}): {last_error}"
            )

        request = ModelRequest(
            task="skeptic_challenge",
            system_prompt=system_prompt,
            user_payload=payload,
            output_schema=output_schema,
        )
        try:
            response = provider.generate_structured(request)
            return _validate_skeptic_model_output(response.data, expected_ids)
        except (ModelProviderError, ValidationError, ValueError) as exc:
            last_error = exc

    raise SkepticAgentError(
        f"Skeptic Agent failed to produce valid challenge output after "
        f"{max_retries + 1} attempt(s): {last_error}"
    )


def _evidence_has_only_missing_proof(evidence: list[EvidenceItem]) -> bool:
    if not evidence:
        return True
    return all(_MISSING_PROOF_RE.search(item.note) and not _CONTRADICTION_RE.search(item.note) for item in evidence)


def _evidence_shows_contradiction(evidence: list[EvidenceItem]) -> EvidenceItem | None:
    for item in evidence:
        if _CONTRADICTION_RE.search(item.note):
            return item
    return None


_FILE_TOKEN_RE = re.compile(r"[A-Za-z0-9_./\\-]+\.(?:py|js|jsx|ts|tsx|go|java)\b")


def _find_relevant_tamper_finding(
    claim: VerdictClaim,
    findings: list[TamperFinding],
) -> TamperFinding | None:
    """Match a tamper finding to a claim via file references or generic PR/test evidence."""
    verification_findings = [
        f for f in findings if f.category in _TAMPER_AFFECTING_VERIFICATION
    ]
    if not verification_findings:
        return None

    # 1. Prefer exact file path or filename matches in evidence URLs/notes.
    for finding in verification_findings:
        file_name = Path(finding.affectedFile).name.lower()
        for ev in claim.evidence:
            haystack = f"{ev.url or ''} {ev.note}".lower()
            if finding.affectedFile.lower() in haystack or (file_name and file_name in haystack):
                return finding

    # 2. If evidence only cites generic PR/test/CI proof without naming an unrelated file,
    #    treat the PR's tamper finding as undermining that proof.
    affected_names = {Path(f.affectedFile).name.lower() for f in verification_findings}
    for ev in claim.evidence:
        if ev.type not in {"test", "pr", "ci"}:
            continue
        mentioned_files = {Path(m).name.lower() for m in _FILE_TOKEN_RE.findall(ev.note)}
        if not mentioned_files or (mentioned_files & affected_names):
            return verification_findings[0]

    return None


def _collect_contract_spec_defects(context_dict: dict[str, Any]) -> tuple[dict[str, str], list[str]]:
    """Extract per-claim spec defect messages from context.contractClaims if supplied."""
    by_claim_id: dict[str, str] = {}
    defects: list[str] = []

    raw_defects = context_dict.get("specDefects")
    if isinstance(raw_defects, list):
        for entry in raw_defects:
            if isinstance(entry, str) and entry.strip():
                defects.append(entry.strip())

    contract_claims = context_dict.get("contractClaims")
    if isinstance(contract_claims, list):
        for item in contract_claims:
            if not isinstance(item, Mapping):
                continue
            cid = str(item.get("id") or "").strip()
            defect = item.get("specDefect")
            conflicts = item.get("conflictsWith") or []
            testable = item.get("testable", True)

            reasons: list[str] = []
            if isinstance(defect, str) and defect.strip():
                reasons.append(defect.strip())
                defects.append(defect.strip())
            if isinstance(conflicts, list) and conflicts:
                joined = ", ".join(str(x) for x in conflicts)
                reasons.append(f"Conflicts with requirement(s): {joined}.")
            if testable is False and not reasons:
                reasons.append("Requirement is ambiguous or untestable.")

            if cid and reasons:
                by_claim_id[cid] = " ".join(dict.fromkeys(reasons))

    return by_claim_id, list(dict.fromkeys(defects))


def _apply_skeptic_policies(
    claim: VerdictClaim,
    ai_challenge: ClaimChallenge | None,
    tamper_report: TamperReport,
    contract_defect_note: str | None,
) -> VerdictClaim:
    """Merge AI challenge with non-negotiable deterministic Skeptic invariants."""
    verdict_val = (
        ai_challenge.verdict
        if ai_challenge is not None
        else claim.verdict
    )
    if isinstance(verdict_val, ClaimVerdict):
        verdict_str = verdict_val.value
    else:
        verdict_str = str(verdict_val)

    note = (
        ai_challenge.skepticNote
        if (ai_challenge is not None and ai_challenge.skepticNote)
        else claim.skepticNote
    )

    contradictory_item = _evidence_shows_contradiction(claim.evidence)
    relevant_tamper = _find_relevant_tamper_finding(claim, tamper_report.findings)
    missing_proof_only = _evidence_has_only_missing_proof(claim.evidence)

    # Policy 1: Spec-Defect from Contract Agent conflicts or ambiguities
    if contract_defect_note is not None:
        verdict_str = ClaimVerdict.SPEC_DEFECT.value
        note = contract_defect_note

    # Policy 2: Confirmed test/security/validation tampering challenges Verified
    elif relevant_tamper is not None and verdict_str == ClaimVerdict.VERIFIED.value:
        verdict_str = ClaimVerdict.CONTRADICTED.value
        ref_suffix = f" ({relevant_tamper.evidenceRef})" if relevant_tamper.evidenceRef else ""
        note = (
            f"Challenged Verified verdict: {relevant_tamper.explanation}{ref_suffix}"
        )

    # Policy 3: Explicit contradictory evidence challenges Verified
    elif contradictory_item is not None and verdict_str == ClaimVerdict.VERIFIED.value:
        verdict_str = ClaimVerdict.CONTRADICTED.value
        note = f"Contradictory evidence in {contradictory_item.type}: {contradictory_item.note}"

    # Policy 4: Missing evidence cannot remain Verified
    elif missing_proof_only and verdict_str == ClaimVerdict.VERIFIED.value:
        verdict_str = ClaimVerdict.UNVERIFIED.value
        note = (
            "Challenged unsupported Verified verdict: no supporting implementation or test "
            "evidence was provided."
        )

    # Policy 5: Missing evidence alone cannot prove a requirement false (Contradicted -> Unverified)
    elif (
        verdict_str == ClaimVerdict.CONTRADICTED.value
        and missing_proof_only
        and relevant_tamper is None
        and contradictory_item is None
    ):
        verdict_str = ClaimVerdict.UNVERIFIED.value
        note = (
            "Downgraded from Contradicted to Unverified: missing evidence alone does not "
            "prove the requirement false."
        )

    # Ensure relevant non-Verified claims always have a clear skepticNote
    if verdict_str != ClaimVerdict.VERIFIED.value and not note:
        if verdict_str == ClaimVerdict.UNVERIFIED.value:
            note = "No conclusive supporting evidence found."
        elif verdict_str == ClaimVerdict.CONTRADICTED.value:
            note = "Available evidence contradicts the requirement."
        elif verdict_str == ClaimVerdict.SPEC_DEFECT.value:
            note = "Requirement is ambiguous or conflicts with another specification."

    return VerdictClaim(
        id=claim.id,
        text=claim.text,
        verdict=ClaimVerdict(verdict_str),
        evidence=list(claim.evidence),
        skepticNote=note,
    )


def runSkepticAgent(
    context: Mapping[str, Any] | BaseModel | None,
    verdicts: Sequence[VerdictClaim | Mapping[str, Any]] | Mapping[str, Any] | BaseModel | None,
    *,
    model_provider: ModelProvider | None = None,
    max_retries: int = 2,
) -> VerdictResult:
    """Independently challenge Auditor verdicts, detect tampering, and score confidence.

    Args:
        context: Context object containing Jira, Confluence, PR diff, and test info.
        verdicts: Auditor Agent output (list of claim verdicts or mapping with ``claims``).
        model_provider: Optional ``ModelProvider`` adapter. Defaults to
            ``create_model_provider()`` when omitted.
        max_retries: Retry budget for invalid structured model outputs.

    Returns:
        Validated ``VerdictResult`` compatible with ``schemas/verdict_schema.json``.
    """
    if max_retries < 0:
        raise ValueError("max_retries must be >= 0")

    context_dict = _normalize_context(context)
    auditor_claims, verdict_meta = _normalize_verdicts(verdicts)

    issue_key = str(
        context_dict.get("issueKey")
        or (context_dict.get("issue") or {}).get("key", "")
        or verdict_meta.get("issueKey")
        or "UNKNOWN"
    ).strip() or "UNKNOWN"
    run_id = str(
        context_dict.get("runId")
        or verdict_meta.get("runId")
        or "run-skeptic"
    ).strip() or "run-skeptic"

    tamper_report = detectTampering(context_dict)

    provider = model_provider or create_model_provider()
    model_output = _invoke_skeptic_model(
        provider=provider,
        context_dict=context_dict,
        claims=auditor_claims,
        tamper_report=tamper_report,
        max_retries=max_retries,
    )

    challenges_by_id = {ch.id: ch for ch in model_output.challenges}
    contract_defects_by_id, context_spec_defects = _collect_contract_spec_defects(context_dict)

    final_claims = [
        _apply_skeptic_policies(
            claim=claim,
            ai_challenge=challenges_by_id.get(claim.id),
            tamper_report=tamper_report,
            contract_defect_note=contract_defects_by_id.get(claim.id),
        )
        for claim in auditor_claims
    ]

    criteria_defects = [
        f.explanation
        for f in tamper_report.findings
        if f.category == TamperCategory.ACCEPTANCE_CRITERIA_MODIFIED
    ]
    meta_defects = (
        [str(d).strip() for d in verdict_meta.get("specDefects", []) if str(d).strip()]
        if isinstance(verdict_meta.get("specDefects"), list)
        else []
    )
    all_spec_defects = list(
        dict.fromkeys(
            context_spec_defects
            + meta_defects
            + model_output.specDefects
            + criteria_defects
        )
    )

    confidence = calculateConfidence(
        final_claims,
        tamper_report=tamper_report,
        spec_defects=all_spec_defects,
    )

    return VerdictResult(
        issueKey=issue_key,
        runId=run_id,
        status=VerdictStatus.DONE,
        overallConfidence=confidence.overallConfidence,
        gate=confidence.gate,
        claims=final_claims,
        tamperFlags=tamper_report.to_tamper_flags(),
        specDefects=all_spec_defects,
    )
