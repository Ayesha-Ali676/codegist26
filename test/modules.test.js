/**
 * Unit tests for doneGate, verifyBeforeDone (MCP), rovo/agentActions, and resolvers admin guard.
 * OWNER: Ayesha
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockKvsStore = new Map();
const mockQueuePush = vi.fn(async ({ body }) => ({ jobId: `job-${body.runId}` }));
let mockIsAdmin = false;

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: vi.fn(async (key) => mockKvsStore.get(key)),
    set: vi.fn(async (key, val) => {
      mockKvsStore.set(key, val);
    }),
    delete: vi.fn(async (key) => {
      mockKvsStore.delete(key);
    }),
  },
}));

vi.mock('@forge/events', () => ({
  Queue: class MockQueue {
    push(payload) {
      return mockQueuePush(payload);
    }
  },
}));

vi.mock('@forge/api', () => ({
  default: {
    asApp: () => ({
      requestJira: vi.fn(async () => ({ ok: false, status: 404 })),
      requestConfluence: vi.fn(async () => ({ ok: false, status: 404 })),
    }),
    asUser: () => ({
      requestJira: vi.fn(async () => ({
        ok: true,
        json: async () => ({
          permissions: { ADMINISTER: { havePermission: mockIsAdmin } },
        }),
      })),
    }),
  },
  route: (strings, ...values) =>
    strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), ''),
}));

import { doneGate } from '../src/gate/doneGate.js';
import { verifyBeforeDone } from '../src/mcp/verifyBeforeDone.js';
import { rovoGetVerdict, rovoRunVerdict } from '../src/rovo/agentActions.js';
import { requireAdmin } from '../src/resolvers/index.js';
import { saveSettings, saveVerdict } from '../src/core/storage.js';

const contradictedFixture = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'shared', 'fixtures', 'verdict.contradicted.json'), 'utf8')
);
const passFixture = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'shared', 'fixtures', 'verdict.pass.json'), 'utf8')
);

describe('gate/doneGate', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    vi.clearAllMocks();
  });

  it('allows transition and notes Verdict has not run when no verdict exists', async () => {
    const res = await doneGate({ issue: { key: 'PROJ-99' } });
    expect(res.result).toBe(true);
    expect(res.warning).toContain('Verdict has not run');
  });

  it('blocks Done transition when gateMode is block and claims are Unverified/Contradicted', async () => {
    await saveSettings({ gateMode: 'block' });
    await saveVerdict({
      ...contradictedFixture,
      ledgerUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555',
    });

    const res = await doneGate({ issue: { key: 'PROJ-12' } });
    expect(res.result).toBe(false);
    expect(res.errorMessage).toContain('Login fails after 5 wrong attempts');
    expect(res.errorMessage).toContain('Contradicted');
    expect(res.errorMessage).toContain('https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555');
  });

  it('allows with warning when gateMode is warn and claims fail', async () => {
    await saveSettings({ gateMode: 'warn' });
    await saveVerdict({
      ...contradictedFixture,
      ledgerUrl: 'https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555',
    });

    const res = await doneGate({ issue: { key: 'PROJ-12' } });
    expect(res.result).toBe(true);
    expect(res.warning).toContain('Login fails after 5 wrong attempts');
    expect(res.warning).toContain('https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555');
  });

  it('allows cleanly when all claims pass', async () => {
    await saveSettings({ gateMode: 'block' });
    await saveVerdict(passFixture);

    const res = await doneGate({ issue: { key: 'PROJ-10' } });
    expect(res).toEqual({ result: true });
  });
});

describe('mcp/verifyBeforeDone', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    vi.clearAllMocks();
  });

  it('returns concise actionable summary immediately when a fresh done verdict exists', async () => {
    await saveVerdict(passFixture);

    const res = await verifyBeforeDone({ issueKey: 'PROJ-10' });
    expect(res.readyToClaimDone).toBe(true);
    expect(res.gate).toBe('pass');
    expect(res.summary).toContain('Ready for Done');
    expect(mockQueuePush).not.toHaveBeenCalled();
  });

  it('triggers a run, polls briefly, and returns running if still in progress', async () => {
    const res = await verifyBeforeDone(
      { issueKey: 'PROJ-55' },
      { maxPolls: 2, pollIntervalMs: 5 }
    );

    expect(mockQueuePush).toHaveBeenCalledTimes(1);
    expect(res.status).toBe('running');
    expect(res.readyToClaimDone).toBe(false);
    expect(res.runId).toMatch(/^run-/);
  });
});

describe('rovo/agentActions & resolvers admin guard', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    mockIsAdmin = false;
    vi.clearAllMocks();
  });

  it('rovoRunVerdict queues run and rovoGetVerdict explains stored verdict in plain language', async () => {
    const queued = await rovoRunVerdict({ issueKey: 'PROJ-12' });
    expect(queued.status).toBe('running');
    expect(queued.message).toContain('PROJ-12');

    await saveVerdict(contradictedFixture);
    const explained = await rovoGetVerdict({ issueKey: 'PROJ-12' });
    expect(explained.found).toBe(true);
    expect(explained.explanation).toContain('PROJ-12 has gate "block"');
    expect(explained.explanation).toContain('Tamper alerts:');
  });

  it('requireAdmin enforces Jira administrator permission', async () => {
    mockIsAdmin = false;
    await expect(requireAdmin()).rejects.toThrow(/Forbidden/);

    mockIsAdmin = true;
    await expect(requireAdmin()).resolves.toBeUndefined();
  });
});
