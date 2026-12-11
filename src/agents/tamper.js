/**
 * Tamper Detector: deterministic diff rules for tests or acceptance criteria altered in the PR.
 * OWNER: Hina
 */

const TEST_FILE_PATTERN = /(^|\/)(test|tests|__tests__|spec)\/|(\.test\.|\.spec\.)/i;
const CRITERIA_FILE_PATTERN = /(acceptance|criteria|requirements|spec\.md)/i;
const WEAKENED_ASSERTION_PATTERN = /^\s*[-].*(expect|assert|should)/im;
const SKIP_ADDED_PATTERN = /^\s*[+].*(\.skip\(|xit\(|xdescribe\(|@Ignore)/im;

/**
 * Scans PR changed files and patches for tampering signals.
 * @param {object} pullRequest
 * @returns {string[]}
 */
export function detectTampering(pullRequest) {
  const files = pullRequest?.changedFiles;
  if (!Array.isArray(files) || files.length === 0) {
    return [];
  }

  const flags = [];

  for (const file of files) {
    const path = file?.path || '';
    const patch = file?.patch || '';

    if (TEST_FILE_PATTERN.test(path)) {
      if (WEAKENED_ASSERTION_PATTERN.test(patch)) {
        flags.push(`tests modified in same PR: ${path} removed or altered assertions`);
      } else if (SKIP_ADDED_PATTERN.test(patch)) {
        flags.push(`tests modified in same PR: ${path} skipped test cases`);
      } else if ((file.deletions || 0) > (file.additions || 0)) {
        flags.push(`tests modified in same PR: ${path} net test deletions`);
      }
    }

    if (CRITERIA_FILE_PATTERN.test(path)) {
      flags.push(`acceptance criteria file modified in same PR: ${path}`);
    }
  }

  // TODO(Hina): Expand deterministic rules for snapshot updates, lowered thresholds, and CI config edits.
  return flags;
}
