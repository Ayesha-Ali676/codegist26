# Verdict — Judge Setup Guide

This guide walks through installing and testing **Verdict** from scratch on a clean Atlassian Cloud site (Jira + Confluence + Rovo).

## Quick 1-Click Install (Recommended for Judges)

No CLI, no Bitbucket setup, and no external API keys are required.

1. **Install Verdict on Your Test Site (Jira + Confluence)**
   Open the official production installation link and select your Atlassian Cloud site (make sure both **Jira** and **Confluence** are checked):

   [Install Verdict on Atlassian Cloud (Jira + Confluence)](https://developer.atlassian.com/console/install/fc6701bb-a8aa-4386-af06-1ebe1d549fd5?signature=AYABeIJRwG1E74iDExik5MtpHdEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB80jOFe4UKMPQxElU1tY1TAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLS3Z4YUylKlipk0yAIBEIA7R1xpy5diUqmtKveE%2FwTwVIbqO%2F84TvYs1PeweC9YAoKvPCAVAI%2FLNOXFlJIp7dughlPitKyGnnAq8SEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrAmLB099d4wBHmL%2FHWf%2BKAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM6t4g8n0PnvTCePqiAgEQgDseYFyXm48Kh%2BJZGJ8AXxEFkq2Q5ufyp%2BWHbvMviGsMfepNfLR3F8%2BORy%2B7I5XTCOSwfyVaZ8crp4C2wAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWnuHWo25s54ADjBSQxlJTMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwuSIm%2BByHqwSrF8o0CARCAO3%2B4wqbXahs39%2FkhdsIRTNRLaNflNJuLIo%2BR%2BITEf%2FveaFSj4bBNNYbXnzOoVlSPW1FdlIy2XlrJubkcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAKYv5q7tvxQR%2Bg06aZQ78uL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIEYLDHXuuCKIT%2Fa9moUb%2B930kCjw%2Bosu3lB9ymWX0H00CADON3F%2FFni%2FKUluUcP4D%2BflnZltU6SHfgniFEyonIKic%3D&product=confluence&product=jira)

2. **Generate 4 Demo Issues in One Click**
   - In Jira, open **Settings (⚙) → Apps → Verdict Settings**.
   - Scroll to **Sample data** and click **Create sample issues** (leave the project key blank to auto-detect your first Jira project, or enter a specific project key).
   - Verdict creates 4 real Jira issues with synthetic PR diffs, commits, test results, and linked Confluence specs:
     - **DEMO-1 (Clean Pass)** — all criteria verified (`GATE: PASS`, 100% confidence)
     - **DEMO-2 (Tampered PR)** — weakened test assertion & raised lockout threshold (`GATE: BLOCK`, red Tampering banner)
     - **DEMO-3 (Spec Drift)** — acceptance criteria edited after work started & Done set before PR merge (`GATE: WARN`, Timeline drift banner)
     - **DEMO-4 (Spec-Defect)** — mutually contradictory acceptance criteria (`GATE: BLOCK`, Spec-Defect notice)

3. **Run Verdict & Publish the Confluence Evidence Ledger**
   - Click **Open in Jira** on any created demo card.
   - Click the **Verdict** app icon (`▲`) beneath the issue title to open the Verdict panel, then click **Run Verdict**.
   - Click **Preview ledger** to inspect the structured Confluence report, then click **Publish to Confluence** (or **Write evidence ledger**) to create the live `Evidence of Done — <issueKey>` page in Confluence.

4. **Test Done Gate, Rovo Agent & MCP (Optional)**
   - **Done Gate (`jira:workflowValidator`)**: In Jira Project Settings → Workflows, add the **Verdict Done Gate** validator to your **Done** transition, set **Gate mode = Block** in Verdict Settings, and attempt to transition the Tampered issue to Done.
   - **Rovo Agent (`rovo:agent`)**: Open **Rovo Chat** → select **Verdict Auditor** → ask *"Verify whether this issue is genuinely Done"*.
   - **MCP Tool (`rovo:mcp`)**: External coding agents can call `verify_before_done` with `{ "issueKey": "<KEY>" }` before claiming Done.

---

## Self-Hosting from Source (Optional)

### Prerequisites

- **Node.js 20+** (`node --version`) and **npm 10+**
- **Forge CLI** (`npm install -g @forge/cli`)
- An Atlassian Cloud site with **Jira**, **Confluence**, and **Rovo** enabled (or a provisioned Forge developer site)
- An Atlassian API token from https://id.atlassian.com/manage/api-tokens

## 1. Clone and Build

```bash
git clone <repo-url>
cd verdict
npm install
npm --prefix static/panel install
npm run build:ui
```

Verify the test suite passes:

```bash
npm test
```

## 2. Register, Deploy, and Install on Your Site

1. Authenticate with Forge:
   ```bash
   forge login
   ```
2. Register the app to bind your developer app ID in `manifest.yml`:
   ```bash
   forge register
   ```
3. Deploy the app to the Forge development environment:
   ```bash
   forge deploy
   ```
4. Install the app onto your Jira and Confluence site:
   ```bash
   forge install
   ```
   Select your target site and confirm all requested scopes (`read:jira-work`, `write:jira-work`, `read:confluence-content.all`, `write:confluence-content`, `storage:app`) and external fetch egress (`api.bitbucket.org`).

## 3. Configure an Empty Atlassian Site

1. **Create a Jira Project & Issue**
   - Create a Software project (for example, key `PROJ`).
   - Create a Story or Task (e.g., `PROJ-1`: *"Account lockout after 5 failed login attempts"*).
   - Add acceptance criteria in the issue description or link a Confluence page containing the specification.
2. **Create a Confluence Spec & Ledger Space**
   - Create a Confluence space (e.g., `ENG`) and publish a specification page with numbered acceptance criteria.
   - Link that Confluence page to `PROJ-1` via Jira's **Link Confluence page** action.
3. **Configure Verdict Settings**
   - Open **Jira Settings → Apps → Verdict Settings** (the `jira:adminPage` module).
   - Set the target Confluence Space Key (`ENG`), enable or disable **Block Done transition on failed verdict**, and optionally click **Seed Sample Project Data** to verify connectivity.
4. **Enable the Done Workflow Validator (Optional)**
   - In your Jira project workflow, edit the transition into **Done**.
   - Add the **Verdict Done Gate** validator (`verdict-done-gate`).
   - Publish the workflow.

## 4. Verify End-to-End Flows

1. **Issue Panel Flow**: Open `PROJ-1` and expand the **Verdict** issue panel. Click **Run Verdict**. The panel polls asynchronously until the verification result appears with per-claim badges, confidence meter, and tamper/drift alerts.
2. **Evidence Ledger**: Click **Write Evidence Ledger** (or trigger via Rovo) to create a structured Confluence audit page.
3. **Rovo Agent**: Open **Rovo Chat** and select **Verdict Auditor**. Ask: *"Verify whether PROJ-1 is genuinely Done."*
4. **MCP Pre-Flight Check**: Connect an MCP-compatible coding client to the site's Rovo MCP server and invoke `verify_before_done` with `issueKey: "PROJ-1"`.

## 5. Offline UI Preview (No Atlassian Site Required)

Judges who want to inspect the UI immediately without deploying can run the Custom UI in fixture mode:

```bash
cd static/panel
npm install
npm run dev
```

`MOCK` defaults to `true` in `static/panel/src/api.js` when `VITE_VERDICT_MOCK=true` or outside Forge Bridge, letting you switch between `pass`, `contradicted`, and `specdefect` sample verdicts directly in the UI.
