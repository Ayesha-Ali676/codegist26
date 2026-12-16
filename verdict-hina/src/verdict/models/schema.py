"""Official shared data contract for Verdict (Section 10 of the team plan).

This module defines:
- Final verdict schema: ``VerdictResult``, ``VerdictClaim``, ``EvidenceItem``
- Intermediate Contract Agent schema: ``ContractClaim``, ``ContractAgentOutput``
- Helper to export the JSON Schema to ``schemas/verdict_schema.json``

Any field or rule not explicitly specified in ``Verdict Team Plan and Work Split2.0.pdf``
is documented in ``docs/DATA_CONTRACT.md`` as a proposed choice.
"""

from __future__ import annotations

import json
import math
from enum import Enum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def _require_non_empty_str(value: Any, field_name: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string")
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{field_name} must not be empty or whitespace-only")
    return stripped


def _optional_non_empty_str(value: Any, field_name: str) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string or null")
    stripped = value.strip()
    return stripped or None


class VerdictStatus(str, Enum):
    """Execution status of a Verdict run (Section 10)."""

    RUNNING = "running"
    DONE = "done"
    ERROR = "error"


class GateDecision(str, Enum):
    """Done-gate action recommended by Verdict (Section 4, 7, 10)."""

    WARN = "warn"
    BLOCK = "block"


class ClaimVerdict(str, Enum):
    """Verification verdict assigned to an individual claim (Section 3 & 10)."""

    VERIFIED = "Verified"
    UNVERIFIED = "Unverified"
    CONTRADICTED = "Contradicted"
    SPEC_DEFECT = "Spec-Defect"


class EvidenceType(str, Enum):
    """Source category for an evidence item (proposed enum aligned with Section 2 & 10)."""

    PR = "pr"
    COMMIT = "commit"
    TEST = "test"
    JIRA = "jira"
    CONFLUENCE = "confluence"
    SPEC = "spec"
    CI = "ci"
    OTHER = "other"


class ClaimSource(str, Enum):
    """Origin of a requirement extracted by the Contract Agent (proposed enum)."""

    JIRA = "jira"
    CONFLUENCE = "confluence"
    OTHER = "other"


class EvidenceItem(BaseModel):
    """Structured evidence record supporting or contradicting a claim."""

    model_config = ConfigDict(extra="forbid", use_enum_values=True)

    type: EvidenceType = Field(..., description="Evidence source type (e.g. 'pr', 'commit', 'test').")
    url: str | None = Field(
        default=None,
        description="Optional direct link to the PR, commit, ticket, spec, or test run.",
    )
    note: str = Field(..., min_length=1, description="Short factual summary of what the evidence shows.")

    @field_validator("url", mode="before")
    @classmethod
    def _validate_url(cls, value: Any) -> str | None:
        return _optional_non_empty_str(value, "url")

    @field_validator("note", mode="before")
    @classmethod
    def _validate_note(cls, value: Any) -> str:
        return _require_non_empty_str(value, "note")


class ContractClaim(BaseModel):
    """Intermediate testable requirement extracted by the Contract Agent.

    Represents a requirement *before* the Auditor Agent assigns a verdict or
    collects implementation evidence. Intentionally excludes ``verdict``,
    ``evidence``, and ``skepticNote``.
    """

    model_config = ConfigDict(extra="forbid", use_enum_values=True)

    id: str = Field(..., min_length=1, description="Unique claim identifier within the run (e.g. 'c1').")
    text: str = Field(..., min_length=1, description="Clear, testable requirement statement.")
    source: ClaimSource = Field(
        default=ClaimSource.JIRA,
        description="Origin of the requirement ('jira', 'confluence', or 'other').",
    )
    sourceRef: str | None = Field(
        default=None,
        description="Optional reference such as Jira acceptance criterion or Confluence section.",
    )
    testable: bool = Field(
        default=True,
        description="False when the requirement is too vague or ambiguous to verify directly.",
    )
    specDefect: str | None = Field(
        default=None,
        description="Optional description if this requirement is ambiguous or contradictory.",
    )
    conflictsWith: list[str] = Field(
        default_factory=list,
        description="Optional IDs of other ContractClaims that contradict this requirement.",
    )

    @field_validator("id", mode="before")
    @classmethod
    def _validate_id(cls, value: Any) -> str:
        return _require_non_empty_str(value, "id")

    @field_validator("text", mode="before")
    @classmethod
    def _validate_text(cls, value: Any) -> str:
        return _require_non_empty_str(value, "text")

    @field_validator("sourceRef", mode="before")
    @classmethod
    def _validate_source_ref(cls, value: Any) -> str | None:
        return _optional_non_empty_str(value, "sourceRef")

    @field_validator("specDefect", mode="before")
    @classmethod
    def _validate_spec_defect(cls, value: Any) -> str | None:
        return _optional_non_empty_str(value, "specDefect")

    @field_validator("conflictsWith", mode="after")
    @classmethod
    def _validate_conflicts(cls, value: list[str]) -> list[str]:
        return [_require_non_empty_str(item, "conflictsWith[]") for item in value]


class ContractAgentOutput(BaseModel):
    """Structured output returned by ``runContractAgent(context)`` (proposed container)."""

    model_config = ConfigDict(extra="forbid")

    claims: list[ContractClaim] = Field(
        default_factory=list,
        description="Ordered list of extracted testable claims.",
    )
    specDefects: list[str] = Field(
        default_factory=list,
        description="Missing, ambiguous, or conflicting requirement findings.",
    )

    @field_validator("specDefects", mode="after")
    @classmethod
    def _validate_spec_defects(cls, value: list[str]) -> list[str]:
        return [_require_non_empty_str(item, "specDefects[]") for item in value]

    @model_validator(mode="after")
    def _ensure_unique_claim_ids(self) -> ContractAgentOutput:
        seen: set[str] = set()
        for claim in self.claims:
            if claim.id in seen:
                raise ValueError(f"Duplicate claim id '{claim.id}' in ContractAgentOutput")
            seen.add(claim.id)
        return self


class VerdictClaim(BaseModel):
    """Final per-claim verification record in the shared Verdict JSON contract."""

    model_config = ConfigDict(extra="forbid", use_enum_values=True)

    id: str = Field(..., min_length=1, description="Claim identifier matching ContractClaim.id.")
    text: str = Field(..., min_length=1, description="Requirement claim text.")
    verdict: ClaimVerdict = Field(
        ...,
        description="Final verdict: 'Verified', 'Unverified', 'Contradicted', or 'Spec-Defect'.",
    )
    evidence: list[EvidenceItem] = Field(
        default_factory=list,
        description="Structured evidence records gathered during verification.",
    )
    skepticNote: str | None = Field(
        default=None,
        description="Optional challenge or tamper explanation added by the Skeptic Agent.",
    )

    @field_validator("id", mode="before")
    @classmethod
    def _validate_id(cls, value: Any) -> str:
        return _require_non_empty_str(value, "id")

    @field_validator("text", mode="before")
    @classmethod
    def _validate_text(cls, value: Any) -> str:
        return _require_non_empty_str(value, "text")

    @field_validator("skepticNote", mode="before")
    @classmethod
    def _validate_skeptic_note(cls, value: Any) -> str | None:
        return _optional_non_empty_str(value, "skepticNote")


class VerdictResult(BaseModel):
    """Official shared Verdict JSON payload (Section 10 of the team plan)."""

    model_config = ConfigDict(extra="forbid", use_enum_values=True)

    issueKey: str = Field(..., min_length=1, description="Jira issue key, e.g. 'PROJ-12'.")
    runId: str = Field(..., min_length=1, description="Unique verification run identifier.")
    status: VerdictStatus = Field(..., description="Run status: 'running', 'done', or 'error'.")
    overallConfidence: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Overall confidence score in [0.0, 1.0].",
    )
    gate: GateDecision = Field(..., description="Done gate action: 'warn' or 'block'.")
    claims: list[VerdictClaim] = Field(
        ...,
        description="List of evaluated claim records.",
    )
    tamperFlags: list[str] = Field(
        default_factory=list,
        description="Detected test or criteria tampering signals.",
    )
    specDefects: list[str] = Field(
        default_factory=list,
        description="Detected specification contradictions or ambiguities.",
    )
    errorMessage: str | None = Field(
        default=None,
        description="Optional human-readable error message when status is 'error'.",
    )

    @field_validator("issueKey", mode="before")
    @classmethod
    def _validate_issue_key(cls, value: Any) -> str:
        return _require_non_empty_str(value, "issueKey")

    @field_validator("runId", mode="before")
    @classmethod
    def _validate_run_id(cls, value: Any) -> str:
        return _require_non_empty_str(value, "runId")

    @field_validator("overallConfidence", mode="before")
    @classmethod
    def _validate_confidence_type_and_bounds(cls, value: Any) -> float:
        if isinstance(value, bool):
            raise ValueError("overallConfidence must be a numeric float/int, not bool")
        if not isinstance(value, (int, float)):
            raise ValueError("overallConfidence must be numeric between 0 and 1")
        numeric = float(value)
        if not math.isfinite(numeric):
            raise ValueError("overallConfidence must be a finite number")
        if numeric < 0.0 or numeric > 1.0:
            raise ValueError("overallConfidence must be between 0 and 1")
        return round(numeric, 4)

    @field_validator("tamperFlags", mode="after")
    @classmethod
    def _validate_tamper_flags(cls, value: list[str]) -> list[str]:
        return [_require_non_empty_str(item, "tamperFlags[]") for item in value]

    @field_validator("specDefects", mode="after")
    @classmethod
    def _validate_spec_defects(cls, value: list[str]) -> list[str]:
        return [_require_non_empty_str(item, "specDefects[]") for item in value]

    @field_validator("errorMessage", mode="before")
    @classmethod
    def _validate_error_message(cls, value: Any) -> str | None:
        return _optional_non_empty_str(value, "errorMessage")

    @model_validator(mode="after")
    def _ensure_unique_claim_ids(self) -> VerdictResult:
        seen: set[str] = set()
        for claim in self.claims:
            if claim.id in seen:
                raise ValueError(f"Duplicate claim id '{claim.id}' in VerdictResult.claims")
            seen.add(claim.id)
        return self

    def to_contract_dict(self) -> dict[str, Any]:
        """Serialize to a clean JSON-ready dict omitting unset optional fields."""
        return self.model_dump(mode="json", exclude_none=True)


def build_verdict_json_schema() -> dict[str, Any]:
    """Generate the JSON Schema dictionary for ``VerdictResult``."""
    schema = VerdictResult.model_json_schema()
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://verdict.local/schemas/verdict_schema.json",
        **schema,
    }


def export_verdict_json_schema(output_path: str | Path) -> Path:
    """Write ``VerdictResult`` JSON Schema to disk."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(build_verdict_json_schema(), indent=2) + "\n", encoding="utf-8")
    return path

