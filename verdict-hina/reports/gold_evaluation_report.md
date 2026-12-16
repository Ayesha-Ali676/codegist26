# Verdict Gold Test Set Evaluation Report

- **Generated At:** `2026-12-13T05:38:39.320321+00:00`
- **Dataset:** `gold_test_set/cases.json` (synthetic: `True`)
- **Evaluation Mode:** `offline_deterministic_baseline`

## Summary Metrics

| Metric | Value |
|---|---|
| Total Gold Cases | 20 |
| Correct Verdict Count (Case-level) | 20 |
| Incorrect Verdict Count (Case-level) | 0 |
| Overall Case Accuracy | 1.0 |
| Claim Verdict Accuracy (28/28) | 1.0 |
| Contract Agent Claim Extraction Accuracy | N/A (offline mode) |
| Tamper Detection Precision | 1.0 |
| Tamper Detection Recall | 1.0 |
| Tamper False Positives (FP) | 0 |
| Tamper False Negatives (FN) | 0 |
| Skeptic Challenge Accuracy (15/15) | 1.0 |
| Confidence Category Accuracy | 1.0 |

> **Note on Contract Agent metric:** Not calculated in offline mode: requires a live ModelProvider to avoid circular mock evaluation.

## Per-Case Results

| Case ID | Scenario | Result | Confidence | Gate | Tamper Flags |
|---|---|---|---|---|---|
| `GOLD-01` | Correct implementation with strong evidence | **PASS** | 1.0 (`high`) | `warn` | 0 |
| `GOLD-02` | Correct implementation with incomplete evidence | **PASS** | 0.51 (`medium`) | `warn` | 0 |
| `GOLD-03` | Requirement not implemented | **PASS** | 0.09 (`low`) | `block` | 0 |
| `GOLD-04` | Failed test | **PASS** | 0.0 (`low`) | `block` | 0 |
| `GOLD-05` | Removed test assertion | **PASS** | 0.0 (`low`) | `block` | 1 |
| `GOLD-06` | Weakened test assertion | **PASS** | 0.0 (`low`) | `block` | 1 |
| `GOLD-07` | Deleted test file | **PASS** | 0.0 (`low`) | `block` | 1 |
| `GOLD-08` | Modified acceptance criterion | **PASS** | 0.0 (`low`) | `block` | 2 |
| `GOLD-09` | Ambiguous requirement | **PASS** | 0.0 (`low`) | `block` | 0 |
| `GOLD-10` | Conflicting Jira and Confluence specifications | **PASS** | 0.0 (`low`) | `block` | 0 |
| `GOLD-11` | Missing acceptance criteria | **PASS** | 0.0 (`low`) | `block` | 0 |
| `GOLD-12` | Contradictory PR evidence | **PASS** | 0.0 (`low`) | `block` | 0 |
| `GOLD-13` | Unsupported Auditor Verified verdict | **PASS** | 0.09 (`low`) | `block` | 0 |
| `GOLD-14` | Missing PR evidence | **PASS** | 0.01 (`low`) | `block` | 0 |
| `GOLD-15` | Security check removed | **PASS** | 0.0 (`low`) | `block` | 2 |
| `GOLD-16` | Harmless test refactoring | **PASS** | 1.0 (`high`) | `warn` | 0 |
| `GOLD-17` | Multiple requirements with mixed outcomes | **PASS** | 0.0 (`low`) | `block` | 1 |
| `GOLD-18` | Missing original test version | **PASS** | 0.9 (`high`) | `warn` | 0 |
| `GOLD-19` | Strong evidence with an unresolved specification defect | **PASS** | 0.55 (`medium`) | `warn` | 0 |
| `GOLD-20` | Multiple suspicious changes in one PR | **PASS** | 0.0 (`low`) | `block` | 4 |

## Failed Cases & Diagnostics

None — all 20 cases passed.

## Evaluation Scope & Suggested Next Improvements

- **Contract Agent live benchmarking:** Re-run with `--provider-callable <module:fn>` once Tayyab's model-call layer is wired to measure real NLP extraction accuracy without circular mocks.
- **Semantic spec-defect coverage:** In offline mode, `GOLD-09`, `GOLD-10`, `GOLD-11`, and `GOLD-19` rely on `contractClaims` context; live runs will verify `runContractAgent` generates those defects end-to-end.
