/**
 * Jira REST API integration (only Atlassian caller for Jira).
 * OWNER: Ayesha
 */

import api, { route } from '@forge/api';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sampleContext = require('../shared/fixtures/context.sample.json');

/**
 * Fetches issue metadata, acceptance criteria, and transition timestamps from Jira.
 * @param {string} issueKey
 * @returns {Promise<object>}
 */
export async function fetchIssue(issueKey) {
  // TODO(Ayesha): Replace stub fallback with live Jira REST API v3 call using api.asApp().requestJira.
  // Example pattern:
  // const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?expand=changelog`);
  // if (!res.ok) throw new Error(`Jira fetch failed: ${res.status}`);
  void api;
  void route;

  return {
    ...sampleContext.issue,
    key: issueKey || sampleContext.issue.key,
  };
}

/**
 * Fetches linked Confluence page IDs and remote PR links for a Jira issue.
 * @param {string} issueKey
 * @returns {Promise<{ confluencePageIds: string[], prUrls: string[] }>}
 */
export async function fetchIssueLinks(issueKey) {
  // TODO(Ayesha): Call Jira remote links endpoint via api.asApp().requestJira(route`...`) for exact paths.
  void issueKey;

  return {
    confluencePageIds: [sampleContext.confluenceSpec.pageId],
    prUrls: [sampleContext.pullRequest.url],
  };
}

/**
 * Posts a Verdict summary comment on a Jira issue.
 * @param {string} issueKey
 * @param {string} commentBody
 * @returns {Promise<{ id: string, issueKey: string }>}
 */
export async function addIssueComment(issueKey, commentBody) {
  // TODO(Ayesha): Post ADF comment using api.asApp().requestJira(route`...`).
  void commentBody;

  return {
    id: 'stub-comment-1',
    issueKey: issueKey || sampleContext.issue.key,
  };
}

/**
 * Seeds a sample Jira issue for judge/demo setup.
 * @param {string} projectKey
 * @returns {Promise<{ key: string, created: boolean }>}
 */
export async function createSampleIssue(projectKey = 'PROJ') {
  // TODO(Ayesha): Create a real Jira issue via api.asUser().requestJira(route`...`).
  return {
    key: `${projectKey}-12`,
    created: true,
  };
}
