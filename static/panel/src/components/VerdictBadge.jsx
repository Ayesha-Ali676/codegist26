import React from 'react';
import Icon, { VERDICT_ICONS } from './Icon.jsx';

const VERDICT_MODIFIERS = {
  Verified: 'verified',
  Unverified: 'unverified',
  Contradicted: 'contradicted',
  'Spec-Defect': 'specdefect',
};

/**
 * Distinct colour + icon badge for the four Verdict claim outcomes.
 * Unknown values fall back to the Unverified style.
 * OWNER: Shiza
 *
 * @param {{ verdict: string, size?: 'md' | 'lg', subtle?: boolean, count?: number }} props
 *   `count` prefixes the label, e.g. "2 Verified".
 */
export default function VerdictBadge({ verdict, size = 'md', subtle = false, count }) {
  const known = Object.prototype.hasOwnProperty.call(VERDICT_MODIFIERS, verdict);
  const key = known ? verdict : 'Unverified';
  const classes = [
    'verdict-badge',
    `verdict-badge--${VERDICT_MODIFIERS[key]}`,
    size === 'lg' ? 'verdict-badge-lg' : '',
    subtle ? 'verdict-badge-subtle' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes}>
      <Icon name={VERDICT_ICONS[key]} size={size === 'lg' ? 16 : 14} strokeWidth={2} />
      {typeof count === 'number' ? `${count} ` : ''}
      {known ? verdict : verdict || 'Unverified'}
    </span>
  );
}
