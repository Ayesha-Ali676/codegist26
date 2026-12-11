/**
 * Bitbucket REST API v2 integration (calls https://api.bitbucket.org via global fetch).
 * Uses a Bitbucket access token stored in Forge KVS ("bitbucket.token") instead of
 * Forge Bitbucket workspace scopes, which cannot coexist with Jira/Confluence site scopes.
 * OWNER: Ayesha
 */

import { kvs } from '@forge/kvs';

const BITBUCKET_API_BASE = 'https://api.bitbucket.org/2.0';
const TOKEN_STORAGE_KEY = 'bitbucket.token';

/**
 * Reads the Bitbucket access token from Forge storage. Returns null if unset or unavailable.
 * @returns {Promise<string|null>}
 */
async function getBitbucketToken() {
  try {
    const token = await kvs.get(TOKEN_STORAGE_KEY);
    if (typeof token === 'string' && token.trim() !== '') {
      return token.trim();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Performs an authenticated GET request against https://api.bitbucket.org/2.0.
 * Never throws; returns null when no token is configured or on any failure.
 * @param {string} path
 * @returns {Promise<object|null>}
 */
async function bitbucketGet(path) {
  try {
    const token = await getBitbucketToken();
    if (!token || !path) {
      return null;
    }

    const response = await fetch(`${BITBUCKET_API_BASE}${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Fetches pull request metadata from Bitbucket Cloud.
 * @param {string} repo - Workspace/repo slug, e.g. "verdict-demo/auth-service"
 * @param {string|number} prId - Pull request ID
 * @returns {Promise<object|null>}
 */
export async function getPullRequest(repo, prId) {
  if (!repo || !prId) {
    return null;
  }

  // TODO(Ayesha): Also fetch PR diff / diffstat to populate changedFiles patches.
  const data = await bitbucketGet(`/repositories/${repo}/pullrequests/${prId}`);
  if (!data) {
    return null;
  }

  return {
    id: String(data.id ?? prId),
    title: data.title ?? '',
    state: data.state ?? 'OPEN',
    url: data.links?.html?.href ?? `https://bitbucket.org/${repo}/pull-requests/${prId}`,
    createdAt: data.created_on ?? null,
    mergedAt: data.state === 'MERGED' ? (data.updated_on ?? null) : null,
    changedFiles: [],
  };
}

/**
 * Fetches commits associated with a Bitbucket pull request.
 * @param {string} repo - Workspace/repo slug, e.g. "verdict-demo/auth-service"
 * @param {string|number} prId - Pull request ID
 * @returns {Promise<Array<object>|null>}
 */
export async function getCommits(repo, prId) {
  if (!repo || !prId) {
    return null;
  }

  // TODO(Ayesha): Handle Bitbucket paginated `next` links for PRs with many commits.
  const data = await bitbucketGet(`/repositories/${repo}/pullrequests/${prId}/commits`);
  if (!data || !Array.isArray(data.values)) {
    return null;
  }

  return data.values.map((commit) => ({
    hash: commit.hash ?? '',
    message: commit.message ?? '',
    timestamp: commit.date ?? null,
  }));
}

/**
 * Fetches CI/CD build statuses (test results) for a Bitbucket pull request.
 * @param {string} repo - Workspace/repo slug, e.g. "verdict-demo/auth-service"
 * @param {string|number} prId - Pull request ID
 * @returns {Promise<object|null>}
 */
export async function getTestResults(repo, prId) {
  if (!repo || !prId) {
    return null;
  }

  // TODO(Ayesha): Parse Bitbucket Pipelines test reports endpoint for per-case passed/failed counts.
  const data = await bitbucketGet(`/repositories/${repo}/pullrequests/${prId}/statuses`);
  if (!data || !Array.isArray(data.values)) {
    return null;
  }

  const passed = data.values.filter((s) => s.state === 'SUCCESSFUL').length;
  const failed = data.values.filter((s) => s.state === 'FAILED').length;
  const pending = data.values.filter((s) => s.state === 'INPROGRESS').length;

  return {
    passed,
    failed,
    skipped: 0,
    pending,
    summary: `${passed} successful, ${failed} failed, ${pending} in-progress`,
    statuses: data.values,
  };
}
