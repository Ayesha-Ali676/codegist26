# Verdict Quality Modules — Proposed Architecture

This document explains the architecture for **Hina's assigned modules** in the Verdict project, aligned with `Verdict Team Plan and Work Split2.0.pdf`.

> **Design transparency:** Any implementation choice below that is not explicitly specified in `Verdict Team Plan and Work Split2.0.pdf` is marked as a **Proposed Choice**.

## 1. Team Boundaries & Golden Rule

Per Section 1 and Section 8 of `Verdict Team Plan and Work Split2.0.pdf`:
- **Golden Rule:** Agents never call Atlassian APIs directly, and the UI never calls agents directly. Ayesha's backend sits in the middle.
- **Hina owns:**
  1. Shared data schema (`src/verdict/models/`, `schemas/`, `examples/`)
  2. Contract Agent: `runContractAgent(context)` (`src/verdict/agents/`)
  3. Skeptic Agent: `runSkepticAgent(context, verdicts)` (`src/verdict/agents/`)
  4. Deterministic tamper detection rules (`src/verdict/detection/`)
  5. Confidence score calculation (`src/verdict/scoring/`)
  6. Gold test set of 15–20 labeled cases (`gold_test_set/`)
  7. Devpost description text (`docs/`)
- **Explicitly excluded (owned by teammates):**
  - **Tayyab:** `runAuditorAgent(context, claims)`, `verify(context)`, concrete model-call layer, demo video
  - **Shiza:** Jira UI panels, badges, banners, settings UI
  - **Ayesha:** Forge app setup, Jira/Confluence/Bitbucket/Teamwork Graph integrations (`getContext`), database (`saveVerdict`, `getVerdict`, `getSettings`, `saveSettings`), `runVerdict`, `writeLedger`, Done gate, `createSampleProject`, `verify_before_done` MCP tool

## 2. Proposed Architecture (Python Modular Layout)

- **Proposed Choice (Language & Validation):** Implemented in Python 3.11+ using Pydantic v2 for strict schema validation and structured JSON serialization, and `pytest` for unit and integration testing.
  - *Note:* If the Forge runtime (Node.js/TypeScript) invokes Python via a service/subprocess or translates the JSON contract, the frozen JSON Schemas in `schemas/` and example payloads in `examples/` serve as the language-agnostic contract.

### Layer Separation

1. **Data Contract Layer (`src/verdict/models/`)**
   - Holds Pydantic models matching Section 10 of the team plan (`VerdictResult`, `Claim`, `EvidenceItem`, `Status`, `VerdictLabel`, etc.) plus the expected input `Context` contract.
   - Provides JSON Schema export to `schemas/` so all teammates validate against the exact same shape.

2. **Model Adapter Boundary (`src/verdict/services/model_provider.py`)**
   - **Proposed Choice:** Agents depend on an abstract `ModelProvider` protocol (`generate_structured(ModelRequest) -> ModelResponse`), never on a specific LLM SDK or hardcoded API key.
   - `CallableModelAdapter` allows Tayyab's model-call function to be injected at runtime without modifying agent business logic.
   - `MockModelProvider` provides deterministic offline responses for unit tests and CI without network access or credentials.

3. **Deterministic Analysis Layers (`src/verdict/detection/`, `src/verdict/scoring/`)**
   - **Tamper Detection (`detection/`):** Pure, deterministic Python rules operating on `context` (PR diffs, changed files, test assertions, acceptance criteria edits) to produce `tamperFlags` without needing an LLM call.
   - **Confidence Scoring (`scoring/`):** Pure mathematical scoring formula combining claim verdicts, evidence quality, tamper flags, and spec defects into `overallConfidence` (`0.0` to `1.0`) and gate recommendation.

4. **Agent Orchestration Layer (`src/verdict/agents/`)**
   - Exposes the exact team-plan function signatures:
     - `runContractAgent(context, ...)`
     - `runSkepticAgent(context, verdicts, ...)`
   - **Proposed Choice:** Both functions accept an optional `model_provider: ModelProvider | None = None` parameter (defaulting to the configured provider from `ModelConfig` / environment) so Tayyab's `verify(context)` can call `runContractAgent(context)` and `runSkepticAgent(context, verdicts)` with the exact positional signature required by Section 8 while also supporting dependency injection in tests.

