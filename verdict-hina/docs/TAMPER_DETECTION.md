# Tamper Detection Engine (`detectTampering`)

Owner: **Hina** (Product and Agent Quality Lead)  
Module: [`src/verdict/detection/tamper_detector.py`](../src/verdict/detection/tamper_detector.py)

---

## 1. Purpose

`detectTampering(context)` analyzes PR diffs, changed file snapshots, and acceptance criteria revisions to detect suspicious verification weakening within the same pull request — such as deleted test files, removed or weakened assertions, weakened validation thresholds, removed security checks, and modified acceptance criteria.

It is designed both for standalone reuse and as a deterministic helper called by `runSkepticAgent(context, verdicts)`.

## 2. Output Shape (`TamperReport`)

Each finding in `TamperReport.findings` (`TamperFinding`) contains:
- `flag`: concise string suitable for `VerdictResult.tamperFlags`
- `affectedFile`: file path or `"jira:acceptanceCriteria"`
- `category`: `test_file_deleted`, `test_file_modified`, `assertion_removed`, `assertion_weakened`, `validation_weakened`, `security_check_removed`, or `acceptance_criteria_modified`
- `severity`: `low`, `medium`, `high`, or `critical`
- `explanation`: human-readable rationale explaining why the change is suspicious
- `evidenceRef`: PR URL or reference when provided

`TamperReport` also records:
- `benignChanges`: test edits recognized as harmless refactoring (renaming variables, adding assertions, formatting) so changed tests are not flagged blindly.
- `insufficientEvidence`: explicit notes when PR diffs or original content/criteria are unavailable (never invents original code).

## 3. Rules & Proposed Choices

- **Deterministic-first:** All core rules run deterministically on unified diffs (`prDiff`) or `changedFiles` (`originalContent` vs `modifiedContent`) without requiring an LLM call or Atlassian API access.
- **Optional AI semantic assist (Proposed Choice):** `detectTampering(context, model_provider=...)` optionally delegates subtle semantic comparison of *already-present* diffs to a `ModelProvider`, rejecting any AI finding whose `affectedFile` does not exist in the provided diff.

## 4. Running Unit Tests

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/unit/test_tamper_detector.py
```

