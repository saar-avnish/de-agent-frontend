import { useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  getCallerContext,
  normalizeAllowedDomains,
  setCallerContext,
} from '../../config/api';
import { permissionsForRole } from '../../config/rbac';
import { ActorContext, UserRole } from '../../types';

function parseChain(raw: string): string[] {
  return raw
    .split(/,|->/)
    .map((hop) => hop.trim())
    .filter(Boolean);
}

function localActor(): ActorContext {
  const ctx = getCallerContext();
  return {
    user_id: ctx.userId,
    email: null,
    role: ctx.role,
    upstream_layers: parseChain(ctx.upstreamChain),
    allowed_domains: ctx.allowedDomains.split(','),
    permissions: permissionsForRole(ctx.role),
  };
}

/**
 * Active upstream context (authorization-only RBAC: no login/logout). The selected role and allowed
 * domains are pushed into the API client (sent as X-User-Role / X-Allowed-Domains on every request)
 * and reconciled against GET /api/context/actor, which stays the source of truth for permissions.
 */
export function useActorContext() {
  const [role, setRoleState] = useState<UserRole>(() => getCallerContext().role);
  const [allowedDomains, setAllowedDomainsState] = useState<string>(
    () => getCallerContext().allowedDomains
  );
  const [actor, setActor] = useState<ActorContext>(() => localActor());
  const [resolvedByBackend, setResolvedByBackend] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCallerContext({ role, allowedDomains });
    // Optimistic local permissions so the UI locks/unlocks immediately on a context switch.
    setActor(localActor());
    setResolvedByBackend(false);

    apiClient
      .getCurrentActor()
      .then((resolved) => {
        if (cancelled) return;
        setActor(resolved);
        setResolvedByBackend(true);
      })
      .catch(() => {
        // Offline: keep the local permission mirror; the backend still enforces every request.
      });

    return () => {
      cancelled = true;
    };
  }, [role, allowedDomains]);

  // Headers are updated synchronously so no request issued after a switch carries the old context.
  const setRole = useCallback((next: UserRole) => {
    setCallerContext({ role: next });
    setRoleState(next);
  }, []);

  const setAllowedDomains = useCallback((raw: string) => {
    const next = normalizeAllowedDomains(raw);
    setCallerContext({ allowedDomains: next });
    setAllowedDomainsState(next);
  }, []);

  return { actor, role, setRole, allowedDomains, setAllowedDomains, resolvedByBackend };
}
