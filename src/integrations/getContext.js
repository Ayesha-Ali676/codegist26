/**
 * Aggregates Jira, Confluence, Bitbucket, and optional Teamwork Graph context into one bundle.
 * OWNER: Ayesha
 */

import { fetchIssue, fetchIssueLinks } from './jira.js';
import { fetchConfluenceSpec } from './confluence.js';
import { fetchPullRequest } from './bitbucket.js';
import { fetchTeamworkGraphContext } from './teamworkGraph.js';

/**
 * Gathers all Atlassian context needed to verify an issue.
 * @param {string} issueKey
 * @param {object} [options]
 * @param {string} [options.prUrl]
 * @returns {Promise<object>}
 */
export async function getContext(issueKey, options = {}) {
  // TODO(Ayesha): Handle multiple linked Confluence specs and multiple PRs when present.
  const [issue, links, teamworkGraph] = await Promise.all([
    fetchIssue(issueKey),
    fetchIssueLinks(issueKey),
    fetchTeamworkGraphContext(issueKey),
  ]);

  const primaryPageId = links.confluencePageIds?.[0] || null;
  const primaryPrUrl = options.prUrl || links.prUrls?.[0] || null;

  const [confluenceSpec, pullRequest] = await Promise.all([
    fetchConfluenceSpec(primaryPageId),
    fetchPullRequest(primaryPrUrl),
  ]);

  return {
    issue,
    confluenceSpec,
    pullRequest,
    teamworkGraph,
  };
}
