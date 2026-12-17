import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/panel.css';
import {
  MOCK,
  enableJiraTheme,
  getAppContext,
  getMockScenario,
  setMockColorMode,
  setMockScenario,
} from './api.js';
import IssuePanel from './pages/IssuePanel.jsx';
import AdminSettings from './pages/AdminSettings.jsx';

// Mock-only reference page; lazy so it stays out of the main bundle.
const StyleGuide = lazy(() => import('./pages/StyleGuide.jsx'));

// MOCK only: ?view=issue|admin|styleguide&theme=light|dark&fixture=<scenario> preselect the dev bar.
function mockParam(name) {
  if (!MOCK || typeof window === 'undefined') {
    return null;
  }
  return new URLSearchParams(window.location.search).get(name);
}

function initialMockColorMode() {
  const fromUrl = mockParam('theme');
  if (fromUrl === 'light' || fromUrl === 'dark') {
    return fromUrl;
  }
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

const fixtureFromUrl = mockParam('fixture');
if (fixtureFromUrl) {
  setMockScenario(fixtureFromUrl);
}

/**
 * Root Custom UI application shell.
 * Routes between Jira Issue Panel and Jira Admin Settings.
 * OWNER: Shiza
 */
export function App() {
  const [page, setPage] = useState(mockParam('view') || 'issue');
  const [issueKey, setIssueKey] = useState('PROJ-12');
  const [scenario, setScenario] = useState(getMockScenario());
  const [colorMode, setColorMode] = useState(initialMockColorMode);

  useEffect(() => {
    enableJiraTheme();
    getAppContext()
      .then((ctx) => {
        if (ctx.moduleKey === 'verdict-admin-page') {
          setPage('admin');
        } else if (!MOCK) {
          setPage('issue');
        }
        if (ctx.issueKey) {
          setIssueKey(ctx.issueKey);
        }
      })
      .catch(() => {
        // Keep the initial page and issue key if the Forge context can't be read.
      });
  }, []);

  useEffect(() => {
    if (MOCK) {
      setMockColorMode(colorMode);
    }
  }, [colorMode]);

  // Set the scenario and issue key together once the context resolves, so IssuePanel
  // reloads once (not twice) and never loads the new fixture under the old issue key.
  const handleScenarioChange = (next) => {
    setMockScenario(next);
    getAppContext()
      .then((ctx) => {
        setIssueKey(ctx.issueKey || 'PROJ-12');
        setScenario(next);
      })
      .catch(() => setScenario(next));
  };

  let content;
  if (page === 'admin') {
    content = <AdminSettings />;
  } else if (MOCK && page === 'styleguide') {
    content = (
      <Suspense fallback={null}>
        <StyleGuide />
      </Suspense>
    );
  } else {
    content = <IssuePanel issueKey={issueKey} scenarioKey={scenario} />;
  }

  return (
    <div className="verdict-shell">
      {MOCK && (
        <div className="verdict-dev-bar">
          <span>
            <strong>MOCK MODE</strong> (reading <code>src/shared/fixtures</code> and <code>static/panel/src/mocks</code>)
          </span>
          <div className="verdict-dev-bar__controls">
            <label>
              View:{' '}
              <select
                className="verdict-select"
                value={page}
                onChange={(e) => setPage(e.target.value)}
              >
                <option value="issue">Issue Panel</option>
                <option value="admin">Admin Settings</option>
                <option value="styleguide">Style guide</option>
              </select>
            </label>
            {page === 'issue' && (
              <label>
                Fixture:{' '}
                <select
                  className="verdict-select"
                  value={scenario}
                  onChange={(e) => handleScenarioChange(e.target.value)}
                >
                  <optgroup label="Demo cases">
                    <option value="pass">Pass (PROJ-10)</option>
                    <option value="tampered">Tampered only (PROJ-14)</option>
                    <option value="drift">Drift only (PROJ-16)</option>
                    <option value="specdefect">Spec-Defect (PROJ-19)</option>
                  </optgroup>
                  <optgroup label="Combined">
                    <option value="contradicted">Contradicted + Tampered + Drift (PROJ-12)</option>
                    <option value="empty">No verdict yet</option>
                  </optgroup>
                  <optgroup label="Failure cases">
                    <option value="runerror">Run fails (error)</option>
                    <option value="stuck">Run hangs (timeout)</option>
                    <option value="loadfail">Load fails</option>
                    <option value="ledgerfail">Ledger publish fails</option>
                  </optgroup>
                </select>
              </label>
            )}
            <label>
              Theme:{' '}
              <select
                className="verdict-select"
                value={colorMode}
                onChange={(e) => setColorMode(e.target.value)}
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {content}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}

export default App;
