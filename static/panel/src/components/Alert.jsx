import React from 'react';
import Icon from './Icon.jsx';

/**
 * Shared alert banner.
 * OWNER: Shiza
 *
 * @param {{
 *   tone: 'danger' | 'drift' | 'specdefect' | 'success' | 'info',
 *   icon: string,
 *   title: React.ReactNode,
 *   children?: React.ReactNode,
 *   urgent?: boolean,
 * }} props  `urgent` makes screen readers announce it immediately (role="alert").
 */
export default function Alert({ tone, icon, title, children, urgent = false }) {
  return (
    <div className={`verdict-alert verdict-alert--${tone}`} role={urgent ? 'alert' : 'status'}>
      <span className="verdict-alert__icon">
        <Icon name={icon} />
      </span>
      <div>
        <p className="verdict-alert__title">{title}</p>
        {children && <div className="verdict-alert__body">{children}</div>}
      </div>
    </div>
  );
}
