import { useCallback, useEffect, useState } from 'react';
import { apiClient, getCallerContext, setCallerContext } from '../../config/api';
import { permissionsForRole } from '../../config/rbac';
import { ActorContext, UserRole } from '../../types';

function localActor(role: UserRole): ActorContext {
  const ctx = getCallerContext();
  return {
    user_id: ctx.userId,
    email: null,
    role,
    upstream_layers: ctx.upstreamChain,
    permissions: permissionsForRole(role),
  };
}

/**
 * Active IDE caller identity. The selected role is pushed into the API client's caller context
 * (sent as X-User-Role on every request) and then reconciled against the backend's resolved
 * ActorContext from GET /api/auth/me, which stays the source of truth for permission flags.
 */
export function useActorContext() {
  const [role, setRoleState] = useState<UserRole>(() => getCallerContext().role);
  const [actor, setActor] = useState<ActorContext>(() => localActor(getCallerContext().role));
  const [rbacStrict, setRbacStrict] = useState(false);
  const [resolvedByBackend, setResolvedByBackend] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCallerContext({ role });
    // Optimistic local permissions so the UI locks/unlocks immediately on role switch.
    setActor(localActor(role));
    setResolvedByBackend(false);

    apiClient
      .getCurrentActor()
      .then(({ actor: resolved, rbacStrict: strict }) => {
        if (cancelled) return;
        setActor(resolved);
        setRbacStrict(strict);
        setResolvedByBackend(true);
      })
      .catch(() => {
        // Offline: keep the local permission mirror; the backend still enforces every request.
      });

    return () => {
      cancelled = true;
    };
  }, [role]);

  const setRole = useCallback((next: UserRole) => {
    // Update headers synchronously so no request issued after the switch carries the old role.
    setCallerContext({ role: next });
    setRoleState(next);
  }, []);

  return { actor, role, setRole, rbacStrict, resolvedByBackend };
}
