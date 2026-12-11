/**
 * Unit tests for src/core/ (storage, runVerdict, queue consumer).
 * OWNER: Ayesha
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockKvsStore = new Map();
const mockQueuePush = vi.fn(async ({ body }) => ({ jobId: `job-${body.runId}` }));
const mockGetContext = vi.fn();
const mockVerify = vi.fn();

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

vi.mock('../src/integrations/getContext.js', () => ({
  getContext: (...args) => mockGetContext(...args),
}));

vi.mock('../src/agents/verify.js', () => ({
  verify: (...args) => mockVerify(...args),
}));

import { getSettings, getVerdict, saveSettings, saveVerdict } from '../src/core/storage.js';
import { runVerdict } from '../src/core/runVerdict.js';
import { queueConsumer } from '../src/core/queue.js';

describe('core/storage', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    vi.clearAllMocks();
  });

  it('validates every verdict with assertValidVerdict before saving', async () => {
    await expect(saveVerdict({ issueKey: '', status: 'bogus' })).rejects.toThrow(
      /Invalid Verdict payload/
    );
    expect(mockKvsStore.size).toBe(0);
  });

  it('saves and retrieves a valid verdict by issueKey', async () => {
    const verdict = {
      issueKey: 'PROJ-12',
      runId: 'run-123',
      status: 'done',
      overallConfidence: 0.9,
      gate: 'pass',
      claims: [],
      tamperFlags: [],
      driftFlags: [],
      specDefects: [],
    };

    await saveVerdict(verdict);
    const loaded = await getVerdict('PROJ-12');
    expect(loaded).toEqual(verdict);
  });

  it('returns default settings and persists updated settings + bitbucket.token', async () => {
    const defaults = await getSettings();
    expect(defaults.confidenceThreshold).toBe(0.7);
    expect(defaults.gateMode).toBe('warn');
    expect(defaults.auditedProjects).toEqual([]);
    expect(defaults['bitbucket.token']).toBeNull();

    const saved = await saveSettings({
      confidenceThreshold: 0.85,
      gateMode: 'block',
      auditedProjects: ['PROJ', 'ENG'],
      'bitbucket.token': 'bb-secret-token',
    });

    expect(saved.confidenceThreshold).toBe(0.85);
    expect(saved.gateMode).toBe('block');
    expect(saved.auditedProjects).toEqual(['PROJ', 'ENG']);
    expect(saved['bitbucket.token']).toBe('bb-secret-token');
    expect(mockKvsStore.get('bitbucket.token')).toBe('bb-secret-token');

    const reloaded = await getSettings();
    expect(reloaded['bitbucket.token']).toBe('bb-secret-token');
  });
});

describe('core/runVerdict & core/queue', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    vi.clearAllMocks();
  });

  it('runVerdict saves a running verdict immediately, enqueues job, and never runs verify inline', async () => {
    const res = await runVerdict({ issueKey: 'PROJ-12' });

    expect(res.issueKey).toBe('PROJ-12');
    expect(res.status).toBe('running');
    expect(res.runId).toMatch(/^run-/);

    const stored = await getVerdict('PROJ-12');
    expect(stored?.status).toBe('running');
    expect(stored?.runId).toBe(res.runId);

    expect(mockQueuePush).toHaveBeenCalledTimes(1);
    expect(mockQueuePush).toHaveBeenCalledWith({
      body: {
        issueKey: 'PROJ-12',
        runId: res.runId,
        prUrl: null,
      },
    });
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('queueConsumer runs getContext -> verify -> saveVerdict', async () => {
    const fakeContext = {
      issue: { key: 'PROJ-12' },
      changelog: null,
      specText: null,
      pr: null,
      commits: null,
      testResults: null,
      teamworkGraph: null,
    };
    const fakeVerdict = {
      issueKey: 'PROJ-12',
      runId: 'run-abc',
      status: 'done',
      overallConfidence: 0.88,
      gate: 'pass',
      claims: [],
      tamperFlags: [],
      driftFlags: [],
      specDefects: [],
    };

    mockGetContext.mockResolvedValue(fakeContext);
    mockVerify.mockResolvedValue(fakeVerdict);

    const result = await queueConsumer({ body: { issueKey: 'PROJ-12', runId: 'run-abc' } });

    expect(result.ok).toBe(true);
    expect(mockGetContext).toHaveBeenCalledWith('PROJ-12', { prUrl: undefined });
    expect(mockVerify).toHaveBeenCalledTimes(1);

    const saved = await getVerdict('PROJ-12');
    expect(saved).toEqual(fakeVerdict);
  });

  it('queueConsumer saves an error verdict with readable message if pipeline throws', async () => {
    mockGetContext.mockRejectedValue(new Error('Upstream timeout'));

    const result = await queueConsumer({ body: { issueKey: 'PROJ-12', runId: 'run-err' } });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('error');

    const saved = await getVerdict('PROJ-12');
    expect(saved?.status).toBe('error');
    expect(saved?.runId).toBe('run-err');
    expect(saved?.error).toBe('Upstream timeout');
    expect(saved?.specDefects?.[0]).toContain('Upstream timeout');
  });
});
