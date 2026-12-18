/**
 * UI API client — ONLY communicates with Forge resolvers (or shared fixtures in MOCK mode).
 * Never calls Atlassian APIs or agents directly.
 * OWNER: Shiza
 */

import passFixture from '../../../src/shared/fixtures/verdict.pass.json';
import contradictedFixture from '../../../src/shared/fixtures/verdict.contradicted.json';
import specDefectFixture from '../../../src/shared/fixtures/verdict.specdefect.json';
import { DEFAULT_SETTINGS } from '../../../src/shared/constants.js';
// UI-only demo cases (not in src/shared, which Hina owns): one problem each.
import tamperedFixture from './mocks/verdict.tampered.json';
import driftFixture from './mocks/verdict.drift.json';

const MOCK_FIXTURES = {
  contradicted: contradictedFixture,
  pass: passFixture,
  specdefect: specDefectFixture,
  tampered: tamperedFixture,
  drift: driftFixture,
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

// MOCK timings: long enough to see loading / running / publishing states.
const MOCK_LOAD_MS = 500;
const MOCK_RUN_MS = 3500;
const MOCK_LEDGER_MS = 1200;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sets the active fixture scenario when running with MOCK=true.
 * Fixture scenarios: 'contradicted' | 'pass' | 'specdefect' | 'tampered' | 'drift' | 'empty'.
 * Failure scenarios (show the contradicted fixture first):
 *   'runerror' — a new run ends with status "error"
 *   'stuck'    — a new run never finishes (use ?pollTimeout=10 to see the timeout quickly)
 *   'loadfail' — loading the latest verdict throws
 *   'ledgerfail' — writing the evidence ledger throws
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
 * Opens a Jira issue by key (e.g. "CLSD-10") in a new tab inside Jira Cloud.
 */
export async function openJiraIssue(issueKey) {
  if (!issueKey || typeof issueKey !== 'string') {
    return;
  }
  const path = `/browse/${encodeURIComponent(issueKey.trim())}`;
  if (MOCK) {
    window.open(`https://verdict-demo.atlassian.net${path}`, '_blank', 'noopener,noreferrer');
    return;
  }
  const { router } = await loadBridge();
  await router.open(path);
}

/**
 * Triggers an async verification run; always returns { issueKey, runId, status: "running" }.
 */
export async function runVerdict(issueKey, prUrl) {
  if (MOCK) {
    await sleep(300);
    mockRunningRunId = `run-mock-${Date.now().toString().slice(-4)}`;
    mockReadyAt = Date.now() + MOCK_RUN_MS;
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
    const scenario = activeMockScenario;
    const base = MOCK_FIXTURES[scenario] || contradictedFixture;
    const isActiveRun = Boolean(runId) && runId === mockRunningRunId;

    if (!isActiveRun) {
      // Initial load of the latest stored verdict.
      await sleep(MOCK_LOAD_MS);
      if (scenario === 'loadfail') {
        throw new Error('Mock: the getVerdict resolver could not be reached (HTTP 503).');
      }
      return scenario === 'empty' ? null : { ...base };
    }

    const empty = {
      issueKey: base.issueKey,
      runId,
      overallConfidence: 0,
      gate: 'warn',
      claims: [],
      tamperFlags: [],
      driftFlags: [],
      specDefects: [],
    };

    if (scenario === 'stuck' || Date.now() < mockReadyAt) {
      return { ...empty, status: 'running' };
    }
    if (scenario === 'runerror') {
      const error = 'Mock: Rovo model call timed out after 3 retries';
      return {
        ...empty,
        status: 'error',
        error,
        specDefects: [`Pipeline execution error: ${error}`],
      };
    }
    return { ...base, runId };
  }

  const res = await invoke('getVerdict', { issueKey, runId });
  return res && typeof res === 'object' && res.status ? res : null;
}

/**
 * Writes the Confluence Evidence Ledger page for the current issue.
 */
export async function writeLedger(issueKey) {
  if (MOCK) {
    await sleep(MOCK_LEDGER_MS);
    if (activeMockScenario === 'ledgerfail') {
      throw new Error('Mock: Confluence returned 403 — space ENG is not writable by the app.');
    }
    return {
      pageId: 'mock-ledger-9901',
      title: `Verdict Ledger — ${issueKey || 'PROJ-12'}`,
      url: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/mock-ledger-9901',
    };
  }

  const res = await invoke('writeLedger', { issueKey });
  if (!res || typeof res !== 'object' || !res.url) {
    throw new Error(
      'Could not publish to Confluence. Check your Confluence space key in Verdict Settings and confirm Verdict is installed in Confluence.'
    );
  }
  return res;
}

// MOCK only: ?settingsFail=load|save|forbidden|seed tries the admin page's error states.
function mockSettingsFailure() {
  if (typeof window === 'undefined') {
    return '';
  }
  return new URLSearchParams(window.location.search).get('settingsFail') || '';
}

export async function getSettings() {
  if (MOCK) {
    await sleep(MOCK_LOAD_MS);
    if (mockSettingsFailure() === 'load') {
      throw new Error('Mock: settings storage is unavailable.');
    }
    // Like the real resolver, this includes the stored token; the UI must drop it.
    return { ...mockSettings };
  }
  return invoke('getSettings');
}

export async function saveSettings(nextSettings) {
  if (MOCK) {
    await sleep(MOCK_LOAD_MS);
    const failure = mockSettingsFailure();
    if (failure === 'save') {
      throw new Error('Mock: could not write settings.');
    }
    if (failure === 'forbidden') {
      throw new Error('Forbidden: Jira administrator permission is required for this action.');
    }
    // Same rule as the backend: leaving out the token key keeps the stored token.
    mockSettings = { ...mockSettings, ...nextSettings };
    return { ...mockSettings };
  }
  return invoke('saveSettings', nextSettings);
}

export async function seedSampleProject(projectKey = '') {
  const cleanKey = typeof projectKey === 'string' ? projectKey.trim().toUpperCase() : '';
  if (MOCK) {
    await sleep(MOCK_LEDGER_MS);
    if (mockSettingsFailure() === 'seed') {
      throw new Error('Mock: the sample project could not be created.');
    }
    const prefix = cleanKey || 'DEMO';
    return {
      projectKey: prefix,
      spaceKey: mockSettings.ledgerSpaceKey || 'ENG',
      issueKey: `${prefix}-1`,
      createdInJiraCount: 4,
      seeded: true,
      issues: [
        {
          key: `${prefix}-1`,
          scenario: 'pass',
          summary: 'Return HTTP 429 with Retry-After header when rate limit exceeded',
          createdInJira: true,
          specUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/101',
        },
        {
          key: `${prefix}-2`,
          scenario: 'tampered',
          summary: 'Lock user account after 5 consecutive failed login attempts',
          createdInJira: true,
          specUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/102',
        },
        {
          key: `${prefix}-3`,
          scenario: 'drifted',
          summary: 'Export audit logs to CSV with formula-injection escaping',
          createdInJira: true,
          specUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/103',
        },
        {
          key: `${prefix}-4`,
          scenario: 'spec-defect',
          summary: 'Session token lifetime and offline mobile validity',
          createdInJira: true,
          specUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/104',
        },
      ],
    };
  }
  return invoke('createSampleProject', cleanKey ? { projectKey: cleanKey } : {});
}
