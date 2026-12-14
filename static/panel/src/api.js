/**
 * UI API client — ONLY communicates with Forge resolvers (or shared fixtures in MOCK mode).
 * Never calls Atlassian APIs or agents directly.
 * OWNER: Shiza
 */

import passFixture from '../../../src/shared/fixtures/verdict.pass.json';
import contradictedFixture from '../../../src/shared/fixtures/verdict.contradicted.json';
import specDefectFixture from '../../../src/shared/fixtures/verdict.specdefect.json';
import { DEFAULT_SETTINGS } from '../../../src/shared/constants.js';

const MOCK_FIXTURES = {
  contradicted: contradictedFixture,
  pass: passFixture,
  specdefect: specDefectFixture,
};

function isForgeEnvironment() {
  if (typeof window === 'undefined') {
    return false;
  }
  return Boolean(window.__bridge || window.parent !== window);
}

// Dev server only: ?mock=1 forces MOCK even inside an iframe (to preview Jira-sized frames).
// import.meta.env.DEV is false in production builds, so this can never switch on in Jira.
const devForceMock =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('mock') === '1';

export const MOCK =
  devForceMock ||
  import.meta.env.VITE_VERDICT_MOCK === 'true' ||
  (import.meta.env.VITE_VERDICT_MOCK !== 'false' && !isForgeEnvironment());

// @forge/bridge throws on import when window.__bridge is missing (i.e. outside Jira),
// so it is loaded lazily and only on the non-mock path.
let bridgePromise = null;
function loadBridge() {
  if (!bridgePromise) {
    bridgePromise = import('@forge/bridge');
  }
  return bridgePromise;
}

async function invoke(functionKey, payload) {
  const bridge = await loadBridge();
  return bridge.invoke(functionKey, payload);
}

let activeMockScenario = 'contradicted';
let mockRunningRunId = null;
let mockReadyAt = 0;
let mockSettings = { ...DEFAULT_SETTINGS };

/**
 * Sets the active fixture scenario when running with MOCK=true.
 * @param {'contradicted' | 'pass' | 'specdefect' | 'empty'} scenario
 */
export function setMockScenario(scenario) {
  activeMockScenario = scenario;
  mockRunningRunId = null;
}

export function getMockScenario() {
  return activeMockScenario;
}

/**
 * Reads Forge view context (issueKey, moduleKey) or returns mock context.
 */
export async function getAppContext() {
  if (MOCK) {
    return {
      moduleKey: 'verdict-issue-panel',
      issueKey: MOCK_FIXTURES[activeMockScenario]?.issueKey || 'PROJ-12',
    };
  }

  try {
    const { view } = await loadBridge();
    const ctx = await view.getContext();
    return {
      moduleKey: ctx?.moduleKey || 'verdict-issue-panel',
      issueKey: ctx?.extension?.issue?.key || 'PROJ-12',
    };
  } catch {
    return {
      moduleKey: 'verdict-issue-panel',
      issueKey: 'PROJ-12',
    };
  }
}

/**
 * Turns on Jira theming so the app follows the user's light/dark Jira theme.
 * Jira then sets <html data-color-mode="light|dark">, which tokens.css keys off.
 * No-op in MOCK mode (use setMockColorMode instead).
 */
export async function enableJiraTheme() {
  if (MOCK) {
    return false;
  }
  try {
    const { view } = await loadBridge();
    await view.theme.enable();
    return true;
  } catch {
    return false;
  }
}

/**
 * MOCK only: forces light or dark mode the same way Jira does.
 * @param {'light' | 'dark'} mode
 */
export function setMockColorMode(mode) {
  document.documentElement.setAttribute('data-color-mode', mode);
}

/**
 * Returns the URL if it is an absolute http(s) link, otherwise null.
 * Evidence URLs come from PRs, Jira and Confluence, so anything else (javascript:, data:) is dropped.
 * @param {unknown} url
 */
export function safeHttpUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    return null;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Opens a link in a new tab. Inside Jira, Custom UI iframes cannot open tabs themselves,
 * so this goes through router.open() (Jira shows its own "leaving Atlassian" prompt for
 * external sites).
 */
export async function openExternal(url) {
  const safe = safeHttpUrl(url);
  if (!safe) {
    return;
  }
  if (MOCK) {
    window.open(safe, '_blank', 'noopener,noreferrer');
    return;
  }
  const { router } = await loadBridge();
  await router.open(safe);
}

/**
 * Triggers an async verification run; always returns { issueKey, runId, status: "running" }.
 */
export async function runVerdict(issueKey, prUrl) {
  if (MOCK) {
    // TODO(Shiza): Keep mock polling delay realistic for UI animation testing.
    mockRunningRunId = `run-mock-${Date.now().toString().slice(-4)}`;
    mockReadyAt = Date.now() + 700;
    return {
      issueKey: issueKey || 'PROJ-12',
      runId: mockRunningRunId,
      status: 'running',
    };
  }

  return invoke('runVerdict', { issueKey, prUrl });
}

/**
 * Polls the latest verdict for an issue or specific runId.
 */
export async function getVerdict(issueKey, runId) {
  if (MOCK) {
    if (activeMockScenario === 'empty') {
      return null;
    }

    if (runId && runId === mockRunningRunId && Date.now() < mockReadyAt) {
      return {
        issueKey: issueKey || 'PROJ-12',
        runId,
        status: 'running',
        overallConfidence: 0,
        gate: 'warn',
        claims: [],
        tamperFlags: [],
        driftFlags: [],
        specDefects: [],
      };
    }

    const base = MOCK_FIXTURES[activeMockScenario] || contradictedFixture;
    return {
      ...base,
      issueKey: issueKey || base.issueKey,
      runId: runId || base.runId,
    };
  }

  return invoke('getVerdict', { issueKey, runId });
}

/**
 * Writes the Confluence Evidence Ledger page for the current issue.
 */
export async function writeLedger(issueKey) {
  if (MOCK) {
    return {
      pageId: 'mock-ledger-9901',
      title: `Verdict Ledger — ${issueKey || 'PROJ-12'}`,
      url: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/mock-ledger-9901',
    };
  }

  return invoke('writeLedger', { issueKey });
}

export async function getSettings() {
  if (MOCK) {
    return { ...mockSettings };
  }
  return invoke('getSettings');
}

export async function saveSettings(nextSettings) {
  if (MOCK) {
    mockSettings = { ...mockSettings, ...nextSettings };
    return { ...mockSettings };
  }
  return invoke('saveSettings', nextSettings);
}

export async function seedSampleProject(projectKey = 'DEMO') {
  if (MOCK) {
    return {
      issueKey: `${projectKey}-1`,
      ledgerUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/mock-ledger-9901',
      seeded: true,
    };
  }
  return invoke('createSampleProject', { projectKey });
}
