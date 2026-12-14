import React from 'react';
import { openExternal, safeHttpUrl } from '../api.js';
import Icon from './Icon.jsx';

/**
 * Link that works inside the Jira iframe (via router.open) and drops non-http(s) URLs.
 * Renders plain text when the URL is missing or unsafe.
 * OWNER: Shiza
 */
export default function ExternalLink({ href, children, label }) {
  const safe = safeHttpUrl(href);
  if (!safe) {
    return children ? <span>{children}</span> : null;
  }

  const handleClick = (e) => {
    e.preventDefault();
    openExternal(safe);
  };

  return (
    <a className="verdict-link" href={safe} onClick={handleClick} aria-label={label}>
      {children}
      <Icon name="external" size={12} />
    </a>
  );
}
