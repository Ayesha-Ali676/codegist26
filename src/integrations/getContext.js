/**
 * Aggregates Jira, Confluence, Bitbucket, and optional Teamwork Graph context into one bundle.
 * OWNER: Ayesha
 */

import { fetchIssue, fetchIssueLinks } from './jira.js';
import { fetchConfluenceSpec } from './confluence.js';
import { getCommits, getPullRequest, getTestResults } from './bitbucket.js';
import { fetchTeamworkGraphContext } from './teamworkGraph.js';

/**
 * Extracts `{ repo, prId }` from a Bitbucket PR URL like
 * `https://bitbucket.org/<workspace>/<repo>/pull-requests/<id>`.
 * @param {string|null} prUrl
 * @returns {{ repo: string, prId: string } | null}
 */
function parseBitbucketPrUrl(prUrl) {
  if (!prUrl || typeof prUrl !== 'string') {
    return null;
  }
  const match = prUrl.match(/bitbucket\.org\/([^/]+\/[^/]+)\/pull-requests\/(\d+)/i);
  if (!match) {
    return null;
  }
  return { repo: match[1], prId: match[2] };
}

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
  const parsedPr = parseBitbucketPrUrl(primaryPrUrl);

  const [confluenceSpec, prMeta, commits, testResults] = await Promise.all([
    fetchConfluenceSpec(primaryPageId),
    parsedPr ? getPullRequest(parsedPr.repo, parsedPr.prId) : Promise.resolve(null),
    parsedPr ? getCommits(parsedPr.repo, parsedPr.prId) : Promise.resolve(null),
    parsedPr ? getTestResults(parsedPr.repo, parsedPr.prId) : Promise.resolve(null),
  ]);

  const pullRequest = prMeta
    ? {
        ...prMeta,
        commits: commits || [],
        testResults: testResults || null,
      }
    : null;

  return {
    issue,
    confluenceSpec,
    pullRequest,
    teamworkGraph,
  };
}
