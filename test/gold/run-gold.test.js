/**
 * Gold case runner tests for the Verdict pipeline.
 * OWNER: Hina
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verify } from '../../src/agents/verify.js';
import { validate } from '../../src/shared/schema.js';

const casesDir = join(process.cwd(), 'test', 'gold', 'cases');
const caseFiles = readdirSync(casesDir).filter((file) => file.endsWith('.json'));

describe('Gold verification cases', () => {
  it('discovers at least 3 gold case fixtures', () => {
    expect(caseFiles.length).toBeGreaterThanOrEqual(3);
  });

  for (const file of caseFiles) {
    const goldCase = JSON.parse(readFileSync(join(casesDir, file), 'utf8'));

    it(`evaluates ${file}: ${goldCase.name}`, async () => {
      const verdict = await verify(goldCase.context, {
        issueKey: goldCase.context.issue.key,
        runId: `gold-${file}`,
      });

      const validation = validate(verdict);
      expect(validation.valid).toBe(true);
      expect(verdict.status).toBe('done');
      expect(verdict.gate).toBe(goldCase.expected.gate);

      if (typeof goldCase.expected.tamperCount === 'number') {
        expect(verdict.tamperFlags).toHaveLength(goldCase.expected.tamperCount);
      }
      if (typeof goldCase.expected.minTamperCount === 'number') {
        expect(verdict.tamperFlags.length).toBeGreaterThanOrEqual(goldCase.expected.minTamperCount);
      }
      if (typeof goldCase.expected.driftCount === 'number') {
        expect(verdict.driftFlags).toHaveLength(goldCase.expected.driftCount);
      }
      if (typeof goldCase.expected.minDriftCount === 'number') {
        expect(verdict.driftFlags.length).toBeGreaterThanOrEqual(goldCase.expected.minDriftCount);
      }
    });
  }
});
