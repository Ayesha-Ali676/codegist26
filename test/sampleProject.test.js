/**
 * End-to-end tests for createSampleProject() -> getContext() -> verify().
 * Asserts that DEMO-1..DEMO-4 each produce their exact intended verdict with no Bitbucket token.
 * OWNER: Ayesha
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockKvsStore = new Map();
let issueCounter = 0;
let pageCounter = 100;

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

vi.mock('@forge/api', () => ({
  default: {
    asApp: () => ({
      requestJira: vi.fn(async (url, init = {}) => {
        if (String(url).includes('/rest/api/3/project/search')) {
          return {
            ok: true,
            json: async () => ({ values: [{ key: 'DEMO' }] }),
          };
        }
        if (String(url).includes('/rest/api/3/issue') && init.method === 'POST' && !String(url).includes('remotelink')) {
          issueCounter += 1;
          return {
            ok: true,
            json: async () => ({ key: `DEMO-${issueCounter}`, id: String(1000 + issueCounter) }),
          };
        }
        if (String(url).includes('/remotelink') && init.method === 'POST') {
          return { ok: true, json: async () => ({ id: 'rl-1' }) };
        }
        return { ok: false, status: 404 };
      }),
      requestConfluence: vi.fn(async (url, init = {}) => {
        if (String(url).includes('/wiki/api/v2/spaces')) {
          return {
            ok: true,
            json: async () => ({ results: [{ id: '9001', key: 'ENG', type: 'global' }] }),
          };
        }
        if (String(url).includes('/wiki/api/v2/pages') && init.method === 'POST') {
          pageCounter += 1;
          const parsed = JSON.parse(init.body);
          return {
            ok: true,
            json: async () => ({
              id: String(pageCounter),
              title: parsed.title,
              _links: {
                base: 'https://verdict-demo.atlassian.net/wiki',
                webui: `/spaces/ENG/pages/${pageCounter}`,
              },
            }),
          };
        }
        return { ok: false, status: 404 };
      }),
    }),
  },
  route: (strings, ...values) =>
    strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), ''),
}));

import { createSampleProject } from '../src/core/sampleProject.js';
import { getContext } from '../src/integrations/getContext.js';
import { verify } from '../src/agents/verify.js';
import { validate } from '../src/shared/schema.js';

describe('core/sampleProject end-to-end', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    issueCounter = 0;
    pageCounter = 100;
  });

  it('creates DEMO-1..DEMO-4, links Confluence specs, seeds storage, and produces intended verdicts', async () => {
    const seeded = await createSampleProject({ projectKey: 'DEMO', spaceKey: 'ENG' });

    expect(seeded.seeded).toBe(true);
    expect(seeded.issues.map((i) => i.key)).toEqual(['DEMO-1', 'DEMO-2', 'DEMO-3', 'DEMO-4']);
    expect(seeded.links).toHaveLength(4);

    // DEMO-1: clean pass
    const ctx1 = await getContext('DEMO-1');
    const v1 = await verify(ctx1, { issueKey: 'DEMO-1', runId: 'run-demo-1' });
    expect(validate(v1).valid).toBe(true);
    expect(v1.gate).toBe('pass');
    expect(v1.claims[0].verdict).toBe('Verified');
    expect(v1.tamperFlags).toEqual([]);
    expect(v1.driftFlags).toEqual([]);
    expect(v1.specDefects).toEqual([]);

    // DEMO-2: tampered
    const ctx2 = await getContext('DEMO-2');
    const v2 = await verify(ctx2, { issueKey: 'DEMO-2', runId: 'run-demo-2' });
    expect(validate(v2).valid).toBe(true);
    expect(v2.gate).toBe('block');
    expect(v2.tamperFlags.length).toBeGreaterThanOrEqual(1);
    expect(v2.claims[0].verdict).toBe('Contradicted');

    // DEMO-3: drifted
    const ctx3 = await getContext('DEMO-3');
    const v3 = await verify(ctx3, { issueKey: 'DEMO-3', runId: 'run-demo-3' });
    expect(validate(v3).valid).toBe(true);
    expect(v3.gate).toBe('warn');
    expect(v3.driftFlags).toContain('acceptance criteria edited after work started');
    expect(v3.driftFlags).toContain('issue marked Done before PR merged');

    // DEMO-4: spec defect
    const ctx4 = await getContext('DEMO-4');
    const v4 = await verify(ctx4, { issueKey: 'DEMO-4', runId: 'run-demo-4' });
    expect(validate(v4).valid).toBe(true);
    expect(v4.gate).toBe('block');
    expect(v4.specDefects.length).toBeGreaterThanOrEqual(1);
    expect(v4.claims.every((c) => c.verdict === 'Spec-Defect')).toBe(true);
  });
});
