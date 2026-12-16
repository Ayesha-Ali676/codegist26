# Verdict Evaluation Framework

Owner: **Hina** (Product and Agent Quality Lead)  
Runner: [`scripts/run_gold_evaluation.py`](../scripts/run_gold_evaluation.py)  
Dataset: [`gold_test_set/cases.json`](../gold_test_set/cases.json)  
Outputs: `reports/gold_evaluation_report.json` and `reports/gold_evaluation_report.md`

---

## 1. Evaluation Design & Integrity Rules

- **No circular evaluation:** When no live `ModelProvider` is configured (offline mode), `Contract Agent` claim extraction accuracy is explicitly reported as `N/A` rather than feeding `expectedContractClaims` back as predictions.
- **Non-circular Skeptic baseline:** In offline mode, `runSkepticAgent` is evaluated using `NonCircularSkepticBaselineProvider`, which echoes `exampleAuditorVerdicts` unchanged without ever peeking at `expectedSkepticChallenges` or `expectedFinalVerdict`. This genuinely measures Verdict's deterministic Tamper Detection, Skeptic policies, and Confidence Scoring.
- **Deterministic Tamper & Confidence evaluation:** `detectTampering` and `calculateConfidence` execute directly with zero mocking.

---

## 2. Metric Definitions

- **Correct / Incorrect Verdict Count (Case-level):** Number of gold cases (out of `20`) where all claim verdicts, `gate`, `specDefects`, `tamperFlags`, and confidence category match expected values.
- **Overall Case Accuracy:** `correctVerdictCount / totalCases`.
- **Claim Verdict Accuracy:** `correctClaimVerdictCount / totalClaims` across all 28 claims in the 20 cases.
- **Contract Agent Claim Extraction Accuracy:** `N/A` in offline mode; when `--provider-callable` is provided, fraction of cases matching `expectedContractClaims` (`len`, `testable`, `conflictsWith`).
- **Tamper Detection Precision & Recall:**
  - `Precision = TP / (TP + FP)`
  - `Recall = TP / (TP + FN)`
  - `FP` = false positive count; `FN` = false negative count.
- **Skeptic Challenge Accuracy:** Fraction of claims where `exampleAuditorVerdicts` disagreed with the ground truth and `runSkepticAgent` successfully challenged/corrected the verdict.
- **Confidence Category Accuracy:** Fraction of cases matching `high (>= 0.75)`, `medium (0.45..0.74)`, or `low (< 0.45)`.

---

## 3. How to Execute (Windows PowerShell)

### Offline deterministic & policy baseline (no API keys required)

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" scripts/run_gold_evaluation.py
```

### Live model-layer evaluation (once Tayyab's model-call function is available)

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" scripts/run_gold_evaluation.py --provider-callable my_package.model_layer:call_model
```

### Run evaluation unit tests

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/unit/test_evaluation.py
```

