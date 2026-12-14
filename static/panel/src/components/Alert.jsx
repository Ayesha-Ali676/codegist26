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
 *   actions?: React.ReactNode,
 *   urgent?: boolean,
 * }} props  `urgent` makes screen readers announce it immediately (role="alert").
 *   `actions` renders a row of buttons under the body.
 */
export default function Alert({ tone, icon, title, children, actions, urgent = false }) {
  return (
    <div className={`verdict-alert verdict-alert--${tone}`} role={urgent ? 'alert' : 'status'}>
      <span className="verdict-alert__icon">
        <Icon name={icon} />
      </span>
      <div className="verdict-alert__content">
        <p className="verdict-alert__title">{title}</p>
        {children && <div className="verdict-alert__body">{children}</div>}
        {actions && <div className="verdict-alert__actions">{actions}</div>}
      </div>
    </div>
  );
}
