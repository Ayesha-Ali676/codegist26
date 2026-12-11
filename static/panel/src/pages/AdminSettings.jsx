import React, { useEffect, useState } from 'react';
import { getSettings, saveSettings, seedSampleProject } from '../api.js';

/**
 * Jira Admin Settings page for configuring Done Gate rules, Confluence space, and sample data.
 * OWNER: Shiza
 */
export default function AdminSettings() {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    getSettings().then(setSettings).catch((err) => setStatusMessage(err.message));
  }, []);

  if (!settings) {
    return <div className="verdict-card">Loading Verdict settings...</div>;
  }

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage('');
    try {
      const updated = await saveSettings(settings);
      setSettings(updated);
      setStatusMessage('Settings saved.');
    } catch (err) {
      setStatusMessage(err?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setStatusMessage('Seeding sample project...');
    try {
      const res = await seedSampleProject('PROJ');
      setStatusMessage(`Seeded ${res.issueKey} and sample ledger.`);
    } catch (err) {
      setStatusMessage(err?.message || 'Failed to seed sample project.');
    }
  };

  return (
    <div className="verdict-card">
      <h2 style={{ marginTop: 0, fontSize: '18px' }}>Verdict Settings</h2>
      <form
        onSubmit={handleSave}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontWeight: 600 }}>Confluence Evidence Ledger Space Key</span>
          <input
            className="verdict-input"
            value={settings.ledgerSpaceKey}
            onChange={(e) => setSettings({ ...settings, ledgerSpaceKey: e.target.value })}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="checkbox"
            checked={Boolean(settings.blockOnTamper)}
            onChange={(e) => setSettings({ ...settings, blockOnTamper: e.target.checked })}
          />
          <span>Block Jira Done transition when PR test/criteria tampering is detected</span>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="checkbox"
            checked={Boolean(settings.blockOnContradicted)}
            onChange={(e) => setSettings({ ...settings, blockOnContradicted: e.target.checked })}
          />
          <span>Block Jira Done transition when any claim is Contradicted</span>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="checkbox"
            checked={Boolean(settings.blockOnSpecDefect)}
            onChange={(e) => setSettings({ ...settings, blockOnSpecDefect: e.target.checked })}
          />
          <span>Block Jira Done transition when Spec-Defects exist</span>
        </label>

        <div className="verdict-row">
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button type="submit" className="verdict-btn verdict-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
            <button type="button" className="verdict-btn" onClick={handleSeed}>
              Seed Sample Project
            </button>
          </div>
          {statusMessage && (
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{statusMessage}</span>
          )}
        </div>
      </form>
    </div>
  );
}
