/**
 * Shared Verdict schema validation tests.
 * OWNER: Hina
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertValidVerdict, createRunningVerdict, validate } from '../src/shared/schema.js';

function loadFixture(name) {
  const raw = readFileSync(join(process.cwd(), 'src', 'shared', 'fixtures', name), 'utf8');
  return JSON.parse(raw);
}

describe('Verdict schema validator', () => {
  it('validates all sample verdict fixtures', () => {
    for (const file of [
      'verdict.pass.json',
      'verdict.contradicted.json',
      'verdict.specdefect.json',
    ]) {
      const result = validate(loadFixture(file));
      expect(result.valid, `${file}: ${result.errors.join(', ')}`).toBe(true);
    }
  });

  it('validates initial running verdict placeholder', () => {
    const running = createRunningVerdict('PROJ-12', 'run-001');
    expect(validate(running).valid).toBe(true);
  });

  it('rejects invalid verdicts and throws in assertValidVerdict', () => {
    const bad = {
      issueKey: '',
      runId: 'run-1',
      status: 'unknown',
      overallConfidence: 1.5,
      gate: 'invalid',
      claims: [{ id: 'c1', text: 'x', verdict: 'Nope', evidence: [], skepticNote: '' }],
      tamperFlags: [],
      driftFlags: [],
      specDefects: [],
    };

    const result = validate(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
    expect(() => assertValidVerdict(bad)).toThrow();
  });
});
