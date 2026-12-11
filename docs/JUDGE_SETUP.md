# Verdict — Judge Setup Guide

This guide walks through installing and testing **Verdict** from scratch on a clean Atlassian Cloud site (Jira + Confluence + Rovo).

## Prerequisites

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
