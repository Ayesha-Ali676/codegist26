/**
 * Unit tests for src/core/ledger.js and idempotent Confluence upsert.
 * OWNER: Ayesha
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockKvsStore = new Map();
const mockRequestConfluence = vi.fn();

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
      requestConfluence: (...args) => mockRequestConfluence(...args),
    }),
  },
  route: (strings, ...values) =>
    strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), ''),
}));

import { formatLedgerHtml, writeLedger } from '../src/core/ledger.js';
import { getVerdict } from '../src/core/storage.js';

const contradictedFixture = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'shared', 'fixtures', 'verdict.contradicted.json'), 'utf8')
);

describe('core/ledger', () => {
  beforeEach(() => {
    mockKvsStore.clear();
    mockRequestConfluence.mockReset();
  });

  it('formats summary, claims table, flags sections, runId, and timestamp', () => {
    const html = formatLedgerHtml(contradictedFixture, '2026-12-11T12:00:00.000Z');

    expect(html).toContain('Evidence of Done — PROJ-12');
    expect(html).toContain('Overall Verdict:</strong> Contradicted');
    expect(html).toContain('Confidence:</strong> 34%');
    expect(html).toContain('Gate Decision:</strong> BLOCK');
    expect(html).toContain('Login fails after 5 wrong attempts');
    expect(html).toContain('https://bitbucket.org/verdict-demo/auth-service/pull-requests/42');
    expect(html).toContain('Test assertion was weakened in the same PR');
    expect(html).toContain('Tamper Flags');
    expect(html).toContain('Drift Flags');
    expect(html).toContain('Spec Defects');
    expect(html).toContain('run-001');
    expect(html).toContain('2026-12-11T12:00:00.000Z');
  });

  it('creates a new Confluence page when none exists, returns URL, and stores ledgerUrl on verdict', async () => {
    mockRequestConfluence
      // 1. resolveSpace -> spaceId 9001
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: '9001', key: 'ENG', type: 'global' }] }),
      })
      // 2. findPageByTitle -> not found
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [] }),
      })
      // 3. POST /wiki/api/v2/pages
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: '555123',
          title: 'Evidence of Done — PROJ-12',
          _links: {
            base: 'https://verdict-demo.atlassian.net/wiki',
            webui: '/spaces/ENG/pages/555123',
          },
        }),
      });

    const verdict = structuredClone(contradictedFixture);
    const url = await writeLedger(verdict);

    expect(url).toBe('https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555123');
    expect(verdict.ledgerUrl).toBe(url);

    const saved = await getVerdict('PROJ-12');
    expect(saved?.ledgerUrl).toBe(url);

    const postCall = mockRequestConfluence.mock.calls[2];
    expect(postCall[0]).toContain('/wiki/api/v2/pages');
    expect(postCall[1].method).toBe('POST');
    expect(JSON.parse(postCall[1].body).title).toBe('Evidence of Done — PROJ-12');
    expect(JSON.parse(postCall[1].body).spaceId).toBe('9001');
  });

  it('updates existing Confluence page in place (idempotent) rather than duplicating', async () => {
    mockRequestConfluence
      // 1. resolveSpace -> spaceId 9001
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: '9001', key: 'ENG', type: 'global' }] }),
      })
      // 2. findPageByTitle -> existing page at version 3
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [{ id: '555123', version: { number: 3 } }],
        }),
      })
      // 3. PUT /wiki/api/v2/pages/555123
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: '555123',
          title: 'Evidence of Done — PROJ-12',
          _links: {
            base: 'https://verdict-demo.atlassian.net/wiki',
            webui: '/spaces/ENG/pages/555123',
          },
        }),
      });

    const verdict = structuredClone(contradictedFixture);
    const url = await writeLedger(verdict);

    expect(url).toBe('https://verdict-demo.atlassian.net/wiki/spaces/ENG/pages/555123');

    const putCall = mockRequestConfluence.mock.calls[2];
    expect(putCall[0]).toContain('/wiki/api/v2/pages/555123');
    expect(putCall[1].method).toBe('PUT');
    expect(JSON.parse(putCall[1].body).version.number).toBe(4);
  });

  it('never throws and returns null on Confluence error or invalid verdict input', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(writeLedger(null)).resolves.toBeNull();

    mockRequestConfluence.mockRejectedValueOnce(new Error('Network down'));
    mockRequestConfluence.mockResolvedValueOnce({ ok: false, status: 500 });

    await expect(writeLedger(structuredClone(contradictedFixture))).resolves.toBeNull();
    expect(errSpy).toHaveBeenCalled();

    errSpy.mockRestore();
  });
});
