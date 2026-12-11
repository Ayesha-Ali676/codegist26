/**
 * Bitbucket integration (only Atlassian caller for Bitbucket PRs, diffs, commits, and tests).
 * OWNER: Ayesha
 */

import api, { route } from '@forge/api';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sampleContext = require('../shared/fixtures/context.sample.json');

/**
 * Fetches Bitbucket pull request details, changed files/diff, commits, and test summary.
 * @param {string} prUrl
 * @returns {Promise<object|null>}
 */
export async function fetchPullRequest(prUrl) {
  // TODO(Ayesha): Parse workspace/repo/prId from prUrl and call api.asApp().requestBitbucket(route`...`).
  void api;
  void route;

  return {
    ...sampleContext.pullRequest,
    url: prUrl || sampleContext.pullRequest.url,
  };
}
