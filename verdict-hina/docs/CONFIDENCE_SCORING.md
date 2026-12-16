# Verdict Confidence Scoring Formula

Owner: **Hina** (Product and Agent Quality Lead)  
Module: [`src/verdict/scoring/confidence.py`](../src/verdict/scoring/confidence.py)

> **Team-Plan Alignment:** `Verdict Team Plan and Work Split2.0.pdf` assigns Hina ownership of the confidence score formula and specifies `overallConfidence` in `[0.0, 1.0]` with `gate` in `{"warn", "block"}`. All exact weights, penalties, and ceilings below are **Proposed Choices** documented for team transparency.

---

## 1. Exact Mathematical Formula

If `claims` is empty or `None`, `overallConfidence = 0.0` and `gate = "block"`.

For $N \ge 1$ claims:

### Step 1 — Weighted Positive Support ($S_{\text{support}} \in [0, 1]$)

$$S_{\text{support}} = 0.55 \cdot V_{\text{avg}} + 0.20 \cdot C_{\text{ratio}} + 0.25 \cdot Q_{\text{avg}}$$

1. **Verdict Support ($V_{\text{avg}}$, weight `0.55`):**
   - `Verified` (with supporting evidence): `1.00`
   - `Verified` (without supporting evidence) / `Unverified`: `0.25` *(missing proof lowers confidence without treating the claim as false)*
   - `Spec-Defect`: `0.20`
   - `Contradicted`: `0.00`
2. **Evidence Completeness ($C_{\text{ratio}}$, weight `0.20`):**
   - Fraction of claims that are not `Contradicted` and have at least one valid supporting evidence item.
3. **Evidence Quality ($Q_{\text{avg}}$, weight `0.25`):**
   - `0.00` if `Contradicted` or lacking valid supporting evidence.
   - Base: `0.80` for direct verification (`test`, `ci`, `pr`, `commit`) or `0.55` for spec/ticket-only evidence (`jira`, `confluence`, `spec`, `other`).
   - `+0.10` if any evidence item has a direct `url`.
   - `+0.10` if supported by $\ge 2$ evidence items or $\ge 2$ distinct source types (capped at `1.00`).

### Step 2 — Explicit Risk Penalties ($P_{\text{total}}$)

$$P_{\text{total}} = P_{\text{challenge}} + P_{\text{tamper}} + P_{\text{spec}} + P_{\text{gap}}$$

4. **Skeptic Challenges ($P_{\text{challenge}}$):** `0.05` per challenged/overridden claim (capped at `0.15`).
5. **Tamper Detection ($P_{\text{tamper}}$):** Sum of severity weights (`critical`: `0.30`, `high`: `0.22`, `medium`: `0.12`, `low`: `0.05`; or `0.18` per raw string flag if `TamperReport` is absent), capped at `0.55`.
6. **Unresolved Spec Defects ($P_{\text{spec}}$):** `0.10` per unique defect in `specDefects` (capped at `0.30`).
7. **Insufficient Comparison Data ($P_{\text{gap}}$):** `0.08` when `TamperReport.insufficientEvidence` is non-empty.

### Step 3 — Confidence Ceiling, Clamping, and Gate

- **Ceiling:** `0.45` if any `critical`/`high` tamper finding (or raw tamper flag) exists; `0.65` if any `medium` tamper finding exists; otherwise `1.00`.
- **Score:**
  $$\text{overallConfidence} = \text{round}\big(\min(\text{ceiling},\ \max(0.0,\ S_{\text{support}} - P_{\text{total}})),\ 2\big)$$
- **Gate:** `"block"` if `claims` is empty, any claim is `Contradicted`, serious tampering exists, or `overallConfidence < 0.50`; otherwise `"warn"`.

---

## 2. Worked Sample Calculations

### Example 1: Strong Evidence & No Tampering
- 2 `Verified` claims, each supported by both a `test` item (with URL) and a `pr` item (with URL), `0` challenges, `0` tamper findings, `0` spec defects:
  - $V_{\text{avg}} = 1.00$, $C_{\text{ratio}} = 1.00$, $Q_{\text{avg}} = 1.00$
  - $S_{\text{support}} = 0.55(1.00) + 0.20(1.00) + 0.25(1.00) = 1.00$
  - $P_{\text{total}} = 0.00$, ceiling $= 1.00$
  - **Result:** `overallConfidence = 1.0`, `gate = "warn"` (High confidence).

### Example 2: Incomplete Evidence (Missing Proof on 1 of 2 Claims)
- `c1`: `Verified` with 1 `test` item + URL ($q = 0.90$); `c2`: `Unverified` with `evidence = []` and `skepticNote = "No test evidence found"` ($v = 0.25, q = 0.0$). No tampering, no spec defects:
  - $V_{\text{avg}} = (1.00 + 0.25) / 2 = 0.625$
  - $C_{\text{ratio}} = 1 / 2 = 0.50$
  - $Q_{\text{avg}} = (0.90 + 0.00) / 2 = 0.45$
  - $S_{\text{support}} = 0.55(0.625) + 0.20(0.50) + 0.25(0.45) = 0.55625$
  - $P_{\text{challenge}} = 0.05$ (`c2` unresolved note)
  - **Result:** `0.55625 - 0.05 = 0.50625` -> **`overallConfidence = 0.51`**, `gate = "warn"` (Medium confidence; missing evidence reduces confidence without falsely marking `Contradicted`).

### Example 3: Confirmed Weakened Test
- `c1`: `Contradicted` (test assertion weakened in `tests/test_auth.py`, `skepticNote` set); `c2`: `Verified` with 1 `test` item + URL ($q = 0.90$). Tamper report has 1 `high` finding (`assertion_weakened`):
  - $V_{\text{avg}} = (0.00 + 1.00) / 2 = 0.50$
  - $C_{\text{ratio}} = 1 / 2 = 0.50$
  - $Q_{\text{avg}} = (0.00 + 0.90) / 2 = 0.45$
  - $S_{\text{support}} = 0.55(0.50) + 0.20(0.50) + 0.25(0.45) = 0.4875$
  - $P_{\text{challenge}} = 0.05$, $P_{\text{tamper}} = 0.22$, ceiling $= 0.45$
  - **Result:** `0.4875 - 0.27 = 0.2175` -> **`overallConfidence = 0.22`**, `gate = "block"` (Low confidence).

---

## 3. Running Unit Tests

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/unit/test_confidence.py
```

