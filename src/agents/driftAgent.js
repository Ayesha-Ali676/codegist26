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
  const pr = context?.pr ?? context?.pullRequest ?? {};
  const changelog = Array.isArray(context?.changelog) ? context.changelog : [];

  const workStarted =
    parseTime(issue.workStartedAt) ?? findStatusTransitionTime(changelog, 'In Progress', 'first');
  const criteriaEdited =
    parseTime(issue.criteriaLastEditedAt) ??
    parseTime(spec.lastEditedAt) ??
    findFieldEditTime(changelog, /acceptance|criteria|description/i);
  const markedDone =
    parseTime(issue.markedDoneAt) ?? findStatusTransitionTime(changelog, 'Done', 'last');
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

function findStatusTransitionTime(changelog, targetStatus, which = 'first') {
  const matches = [];
  for (const entry of changelog) {
    const hasMatch = entry?.items?.some(
      (item) =>
        item?.field?.toLowerCase() === 'status' &&
        item?.toString?.toLowerCase() === targetStatus.toLowerCase()
    );
    if (hasMatch) {
      const ms = parseTime(entry.created);
      if (ms !== null) {
        matches.push(ms);
      }
    }
  }
  if (matches.length === 0) {
    return null;
  }
  return which === 'last' ? matches[matches.length - 1] : matches[0];
}

function findFieldEditTime(changelog, fieldPattern) {
  let latest = null;
  for (const entry of changelog) {
    const hasMatch = entry?.items?.some((item) => fieldPattern.test(item?.field || ''));
    if (hasMatch) {
      const ms = parseTime(entry.created);
      if (ms !== null && (latest === null || ms > latest)) {
        latest = ms;
      }
    }
  }
  return latest;
}
