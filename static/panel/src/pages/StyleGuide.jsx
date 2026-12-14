import React from 'react';
import VerdictBadge from '../components/VerdictBadge.jsx';
import Icon from '../components/Icon.jsx';

const VERDICTS = ['Verified', 'Unverified', 'Contradicted', 'Spec-Defect'];
const GATES = [
  { gate: 'pass', icon: 'checkCircle' },
  { gate: 'warn', icon: 'errorCircle' },
  { gate: 'block', icon: 'cross' },
];
const ICONS = [
  'check',
  'question',
  'cross',
  'triangle',
  'shield',
  'clock',
  'info',
  'checkCircle',
  'errorCircle',
  'refresh',
  'external',
  'chevronDown',
  'chevronRight',
  'document',
  'play',
  'settings',
  'pullRequest',
  'commit',
  'test',
  'spinner',
];

function Section({ title, children }) {
  return (
    <section className="verdict-card verdict-stack">
      <h2 className="verdict-heading">{title}</h2>
      {children}
    </section>
  );
}

/**
 * MOCK-only design-system reference page. Not reachable inside Jira.
 * Use it to check tokens, badges, alerts and icons in light and dark mode.
 * OWNER: Shiza
 */
export default function StyleGuide() {
  return (
    <div className="verdict-stack">
      <div>
        <h1 className="verdict-title">Verdict design system</h1>
        <div className="verdict-caption">
          Atlassian-native tokens · switch Theme in the bar above to check dark mode
        </div>
      </div>

      <Section title="Verdict badges — bold (default)">
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          {VERDICTS.map((v) => (
            <VerdictBadge key={v} verdict={v} />
          ))}
        </div>
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          {VERDICTS.map((v) => (
            <VerdictBadge key={v} verdict={v} size="lg" />
          ))}
        </div>
      </Section>

      <Section title="Verdict badges — subtle">
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          {VERDICTS.map((v) => (
            <VerdictBadge key={v} verdict={v} subtle />
          ))}
        </div>
      </Section>

      <Section title="Gate decision">
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          {GATES.map(({ gate, icon }) => (
            <span key={gate} className={`verdict-gate verdict-gate--${gate}`}>
              <Icon name={icon} size={14} strokeWidth={2} />
              {gate}
            </span>
          ))}
        </div>
      </Section>

      <Section title="Alerts">
        <div className="verdict-alert verdict-alert--danger" role="alert">
          <span className="verdict-alert__icon">
            <Icon name="shield" />
          </span>
          <div>
            <p className="verdict-alert__title">Tampering detected</p>
            <div className="verdict-alert__body">Tests were weakened in the same PR.</div>
          </div>
        </div>
        <div className="verdict-alert verdict-alert--drift">
          <span className="verdict-alert__icon">
            <Icon name="clock" />
          </span>
          <div>
            <p className="verdict-alert__title">Timeline drift</p>
            <div className="verdict-alert__body">
              Acceptance criteria edited after work started.
            </div>
          </div>
        </div>
        <div className="verdict-alert verdict-alert--specdefect">
          <span className="verdict-alert__icon">
            <Icon name="triangle" />
          </span>
          <div>
            <p className="verdict-alert__title">Specification defect</p>
            <div className="verdict-alert__body">Criterion 2 contradicts criterion 4.</div>
          </div>
        </div>
        <div className="verdict-alert verdict-alert--success">
          <span className="verdict-alert__icon">
            <Icon name="checkCircle" />
          </span>
          <div>
            <p className="verdict-alert__title">Evidence ledger published</p>
          </div>
        </div>
        <div className="verdict-alert verdict-alert--info">
          <span className="verdict-alert__icon">
            <Icon name="info" />
          </span>
          <div>
            <p className="verdict-alert__title">Verification running</p>
          </div>
        </div>
      </Section>

      <Section title="Buttons, inputs & chips">
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="verdict-btn verdict-btn-primary">
            <Icon name="play" size={14} /> Run Verdict
          </button>
          <button type="button" className="verdict-btn">
            <Icon name="document" size={14} /> Write ledger
          </button>
          <button type="button" className="verdict-btn verdict-btn-subtle">
            <Icon name="refresh" size={14} /> Re-run
          </button>
          <button type="button" className="verdict-btn verdict-btn-primary" disabled>
            Disabled
          </button>
        </div>
        <div className="verdict-inline" style={{ flexWrap: 'wrap' }}>
          <input className="verdict-input" placeholder="Text input" aria-label="Sample input" />
          <span className="verdict-chip">
            <Icon name="pullRequest" size={12} /> pr
          </span>
          <span className="verdict-chip">
            <Icon name="test" size={12} /> test
          </span>
          <span className="verdict-chip">
            <Icon name="commit" size={12} /> commit
          </span>
        </div>
      </Section>

      <Section title="Meter & loading">
        <div className="verdict-meter">
          <div
            className="verdict-meter__fill"
            style={{ width: '34%', background: 'var(--gate-block)' }}
          />
        </div>
        <div className="verdict-meter">
          <div
            className="verdict-meter__fill"
            style={{ width: '62%', background: 'var(--gate-warn)' }}
          />
        </div>
        <div className="verdict-meter">
          <div
            className="verdict-meter__fill"
            style={{ width: '91%', background: 'var(--gate-pass)' }}
          />
        </div>
        <div className="verdict-skeleton" style={{ height: '14px', width: '60%' }} />
        <div className="verdict-skeleton" style={{ height: '14px', width: '40%' }} />
      </Section>

      <Section title="Icons">
        <div className="verdict-inline" style={{ flexWrap: 'wrap', gap: 'var(--space-4)' }}>
          {ICONS.map((name) => (
            <span
              key={name}
              className="verdict-stack-sm"
              style={{ alignItems: 'center', width: '72px' }}
            >
              <Icon name={name} size={20} />
              <span className="verdict-caption" style={{ fontSize: '10px' }}>
                {name}
              </span>
            </span>
          ))}
        </div>
      </Section>
    </div>
  );
}
