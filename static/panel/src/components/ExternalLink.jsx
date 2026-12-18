import React, { useState } from 'react';
import { openExternal, safeHttpUrl } from '../api.js';
import Icon from './Icon.jsx';

/**
 * Link that works inside the Jira iframe (via router.open) and drops non-http(s) URLs.
 * Renders plain text when the URL is missing or unsafe. If opening fails, falls back to
 * window.open and, if that is blocked too, tells the user instead of failing silently.
 * OWNER: Shiza
 */
export default function ExternalLink({ href, children, label }) {
  const [failed, setFailed] = useState(false);
  const safe = safeHttpUrl(href);
  if (!safe) {
    return children ? <span>{children}</span> : null;
  }

  const handleClick = (e) => {
    e.preventDefault();
    setFailed(false);
    openExternal(safe).catch(() => {
      const opened = window.open(safe, '_blank', 'noopener,noreferrer');
      if (!opened) {
        setFailed(true);
      }
    });
  };

  return (
    <>
      <a
        className="verdict-link"
        href={safe}
        onClick={handleClick}
        aria-label={label ? `${label} (opens in a new tab)` : undefined}
      >
        {children}
        {!label && <span className="verdict-visually-hidden"> (opens in a new tab)</span>}
        <Icon name="external" size={12} />
      </a>
      {failed && (
        <span className="verdict-link-error" role="status">
          {' '}
          Couldn&apos;t open the link. Right-click it to copy the address.
        </span>
      )}
    </>
  );
}
