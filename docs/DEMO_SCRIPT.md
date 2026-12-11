# Verdict — 5-Minute Codegeist 2026 Demo Script

**Target Duration:** 5:00  
**Category:** Apps for Software Teams  
**Bonus Targets:** Best Rovo Agents · Best MCP · Best Marketplace · Teamwork Graph

---

## 0:00 – 0:45 | The Problem: "Done" Isn't Always Done
- **Visual:** Jira board with an issue (`PROJ-12`) dragged to **Done**.
- **Narration:** Every software team has seen it: a ticket is marked *Done*, a PR is merged, and days later production breaks because a requirement was skipped, a test assertion was weakened in the same PR, or the acceptance criteria changed mid-sprint.
- **Hook:** **Verdict** is an Atlassian Forge app that verifies whether *Done* actually means *done*.

## 0:45 – 1:45 | Inside Jira: Async Verification & Claim Ledger
- **Visual:** Open `PROJ-12` → **Verdict** Issue Panel. Click **Run Verdict**.
- **Narration:**
  - `runVerdict` immediately queues an async Forge Events job (`runId`, `status: "running"`) so Jira never hits the 25-second resolver timeout.
  - Verdict gathers the Jira issue, linked Confluence spec, Bitbucket PR diff/commits/tests, and optional Teamwork Graph context.
  - The panel updates with per-claim verdicts: **Verified**, **Unverified**, **Contradicted**, and **Spec-Defect**, alongside an overall confidence meter.

## 1:45 – 2:45 | Tamper Detection, Drift Detection & Spec-Defects
- **Visual:** Toggle to a contradicted / tampered case (`TamperBanner` + `SpecDefectNotice`).
- **Narration:**
  - Deterministic checks catch **tampering** (test assertions weakened or acceptance criteria edited inside the same PR) and **drift** (spec changed after work started, or Done set before PR merge).
  - Our **Skeptic** and **Contract** agents flag contradictions between requirements and code — and even catch **Spec-Defects** where two criteria contradict each other.

## 2:45 – 3:45 | Enforcement: Done Gate & Confluence Evidence Ledger
- **Visual:** Try transitioning `PROJ-12` to **Done** → blocked by **Verdict Done Gate** (`jira:workflowValidator`). Then show the generated **Confluence Evidence Ledger** page.
- **Narration:**
  - Admins can enable the **Verdict Done Gate** in Jira Settings to block transitions when claims are contradicted or tampered.
  - Every verification can publish an immutable audit trail directly to Confluence.

## 3:45 – 4:40 | Rovo Agent & MCP `verify_before_done`
- **Visual:**
  1. Open **Rovo Chat** → **Verdict Auditor** → ask *"Check PROJ-12 for tampering and spec drift."*
  2. Show an external coding agent calling the **`verify_before_done`** Rovo MCP tool before opening/merging a PR.
- **Narration:**
  - Developers and PMs can query Verdict natively inside Rovo Chat.
  - Coding agents can self-check via MCP *before* claiming a task is done, shifting verification left.

## 4:40 – 5:00 | Wrap-Up
- **Visual:** Verdict architecture slide (Forge Async Events + Forge Storage + Rovo + MCP + Jira/Confluence/Bitbucket).
- **Narration:** Verdict turns "Done" from an honour system into verifiable engineering evidence across Jira, Confluence, Bitbucket, and Rovo.
