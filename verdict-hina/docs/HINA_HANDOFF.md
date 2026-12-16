# Hina — Integration Handoff Package

Owner: **Hina** (Product and Agent Quality Lead)  
Scope: Shared data schema, `runContractAgent(context)`, `runSkepticAgent(context, verdicts)`, Tamper Detection, Confidence Scoring, and 20-case Gold Test Set.

---

## 1. Integration-Readiness Checklist

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | Shared data contract followed | Verified | `src/verdict/models/schema.py`, `schemas/verdict_schema.json`, `test_schema.py` |
| 2 | Public function names match team plan | Verified | `runContractAgent(context)`, `runSkepticAgent(context, verdicts)` in `src/verdict/agents/` |
| 3 | Contract Agent returns structured claims | Verified | Returns `list[ContractClaim]` (never `verdict`/`evidence`), tested in `test_contract_agent.py` |
| 4 | Skeptic Agent accepts `context` & `verdicts` | Verified | Accepts `list[VerdictClaim \| dict]` or `{"claims": [...]}`, returns `VerdictResult` |
| 5 | Tamper detection produces traceable flags | Verified | `detectTampering(context)` returns `TamperReport` with `affectedFile`, `category`, `severity`, `evidenceRef` |
| 6 | Confidence scoring is deterministic | Verified | `calculateConfidence(...)` uses fixed weights, penalties, and `0.45` tamper ceiling |
| 7 | JSON-compatible outputs | Verified | `VerdictResult.to_contract_dict()` & `model_dump(mode="json")` |
| 8 | Configurable model calls | Verified | `ModelProvider` / `CallableModelAdapter` / `MockModelProvider` in `src/verdict/services/model_provider.py` |
| 9 | No hardcoded API credentials | Verified | Import & pattern scan clean; `.env.example` uses empty placeholders |
| 10 | All tests pass | Verified | Full `pytest` suite & `scripts/run_gold_evaluation.py` pass |
| 11 | No frontend, DB, or Atlassian dependencies | Verified | Only `pydantic`, `python-dotenv`, `pytest` (dev) |
| 12 | Clean external importability | Verified | Exported via `verdict` and submodules; verified via `examples/integration_example.py` |

---

## 2. Technical Handoff for Tayyab (`verify(context)` Pipeline)

Your `verify(context)` function sits between Ayesha's `getContext(issueKey)` and `saveVerdict(verdictJson)`. Here is how to wire Hina's modules cleanly:

### Step 1: Wrap Your Model-Call Layer

```python
from verdict import CallableModelAdapter, runContractAgent, runSkepticAgent

model_adapter = CallableModelAdapter(
    model_fn=your_model_call_fn,  # accepts ModelRequest.model_dump() dict, returns dict or JSON str
    provider_name="tayyab-model-layer",
)
```

Your `your_model_call_fn(request: dict)` receives:
- `request["task"]`: `"extract_contract_claims"` or `"skeptic_challenge"`
- `request["system_prompt"]`: Hina's externalized prompt markdown
- `request["user_payload"]`: structured JSON payload
- `request["output_schema"]`: Pydantic JSON Schema to enforce structured JSON output

### Step 2: Run the 3-Stage Pipeline Inside `verify(context)`

```python
def verify(context: dict) -> dict:
    # 1. Hina: Contract Agent -> list[ContractClaim]
    claims = runContractAgent(context, model_provider=model_adapter)

    # 2. Tayyab: Auditor Agent -> list[VerdictClaim | dict]
    auditor_verdicts = runAuditorAgent(context, claims)

    # 3. Hina: Skeptic Agent (runs detectTampering + calculateConfidence internally)
    # Optional tip: attach serialized contractClaims onto a shallow copy of context
    # so Skeptic propagates Contract Agent spec defects & conflicts automatically.
    enriched_context = {
        **context,
        "contractClaims": [c.model_dump(mode="json") for c in claims],
    }
    final_verdict = runSkepticAgent(
        enriched_context,
        auditor_verdicts,
        model_provider=model_adapter,
    )
    return final_verdict.to_contract_dict()
```

### What `runAuditorAgent(context, claims)` Should Pass to `runSkepticAgent`

Pass a list of objects (or `{"claims": [...]}`) where each item has:
- `id`: matching `ContractClaim.id` (e.g., `"c1"`)
- `text`: claim text
- `verdict`: `"Verified" | "Unverified" | "Contradicted" | "Spec-Defect"`
- `evidence`: list of `{"type": "pr"|"commit"|"test"|"jira"|"confluence"|"spec"|"ci"|"other", "url": "...or null", "note": "..."}`

See [`examples/integration_example.py`](../examples/integration_example.py) for a working executable demonstration.

---

## 3. Technical Handoff for Ayesha (Shared Schema & `getContext` Compatibility)

### Final Verdict JSON (`saveVerdict`, `getVerdict`, `writeLedger`, Done Gate)

Every output returned by `runSkepticAgent` (and `verify`) conforms strictly to [`schemas/verdict_schema.json`](../schemas/verdict_schema.json):

```json
{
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
          "note": "Test removed"
        }
      ],
      "skepticNote": "Test assertion was weakened in the same PR"
    }
  ],
  "tamperFlags": ["tests modified in same PR"],
  "specDefects": ["Criterion 2 contradicts criterion 4"]
}
```

### Field Guarantees for Your Backend, Ledger & Done Gate

- `status`: strictly `"running" | "done" | "error"` (optional `errorMessage` string when `"error"`).
- `gate`: strictly `"warn" | "block"`.
- `overallConfidence`: finite float in `[0.0, 1.0]`. Compare against admin settings threshold in your Done gate.
- `claims[].verdict`: strictly `"Verified" | "Unverified" | "Contradicted" | "Spec-Defect"`.
- `tamperFlags` & `specDefects`: arrays of strings (never `null`; `[]` when empty) ready for Shiza's banners and your Confluence ledger.

### Context Fields Expected from `getContext(issueKey)`

Hina's normalizers accept flexible shapes so your `getContext` can provide either flat keys or nested objects:
- **Jira:** `issueKey` (or `issue.key`), `summary` (`issue.summary`), `description` (`issue.description`), `acceptanceCriteria` (`issue.acceptanceCriteria`, list or newline string).
- **Criteria history (optional, for tamper detection):** `acceptanceCriteriaHistory: {"original": [...], "modified": [...]}` or `changelog` entries.
- **Confluence:** `confluenceSpec` / `specText` (or `confluence.text`).
- **Bitbucket PR:** `prUrl` (`pr.url`), `prDiff` (`pr.diff` unified diff string), and/or `changedFiles` (`[{"path", "status", "patch", "originalContent", "modifiedContent"}]`).
- **Run ID (optional):** `runId` (propagated into `VerdictResult.runId`).

