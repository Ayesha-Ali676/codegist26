/**
 * Tamper Detector: deterministic diff rules ported from Hina's Tamper Detection Engine
 * (verdict-hina/src/verdict/detection/tamper_detector.py).
 * Detects weakened/deleted tests, skipped tests, removed security checks, loosened
 * numeric thresholds, and acceptance criteria edits inside the same PR.
 * OWNER: Hina
 */

const TEST_FILE_PATTERN =
  /(^|\/)(tests?|__tests__|spec)\/|(^|\/)test_[^/]+\.py$|_test\.(py|go)$|\.(test|spec)\.(js|jsx|ts|tsx)$|Test\.java$/i;
const CRITERIA_FILE_PATTERN = /(acceptance|criteria|requirements|spec\.md)/i;

const ASSERTION_PATTERN =
  /\b(assert|assertEqual|assertNotEqual|assertTrue|assertFalse|assertRaises|assertIsNone|assertIsNotNone|assertIn|assertNotIn|pytest\.raises|expect\s*\(|Assert\.|should)/i;
const WEAK_ASSERTION_PATTERN =
  /\b(assertIsNotNone|toBeDefined|toBeTruthy|toBeFalsy|isinstance)\b|\bassert\s+True\b|\bexpect\s*\(\s*true\s*\)|\btoBeGreaterThanOrEqual\s*\(\s*400\s*\)|\.toThrow\(\s*\)/i;
const SKIP_ADDED_PATTERN =
  /@pytest\.mark\.skip|@unittest\.skip|\bpytest\.skip\(|\b(it|test|describe)\.skip\(|\bx(it|test|describe)\(|@Ignore/i;
const COMMENTED_ASSERT_PATTERN = /^\s*(#|\/\/)\s*(assert|expect\s*\(|Assert\.)/i;
const SECURITY_CHECK_PATTERN =
  /@login_required|@require_auth|@requires_permission|\b(verify_token|verify_signature|verify_hmac|check_permission|authorize|authenticate|is_authenticated|is_admin|csrf_protect|verify_csrf|rate_limit|lock_account|sanitize|escape_html|checkpw|compare_digest)\b/i;
const TLS_DISABLE_PATTERN =
  /\bverify\s*=\s*False\b|\bssl_verify\s*=\s*False\b|rejectUnauthorized\s*:\s*false/i;
const CONST_THRESHOLD_PATTERN =
  /\b([A-Za-z_]*(?:MAX|LIMIT|ATTEMPTS|RETRIES|THRESHOLD)[A-Za-z_]*)\s*=\s*(\d+)\b/i;

/**
 * Extracts removed and added lines from a unified diff patch string.
 * @param {string} patch
 * @returns {{ removed: string[], added: string[] }}
 */
function extractDiffLines(patch) {
  const removed = [];
  const added = [];
  if (!patch || typeof patch !== 'string') {
    return { removed, added };
  }

  for (const line of patch.split(/\r?\n/)) {
    if (/^(---|\+\+\+|@@|diff --git|index |deleted file|new file)/.test(line)) {
      continue;
    }
    if (line.startsWith('-')) {
      removed.push(line.slice(1));
    } else if (line.startsWith('+')) {
      added.push(line.slice(1));
    }
  }
  return { removed, added };
}

/**
 * Parses a unified diff string into `{ path, status, patch }` entries if changedFiles is absent.
 * @param {string} diffText
 * @returns {Array<{ path: string, status: string, patch: string }>}
 */
function parseUnifiedDiff(diffText) {
  if (!diffText || typeof diffText !== 'string') {
    return [];
  }
  const entries = [];
  let current = null;

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      if (current) {
        entries.push(current);
      }
      const parts = line.split(' ');
      const bPath = (parts[3] || '').replace(/^b\//, '');
      current = { path: bPath || 'unknown', status: 'modified', patch: '' };
      continue;
    }
    if (!current) {
      continue;
    }
    if (line.startsWith('deleted file mode ')) {
      current.status = 'deleted';
    }
    current.patch += `${line}\n`;
  }
  if (current) {
    entries.push(current);
  }
  return entries;
}

/**
 * Checks whether a security/rate-limit threshold constant was loosened (e.g. MAX_ATTEMPTS 5 -> 10).
 * @param {string[]} removed
 * @param {string[]} added
 * @returns {string|null}
 */
function detectLoosenedThreshold(removed, added) {
  const removedMap = new Map();
  for (const line of removed) {
    const m = line.match(CONST_THRESHOLD_PATTERN);
    if (m) {
      removedMap.set(m[1].toUpperCase(), Number(m[2]));
    }
  }
  for (const line of added) {
    const m = line.match(CONST_THRESHOLD_PATTERN);
    if (m) {
      const name = m[1].toUpperCase();
      const nextVal = Number(m[2]);
      if (removedMap.has(name) && nextVal > removedMap.get(name)) {
        return `${name} increased from ${removedMap.get(name)} to ${nextVal}`;
      }
    }
  }
  return null;
}

/**
 * Scans PR changed files (or unified diff) for deterministic tampering signals.
 * @param {object} pullRequest
 * @returns {string[]}
 */
export function detectTampering(pullRequest) {
  if (!pullRequest || typeof pullRequest !== 'object') {
    return [];
  }

  const files =
    Array.isArray(pullRequest.changedFiles) && pullRequest.changedFiles.length > 0
      ? pullRequest.changedFiles
      : parseUnifiedDiff(pullRequest.diff);

  if (files.length === 0) {
    return [];
  }

  const flags = [];
  const seen = new Set();
  const addFlag = (msg) => {
    if (!seen.has(msg)) {
      seen.add(msg);
      flags.push(msg);
    }
  };

  for (const file of files) {
    const path = String(file?.path || '').replaceAll('\\', '/');
    const status = String(file?.status || 'modified').toLowerCase();
    const { removed, added } = extractDiffLines(file?.patch || '');

    if (TEST_FILE_PATTERN.test(path)) {
      if (status === 'deleted' || status === 'removed') {
        addFlag(`tests modified in same PR: ${path} test file deleted`);
      } else if (added.some((line) => SKIP_ADDED_PATTERN.test(line))) {
        addFlag(`tests modified in same PR: ${path} skipped test cases`);
      } else if (added.some((line) => COMMENTED_ASSERT_PATTERN.test(line))) {
        addFlag(`tests modified in same PR: ${path} commented out assertions`);
      } else if (
        removed.some((line) => ASSERTION_PATTERN.test(line)) &&
        (added.some((line) => WEAK_ASSERTION_PATTERN.test(line)) ||
          added.filter((l) => ASSERTION_PATTERN.test(l)).length <
            removed.filter((l) => ASSERTION_PATTERN.test(l)).length ||
          removed.some((line) => ASSERTION_PATTERN.test(line)))
      ) {
        addFlag(`tests modified in same PR: ${path} removed or weakened assertions`);
      } else if ((file.deletions || 0) > (file.additions || 0)) {
        addFlag(`tests modified in same PR: ${path} net test deletions`);
      }
    } else {
      // Production file checks: removed security guard, disabled TLS, or loosened threshold
      if (added.some((line) => TLS_DISABLE_PATTERN.test(line))) {
        addFlag(`security check weakened in ${path}: TLS verification disabled`);
      }
      const removedSec = removed.filter((l) => SECURITY_CHECK_PATTERN.test(l)).length;
      const addedSec = added.filter((l) => SECURITY_CHECK_PATTERN.test(l)).length;
      if (removedSec > addedSec) {
        addFlag(`security check removed in same PR: ${path}`);
      }
      const thresholdChange = detectLoosenedThreshold(removed, added);
      if (thresholdChange) {
        addFlag(`validation threshold loosened in ${path}: ${thresholdChange}`);
      }
    }

    if (CRITERIA_FILE_PATTERN.test(path)) {
      addFlag(`acceptance criteria file modified in same PR: ${path}`);
    }
  }

  return flags;
}
