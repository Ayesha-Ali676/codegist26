# Gold Test Set

This directory contains Verdict's official **20-case synthetic Gold Test Set** ([`cases.json`](./cases.json)), owned by Hina (Product and Agent Quality Lead).

> **Synthetic Data Notice:** All 20 cases (`GOLD-01` through `GOLD-20`) are purely synthetic evaluation scenarios. Do not present them as real-world production PRs or evidence.

## Running the Gold Test Set

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" -m pytest tests/integration/test_gold_set.py
```

See [`docs/GOLD_TEST_SET.md`](../docs/GOLD_TEST_SET.md) for the full breakdown of all 20 scenarios, confidence bands, and evaluation methodology.
