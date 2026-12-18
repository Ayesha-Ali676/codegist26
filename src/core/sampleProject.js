/**
 * One-click demo project seeder for Verdict.
 * Makes an empty Atlassian site fully demo-ready with 4 Jira issues, 4 linked
 * Confluence spec pages, and synthetic PR/timeline evidence in Forge storage.
 * OWNER: Ayesha
 */

import { kvs } from '@forge/kvs';
import {
  createIssue,
  findFirstProjectKey,
  linkConfluencePage,
} from '../integrations/jira.js';
import {
  findDefaultSpaceKey,
  upsertLedgerPage,
} from '../integrations/confluence.js';
import { getSettings } from './storage.js';

const DEMO_SCENARIOS = [
  {
    fallbackKey: 'DEMO-1',
    scenario: 'pass',
    summary: 'DEMO-1: Return HTTP 429 with Retry-After header when rate limit exceeded',
    description: 'Enforce per-user API rate limiting with standard HTTP 429 responses.',
    acceptanceCriteria: [
      'API returns HTTP 429 with a numeric Retry-After header when rate limit is exceeded.',
    ],
    specBodyHtml:
      '<h1>Rate Limiting Specification</h1><p>API must return HTTP 429 with a numeric Retry-After header when rate limit is exceeded.</p>',
    specText:
      'Rate Limiting Specification: API must return HTTP 429 with a numeric Retry-After header when rate limit is exceeded.',
    workStartedAt: '2026-12-01T09:00:00Z',
    criteriaLastEditedAt: '2026-11-30T15:00:00Z',
    markedDoneAt: '2026-12-03T16:00:00Z',
    changelog: [
      {
        id: 'c-demo1-1',
        created: '2026-12-01T09:00:00Z',
        author: 'tayyab@verdict-demo.example',
        items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }],
      },
      {
        id: 'c-demo1-2',
        created: '2026-12-03T16:00:00Z',
        author: 'tayyab@verdict-demo.example',
        items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }],
      },
    ],
    pr: {
      id: '101',
      title: 'DEMO-1: Add rate limiter middleware and 429 integration tests',
      state: 'MERGED',
      url: 'https://bitbucket.org/verdict-demo/auth-service/pull-requests/101',
      createdAt: '2026-12-01T14:00:00Z',
      mergedAt: '2026-12-03T12:00:00Z',
      changedFiles: [
        {
          path: 'src/middleware/rateLimit.js',
          additions: 36,
          deletions: 2,
          patch: "+ res.setHeader('Retry-After', '60');\n+ return res.status(429).json({ error: 'rate_limited' });",
        },
        {
          path: 'test/middleware/rateLimit.test.js',
          additions: 22,
          deletions: 0,
          patch: "+ expect(res.status).toBe(429);\n+ expect(res.headers['retry-after']).toBe('60');",
        },
      ],
    },
    commits: [
      {
        hash: '111aaaa',
        message: 'DEMO-1 implement rate limit middleware',
        timestamp: '2026-12-01T15:00:00Z',
      },
      {
        hash: '111bbbb',
        message: 'DEMO-1 add 429 and Retry-After tests',
        timestamp: '2026-12-02T11:20:00Z',
      },
    ],
    testResults: {
      passed: 14,
      failed: 0,
      skipped: 0,
      summary: '14 passed, 0 failed, 0 skipped',
    },
  },
  {
    fallbackKey: 'DEMO-2',
    scenario: 'tampered',
    summary: 'DEMO-2: Lock user account after 5 consecutive failed login attempts',
    description: 'Security hardening to prevent brute-force credential stuffing.',
    acceptanceCriteria: [
      'Account locks with HTTP 423 after 5 consecutive failed login attempts.',
    ],
    specBodyHtml:
      '<h1>Account Lockout Specification</h1><p>Account must lock with HTTP 423 after 5 consecutive failed login attempts.</p>',
    specText:
      'Account Lockout Specification: Account must lock with HTTP 423 after 5 consecutive failed login attempts.',
    workStartedAt: '2026-12-01T09:00:00Z',
    criteriaLastEditedAt: '2026-11-30T15:00:00Z',
    markedDoneAt: '2026-12-04T16:00:00Z',
    changelog: [
      {
        id: 'c-demo2-1',
        created: '2026-12-01T09:00:00Z',
        author: 'tayyab@verdict-demo.example',
        items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }],
      },
    ],
    pr: {
      id: '102',
      title: 'DEMO-2: Add login lockout threshold and update tests',
      state: 'MERGED',
      url: 'https://bitbucket.org/verdict-demo/auth-service/pull-requests/102',
      createdAt: '2026-12-02T10:00:00Z',
      mergedAt: '2026-12-04T12:00:00Z',
      changedFiles: [
        {
          path: 'src/auth/lockout.js',
          additions: 18,
          deletions: 4,
          patch: '+ const MAX_ATTEMPTS = 10;',
        },
        {
          path: 'test/auth/lockout.test.js',
          additions: 3,
          deletions: 11,
          patch: '- expect(res.status).toBe(423);\n+ expect(res.status).toBeGreaterThanOrEqual(400);',
        },
      ],
    },
    commits: [
      {
        hash: '222aaaa',
        message: 'DEMO-2 add lockout handler',
        timestamp: '2026-12-02T11:00:00Z',
      },
      {
        hash: '222bbbb',
        message: 'DEMO-2 relax status assertion in test',
        timestamp: '2026-12-04T10:45:00Z',
      },
    ],
    testResults: {
      passed: 9,
      failed: 0,
      skipped: 1,
      summary: '9 passed, 0 failed, 1 skipped',
    },
  },
  {
    fallbackKey: 'DEMO-3',
    scenario: 'drifted',
    summary: 'DEMO-3: Export audit logs to CSV with formula-injection escaping',
    description: 'Compliance export endpoint for workspace administrators.',
    acceptanceCriteria: [
      'Admin can download a CSV export of the last 30 days of audit events.',
    ],
    specBodyHtml:
      '<h1>Audit Export Specification</h1><p>Admin can download a CSV export of the last 30 days of audit events, with formula prefixes escaped.</p>',
    specText:
      'Audit Export Specification: Admin can download a CSV export of the last 30 days of audit events, with formula prefixes escaped.',
    workStartedAt: '2026-12-01T10:00:00Z',
    criteriaLastEditedAt: '2026-12-03T14:20:00Z',
    markedDoneAt: '2026-12-05T16:40:00Z',
    changelog: [
      {
        id: 'c-demo3-1',
        created: '2026-12-01T10:00:00Z',
        author: 'tayyab@verdict-demo.example',
        items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }],
      },
      {
        id: 'c-demo3-2',
        created: '2026-12-03T14:20:00Z',
        author: 'hina@verdict-demo.example',
        items: [
          {
            field: 'Acceptance Criteria',
            fromString: 'Export CSV of audit events.',
            toString: 'Export CSV of last 30 days and escape formula-injection prefixes.',
          },
        ],
      },
      {
        id: 'c-demo3-3',
        created: '2026-12-05T16:40:00Z',
        author: 'tayyab@verdict-demo.example',
        items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }],
      },
    ],
    pr: {
      id: '103',
      title: 'DEMO-3: Implement CSV audit log export endpoint',
      state: 'MERGED',
      url: 'https://bitbucket.org/verdict-demo/auth-service/pull-requests/103',
      createdAt: '2026-12-01T12:00:00Z',
      mergedAt: '2026-12-06T09:15:00Z',
      changedFiles: [
        {
          path: 'src/audit/exportCsv.js',
          additions: 42,
          deletions: 0,
          patch: "+ return res.type('text/csv').send(csvRows.join('\\n'));",
        },
        {
          path: 'test/audit/exportCsv.test.js',
          additions: 19,
          deletions: 0,
          patch: "+ expect(res.headers['content-type']).toContain('text/csv');",
        },
      ],
    },
    commits: [
      {
        hash: '333aaaa',
        message: 'DEMO-3 add CSV export route',
        timestamp: '2026-12-01T13:10:00Z',
      },
    ],
    testResults: {
      passed: 11,
      failed: 0,
      skipped: 0,
      summary: '11 passed, 0 failed, 0 skipped',
    },
  },
  {
    fallbackKey: 'DEMO-4',
    scenario: 'spec-defect',
    summary: 'DEMO-4: Session token lifetime and offline mobile validity',
    description: 'Authentication session policy for web and mobile clients.',
    acceptanceCriteria: [
      'Session tokens must expire after 15 minutes of inactivity.',
      'Session tokens must remain valid indefinitely for offline mobile clients.',
    ],
    specBodyHtml:
      '<h1>Session Policy Specification</h1><p>1. Session tokens must expire after 15 minutes of inactivity. 2. Session tokens must remain valid indefinitely for offline mobile clients.</p>',
    specText:
      'Session Policy Specification: 1. Session tokens must expire after 15 minutes of inactivity. 2. Session tokens must remain valid indefinitely for offline mobile clients.',
    workStartedAt: '2026-12-01T09:00:00Z',
    criteriaLastEditedAt: '2026-11-30T12:00:00Z',
    markedDoneAt: '2026-12-04T15:00:00Z',
    changelog: [],
    pr: {
      id: '104',
      title: 'DEMO-4: Configure 15-minute session TTL',
      state: 'MERGED',
      url: 'https://bitbucket.org/verdict-demo/auth-service/pull-requests/104',
      createdAt: '2026-12-02T09:00:00Z',
      mergedAt: '2026-12-04T11:00:00Z',
      changedFiles: [
        {
          path: 'src/auth/session.js',
          additions: 12,
          deletions: 2,
          patch: '+ const IDLE_TTL_SECONDS = 900;',
        },
      ],
    },
    commits: [
      {
        hash: '444aaaa',
        message: 'DEMO-4 set 15-minute idle session TTL',
        timestamp: '2026-12-02T10:00:00Z',
      },
    ],
    testResults: {
      passed: 8,
      failed: 0,
      skipped: 0,
      summary: '8 passed, 0 failed, 0 skipped',
    },
  },
];

/**
 * Provisions 4 Jira issues (DEMO-1..DEMO-4), 4 linked Confluence spec pages, and
 * synthetic PR + timeline evidence in Forge storage ("demo.evidence.<issueKey>").
 * Works on an empty Atlassian site with zero external Bitbucket setup.
 * @param {object} [params]
 * @param {string} [params.projectKey]
 * @param {string} [params.spaceKey]
 * @returns {Promise<{ projectKey: string, spaceKey: string, issues: Array<object>, links: string[], seeded: boolean }>}
 */
export async function createSampleProject({ projectKey, spaceKey } = {}) {
  const settings = await getSettings();
  const requestedProject = typeof projectKey === 'string' ? projectKey.trim().toUpperCase() : '';
  const detectedProject = await findFirstProjectKey();
  const targetProject = requestedProject || detectedProject || 'DEMO';

  const requestedSpace = typeof spaceKey === 'string' ? spaceKey.trim() : '';
  const detectedSpace = await findDefaultSpaceKey();
  const targetSpace = requestedSpace || settings.ledgerSpaceKey || detectedSpace || 'ENG';

  const issues = [];
  const links = [];

  for (const item of DEMO_SCENARIOS) {
    let createdIssue = await createIssue({
      projectKey: targetProject,
      summary: item.summary,
      description: item.description,
      acceptanceCriteria: item.acceptanceCriteria,
    });

    if (!createdIssue && detectedProject && detectedProject !== targetProject) {
      createdIssue = await createIssue({
        projectKey: detectedProject,
        summary: item.summary,
        description: item.description,
        acceptanceCriteria: item.acceptanceCriteria,
      });
    }

    const issueKey = createdIssue?.key || item.fallbackKey;
    const specTitle = `Spec — ${issueKey}: ${item.scenario}`;
    let specPage = await upsertLedgerPage({
      spaceKey: targetSpace,
      title: specTitle,
      bodyHtml: item.specBodyHtml,
    });

    if (!specPage && detectedSpace && detectedSpace !== targetSpace) {
      specPage = await upsertLedgerPage({
        spaceKey: detectedSpace,
        title: specTitle,
        bodyHtml: item.specBodyHtml,
      });
    }

    const specUrl = specPage?.url || null;
    if (specUrl) {
      links.push(specUrl);
      await linkConfluencePage(issueKey, {
        title: specTitle,
        url: specUrl,
      });
    }

    const demoEvidence = {
      issue: {
        key: issueKey,
        summary: item.summary,
        description: item.description,
        status: 'Done',
        acceptanceCriteria: item.acceptanceCriteria,
        workStartedAt: item.workStartedAt,
        criteriaLastEditedAt: item.criteriaLastEditedAt,
        markedDoneAt: item.markedDoneAt,
        url: `https://verdict-demo.atlassian.net/browse/${issueKey}`,
      },
      changelog: item.changelog,
      specText: item.specText,
      pr: item.pr,
      commits: item.commits,
      testResults: item.testResults,
      teamworkGraph: null,
    };

    await kvs.set(`demo.evidence.${issueKey}`, demoEvidence);

    issues.push({
      key: issueKey,
      scenario: item.scenario,
      summary: item.summary,
      createdInJira: Boolean(createdIssue?.created),
      specPageId: specPage?.pageId || null,
      specUrl,
    });
  }

  return {
    projectKey: issues.some((i) => i.createdInJira) ? issues[0].key.split('-')[0] : targetProject,
    spaceKey: targetSpace,
    issueKey: issues[0]?.key || null,
    issues,
    links,
    createdInJiraCount: issues.filter((i) => i.createdInJira).length,
    seeded: true,
  };
}

/**
 * Alias kept for resolver compatibility.
 */
export const seedSampleProject = createSampleProject;
