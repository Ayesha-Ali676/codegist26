import React from 'react';

/**
 * Small dependency-free inline SVG icon set (16px grid, stroke style).
 * Icons inherit `currentColor`, so they take the colour of their parent text.
 * OWNER: Shiza
 */
const PATHS = {
  // Verdict outcomes — each has a distinct shape so colour is never the only signal.
  check: <path d="M3.5 8.5l3 3 6-7" />,
  question: (
    <>
      <path d="M6 6.2a2 2 0 1 1 2.8 1.8c-.5.2-.8.7-.8 1.2v.6" />
      <circle cx="8" cy="12" r="0.4" fill="currentColor" />
    </>
  ),
  cross: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  triangle: (
    <>
      <path d="M8 2.5L14.5 13.5h-13z" />
      <path d="M8 6.5v3" />
      <circle cx="8" cy="11.5" r="0.4" fill="currentColor" />
    </>
  ),

  // Alerts & status
  shield: (
    <>
      <path d="M8 1.75l5.25 2v4c0 3.1-2.2 5.6-5.25 6.5C4.95 13.35 2.75 10.85 2.75 7.75v-4z" />
      <path d="M8 5v3.5" />
      <circle cx="8" cy="10.75" r="0.4" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.5 1.5" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.25v4" />
      <circle cx="8" cy="5" r="0.4" fill="currentColor" />
    </>
  ),
  checkCircle: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M5.25 8.25l1.9 1.9 3.6-4" />
    </>
  ),
  errorCircle: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.75v3.75" />
      <circle cx="8" cy="11" r="0.4" fill="currentColor" />
    </>
  ),

  // Actions & navigation
  refresh: (
    <>
      <path d="M13.25 8A5.25 5.25 0 1 1 11.7 4.3" />
      <path d="M13.25 2.5v3h-3" />
    </>
  ),
  external: (
    <>
      <path d="M9.5 2.75h3.75V6.5" />
      <path d="M13.25 2.75L7.5 8.5" />
      <path d="M11.5 9.5v3.25a.5.5 0 0 1-.5.5H3.25a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5H6.5" />
    </>
  ),
  chevronDown: <path d="M4 6l4 4 4-4" />,
  chevronRight: <path d="M6 4l4 4-4 4" />,
  document: (
    <>
      <path d="M9.5 1.75H4.25a.5.5 0 0 0-.5.5v11.5a.5.5 0 0 0 .5.5h7.5a.5.5 0 0 0 .5-.5V4.5z" />
      <path d="M9.5 1.75V4.5h2.75M5.75 8h4.5M5.75 10.75h4.5" />
    </>
  ),
  play: <path d="M5 3.5v9l7.5-4.5z" />,
  settings: (
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.75v1.5M8 12.75v1.5M14.25 8h-1.5M3.25 8h-1.5M12.4 3.6l-1.06 1.06M4.66 11.34L3.6 12.4M12.4 12.4l-1.06-1.06M4.66 4.66L3.6 3.6" />
    </>
  ),
  spinner: <path d="M8 1.75A6.25 6.25 0 1 1 1.75 8" />,

  // Evidence sources
  pullRequest: (
    <>
      <circle cx="4.5" cy="3.75" r="1.5" />
      <circle cx="4.5" cy="12.25" r="1.5" />
      <circle cx="11.5" cy="12.25" r="1.5" />
      <path d="M4.5 5.25v5.5M11.5 10.75V6.5a2 2 0 0 0-2-2H7.5" />
      <path d="M9 3l-1.5 1.5L9 6" />
    </>
  ),
  commit: (
    <>
      <circle cx="8" cy="8" r="2.5" />
      <path d="M1.75 8h3.75M10.5 8h3.75" />
    </>
  ),
  test: (
    <>
      <path d="M6 1.75v4.5L2.6 12.6a1.1 1.1 0 0 0 1 1.65h8.8a1.1 1.1 0 0 0 1-1.65L10 6.25v-4.5" />
      <path d="M5 1.75h6M4.25 10h7.5" />
    </>
  ),
};

/** Maps each claim verdict to its icon name (shape is distinct per outcome). */
export const VERDICT_ICONS = {
  Verified: 'check',
  Unverified: 'question',
  Contradicted: 'cross',
  'Spec-Defect': 'triangle',
};

/** Maps evidence types from the shared contract to icons. */
export const EVIDENCE_ICONS = {
  pr: 'pullRequest',
  commit: 'commit',
  test: 'test',
  jira: 'checkCircle',
  confluence: 'document',
  twg: 'info',
};

/**
 * @param {{ name: keyof typeof PATHS, size?: number, label?: string, className?: string }} props
 *   Pass `label` only when the icon carries meaning on its own (no visible text next to it).
 */
export default function Icon({ name, size = 16, label, className = '', strokeWidth = 1.5 }) {
  const path = PATHS[name];
  if (!path) {
    return null;
  }

  const isSpinner = name === 'spinner';

  return (
    <svg
      className={`${isSpinner ? 'verdict-spinner ' : ''}${className}`.trim() || undefined}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      style={{ flex: 'none' }}
    >
      {path}
    </svg>
  );
}
