# Verdict Shared Data Contract

Owner: **Hina** (Product and Agent Quality Lead)  
Reference: `Verdict Team Plan and Work Split2.0.pdf` (Sections 3, 5, 7, 8, 10)

> Everyone builds to this format. Any change to field names or allowed values must go through Hina first.

---

## 1. Plain-English Overview

Verdict uses **two separate data shapes** so stages never get mixed up:

1. **Intermediate Contract Claims (`ContractClaim` / `ContractAgentOutput`)**
   - Produced by Hina's **Contract Agent** (`runContractAgent(context)`).
   - Lists the testable requirements extracted from the Jira ticket and Confluence spec **before** any code or test evidence is checked.
   - Does **not** contain `verdict`, `evidence`, or `skepticNote`.

2. **Final Verdict JSON (`VerdictResult`)**
   - Produced at the end of `verify(context)` after Contract Agent -> Auditor Agent -> Skeptic Agent complete.
   - Stored by Ayesha (`saveVerdict`), read by the UI (`getVerdict`) and Done gate, and written to Confluence (`writeLedger`).

---

## 2. Final Verdict Contract (`VerdictResult`)

Schema file: [`schemas/verdict_schema.json`](../schemas/verdict_schema.json)  
Pydantic model: [`src/verdict/models/schema.py`](../src/verdict/models/schema.py)

| Field | Type | Required | Allowed / Rules | Source |
|---|---|---|---|---|
| `issueKey` | `string` | Yes | Non-empty Jira key (e.g. `"PROJ-12"`) | Team Plan §10 |
| `runId` | `string` | Yes | Non-empty run ID (e.g. `"run-001"`) | Team Plan §10 |
| `status` | `string` | Yes | `"running"`, `"done"`, `"error"` | Team Plan §10 |
| `overallConfidence` | `number` | Yes | Finite number from `0.0` to `1.0` inclusive (booleans rejected) | Team Plan §10 |
| `gate` | `string` | Yes | `"warn"` or `"block"` | Team Plan §10 |
| `claims` | `array<VerdictClaim>` | Yes | List of claim records with unique `id` values | Team Plan §10 |
| `tamperFlags` | `array<string>` | Default `[]` | Non-empty warning strings (e.g. `"tests modified in same PR"`) | Team Plan §10 |
| `specDefects` | `array<string>` | Default `[]` | Non-empty requirement defect strings | Team Plan §10 |
| `errorMessage` | `string \| null` | Optional | Error details when `status` is `"error"` | **Proposed Choice** (supports UI error state in §7) |

### Claim Record (`VerdictClaim`)

| Field | Type | Required | Allowed / Rules | Source |
|---|---|---|---|---|
| `id` | `string` | Yes | Non-empty claim ID (e.g. `"c1"`) | Team Plan §10 |
| `text` | `string` | Yes | Non-empty requirement statement | Team Plan §10 |
| `verdict` | `string` | Yes | `"Verified"`, `"Unverified"`, `"Contradicted"`, `"Spec-Defect"` | Team Plan §3 & §10 |
| `evidence` | `array<EvidenceItem>` | Default `[]` | List of evidence items (can be empty for `"Unverified"`) | Team Plan §10 |
| `skepticNote` | `string \| null` | Optional | Skeptic Agent's challenge or tamper note | Team Plan §10 |

### Evidence Record (`EvidenceItem`)

| Field | Type | Required | Allowed / Rules | Source |
|---|---|---|---|---|
| `type` | `string` | Yes | `"pr"`, `"commit"`, `"test"`, `"jira"`, `"confluence"`, `"spec"`, `"ci"`, `"other"` | **Proposed Choice** (extends `"pr"` in §10 to all §2 sources) |
| `url` | `string \| null` | Optional | Direct link to PR, commit, spec, or test run | Team Plan §10 (made optional for inline/synthetic evidence) |
| `note` | `string` | Yes | Non-empty factual summary of the evidence | Team Plan §10 |

---

## 3. Intermediate Contract Claim (`ContractClaim`)

Pydantic models: `ContractClaim` and `ContractAgentOutput` in [`src/verdict/models/schema.py`](../src/verdict/models/schema.py).

| Field | Type | Required | Allowed / Rules |
|---|---|---|---|
| `id` | `string` | Yes | Unique non-empty ID (e.g. `"c1"`) |
| `text` | `string` | Yes | Non-empty testable requirement text |
| `source` | `string` | Default `"jira"` | `"jira"`, `"confluence"`, or `"other"` (**Proposed Choice**) |
| `sourceRef` | `string \| null` | Optional | Section or criterion reference (e.g. `"PROJ-12 AC-1"`) (**Proposed Choice**) |
| `testable` | `boolean` | Default `true` | `false` if requirement is ambiguous/untestable (**Proposed Choice**) |
| `specDefect` | `string \| null` | Optional | Explanation if requirement is defective/conflicting (**Proposed Choice**) |
| `conflictsWith` | `array<string>` | Default `[]` | IDs of conflicting claims (**Proposed Choice**) |

> **Strictness note (Proposed Choice):** All schema models set `extra="forbid"` so unexpected or misspelled fields (such as `overall_confidence` instead of `overallConfidence`, or passing `verdict` onto a `ContractClaim`) fail validation immediately.

---

## 4. Shareable Example Payloads

- Final Verdict example: [`examples/sample_verdict.json`](../examples/sample_verdict.json)
- Intermediate Contract Claims example: [`examples/sample_contract_claims.json`](../examples/sample_contract_claims.json)

