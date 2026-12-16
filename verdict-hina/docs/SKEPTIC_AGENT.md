# Skeptic Agent (`runSkepticAgent`) & Confidence Scoring

Owner: **Hina** (Product and Agent Quality Lead)  
Modules:
- [`src/verdict/agents/skeptic_agent.py`](../src/verdict/agents/skeptic_agent.py)
- [`src/verdict/agents/prompts/skeptic_agent_prompt.md`](../src/verdict/agents/prompts/skeptic_agent_prompt.md)
- [`src/verdict/scoring/confidence.py`](../src/verdict/scoring/confidence.py)

---

## 1. Purpose

`runSkepticAgent(context, verdicts)` independently challenges the Auditor Agent's verdicts, consumes deterministic findings from `detectTampering(context)`, computes `overallConfidence` and `gate` via `calculateConfidence(...)`, and returns a validated `VerdictResult` matching `schemas/verdict_schema.json`.

## 2. Function Contract

```python
from verdict.agents import runSkepticAgent

final_verdict = runSkepticAgent(context, verdicts)
```

- **Positional signature:** Matches Section 8 of `Verdict Team Plan and Work Split2.0.pdf` (`runSkepticAgent(context, verdicts)`).
- **Accepted `verdicts` inputs (Proposed Choice for integration flexibility):**
  - A sequence of `VerdictClaim` objects or claim dicts, or
  - A mapping / Pydantic model containing `"claims"` (or `"verdicts"`).
- **Optional keyword arguments:** `model_provider` and `max_retries` (same adapter & retry pattern as `runContractAgent`).

## 3. Non-Negotiable Skeptic Policies

1. **Missing evidence != False:** A `Verified` claim with empty or "no proof" evidence is downgraded to `Unverified` (never `Contradicted`). Likewise, a `Contradicted` claim with zero contradictory/tamper evidence is corrected to `Unverified`.
2. **Tampered verification undermines `Verified`:** When `detectTampering(context)` finds deleted tests, removed/weakened assertions, or removed security/validation checks affecting a `Verified` claim, it is challenged to `Contradicted` with a traceable `skepticNote`.
3. **Contradictory evidence:** Evidence notes showing failures/contradictions challenge `Verified` to `Contradicted`.
4. **Specification conflicts & ambiguity:** Defective or conflicting requirements are marked `Spec-Defect` and surfaced in `specDefects`.
5. **No invented evidence:** Auditor's `evidence` array is preserved; Skeptic never fabricates URLs or evidence entries.

## 4. Confidence Score Formula (Proposed Choice)

Implemented in [`src/verdict/scoring/confidence.py`](../src/verdict/scoring/confidence.py) and fully documented in [`docs/CONFIDENCE_SCORING.md`](./CONFIDENCE_SCORING.md):
- Combines **verdict support (`0.55`)**, **evidence completeness (`0.20`)**, and **evidence quality (`0.25`)**, minus explicit penalties for **Skeptic challenges**, **tamper severity**, **spec defects**, and **insufficient comparison evidence**.
- Enforces a **`0.45` confidence ceiling** when serious (`critical`/`high`) tampering exists, clamped to `[0.0, 1.0]`, with `gate` set to `"block"` or `"warn"`.

## 5. Running Unit Tests

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/unit/test_confidence.py tests/unit/test_skeptic_agent.py
```

