# Verdict Integration Guide (Hina's Modules)

Owner: **Hina** (Product and Agent Quality Lead)  
Reference Specification: `Verdict Team Plan and Work Split2.0.pdf`

This guide explains how teammates (**Tayyab** and **Ayesha**) install, import, configure, and integrate Hina's modules.

---

## 1. Exact Folder Structure

```text
c:\verdict\
├── .env.example
├── .gitignore
├── pyproject.toml
├── README.md
├── requirements.txt
├── Verdict Team Plan and Work Split2.0.pdf
├── docs\
│   ├── architecture.md
│   ├── CONFIDENCE_SCORING.md
│   ├── CONTRACT_AGENT.md
│   ├── DATA_CONTRACT.md
│   ├── EVALUATION.md
│   ├── GOLD_TEST_SET.md
│   ├── HINA_HANDOFF.md
│   ├── INTEGRATION_GUIDE.md
│   ├── SKEPTIC_AGENT.md
│   └── TAMPER_DETECTION.md
├── examples\
│   ├── contract_agent_input.json
│   ├── contract_agent_output.json
│   ├── integration_example.py
│   ├── sample_contract_claims.json
│   ├── sample_verdict.json
│   ├── skeptic_agent_input.json
│   ├── skeptic_agent_output.json
│   └── tamper_detection_cases.json
├── gold_test_set\
│   ├── cases.json
│   └── README.md
├── reports\
│   ├── gold_evaluation_report.json
│   └── gold_evaluation_report.md
├── schemas\
│   ├── README.md
│   └── verdict_schema.json
├── scripts\
│   └── run_gold_evaluation.py
├── src\
│   └── verdict\
│       ├── __init__.py
│       ├── agents\
│       │   ├── __init__.py
│       │   ├── contract_agent.py
│       │   ├── skeptic_agent.py
│       │   └── prompts\
│       │       ├── contract_agent_prompt.md
│       │       └── skeptic_agent_prompt.md
│       ├── detection\
│       │   ├── __init__.py
│       │   └── tamper_detector.py
│       ├── models\
│       │   ├── __init__.py
│       │   └── schema.py
│       ├── scoring\
│       │   ├── __init__.py
│       │   └── confidence.py
│       └── services\
│           ├── __init__.py
│           └── model_provider.py
└── tests\
    ├── integration\
    │   ├── test_gold_set.py
    │   └── test_model_adapter_boundary.py
    └── unit\
        ├── test_confidence.py
        ├── test_contract_agent.py
        ├── test_environment.py
        ├── test_evaluation.py
        ├── test_schema.py
        ├── test_skeptic_agent.py
        └── test_tamper_detector.py
```

---

## 2. Installation & Dependencies

- **Python:** `>= 3.11` (verified on Python `3.14.3`)
- **Runtime dependencies** (`requirements.txt`):
  - `pydantic>=2.0.0,<3.0.0`
  - `python-dotenv>=1.0.0,<2.0.0`
- **Dev/test dependency:**
  - `pytest>=8.0.0,<10.0.0`
- **Zero Atlassian/DB/Frontend dependencies:** No Atlassian SDKs, no database drivers, no UI frameworks, and no hardcoded API keys.

### Windows PowerShell Setup

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

*(If `python` is already on your `PATH`, replace `& "$env:LOCALAPPDATA\Python\bin\python.exe"` with `python`.)*

---

## 3. Public Function Signatures

All public symbols can be imported directly from `verdict` or from their submodules:

```python
from verdict import (
    runContractAgent,
    runSkepticAgent,
    detectTampering,
    calculateConfidence,
    CallableModelAdapter,
    VerdictResult,
    ContractClaim,
)
```

| Function | Signature | Return Type | Purpose |
|---|---|---|---|
| `runContractAgent` | `runContractAgent(context, *, model_provider=None, max_retries=2)` | `list[ContractClaim]` | Extracts testable claims & spec defects from Jira + Confluence |
| `runSkepticAgent` | `runSkepticAgent(context, verdicts, *, model_provider=None, max_retries=2)` | `VerdictResult` | Challenges Auditor verdicts, runs tamper detection, computes confidence & gate |
| `detectTampering` | `detectTampering(context, *, model_provider=None)` | `TamperReport` | Deterministic PR diff & criteria tamper detection |
| `calculateConfidence` | `calculateConfidence(claims, *, tamper_report=None, tamper_flags=None, spec_defects=None, auditor_verdicts=None, skeptic_challenges=None, block_threshold=0.50)` | `ConfidenceBreakdown` | Deterministic 6-factor confidence score & gate decision |

---

## 4. Model Adapter Interface (`ModelProvider`)

Defined in [`src/verdict/services/model_provider.py`](../src/verdict/services/model_provider.py).

Agents accept any `ModelProvider` implementation. To plug in Tayyab's model-call layer without touching Hina's agent business logic, wrap his function with `CallableModelAdapter`:

```python
from verdict.services import CallableModelAdapter

adapter = CallableModelAdapter(
    model_fn=tayyab_call_model,  # (request_dict) -> dict | str | ModelResponse
    provider_name="tayyab-model-layer",
    default_model_name="configured-model",
)
```

`request_dict` (`ModelRequest.model_dump()`) has:
- `task`: `"extract_contract_claims"` or `"skeptic_challenge"`
- `system_prompt`: contents of `prompts/*.md`
- `user_payload`: structured JSON-serializable dict
- `output_schema`: JSON Schema dict for structured output enforcement
- `model_name`: optional override

---

## 5. Input & Output Examples

- Contract Agent input: [`examples/contract_agent_input.json`](../examples/contract_agent_input.json)
- Contract Agent output: [`examples/contract_agent_output.json`](../examples/contract_agent_output.json)
- Skeptic Agent input: [`examples/skeptic_agent_input.json`](../examples/skeptic_agent_input.json)
- Skeptic Agent output: [`examples/skeptic_agent_output.json`](../examples/skeptic_agent_output.json)
- Tamper Detection cases: [`examples/tamper_detection_cases.json`](../examples/tamper_detection_cases.json)
- Final Shared Verdict contract: [`examples/sample_verdict.json`](../examples/sample_verdict.json)
- Runnable Python integration demo: [`examples/integration_example.py`](../examples/integration_example.py)

Schema docs: [`docs/DATA_CONTRACT.md`](./DATA_CONTRACT.md) and [`schemas/verdict_schema.json`](../schemas/verdict_schema.json).

---

## 6. Running Tests & Gold Evaluation

### Unit & Integration Test Suite

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest
```

### Runnable Integration Example

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" examples/integration_example.py
```

### Gold Test Set Evaluation (20 Cases)

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" scripts/run_gold_evaluation.py
```

Outputs are written to `reports/gold_evaluation_report.json` and `reports/gold_evaluation_report.md`.

---

## 7. Known Limitations

1. **Live LLM dependency for `runContractAgent`:** Natural-language extraction requires a configured `ModelProvider` (`CallableModelAdapter` wrapping Tayyab's model-call layer). With the unconfigured default `MockModelProvider`, `runContractAgent` returns `ContractAgentError` rather than inventing claims.
2. **Offline Gold Evaluation scope:** Without `--provider-callable`, `scripts/run_gold_evaluation.py` reports `Contract Agent` accuracy as `N/A` to avoid circular mock evaluation, and spec-defect cases (`GOLD-09`, `GOLD-10`, `GOLD-11`, `GOLD-19`) rely on `contractClaims` context.
3. **Runtime bridge not included:** If Ayesha's Forge app runs in Node.js/TypeScript, invoking this Python package via an HTTP service or child process (and passing JSON matching `schemas/verdict_schema.json`) is owned by Tayyab/Ayesha's integration layer.
4. **Tamper heuristics scope:** Deterministic tamper rules target unified diffs and Python/JS/TS/Java/Go test conventions; obfuscated or cross-file semantic weakening relies on optional AI semantic assist.
5. **Devpost write-up text:** Not yet drafted in `docs/` unless requested separately.

