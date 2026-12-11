/**
 * Drift Agent: deterministic timeline checks across Jira, Confluence, and Bitbucket timestamps.
 * OWNER: Hina
 */

/**
 * Checks for timeline drift (criteria edited after work started, Done set before PR merged).
 * @param {object} context
 * @returns {string[]}
 */
export function detectDrift(context) {
  const flags = [];
  const issue = context?.issue || {};
  const spec = context?.confluenceSpec || {};
  const pr = context?.pullRequest || {};

  const workStarted = parseTime(issue.workStartedAt);
  const criteriaEdited = parseTime(issue.criteriaLastEditedAt) ?? parseTime(spec.lastEditedAt);
  const markedDone = parseTime(issue.markedDoneAt);
  const prMerged = parseTime(pr.mergedAt);

  if (workStarted !== null && criteriaEdited !== null && criteriaEdited > workStarted) {
    flags.push('acceptance criteria edited after work started');
  }

  if (markedDone !== null && prMerged !== null && markedDone < prMerged) {
    flags.push('issue marked Done before PR merged');
  }

  if (markedDone !== null && pr.state && pr.state.toUpperCase() !== 'MERGED') {
    flags.push(`issue marked Done while PR state is ${pr.state}`);
  }

  // TODO(Hina): Add Confluence version diff check and scope-creep commit timestamp checks.
  return flags;
}

function parseTime(value) {
  if (!value) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}
