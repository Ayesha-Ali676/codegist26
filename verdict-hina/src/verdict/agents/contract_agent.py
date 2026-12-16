"""Contract Agent implementation for Verdict.

Implements ``runContractAgent(context)`` per Section 5 and Section 8 of
``Verdict Team Plan and Work Split2.0.pdf``.

Responsibilities:
- Normalize Jira ticket + Confluence specification fields from ``context``
  (ignoring Bitbucket PRs, commits, and test results).
- Call the configured ``ModelProvider`` using the externalized prompt in
  ``prompts/contract_agent_prompt.md``.
- Validate model output strictly against ``ContractClaim`` / ``ContractAgentOutput``
  with safe retry handling.
"""

from __future__ import annotations

from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from verdict.models.schema import ContractAgentOutput, ContractClaim
from verdict.services.model_provider import (
    ModelProvider,
    ModelProviderError,
    ModelRequest,
    create_model_provider,
)

PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / "contract_agent_prompt.md"


class ContractAgentError(RuntimeError):
    """Raised when the Contract Agent cannot obtain valid structured claims."""


class NormalizedContractContext(BaseModel):
    """Normalized Jira + Confluence slice of the pipeline context.

    Bitbucket PR diffs, commits, and test results are intentionally excluded so
    requirement extraction cannot be biased by implementation evidence.
    """

    issueKey: str = ""
    summary: str = ""
    description: str = ""
    acceptanceCriteria: list[str] = Field(default_factory=list)
    confluenceSpec: str = ""
    hasMissingAcceptanceCriteria: bool = False

    @property
    def is_empty(self) -> bool:
        """Return True when no requirement text is present in the context."""
        return not any(
            [
                self.summary,
                self.description,
                self.acceptanceCriteria,
                self.confluenceSpec,
            ]
        )


def _as_clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, Mapping):
        for key in ("text", "content", "body", "value"):
            nested = value.get(key)
            if isinstance(nested, str) and nested.strip():
                return nested.strip()
    return ""


def _as_criteria_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        lines = [line.strip(" -*\t") for line in value.splitlines()]
        return [line for line in lines if line]
    if isinstance(value, list):
        items: list[str] = []
        for entry in value:
            text = _as_clean_text(entry)
            if text:
                items.append(text)
        return items
    return []


def normalize_contract_context(
    context: Mapping[str, Any] | BaseModel | None,
) -> NormalizedContractContext:
    """Safely extract Jira and Confluence fields from a flexible context object."""
    if context is None:
        return NormalizedContractContext()

    raw: Mapping[str, Any]
    if isinstance(context, BaseModel):
        raw = context.model_dump()
    elif isinstance(context, Mapping):
        raw = context
    else:
        raise TypeError("context must be a mapping, Pydantic BaseModel, or None")

    issue = raw.get("issue") if isinstance(raw.get("issue"), Mapping) else {}
    confluence = raw.get("confluence") if isinstance(raw.get("confluence"), Mapping) else {}

    issue_key = (
        _as_clean_text(raw.get("issueKey"))
        or _as_clean_text(raw.get("key"))
        or _as_clean_text(issue.get("key"))
        or _as_clean_text(issue.get("issueKey"))
    )
    summary = (
        _as_clean_text(raw.get("summary"))
        or _as_clean_text(raw.get("jiraSummary"))
        or _as_clean_text(issue.get("summary"))
    )
    description = (
        _as_clean_text(raw.get("description"))
        or _as_clean_text(raw.get("jiraDescription"))
        or _as_clean_text(issue.get("description"))
    )
    acceptance_criteria = (
        _as_criteria_list(raw.get("acceptanceCriteria"))
        or _as_criteria_list(raw.get("acceptance_criteria"))
        or _as_criteria_list(issue.get("acceptanceCriteria"))
        or _as_criteria_list(issue.get("acceptance_criteria"))
    )
    confluence_spec = (
        _as_clean_text(raw.get("confluenceSpec"))
        or _as_clean_text(raw.get("confluence_spec"))
        or _as_clean_text(raw.get("specText"))
        or _as_clean_text(raw.get("spec_text"))
        or _as_clean_text(confluence.get("text"))
        or _as_clean_text(confluence.get("specText"))
    )

    has_ticket_body = bool(summary or description or confluence_spec)
    missing_ac = has_ticket_body and len(acceptance_criteria) == 0

    return NormalizedContractContext(
        issueKey=issue_key,
        summary=summary,
        description=description,
        acceptanceCriteria=acceptance_criteria,
        confluenceSpec=confluence_spec,
        hasMissingAcceptanceCriteria=missing_ac,
    )


@lru_cache(maxsize=1)
def load_contract_agent_prompt() -> str:
    """Load the Contract Agent system prompt from disk."""
    return PROMPT_PATH.read_text(encoding="utf-8").strip()


def _validate_model_claims_payload(payload: dict[str, Any]) -> list[ContractClaim]:
    """Validate raw model JSON output strictly against ``ContractClaim`` rules."""
    if not isinstance(payload, dict) or "claims" not in payload:
        raise ValueError("Model response must be a JSON object containing a 'claims' list.")
    if not isinstance(payload["claims"], list):
        raise ValueError("Model response field 'claims' must be a list.")

    parsed = ContractAgentOutput.model_validate(payload)

    claim_ids = {claim.id for claim in parsed.claims}
    for claim in parsed.claims:
        for conflict_id in claim.conflictsWith:
            if conflict_id == claim.id:
                raise ValueError(f"Claim '{claim.id}' cannot list itself in conflictsWith.")
            if conflict_id not in claim_ids:
                raise ValueError(
                    f"Claim '{claim.id}' references unknown conflict id '{conflict_id}'."
                )

    return parsed.claims


def runContractAgent(
    context: Mapping[str, Any] | BaseModel | None,
    *,
    model_provider: ModelProvider | None = None,
    max_retries: int = 2,
) -> list[ContractClaim]:
    """Extract structured, testable ``ContractClaim`` items from ticket and spec context.

    Args:
        context: Context object produced by Ayesha's ``getContext`` (or test fixture).
        model_provider: Optional ``ModelProvider`` adapter. Uses ``create_model_provider()``
            from environment configuration when omitted.
        max_retries: Number of retry attempts when model output fails schema validation.

    Returns:
        A validated list of ``ContractClaim`` objects. Returns ``[]`` for empty context.
    """
    if max_retries < 0:
        raise ValueError("max_retries must be >= 0")

    normalized = normalize_contract_context(context)
    if normalized.is_empty:
        return []

    provider = model_provider or create_model_provider()
    system_prompt = load_contract_agent_prompt()
    output_schema = ContractAgentOutput.model_json_schema()

    base_payload: dict[str, Any] = normalized.model_dump(mode="json")
    last_error: Exception | None = None

    for attempt in range(max_retries + 1):
        request_payload = dict(base_payload)
        if last_error is not None:
            request_payload["retryFeedback"] = (
                f"Previous output failed schema validation (attempt {attempt}): {last_error}"
            )

        request = ModelRequest(
            task="extract_contract_claims",
            system_prompt=system_prompt,
            user_payload=request_payload,
            output_schema=output_schema,
        )

        try:
            response = provider.generate_structured(request)
            return _validate_model_claims_payload(response.data)
        except (ModelProviderError, ValidationError, ValueError) as exc:
            last_error = exc

    raise ContractAgentError(
        f"Contract Agent failed to produce valid ContractClaim output after "
        f"{max_retries + 1} attempt(s): {last_error}"
    )

