import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { ROLE_LABELS, USER_ROLES } from '../../config/rbac';
import { ActorContext, HealthStatus, UserRole } from '../../types';
import { errorMessage } from '../../utils/errors';

interface WorkspacePopoverProps {
  actor: ActorContext;
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  allowedDomains: string;
  onChangeAllowedDomains: (value: string) => void;
  resolvedByBackend: boolean;
  health: HealthStatus | null;
  isOnline: boolean;
  /** Loads an execution by id; an empty id loads the latest accessible execution. */
  onLookupExecution: (execId: string) => Promise<void>;
}

/**
 * Workspace popover: execution lookup plus the Upstream Context the trusted proxy asserts
 * (role + allowed domains). Authorization only: there is no sign-in or sign-out here.
 */
export const WorkspacePopover: React.FC<WorkspacePopoverProps> = ({
  actor,
  role,
  onChangeRole,
  allowedDomains,
  onChangeAllowedDomains,
  resolvedByBackend,
  health,
  isOnline,
  onLookupExecution,
}) => {
  const [open, setOpen] = useState(false);
  const [lookupId, setLookupId] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [domainsDraft, setDomainsDraft] = useState(allowedDomains);
  const rootRef = useRef<HTMLDivElement>(null);

  // Re-seed the draft whenever the applied domains change (adjusting state during render, so the
  // input never flashes the stale value for a frame).
  const [seededDomains, setSeededDomains] = useState(allowedDomains);
  if (seededDomains !== allowedDomains) {
    setSeededDomains(allowedDomains);
    setDomainsDraft(allowedDomains);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const commitDomains = () => {
    if (domainsDraft.trim() !== allowedDomains) onChangeAllowedDomains(domainsDraft);
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupBusy(true);
    setLookupError(null);
    try {
      await onLookupExecution(lookupId.trim());
      setLookupId('');
      setOpen(false);
    } catch (err) {
      setLookupError(errorMessage(err, 'Execution not found'));
    } finally {
      setLookupBusy(false);
    }
  };

  return (
    <div className="popover-anchor" ref={rootRef}>
      <button
        type="button"
        className={`icon-btn ${open ? 'is-active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title={`Workspace · ${ROLE_LABELS[role]}`}
        aria-label="Workspace"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <LayoutGrid size={16} />
        <span className={`icon-btn-dot ${isOnline ? 'icon-btn-dot--ok' : 'icon-btn-dot--err'}`} />
      </button>

      {open && (
        <div className="popover" role="dialog" aria-label="Workspace">
          <section className="popover-section">
            <div className="popover-label">Execution</div>
            <form className="popover-row" onSubmit={handleLookup}>
              <input
                type="text"
                className="text-input text-input--mono"
                placeholder="exec_id / latest"
                value={lookupId}
                onChange={(e) => {
                  setLookupId(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                aria-label="Execution ID (leave empty for latest)"
                spellCheck={false}
              />
              <button type="submit" className="ide-btn" disabled={lookupBusy}>
                {lookupBusy ? 'Loading…' : 'Load'}
              </button>
            </form>
            {lookupError ? (
              <p className="popover-error wrap-anywhere">{lookupError}</p>
            ) : (
              <p className="popover-hint">Leave empty to load the latest run you can access.</p>
            )}
          </section>

          <section className="popover-section">
            <div className="popover-label">Upstream Context</div>
            <label className="popover-field">
              <span>Role</span>
              <select
                className="text-input"
                value={role}
                onChange={(e) => onChangeRole(e.target.value as UserRole)}
                aria-label="Role (X-User-Role)"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="popover-field">
              <span>Allowed Domains</span>
              <input
                type="text"
                className="text-input text-input--mono"
                value={domainsDraft}
                onChange={(e) => setDomainsDraft(e.target.value)}
                onBlur={commitDomains}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitDomains();
                  } else if (e.key === 'Escape') {
                    setDomainsDraft(allowedDomains);
                  }
                }}
                placeholder="*"
                spellCheck={false}
                aria-label="Allowed Domains (X-Allowed-Domains, comma-separated, * for all)"
              />
            </label>
            <dl className="popover-meta">
              <div>
                <dt>User</dt>
                <dd className="wrap-anywhere">{actor.user_id}</dd>
              </div>
              <div>
                <dt>Via</dt>
                <dd className="wrap-anywhere">{actor.upstream_layers.join(' → ') || 'direct'}</dd>
              </div>
            </dl>
            <p className="popover-hint">
              Asserted by the trusted upstream proxy.{' '}
              {resolvedByBackend
                ? 'Permissions resolved by the API.'
                : 'API unreachable: showing local permissions.'}
            </p>
          </section>

          <section className="popover-section popover-section--inline">
            <span
              className={`status-dot ${isOnline ? 'status-dot--online' : 'status-dot--offline'}`}
            />
            <span className="popover-hint">
              {isOnline
                ? `API online${health?.service ? ` · ${health.service}` : ''}`
                : 'API offline'}
            </span>
          </section>
        </div>
      )}
    </div>
  );
};
