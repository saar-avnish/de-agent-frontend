import React from 'react';

interface GuardedButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Whether the active role holds the permission this control needs. */
  allowed: boolean;
  /** Tooltip explaining why the control is locked for the active role. */
  deniedReason: string;
  /** Optional tooltip for when the role is allowed but the control is disabled for another reason. */
  disabledReason?: string | null;
}

/**
 * Button that is disabled when the active role lacks a permission. Tooltips for disabled states
 * are placed on a wrapper because browsers do not reliably show `title` on disabled buttons.
 */
export const GuardedButton: React.FC<GuardedButtonProps> = ({
  allowed,
  deniedReason,
  disabledReason,
  disabled,
  title,
  children,
  ...rest
}) => {
  if (!allowed) {
    return (
      <span className="rbac-locked" title={deniedReason} data-rbac-locked="true">
        <button type="button" disabled aria-disabled="true" {...rest}>
          {children}
        </button>
      </span>
    );
  }
  if (disabled && disabledReason) {
    return (
      <span className="rbac-locked" title={disabledReason}>
        <button type="button" disabled {...rest}>
          {children}
        </button>
      </span>
    );
  }
  return (
    <button type="button" disabled={disabled} title={title} {...rest}>
      {children}
    </button>
  );
};
