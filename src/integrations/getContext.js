/**
 * Aggregates Jira, Confluence, Bitbucket, and optional Teamwork Graph context into one bundle.
 * Every source is optional — missing or failing sources resolve to null and never throw.
 * Reads seeded demo evidence from Forge storage ("demo.evidence.<issueKey>") when no real
 * Bitbucket PR data is available, so the full pipeline runs end-to-end on any empty site.
 * OWNER: Ayesha
 */

import { kvs } from '@forge/kvs';
import { fetchIssueLinks, getChangelog, getIssue } from './jira.js';
import { findSpecPage } from './confluence.js';
import { getCommits, getPullRequest, getTestResults } from './bitbucket.js';
import { fetchTeamworkGraphContext } from './teamworkGraph.js';

const DEMO_EVIDENCE_PREFIX = 'demo.evidence.';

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
 * Reads seeded demo evidence from Forge storage when no live Bitbucket data is available.
 * @param {string} issueKey
 * @returns {Promise<object|null>}
 */
async function loadDemoEvidence(issueKey) {
  if (!issueKey) {
    return null;
  }

  try {
    const demo = await kvs.get(`${DEMO_EVIDENCE_PREFIX}${issueKey}`);
    if (!demo || typeof demo !== 'object') {
      return null;
    }
    return normalizeContext(demo);
  } catch {
    return null;
  }
}

/**
 * Normalizes a context object to the canonical 7-key shape.
 * @param {object} raw
 * @returns {object}
 */
function normalizeContext(raw = {}) {
  return {
    issue: raw.issue ?? null,
    changelog: raw.changelog ?? null,
    specText: raw.specText ?? null,
    pr: raw.pr ?? null,
    commits: raw.commits ?? null,
    testResults: raw.testResults ?? null,
    teamworkGraph: raw.teamworkGraph ?? null,
  };
}

/**
 * Safely invokes a promise-returning function and returns null on rejection.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T|null>}
 */
async function safeCall(fn) {
  try {
    return (await fn()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Gathers all Atlassian context needed to verify an issue.
 * Always returns `{ issue, changelog, specText, pr, commits, testResults, teamworkGraph }`.
 * Never throws.
 * @param {string} issueKey
 * @param {object} [options]
 * @param {string} [options.prUrl]
 * @returns {Promise<object>}
 */
export async function getContext(issueKey, options = {}) {
  const [issue, changelog, links, teamworkGraph] = await Promise.all([
    safeCall(() => getIssue(issueKey)),
    safeCall(() => getChangelog(issueKey)),
    safeCall(() => fetchIssueLinks(issueKey)),
    safeCall(() => fetchTeamworkGraphContext(issueKey)),
  ]);

  const linkedPageIds = links?.confluencePageIds || [];
  const primaryPrUrl = options?.prUrl || links?.prUrls?.[0] || null;
  const parsedPr = parseBitbucketPrUrl(primaryPrUrl);

  const [specText, pr, commits, testResults] = await Promise.all([
    safeCall(() => findSpecPage(issueKey, linkedPageIds)),
    parsedPr ? safeCall(() => getPullRequest(parsedPr.repo, parsedPr.prId)) : Promise.resolve(null),
    parsedPr ? safeCall(() => getCommits(parsedPr.repo, parsedPr.prId)) : Promise.resolve(null),
    parsedPr ? safeCall(() => getTestResults(parsedPr.repo, parsedPr.prId)) : Promise.resolve(null),
  ]);

  const hasBitbucketData = Boolean(pr || commits || testResults);

  if (!hasBitbucketData) {
    const demo = await loadDemoEvidence(issueKey);
    if (demo) {
      const mergedIssue = issue
        ? {
            ...demo.issue,
            ...issue,
            acceptanceCriteria:
              issue.acceptanceCriteria?.length > 0
                ? issue.acceptanceCriteria
                : demo.issue?.acceptanceCriteria || [],
            workStartedAt: demo.issue?.workStartedAt ?? issue.workStartedAt ?? null,
            criteriaLastEditedAt:
              demo.issue?.criteriaLastEditedAt ?? issue.criteriaLastEditedAt ?? null,
            markedDoneAt: demo.issue?.markedDoneAt ?? issue.markedDoneAt ?? null,
          }
        : demo.issue;

      return normalizeContext({
        issue: mergedIssue,
        changelog: Array.isArray(changelog) && changelog.length > 0 ? changelog : demo.changelog,
        specText: specText ?? demo.specText,
        pr: pr ?? demo.pr,
        commits: commits ?? demo.commits,
        testResults: testResults ?? demo.testResults,
        teamworkGraph: teamworkGraph ?? demo.teamworkGraph,
      });
    }
  }

  return normalizeContext({
    issue,
    changelog,
    specText,
    pr,
    commits,
    testResults,
    teamworkGraph,
  });
}
