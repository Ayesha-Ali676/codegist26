# Contract Agent (`runContractAgent`)

Owner: **Hina** (Product and Agent Quality Lead)  
Module: [`src/verdict/agents/contract_agent.py`](../src/verdict/agents/contract_agent.py)  
Prompt: [`src/verdict/agents/prompts/contract_agent_prompt.md`](../src/verdict/agents/prompts/contract_agent_prompt.md)

---

## 1. Purpose

`runContractAgent(context)` converts a Jira ticket and its linked Confluence specification into a validated list of intermediate `ContractClaim` objects **before** Tayyab's Auditor Agent inspects Bitbucket PRs, commits, or test results.

## 2. Function Contract

```python
from verdict.agents import runContractAgent

claims = runContractAgent(context)
```

- **Positional signature:** Matches Section 8 of `Verdict Team Plan and Work Split2.0.pdf` (`runContractAgent(context)`).
- **Optional keyword arguments (Proposed Choice for testing & wiring):**
  - `model_provider: ModelProvider | None = None` — inject a `MockModelProvider` or `CallableModelAdapter` (wrapping Tayyab's model-call layer). Defaults to `create_model_provider()` from environment config.
  - `max_retries: int = 2` — retries with validation error feedback when a model produces malformed output.

## 3. Input Normalization (Proposed Choice)

Since `Verdict Team Plan and Work Split2.0.pdf` does not specify exact JSON key names inside `context`, `normalize_contract_context(context)` supports both flat keys and nested `issue` / `confluence` objects:
- `issueKey` / `key` / `issue.key`
- `summary` / `jiraSummary` / `issue.summary`
- `description` / `jiraDescription` / `issue.description`
- `acceptanceCriteria` / `acceptance_criteria` / `issue.acceptanceCriteria` (string or list)
- `confluenceSpec` / `specText` / `confluence.text`

Bitbucket fields (`prDiff`, `commits`, `testResults`, etc.) are **never** forwarded to the Contract Agent prompt.

## 4. Safety & Validation Rules

1. **Empty / missing context:** Returns `[]` immediately without calling the model or inventing claims.
2. **Missing acceptance criteria:** Sets `hasMissingAcceptanceCriteria = True` in the normalized context passed to the model so gaps are surfaced explicitly instead of invented.
3. **Strict schema validation:** Every returned item is validated against `ContractClaim` (rejecting invented `verdict`/`evidence` fields, duplicate IDs, self-conflicts, or dangling `conflictsWith` IDs).
4. **Retries:** Invalid model responses trigger retries with `retryFeedback`; exhausting retries raises `ContractAgentError`.

## 5. Running Unit Tests

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/unit/test_contract_agent.py
```

