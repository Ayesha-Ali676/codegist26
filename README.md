# Verdict

**Verdict** is an Atlassian Forge app built for **Codegeist 2026** (*Apps for Software Teams*, targeting Best Rovo Agents, Best MCP, Best Marketplace, and Teamwork Graph).

Verdict checks whether a Jira issue marked **Done** is genuinely done. It gathers context from the Jira issue, its linked Confluence specification, and its Bitbucket Pull Request (diff, commits, and test results), runs a multi-stage verification pipeline, and returns a structured verdict per acceptance criterion:

- **Verified** — implemented and backed by passing, intact evidence.
- **Unverified** — missing or insufficient PR/test evidence.
- **Contradicted** — PR behavior or tests directly conflict with the criterion.
- **Spec-Defect** — the acceptance criteria themselves are ambiguous or contradictory.

Verdict also performs deterministic checks for **tampering** (tests or acceptance criteria modified or weakened in the same PR) and **drift** (criteria edited after work started, or Done set before the PR merged), publishes a **Confluence evidence ledger** page, can **block the Jira Done transition** via a workflow validator, and exposes a **Rovo MCP tool** (`verify_before_done`) so external coding agents can self-check before claiming done.

## Architecture & Ownership

| Folder / File | Owner | Responsibility |
| --- | --- | --- |
| `manifest.yml` | **Ayesha** | All Forge modules, scopes, queues, Rovo agent, MCP, and handlers (request changes, do not edit directly) |
| `src/index.js` | **Ayesha** | Single export barrel for all Forge handlers |
| `src/integrations/` | **Ayesha** | Only files allowed to call Atlassian APIs (`jira.js`, `confluence.js`, `bitbucket.js`, `teamworkGraph.js`, `getContext.js`) |
| `src/core/` | **Ayesha** | Async queue dispatch (`runVerdict.js`, `queue.js`), Forge KVS storage (`storage.js`), Confluence ledger (`ledger.js`), demo seeder (`sampleProject.js`) |
| `src/gate/doneGate.js` | **Ayesha** | `jira:workflowValidator` handler for the Done transition gate |
| `src/mcp/verifyBeforeDone.js` | **Ayesha** | `rovo:mcp` `verify_before_done` tool handler |
| `src/rovo/agentActions.js` | **Ayesha** | `rovo:agent` action handlers |
| `src/resolvers/index.js` | **Ayesha** | Custom UI backend resolver (only door from UI to backend) |
| `src/shared/` | **Hina** | Shared verdict schema & validator, constants, and sample fixtures |
| `src/agents/` | **Hina + Tayyab** | Pipeline orchestration (`verify.js` - Tayyab), `auditorAgent.js` (Tayyab), `model.js` (Tayyab), `contractAgent.js` (Hina), `skepticAgent.js` (Hina), `driftAgent.js` (Hina), `tamper.js` (Hina), `confidence.js` (Hina) |
| `static/panel/` | **Shiza** | React + Vite Custom UI (`IssuePanel`, `AdminSettings`, components, `MOCK` fixture mode) |
| `test/` | **Hina** | Vitest unit tests (`schema`, `tamper`, `drift`) and gold evaluation cases |

## Setup

Prerequisite: Node.js 20 or later (`node --version`).

1. Install the Forge CLI:
   npm install -g @forge/cli
   forge --version
2. Create an API token at https://id.atlassian.com/manage/api-tokens
   (name it codegeist26) and copy it.
3. Log in:
   forge login          # Atlassian email + paste the API token
4. Provision the free development site (Jira, Confluence, JSM,
   Rovo Enterprise, Studio + seeded demo data, 90 days):
   forge site provision
   Note: only one active provisioned site per account. Each teammate
   provisions their own.
5. Verify on the printed site URL: Jira loads and you can create an issue,
   Confluence loads at /wiki, and Rovo Chat is available.
6. Install dependencies and run:
   npm install
   forge register       # Ayesha only — writes the official app ID
   forge deploy
   forge install --demo-site
   forge tunnel         # live local development

## Team setup (who needs what)
- Ayesha: all of the above.
- Shiza: no Forge needed. cd static/panel && npm install && npm run dev
  with MOCK=true.
- Hina: no Forge needed. npm install && npx vitest.
- Tayyab: Forge only when testing real Rovo calls.

## Warning
`forge register` writes its own app ID into manifest.yml. Only Ayesha's app
ID is committed. If anyone else registers, revert that manifest change
before pushing.

## Additional Documentation

- [Judge Setup Guide](docs/JUDGE_SETUP.md) — step-by-step installation on an empty Atlassian site.
- [Demo Script](docs/DEMO_SCRIPT.md) — 5-minute walkthrough script for Codegeist 2026.
