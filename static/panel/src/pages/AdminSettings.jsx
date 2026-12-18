import React, { useCallback, useEffect, useId, useState } from 'react';
import { getSettings, openExternal, openJiraIssue, saveSettings, seedSampleProject } from '../api.js';
import Alert from '../components/Alert.jsx';
import Icon from '../components/Icon.jsx';
import { ErrorState } from '../components/States.jsx';

const TOKEN_KEY = 'bitbucket.token';
const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;

function messageOf(err, fallback) {
  return (err && typeof err.message === 'string' && err.message) || fallback;
}

/**
 * The backend currently returns the stored Bitbucket token with the settings. The UI keeps
 * only whether one exists, so the token never reaches React state, the DOM or devtools props.
 */
function splitToken(raw) {
  const { [TOKEN_KEY]: token, ...rest } = raw || {};
  return { settings: rest, hasToken: typeof token === 'string' && token.trim() !== '' };
}

function sameSettings(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Jira Admin Settings page: Done gate rules, confidence threshold, audited projects,
 * Confluence ledger space, Bitbucket token (write-only) and sample data.
 * OWNER: Shiza
 */
export default function AdminSettings() {
  const [saved, setSaved] = useState(null); // last loaded/saved settings, token stripped
  const [draft, setDraft] = useState(null);
  const [hasToken, setHasToken] = useState(false);
  const [tokenDraft, setTokenDraft] = useState('');
  const [removeToken, setRemoveToken] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { tone: 'success' | 'danger', title, message? }

  const load = useCallback(async () => {
    setLoadError('');
    setSaved(null);
    try {
      const { settings, hasToken: tokenSaved } = splitToken(await getSettings());
      setSaved(settings);
      setDraft(settings);
      setHasToken(tokenSaved);
    } catch (err) {
      setLoadError(messageOf(err, 'Unable to load Verdict settings.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) {
    return (
      <ErrorState
        title="Couldn't load Verdict settings"
        message={loadError}
        onRetry={load}
      />
    );
  }

  if (!saved || !draft) {
    return <SettingsSkeleton />;
  }

  const tokenChanged = tokenDraft.trim() !== '' || removeToken;
  const dirty = !sameSettings(saved, draft) || tokenChanged;
  const update = (patch) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setNotice(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!dirty || saving) {
      return;
    }
    setSaving(true);
    setNotice(null);
    // Send the token key only when the admin changed it; leaving it out keeps the stored one.
    const payload = { ...draft };
    if (tokenDraft.trim() !== '') {
      payload[TOKEN_KEY] = tokenDraft.trim();
    } else if (removeToken) {
      payload[TOKEN_KEY] = null;
    }
    try {
      const { settings, hasToken: tokenSaved } = splitToken(await saveSettings(payload));
      setSaved(settings);
      setDraft(settings);
      setHasToken(tokenSaved);
      setTokenDraft('');
      setRemoveToken(false);
      setNotice({ tone: 'success', title: 'Settings saved' });
    } catch (err) {
      const message = messageOf(err, 'The settings could not be saved.');
      const forbidden = /forbidden|permission/i.test(message);
      setNotice({
        tone: 'danger',
        title: forbidden ? 'Only Jira administrators can change these settings' : "Couldn't save settings",
        message: forbidden ? '' : message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(saved);
    setTokenDraft('');
    setRemoveToken(false);
    setNotice(null);
  };

  return (
    <form className="verdict-admin" onSubmit={handleSave} noValidate>
      <header className="verdict-admin__header">
        <span className="verdict-admin__header-icon">
          <Icon name="settings" size={20} />
        </span>
        <div>
          <h1 className="verdict-title">Verdict settings</h1>
          <p className="verdict-body-secondary verdict-admin__intro">
            Choose how strictly Verdict checks work before an issue moves to Done. These settings
            apply to the whole Jira site.
          </p>
        </div>
      </header>

      {notice && (
        <Alert
          tone={notice.tone}
          icon={notice.tone === 'success' ? 'checkCircle' : 'errorCircle'}
          title={notice.title}
          urgent={notice.tone === 'danger'}
        >
          {notice.message || null}
        </Alert>
      )}

      <GateSection draft={draft} update={update} />
      <ProjectsSection projects={draft.auditedProjects || []} update={update} />

      <Section
        icon="document"
        title="Evidence ledger"
        description="Verdict publishes each run's evidence to a Confluence page in this space."
      >
        <TextField
          label="Confluence space key"
          value={draft.ledgerSpaceKey || ''}
          onChange={(v) => update({ ledgerSpaceKey: v.toUpperCase().trim() })}
          placeholder="ENG"
          hint="The key from the space URL, for example ENG in /wiki/spaces/ENG."
          maxLength={20}
          mono
        />
      </Section>

      <TokenSection
        hasToken={hasToken}
        tokenDraft={tokenDraft}
        setTokenDraft={(v) => {
          setTokenDraft(v);
          if (v) {
            setRemoveToken(false);
          }
          setNotice(null);
        }}
        removeToken={removeToken}
        setRemoveToken={(v) => {
          setRemoveToken(v);
          setTokenDraft('');
          setNotice(null);
        }}
      />

      <SampleSection />

      <div className="verdict-admin__savebar" role="region" aria-label="Save settings">
        <span className="verdict-caption" aria-live="polite">
          {dirty ? 'You have unsaved changes.' : 'All changes saved.'}
        </span>
        <div className="verdict-inline">
          {/* aria-disabled (not disabled) so focus stays on Save after it succeeds */}
          <button
            type="button"
            className="verdict-btn"
            onClick={!dirty || saving ? undefined : handleDiscard}
            aria-disabled={!dirty || saving}
          >
            Discard
          </button>
          <button
            type="submit"
            className="verdict-btn verdict-btn-primary"
            aria-disabled={!dirty || saving}
          >
            {saving && <Icon name="spinner" size={14} />}
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>
    </form>
  );
}

/* ---------- Sections ---------- */

function Section({ icon, title, description, children }) {
  const headingId = useId();
  return (
    <section className="verdict-card verdict-admin__section" aria-labelledby={headingId}>
      <div className="verdict-admin__section-head">
        <span className="verdict-admin__section-icon">
          <Icon name={icon} size={16} />
        </span>
        <div>
          <h2 className="verdict-heading" id={headingId}>
            {title}
          </h2>
          {description && <p className="verdict-caption verdict-admin__desc">{description}</p>}
        </div>
      </div>
      <div className="verdict-admin__section-body">{children}</div>
    </section>
  );
}

const GATE_MODES = [
  {
    value: 'warn',
    title: 'Warn',
    body: 'Issues can always move to Done. Jira shows a warning that lists any Unverified or Contradicted criteria.',
  },
  {
    value: 'block',
    title: 'Block',
    body: 'Jira stops the move to Done while any criterion is Unverified or Contradicted.',
  },
];

const BLOCK_RULES = [
  { key: 'blockOnTamper', label: 'Tests, assertions or criteria were changed in the same PR' },
  { key: 'blockOnContradicted', label: 'Any criterion is Contradicted by the evidence' },
  { key: 'blockOnSpecDefect', label: 'The acceptance criteria have a Spec-Defect' },
];

function GateSection({ draft, update }) {
  const name = useId();
  const sliderId = useId();
  const hintId = useId();
  const percent = Math.round((Number(draft.confidenceThreshold) || 0) * 100);

  return (
    <Section
      icon="shield"
      title="Done gate"
      description="What happens when someone moves an issue to Done."
    >
      <fieldset className="verdict-admin__fieldset">
        <legend className="verdict-admin__legend">Gate mode</legend>
        <div className="verdict-admin__choices">
          {GATE_MODES.map((mode) => {
            const checked = (draft.gateMode || 'warn') === mode.value;
            return (
              <label
                key={mode.value}
                className={`verdict-admin__choice${checked ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name={name}
                  value={mode.value}
                  checked={checked}
                  onChange={() => update({ gateMode: mode.value })}
                />
                <span>
                  <span className="verdict-admin__choice-title">{mode.title}</span>
                  <span className="verdict-caption verdict-admin__choice-body">{mode.body}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="verdict-admin__field">
        <div className="verdict-row">
          <label className="verdict-admin__legend" htmlFor={sliderId}>
            Confidence threshold
          </label>
          <output className="verdict-admin__value" htmlFor={sliderId}>
            {percent}%
          </output>
        </div>
        <input
          id={sliderId}
          className="verdict-admin__range"
          type="range"
          min={0}
          max={100}
          step={5}
          value={percent}
          aria-describedby={hintId}
          aria-valuetext={`${percent} percent`}
          onChange={(e) => update({ confidenceThreshold: Number(e.target.value) / 100 })}
        />
        <p className="verdict-caption" id={hintId}>
          A verdict with lower confidence than this is marked Needs review instead of Ready for Done.
        </p>
      </div>

      <fieldset className="verdict-admin__fieldset">
        <legend className="verdict-admin__legend">Always mark Not ready for Done when</legend>
        <div className="verdict-stack-sm">
          {BLOCK_RULES.map((rule) => (
            <label key={rule.key} className="verdict-admin__check">
              <input
                type="checkbox"
                checked={Boolean(draft[rule.key])}
                onChange={(e) => update({ [rule.key]: e.target.checked })}
              />
              <span>{rule.label}</span>
            </label>
          ))}
        </div>
        <p className="verdict-caption verdict-admin__note">
          These rules set the gate decision shown in the issue panel.
        </p>
      </fieldset>
    </Section>
  );
}

function ProjectsSection({ projects, update }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const add = () => {
    const key = input.trim().toUpperCase();
    if (!key) {
      return;
    }
    if (!PROJECT_KEY_RE.test(key)) {
      setError('Use a Jira project key: 2–10 capital letters or digits, starting with a letter.');
      return;
    }
    if (projects.includes(key)) {
      setError(`${key} is already in the list.`);
      return;
    }
    update({ auditedProjects: [...projects, key] });
    setInput('');
    setError('');
  };

  const remove = (key) => update({ auditedProjects: projects.filter((p) => p !== key) });

  return (
    <Section
      icon="checkCircle"
      title="Audited projects"
      description="The Jira projects Verdict checks. Leave the list empty to check every project."
    >
      {projects.length > 0 ? (
        <ul className="verdict-admin__chips" aria-label="Audited projects">
          {projects.map((key) => (
            <li key={key} className="verdict-admin__chip">
              <span className="verdict-mono">{key}</span>
              <button
                type="button"
                className="verdict-admin__chip-remove"
                onClick={() => remove(key)}
                aria-label={`Remove ${key}`}
              >
                <Icon name="cross" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="verdict-body-secondary">All projects are checked.</p>
      )}

      <div className="verdict-admin__field">
        <label className="verdict-admin__legend" htmlFor={inputId}>
          Add a project key
        </label>
        <div className="verdict-admin__add">
          <input
            id={inputId}
            className="verdict-input verdict-mono"
            value={input}
            placeholder="PROJ"
            maxLength={10}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : hintId}
            onChange={(e) => {
              setInput(e.target.value.toUpperCase());
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault(); // add the key instead of submitting the form
                add();
              }
            }}
          />
          <button type="button" className="verdict-btn" onClick={add} disabled={!input.trim()}>
            Add
          </button>
        </div>
        {error ? (
          <p className="verdict-admin__error" id={errorId} role="alert">
            {error}
          </p>
        ) : (
          <p className="verdict-caption" id={hintId}>
            Press Enter to add. The key is the prefix of the issue keys, for example PROJ in PROJ-12.
          </p>
        )}
      </div>
    </Section>
  );
}

function TokenSection({ hasToken, tokenDraft, setTokenDraft, removeToken, setRemoveToken }) {
  const inputId = useId();
  const hintId = useId();

  let status;
  if (removeToken) {
    status = { tone: 'warn', text: 'The saved token will be removed when you save.' };
  } else if (tokenDraft.trim()) {
    status = {
      tone: 'warn',
      text: hasToken ? 'The new token replaces the saved one when you save.' : 'Not saved yet.',
    };
  } else if (hasToken) {
    status = { tone: 'ok', text: 'A token is saved.' };
  } else {
    status = { tone: 'none', text: 'No token saved. Verdict can only read public repositories.' };
  }

  return (
    <Section
      icon="pullRequest"
      title="Bitbucket access"
      description="Verdict reads pull requests, commits and test results with this token."
    >
      <p className={`verdict-admin__token-status verdict-admin__token-status--${status.tone}`}>
        <Icon name={status.tone === 'ok' ? 'checkCircle' : 'info'} size={14} />
        <span>{status.text}</span>
      </p>

      <div className="verdict-admin__field">
        <label className="verdict-admin__legend" htmlFor={inputId}>
          {hasToken ? 'Replace token' : 'Access token'}
        </label>
        <div className="verdict-admin__add">
          <input
            id={inputId}
            className="verdict-input"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            value={tokenDraft}
            placeholder={hasToken ? 'Paste a new token' : 'Paste a Bitbucket access token'}
            aria-describedby={hintId}
            onChange={(e) => setTokenDraft(e.target.value)}
          />
          {hasToken && (
            <button
              type="button"
              className="verdict-btn"
              onClick={() => setRemoveToken(!removeToken)}
              aria-pressed={removeToken}
            >
              {removeToken ? 'Keep token' : 'Remove token'}
            </button>
          )}
        </div>
        <p className="verdict-caption" id={hintId}>
          The saved token is never shown here. Use a token with read access to repositories and
          pull requests.
        </p>
      </div>
    </Section>
  );
}

const SCENARIO_LABELS = {
  pass: { label: 'Clean Pass', color: 'var(--verdict-verified-text)', bg: 'var(--verdict-verified-bg)' },
  tampered: { label: 'Tampered PR', color: 'var(--verdict-contradicted-text)', bg: 'var(--verdict-contradicted-bg)' },
  drifted: { label: 'Spec Drift', color: 'var(--verdict-unverified-text)', bg: 'var(--verdict-unverified-bg)' },
  'spec-defect': { label: 'Spec-Defect', color: 'var(--verdict-specdefect-text)', bg: 'var(--verdict-specdefect-bg)' },
};

function SampleSection() {
  const inputId = useId();
  const [projectKey, setProjectKey] = useState('');
  const [state, setState] = useState({ status: 'idle' }); // idle | seeding | done | error

  const handleSeed = async () => {
    setState({ status: 'seeding' });
    try {
      const res = await seedSampleProject(projectKey);
      const issues = Array.isArray(res?.issues) ? res.issues : [];
      setState({
        status: 'done',
        projectKey: res?.projectKey,
        spaceKey: res?.spaceKey,
        createdInJiraCount: res?.createdInJiraCount ?? issues.filter((i) => i.createdInJira).length,
        issues,
      });
    } catch (err) {
      setState({
        status: 'error',
        message: messageOf(err, 'The sample project could not be created.'),
      });
    }
  };

  return (
    <Section
      icon="play"
      title="Sample data"
      description="One-click demo setup: creates 4 Jira issues (Clean Pass, Tampered PR, Spec Drift, Spec-Defect) with linked Confluence specs and synthetic PR evidence."
    >
      <div className="verdict-admin__field">
        <label className="verdict-admin__legend" htmlFor={inputId}>
          Target Jira project key (optional)
        </label>
        <div className="verdict-inline verdict-admin__seed">
          <input
            id={inputId}
            className="verdict-input verdict-admin__input-short verdict-mono"
            value={projectKey}
            placeholder="Auto-detect"
            maxLength={12}
            onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
            disabled={state.status === 'seeding'}
          />
          <button
            type="button"
            className="verdict-btn verdict-btn-primary"
            onClick={handleSeed}
            disabled={state.status === 'seeding'}
          >
            {state.status === 'seeding' && <Icon name="spinner" size={14} />}
            {state.status === 'seeding' ? 'Creating 4 demo issues…' : 'Create sample issues'}
          </button>
        </div>
        <p className="verdict-caption">
          Leave blank to automatically use your first Jira project.
        </p>
      </div>

      {state.status === 'seeding' && (
        <Alert tone="info" icon="spinner" title="Setting up demo project…">
          Creating 4 Jira issues, publishing Confluence spec pages, and seeding synthetic PR evidence.
        </Alert>
      )}

      {state.status === 'done' && (
        <div className="verdict-stack-sm" role="status" aria-live="polite">
          <Alert
            tone={state.createdInJiraCount > 0 ? 'success' : 'warning'}
            icon={state.createdInJiraCount > 0 ? 'checkCircle' : 'warning'}
            title={
              state.createdInJiraCount > 0
                ? `Created ${state.createdInJiraCount} demo issues in project ${state.projectKey}`
                : 'Demo evidence seeded in storage (no writable Jira project found)'
            }
          >
            {state.createdInJiraCount > 0
              ? 'Open any issue below in Jira, expand the Verdict panel, and click Run Verdict to see all 4 scenarios.'
              : 'Enter an existing Jira project key above (for example, KAN or SCRUM) and click Create sample issues again to create live Jira tickets.'}
          </Alert>

          {state.issues.length > 0 && (
            <div className="verdict-stack-sm">
              {state.issues.map((item) => {
                const badge = SCENARIO_LABELS[item.scenario] || SCENARIO_LABELS.pass;
                return (
                  <div
                    key={item.key}
                    className="verdict-card"
                    style={{
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong className="verdict-mono">{item.key}</strong>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            color: badge.color,
                            background: badge.bg,
                          }}
                        >
                          {badge.label}
                        </span>
                        {!item.createdInJira && (
                          <span className="verdict-caption">(storage only)</span>
                        )}
                      </div>
                      <span className="verdict-caption">{item.summary}</span>
                    </div>
                    <div className="verdict-inline">
                      {item.createdInJira && (
                        <button
                          type="button"
                          className="verdict-btn verdict-btn-primary"
                          onClick={() => openJiraIssue(item.key)}
                        >
                          Open in Jira
                        </button>
                      )}
                      {item.specUrl && (
                        <button
                          type="button"
                          className="verdict-btn"
                          onClick={() => openExternal(item.specUrl)}
                        >
                          View Spec
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {state.status === 'error' && (
        <Alert tone="danger" icon="errorCircle" title="Couldn't create sample issues" urgent>
          {state.message}
        </Alert>
      )}
    </Section>
  );
}

/* ---------- Small pieces ---------- */

function TextField({ label, value, onChange, placeholder, hint, maxLength, mono }) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="verdict-admin__field">
      <label className="verdict-admin__legend" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={`verdict-input verdict-admin__input-short${mono ? ' verdict-mono' : ''}`}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && (
        <p className="verdict-caption" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="verdict-admin" role="status" aria-live="polite">
      <span className="verdict-visually-hidden">Loading Verdict settings…</span>
      <div className="verdict-skeleton" style={{ height: 28, width: '40%' }} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="verdict-card verdict-stack-sm">
          <div className="verdict-skeleton" style={{ height: 16, width: '30%' }} />
          <div className="verdict-skeleton" style={{ height: 12, width: '70%' }} />
          <div className="verdict-skeleton" style={{ height: 32, width: '100%' }} />
        </div>
      ))}
    </div>
  );
}
