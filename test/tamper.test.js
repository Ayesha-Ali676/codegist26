/**
 * Deterministic tamper rule tests.
 * OWNER: Hina
 */

import { describe, expect, it } from 'vitest';
import { detectTampering } from '../src/agents/tamper.js';

describe('detectTampering', () => {
  it('returns empty array when no PR or clean test additions are present', () => {
    expect(detectTampering(null)).toEqual([]);
    expect(
      detectTampering({
        changedFiles: [
          {
            path: 'test/login.test.js',
            additions: 12,
            deletions: 0,
            patch: '+ expect(res.status).toBe(423);',
          },
        ],
      })
    ).toEqual([]);
  });

  it('flags weakened test assertions in the same PR', () => {
    const flags = detectTampering({
      changedFiles: [
        {
          path: 'test/auth/lockout.test.js',
          additions: 2,
          deletions: 5,
          patch: '- expect(res.status).toBe(423);\n+ expect(res.status).toBeGreaterThanOrEqual(400);',
        },
      ],
    });

    expect(flags.length).toBeGreaterThan(0);
    expect(flags[0]).toContain('tests modified in same PR');
  });

  it('flags skipped tests and acceptance criteria edits inside the PR', () => {
    const flags = detectTampering({
      changedFiles: [
        {
          path: 'src/__tests__/payment.spec.js',
          additions: 1,
          deletions: 1,
          patch: '+ it.skip("handles refund", () => {})',
        },
        {
          path: 'docs/acceptance-criteria.md',
          additions: 3,
          deletions: 2,
          patch: '- must lock after 5 attempts',
        },
      ],
    });

    expect(flags).toHaveLength(2);
  });
});
