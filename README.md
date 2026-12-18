# Verdict — Verifiable Proof of "Done" for Jira, Confluence, Bitbucket & Rovo

> **Codegeist 2026** · Category: **Apps for Software Teams**  
> **Bonus Targets:** Best Rovo Agents · Best App with Atlassian MCP · Best Marketplace · Best Teamwork Graph

[![Node 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC?logo=atlassian&logoColor=white)](https://developer.atlassian.com/platform/forge/)
[![Tests](https://img.shields.io/badge/Tests-72%20Passing-1F845A)](#testing--verification)

**[🚀 1-Click Production Install (Jira + Confluence)](https://developer.atlassian.com/console/install/fc6701bb-a8aa-4386-af06-1ebe1d549fd5?signature=AYABeIJRwG1E74iDExik5MtpHdEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB80jOFe4UKMPQxElU1tY1TAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLS3Z4YUylKlipk0yAIBEIA7R1xpy5diUqmtKveE%2FwTwVIbqO%2F84TvYs1PeweC9YAoKvPCAVAI%2FLNOXFlJIp7dughlPitKyGnnAq8SEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrAmLB099d4wBHmL%2FHWf%2BKAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM6t4g8n0PnvTCePqiAgEQgDseYFyXm48Kh%2BJZGJ8AXxEFkq2Q5ufyp%2BWHbvMviGsMfepNfLR3F8%2BORy%2B7I5XTCOSwfyVaZ8crp4C2wAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWnuHWo25s54ADjBSQxlJTMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwuSIm%2BByHqwSrF8o0CARCAO3%2B4wqbXahs39%2FkhdsIRTNRLaNflNJuLIo%2BR%2BITEf%2FveaFSj4bBNNYbXnzOoVlSPW1FdlIy2XlrJubkcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAKYv5q7tvxQR%2Bg06aZQ78uL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIEYLDHXuuCKIT%2Fa9moUb%2B930kCjw%2Bosu3lB9ymWX0H00CADON3F%2FFni%2FKUluUcP4D%2BflnZltU6SHfgniFEyonIKic%3D&product=confluence&product=jira)** · **[Judge Setup Guide](docs/JUDGE_SETUP.md)** · **[5-Minute Demo Script](docs/DEMO_SCRIPT.md)**

---

## The Problem

Software teams increasingly delegate tickets to AI coding agents and fast-moving contributors — yet **"Done" in Jira is still just a status label with zero proof behind it.** Tests can be weakened in the same PR to make CI green, acceptance criteria can quietly drift after work starts, or specifications can contradict themselves. Teams discover broken "Done" work days later in production.

## What Verdict Does

**Verdict** turns Jira's *Done* status from an honour system into verifiable engineering evidence. It gathers the Jira issue & changelog, its linked Confluence specification, Bitbucket PR diffs/commits/test results, and optional Teamwork Graph context — then runs an asynchronous multi-agent verification pipeline to score every requirement:

| Claim Verdict | Meaning |
| --- | --- |
| **Verified** | Implemented and backed by passing, intact PR/test evidence. |
| **Unverified** | Missing or insufficient PR, commit, or test proof. |
| **Contradicted** | PR code or tests directly conflict with the criterion, or assertions were weakened. |
| **Spec-Defect** | Acceptance criteria themselves are ambiguous or mutually contradictory. |

Beyond claim auditing, Verdict provides:
- **Deterministic Tamper Detection**: Catches deleted/skipped tests, weakened assertions, removed security guards, disabled TLS checks, loosened thresholds, and modified criteria files in the same PR (with a `0.45` serious tamper confidence ceiling).
- **Deterministic Timeline Drift Detection**: Flags acceptance criteria edited after work started and issues marked *Done* before the PR merged.
- **6-Factor Explainable Confidence Score**: Combines verdict support (`0.55`), evidence completeness (`0.20`), and evidence quality (`0.25`) minus explicit skeptic, tamper, drift, and spec-defect penalties.
- **Confluence Evidence Ledger**: Preview the structured `Evidence of Done — <issueKey>` report inside Jira, then publish/update it idempotently in Confluence via Confluence REST API v2.
- **Jira Done Gate (`jira:workflowValidator`)**: Configurable `Warn` or `Block` mode that prevents moving an issue to *Done* when claims fail or tampering is detected.
- **Rovo Agent (`Verdict Auditor`) & Rovo MCP (`verify_before_done`)**: Let humans audit issues natively in Rovo Chat and let external coding agents (Claude Code, Cursor, etc.) self-check via MCP *before* claiming done.

---

## Judge Quick-Start (Zero CLI, Works on Any Empty Site)

Judges can test Verdict end-to-end in under **2 minutes** with **no Bitbucket setup and no API keys**:

1. **Install Verdict (1 Click)**  
   Open the **[Production Install Link](https://developer.atlassian.com/console/install/fc6701bb-a8aa-4386-af06-1ebe1d549fd5?signature=AYABeIJRwG1E74iDExik5MtpHdEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB80jOFe4UKMPQxElU1tY1TAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLS3Z4YUylKlipk0yAIBEIA7R1xpy5diUqmtKveE%2FwTwVIbqO%2F84TvYs1PeweC9YAoKvPCAVAI%2FLNOXFlJIp7dughlPitKyGnnAq8SEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrAmLB099d4wBHmL%2FHWf%2BKAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM6t4g8n0PnvTCePqiAgEQgDseYFyXm48Kh%2BJZGJ8AXxEFkq2Q5ufyp%2BWHbvMviGsMfepNfLR3F8%2BORy%2B7I5XTCOSwfyVaZ8crp4C2wAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWnuHWo25s54ADjBSQxlJTMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwuSIm%2BByHqwSrF8o0CARCAO3%2B4wqbXahs39%2FkhdsIRTNRLaNflNJuLIo%2BR%2BITEf%2FveaFSj4bBNNYbXnzOoVlSPW1FdlIy2XlrJubkcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAKYv5q7tvxQR%2Bg06aZQ78uL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIEYLDHXuuCKIT%2Fa9moUb%2B930kCjw%2Bosu3lB9ymWX0H00CADON3F%2FFni%2FKUluUcP4D%2BflnZltU6SHfgniFEyonIKic%3D&product=confluence&product=jira)**, select your Atlassian Cloud site, keep both **Jira** and **Confluence** checked, and click **Install**.
2. **Generate 4 Demo Issues (1 Click)**  
   In Jira, open **Settings (⚙) → Apps → Verdict Settings**, scroll to **Sample data**, and click **Create sample issues** (leave project key blank to auto-detect your first Jira project). Verdict creates 4 live Jira issues seeded with realistic PR diffs, commits, test results, and timelines:
   - **DEMO-1 (Clean Pass)** — all criteria verified (`GATE: PASS`, 100% confidence)
   - **DEMO-2 (Tampered PR)** — weakened test assertion + raised lockout threshold (`GATE: BLOCK`, red Tampering banner)
   - **DEMO-3 (Spec Drift)** — acceptance criteria edited after work started & Done before PR merge (`GATE: WARN`, Timeline drift banner)
   - **DEMO-4 (Spec-Defect)** — mutually contradictory acceptance criteria (`GATE: BLOCK`, Spec-Defect notice)
3. **Run Verdict & Publish the Confluence Evidence Ledger**  
   Click **Open in Jira** on any demo card → click the **Verdict** icon (`▲`) beneath the issue title → click **Run Verdict**. Click **Preview ledger** to inspect the report, then click **Publish to Confluence** to create a live `Evidence of Done — <issueKey>` page in Confluence.
4. **Explore Done Gate, Rovo Agent & MCP (Optional)**  
   - Attach **Verdict Done Gate** (`jira:workflowValidator`) to any Jira *Done* transition and set **Gate mode = Block** in Verdict Settings.
   - Open **Rovo Chat → Verdict Auditor** to run or explain verdicts in plain language.
   - Inspect `rovo:mcp` (`verify_before_done`) in `manifest.yml` for external coding-agent pre-flight checks.

> Full step-by-step instructions (including self-hosting and offline UI preview) are in **[docs/JUDGE_SETUP.md](docs/JUDGE_SETUP.md)**.

---

## Architecture & Forge Modules

```mermaid
flowchart LR
  UI["Jira Issue Panel & Admin Settings (Custom UI)"] --> Resolver["Forge Resolver (src/resolvers)"]
  Rovo["Rovo Agent & Rovo MCP (verify_before_done)"] --> QueueAPI["runVerdict() → @forge/events Queue"]
  Resolver --> QueueAPI
  QueueAPI --> Consumer["Async Queue Consumer (src/core/queue.js)"]
  Consumer --> Context["getContext() — Jira, Confluence, Bitbucket, Teamwork Graph"]
  Context --> Pipeline["verify() — Contract → Auditor → Skeptic + Tamper + Drift + Confidence"]
  Pipeline --> Storage["Forge KVS (@forge/kvs) + Schema Validator"]
  Storage --> Ledger["Confluence v2 Evidence Ledger"]
  Storage --> Gate["Jira Done Gate (jira:workflowValidator)"]
  Storage --> UI
```

### Forge Modules Declared in `manifest.yml`

| Module | Key | Purpose |
| --- | --- | --- |
| `jira:issuePanel` | `verdict-issue-panel` | React + Vite Custom UI showing confidence, claim verdicts, evidence links, tamper/drift/spec-defect alerts, and Confluence ledger preview/export |
| `jira:adminPage` | `verdict-admin-page` | Site-wide Done Gate mode (`Warn`/`Block`), confidence threshold slider, audited projects, Confluence space, write-only Bitbucket token, and 1-click demo generator |
| `jira:workflowValidator` | `verdict-done-gate` | Blocks or warns on Jira transitions to *Done* based on stored verdict and admin policy |
| `rovo:agent` | `verdict-agent` | **Verdict Auditor** conversational agent in Rovo Chat with `run`, `status`, and `ledger` actions |
| `rovo:mcp` | `verdict-mcp-server` | Exposes `verify_before_done` MCP tool for external coding agents |
| `consumer` + `@forge/events` | `verdict-queue-consumer` | Runs the long-running verification pipeline asynchronously outside the 25s Forge resolver timeout |
| `@forge/kvs` | `storage:app` | Stores validated verdict JSONs, run history, settings, Bitbucket token, and seeded demo evidence |

---

## Team Ownership

| Folder / File | Owner | Responsibility |
| --- | --- | --- |
| `manifest.yml` | **Ayesha** | All Forge modules, scopes, queues, Rovo agent, MCP, and handlers (request changes, do not edit directly) |
| `src/index.js` | **Ayesha** | Single export barrel for all Forge handlers |
| `src/integrations/` | **Ayesha** | Only files allowed to call Atlassian APIs (`jira.js`, `confluence.js`, `bitbucket.js`, `teamworkGraph.js`, `getContext.js`) |
| `src/core/` | **Ayesha** | Async queue dispatch (`runVerdict.js`, `queue.js`), Forge KVS storage (`storage.js`), Confluence v2 ledger (`ledger.js`), 1-click demo seeder (`sampleProject.js`) |
| `src/gate/doneGate.js` | **Ayesha** | `jira:workflowValidator` handler for the Done transition gate |
| `src/mcp/verifyBeforeDone.js` | **Ayesha** | `rovo:mcp` `verify_before_done` tool handler |
| `src/rovo/agentActions.js` | **Ayesha** | `rovo:agent` action handlers |
| `src/resolvers/index.js` | **Ayesha** | Custom UI backend resolver (only door from UI to backend, with Jira admin guard) |
| `src/shared/` | **Hina** | Shared verdict schema & validator, constants, and sample fixtures |
| `src/agents/` | **Hina + Tayyab** | Pipeline orchestration (`verify.js` - Tayyab), `auditorAgent.js` & `auditorRules.js` (Tayyab), `model.js` & `fakeVerify.js` (Tayyab), `contractAgent.js` (Hina), `skepticAgent.js` (Hina), `driftAgent.js` (Hina), `tamper.js` (Hina), `confidence.js` (Hina) |
| `verdict-hina/` | **Hina** | Python reference specification, 20-case gold evaluation set, and quality reports |
| `static/panel/` | **Shiza** | React + Vite Custom UI (`IssuePanel`, `AdminSettings`, `StyleGuide`, components, dark mode, `MOCK` fixture mode) |
| `test/` | **Hina + Team** | Vitest unit & integration suite (72 tests across 11 files) |

---

## Testing & Verification

```bash
# Run all 72 unit, integration, auditor, ledger, and gold tests
npm test

# Build the Custom UI production bundle (static/panel/build/)
npm run build:ui

# Lint JS/JSX sources
npm run lint

# Validate Forge manifest & scopes
forge lint
```

---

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

---

## Additional Documentation

- [Judge Setup Guide](docs/JUDGE_SETUP.md) — 1-click install link + step-by-step evaluation guide for an empty Atlassian site.
- [Demo Script](docs/DEMO_SCRIPT.md) — 5-minute walkthrough script for Codegeist 2026.
