/**
 * Deterministic timeline drift tests.
 * OWNER: Hina
 */

import { describe, expect, it } from 'vitest';
import { detectDrift } from '../src/agents/driftAgent.js';

describe('detectDrift', () => {
  it('returns no drift flags when criteria precede work and PR merges before Done', () => {
    const flags = detectDrift({
      issue: {
        workStartedAt: '2026-12-01T10:00:00Z',
        criteriaLastEditedAt: '2026-11-30T18:00:00Z',
        markedDoneAt: '2026-12-04T15:00:00Z',
      },
      pullRequest: {
        state: 'MERGED',
        mergedAt: '2026-12-04T12:00:00Z',
      },
    });

    expect(flags).toEqual([]);
  });

  it('flags acceptance criteria edited after work started', () => {
    const flags = detectDrift({
      issue: {
        workStartedAt: '2026-12-01T10:00:00Z',
        criteriaLastEditedAt: '2026-12-02T11:00:00Z',
      },
      pullRequest: {
        state: 'MERGED',
        mergedAt: '2026-12-03T12:00:00Z',
      },
    });

    expect(flags).toContain('acceptance criteria edited after work started');
  });

  it('flags issue marked Done before PR merged or while PR is still open', () => {
    const flags = detectDrift({
      issue: {
        workStartedAt: '2026-12-01T10:00:00Z',
        markedDoneAt: '2026-12-03T09:00:00Z',
      },
      pullRequest: {
        state: 'OPEN',
        mergedAt: '2026-12-03T15:00:00Z',
      },
    });

    expect(flags).toContain('issue marked Done before PR merged');
    expect(flags.some((f) => f.includes('PR state is OPEN'))).toBe(true);
  });
});
