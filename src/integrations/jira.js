/**
 * Jira REST API v3 integration (only Atlassian caller for Jira).
 * All functions return null/empty on missing data or error — never throw.
 * OWNER: Ayesha
 */

import api, { route } from '@forge/api';

/**
 * Extracts plain text from a Jira ADF document or string.
 * @param {unknown} node
 * @returns {string}
 */
function extractAdfText(node) {
  if (!node) {
    return '';
  }
  if (typeof node === 'string') {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(extractAdfText).filter(Boolean).join('\n');
  }
  if (typeof node === 'object') {
    if (typeof node.text === 'string') {
      return node.text;
    }
    if (Array.isArray(node.content)) {
      const separator = node.type === 'paragraph' || node.type === 'listItem' ? '\n' : ' ';
      return node.content.map(extractAdfText).filter(Boolean).join(separator).trim();
    }
  }
  return '';
}

/**
 * Extracts acceptance criteria lines from a custom field or issue description.
 * @param {object} fields
 * @param {string} descriptionText
 * @returns {string[]}
 */
function extractAcceptanceCriteria(fields, descriptionText) {
  // Check common custom field naming or explicit acceptanceCriteria field if present
  for (const [key, value] of Object.entries(fields || {})) {
    if (key.toLowerCase().includes('acceptance') && value) {
      const text = extractAdfText(value);
      if (text) {
        return text
          .split(/\r?\n/)
          .map((line) => line.replace(/^[-*\d.)\s]+/, '').trim())
          .filter(Boolean);
      }
    }
  }

  if (!descriptionText) {
    return [];
  }

  const lines = descriptionText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\d.)\s]+/, '').trim())
    .filter(Boolean);

  return lines;
}

/**
 * Fetches a Jira issue via @forge/api requestJira.
 * Returns summary, description, status, acceptanceCriteria, and metadata — or null on failure.
 * @param {string} issueKey
 * @returns {Promise<object|null>}
 */
export async function getIssue(issueKey) {
  if (!issueKey) {
    return null;
  }

  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      headers: { Accept: 'application/json' },
    });

    if (!res?.ok) {
      return null;
    }

    const data = await res.json();
    const fields = data?.fields || {};
    const description = extractAdfText(fields.description);
    const acceptanceCriteria = extractAcceptanceCriteria(fields, description);

    return {
      key: data.key || issueKey,
      summary: fields.summary || '',
      description,
      status: fields.status?.name || '',
      acceptanceCriteria,
      createdAt: fields.created || null,
      assignee: fields.assignee?.emailAddress || fields.assignee?.displayName || null,
      url: data.self || null,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches full status and field change history with timestamps for drift detection.
 * Returns null if the issue or changelog is unavailable.
 * @param {string} issueKey
 * @returns {Promise<Array<object>|null>}
 */
export async function getChangelog(issueKey) {
  if (!issueKey) {
    return null;
  }

  try {
    const histories = [];
    let startAt = 0;
    const maxResults = 100;
    let isLast = false;

    while (!isLast) {
      const res = await api
        .asApp()
        .requestJira(
          route`/rest/api/3/issue/${issueKey}/changelog?startAt=${startAt}&maxResults=${maxResults}`,
          { headers: { Accept: 'application/json' } }
        );

      if (!res?.ok) {
        return histories.length > 0 ? histories : null;
      }

      const data = await res.json();
      const values = Array.isArray(data?.values) ? data.values : [];

      for (const entry of values) {
        histories.push({
          id: String(entry.id ?? ''),
          created: entry.created || null,
          author: entry.author?.emailAddress || entry.author?.displayName || null,
          items: Array.isArray(entry.items)
            ? entry.items.map((item) => ({
                field: item.field || '',
                fromString: item.fromString ?? null,
                toString: item.toString ?? null,
              }))
            : [],
        });
      }

      isLast = data?.isLast !== false || values.length === 0;
      startAt += values.length;
    }

    return histories;
  } catch {
    return null;
  }
}

/**
 * Fetches linked Confluence page IDs and remote PR URLs from Jira remote links.
 * @param {string} issueKey
 * @returns {Promise<{ confluencePageIds: string[], prUrls: string[] }>}
 */
export async function fetchIssueLinks(issueKey) {
  if (!issueKey) {
    return { confluencePageIds: [], prUrls: [] };
  }

  try {
    const res = await api
      .asApp()
      .requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
        headers: { Accept: 'application/json' },
      });

    if (!res?.ok) {
      return { confluencePageIds: [], prUrls: [] };
    }

    const links = await res.json();
    const confluencePageIds = [];
    const prUrls = [];

    if (Array.isArray(links)) {
      for (const link of links) {
        const url = link?.object?.url || '';
        const pageMatch = url.match(/\/pages\/(\d+)/i);
        if (pageMatch) {
          confluencePageIds.push(pageMatch[1]);
        }
        if (/bitbucket\.org\/.+\/pull-requests\/\d+/i.test(url)) {
          prUrls.push(url);
        }
      }
    }

    return { confluencePageIds, prUrls };
  } catch {
    return { confluencePageIds: [], prUrls: [] };
  }
}

/**
 * Posts a Verdict summary comment on a Jira issue.
 * @param {string} issueKey
 * @param {string} commentBody
 * @returns {Promise<{ id: string, issueKey: string } | null>}
 */
export async function addIssueComment(issueKey, commentBody) {
  if (!issueKey || !commentBody) {
    return null;
  }

  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        body: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: commentBody }],
            },
          ],
        },
      }),
    });

    if (!res?.ok) {
      return null;
    }

    const data = await res.json();
    return { id: String(data?.id ?? ''), issueKey };
  } catch {
    return null;
  }
}

/**
 * Finds the first accessible Jira project key on the site.
 * @returns {Promise<string|null>}
 */
export async function findFirstProjectKey() {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/project/search?maxResults=1`, {
      headers: { Accept: 'application/json' },
    });
    if (!res?.ok) {
      return null;
    }
    const data = await res.json();
    return data?.values?.[0]?.key || null;
  } catch {
    return null;
  }
}

/**
 * Creates a Jira issue with summary, description, and acceptance criteria bullets.
 * Returns `{ key, id, created: true }` or `null` if creation fails.
 * @param {object} params
 * @param {string} params.projectKey
 * @param {string} params.summary
 * @param {string} [params.description]
 * @param {string[]} [params.acceptanceCriteria]
 * @param {string} [params.issueType]
 * @returns {Promise<{ key: string, id: string, created: boolean } | null>}
 */
export async function createIssue({
  projectKey,
  summary,
  description = '',
  acceptanceCriteria = [],
  issueType = 'Task',
}) {
  if (!projectKey || !summary) {
    return null;
  }

  try {
    const content = [];
    if (description) {
      content.push({
        type: 'paragraph',
        content: [{ type: 'text', text: description }],
      });
    }
    if (Array.isArray(acceptanceCriteria) && acceptanceCriteria.length > 0) {
      content.push({
        type: 'bulletList',
        content: acceptanceCriteria.map((item) => ({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: item }],
            },
          ],
        })),
      });
    }

    const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          summary,
          issuetype: { name: issueType },
          description: {
            type: 'doc',
            version: 1,
            content: content.length > 0 ? content : [{ type: 'paragraph', content: [] }],
          },
        },
      }),
    });

    if (!res?.ok) {
      return null;
    }

    const data = await res.json();
    if (!data?.key) {
      return null;
    }

    return {
      key: data.key,
      id: String(data.id ?? ''),
      created: true,
    };
  } catch {
    return null;
  }
}

/**
 * Links a Confluence page to a Jira issue via Jira remote links.
 * @param {string} issueKey
 * @param {object} params
 * @param {string} params.title
 * @param {string} params.url
 * @returns {Promise<boolean>}
 */
export async function linkConfluencePage(issueKey, { title, url }) {
  if (!issueKey || !url) {
    return false;
  }

  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        object: {
          url,
          title: title || 'Confluence Specification',
        },
      }),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

/**
 * Checks whether the current acting Jira user has site/Jira administrator permission.
 * @returns {Promise<boolean>}
 */
export async function isSiteAdmin() {
  try {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, {
        headers: { Accept: 'application/json' },
      });

    if (!res?.ok) {
      return false;
    }

    const data = await res.json();
    return Boolean(data?.permissions?.ADMINISTER?.havePermission);
  } catch {
    return false;
  }
}

/**
 * Seeds a sample Jira issue key reference for demo setup.
 * @param {string} projectKey
 * @returns {Promise<{ key: string, created: boolean }>}
 */
export async function createSampleIssue(projectKey = 'PROJ') {
  return {
    key: `${projectKey}-12`,
    created: true,
  };
}
