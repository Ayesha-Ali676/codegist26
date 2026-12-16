# Verdict — Product & Agent Quality Modules (Hina)

Independent Python implementation of Hina's assigned modules for **Verdict** (Codegeist 2026), built strictly to `Verdict Team Plan and Work Split2.0.pdf`.

## Scope & Ownership

- **Owned here (Hina):**
  - Shared data schema (`src/verdict/models/`, `schemas/`, `examples/`)
  - Contract Agent: `runContractAgent(context)` (`src/verdict/agents/`)
  - Skeptic Agent: `runSkepticAgent(context, verdicts)` (`src/verdict/agents/`)
  - Tamper detection rules (`src/verdict/detection/`)
  - Confidence score formula (`src/verdict/scoring/`)
  - Gold test set of 15–20 cases (`gold_test_set/`)
  - Devpost description text (`docs/`)
- **Not implemented here (owned by teammates):**
  - Atlassian Forge, Jira/Confluence/Bitbucket APIs, database, Done gate, Confluence ledger, MCP tool (Ayesha)
  - `runAuditorAgent`, `verify(context)`, concrete model-call layer (Tayyab)
  - Frontend & Jira UI panels (Shiza)

See [docs/architecture.md](docs/architecture.md) for the full proposed architecture and documented design decisions.

## Setup (Windows PowerShell)

> Note: No Atlassian credentials or API keys are required to run tests or local validation.

1. **Create and activate a virtual environment** (use your installed Python 3.11+ executable):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
   *(If `python` points to a disabled Windows Store alias on your machine, use your direct Python path, e.g. `& "$env:LOCALAPPDATA\Python\bin\python.exe" -m venv .venv`.)*

2. **Install dependencies:**
   ```powershell
   pip install -r requirements.txt
   ```

3. **Optional environment configuration:**
   ```powershell
   Copy-Item .env.example .env
   ```
   By default, `VERDICT_MODEL_PROVIDER=mock` runs completely offline without any API keys.

## Running Tests

```powershell
pytest
```

Or run unit and integration suites separately:

```powershell
pytest tests/unit
pytest tests/integration
```

