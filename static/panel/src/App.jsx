import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { MOCK, getAppContext, getMockScenario, setMockScenario } from './api.js';
import IssuePanel from './pages/IssuePanel.jsx';
import AdminSettings from './pages/AdminSettings.jsx';

/**
 * Root Custom UI application shell.
 * Routes between Jira Issue Panel and Jira Admin Settings.
 * OWNER: Shiza
 */
export function App() {
  const [page, setPage] = useState('issue');
  const [issueKey, setIssueKey] = useState('PROJ-12');
  const [scenario, setScenario] = useState(getMockScenario());

  useEffect(() => {
    getAppContext().then((ctx) => {
      if (ctx.moduleKey === 'verdict-admin-page') {
        setPage('admin');
      } else {
        setPage('issue');
      }
      if (ctx.issueKey) {
        setIssueKey(ctx.issueKey);
      }
    });
  }, []);

  const handleScenarioChange = (next) => {
    setMockScenario(next);
    setScenario(next);
  };

  return (
    <div className="verdict-shell">
      {MOCK && (
        <div className="verdict-dev-bar">
          <span>
            <strong>MOCK MODE</strong> (reading <code>src/shared/fixtures</code>)
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label>
              View:{' '}
              <select
                className="verdict-select"
                value={page}
                onChange={(e) => setPage(e.target.value)}
              >
                <option value="issue">Issue Panel</option>
                <option value="admin">Admin Settings</option>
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
                  <option value="contradicted">Contradicted + Tampered (PROJ-12)</option>
                  <option value="pass">Pass (PROJ-10)</option>
                  <option value="specdefect">Spec-Defect (PROJ-19)</option>
                  <option value="empty">Empty State</option>
                </select>
              </label>
            )}
          </div>
        </div>
      )}

      {page === 'admin' ? (
        <AdminSettings />
      ) : (
        <IssuePanel issueKey={issueKey} scenarioKey={scenario} />
      )}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}

export default App;
