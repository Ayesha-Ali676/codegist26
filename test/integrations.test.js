/**
 * Unit tests for src/integrations/ covering all-missing sources, demo.evidence fallback,
 * partial availability, and never-throw guarantees.
 * OWNER: Ayesha
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockKvsStore = new Map();

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: vi.fn(async (key) => mockKvsStore.get(key)),
    set: vi.fn(async (key, val) => {
      mockKvsStore.set(key, val);
    }),
  },
}));

vi.mock('@forge/api', () => ({
  default: {
    asApp: () => ({
      requestJira: vi.fn(async () => ({ ok: false, status: 404 })),
      requestConfluence: vi.fn(async () => ({ ok: false, status: 404 })),
    }),
  },
  route: (strings, ...values) =>
    strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), ''),
}));

import { getContext } from '../src/integrations/getContext.js';
import { getChangelog, getIssue } from '../src/integrations/jira.js';
import { findSpecPage } from '../src/integrations/confluence.js';
import { getCommits, getPullRequest, getTestResults } from '../src/integrations/bitbucket.js';
import { fetchTeamworkGraphContext } from '../src/integrations/teamworkGraph.js';
import { verify } from '../src/agents/verify.js';
import { validate } from '../src/shared/schema.js';

const sampleContext = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'shared', 'fixtures', 'context.sample.json'), 'utf8')
);

describe('integrations/getContext', () => {
  beforeEach(() => {
    mockKvsStore.clear();
  });

  it('handles the all-missing case without throwing and sets every key to null', async () => {
    const ctx = await getContext('PROJ-404');

    expect(ctx).toEqual({
      issue: null,
      changelog: null,
      specText: null,
      pr: null,
      commits: null,
      testResults: null,
      teamworkGraph: null,
    });

    // Pipeline should still run cleanly on an all-missing context
    const verdict = await verify(ctx, { issueKey: 'PROJ-404', runId: 'run-missing-1' });
    expect(validate(verdict).valid).toBe(true);
    expect(verdict.status).toBe('done');
  });

  it('falls back to demo.evidence.<issueKey> in Forge storage when no live data is available', async () => {
    mockKvsStore.set('demo.evidence.PROJ-12', sampleContext);

    const ctx = await getContext('PROJ-12');

    expect(Object.keys(ctx).sort()).toEqual(Object.keys(sampleContext).sort());
    expect(ctx.issue?.key).toBe('PROJ-12');
    expect(ctx.specText).toBe(sampleContext.specText);
    expect(ctx.pr?.id).toBe('42');
    expect(ctx.commits).toHaveLength(2);
    expect(ctx.testResults?.passed).toBe(18);
    expect(ctx.teamworkGraph).toBeNull();
  });

  it('returns null without throwing from every individual integration when unavailable', async () => {
    await expect(getIssue('PROJ-404')).resolves.toBeNull();
    await expect(getChangelog('PROJ-404')).resolves.toBeNull();
    await expect(findSpecPage('PROJ-404')).resolves.toBeNull();
    await expect(getPullRequest('verdict-demo/auth-service', '42')).resolves.toBeNull();
    await expect(getCommits('verdict-demo/auth-service', '42')).resolves.toBeNull();
    await expect(getTestResults('verdict-demo/auth-service', '42')).resolves.toBeNull();
    await expect(fetchTeamworkGraphContext('PROJ-404')).resolves.toBeNull();
  });
});
