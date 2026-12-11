/**
 * Optional Teamwork Graph enrichment integration.
 * Returns null on any failure so Verdict always works without Teamwork Graph.
 * OWNER: Ayesha
 */

import api from '@forge/api';

/**
 * Fetches optional Teamwork Graph relationships (related PRs, specs, experts) for an issue.
 * @param {string} issueKey
 * @returns {Promise<object|null>}
 */
export async function fetchTeamworkGraphContext(issueKey) {
  try {
    // TODO(Ayesha): Query Atlassian Teamwork Graph GraphQL endpoint when enabled on the site.
    void api;
    void issueKey;
    return null;
  } catch (error) {
    console.warn('Teamwork Graph enrichment unavailable, continuing without it:', error?.message);
    return null;
  }
}
