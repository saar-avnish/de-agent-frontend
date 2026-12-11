import { PermissionFlags, PermissionKey, UserRole } from '../types';

export const USER_ROLES: UserRole[] = ['admin', 'maintainer', 'contributor', 'viewer'];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  maintainer: 'Maintainer',
  contributor: 'Contributor',
  viewer: 'Viewer',
};

/** Local mirror of backend PERMISSION_MATRIX. Used until /api/context/actor answers, or when the API is offline. */
const PERMISSION_ROLES: Record<PermissionKey, UserRole[]> = {
  can_view: ['admin', 'maintainer', 'contributor', 'viewer'],
  can_edit_planner: ['admin', 'maintainer', 'contributor'],
  can_run_pipeline: ['admin', 'maintainer', 'contributor'],
  can_edit_profiles: ['admin', 'maintainer'],
  can_init_runtime: ['admin', 'maintainer'],
  can_request_promotion: ['admin', 'maintainer'],
  can_approve_production: ['admin'],
  can_view_unmasked_pii: ['admin', 'maintainer'],
  can_approve_stage_1: ['admin', 'maintainer', 'contributor'],
  can_approve_stage_2: ['admin', 'maintainer', 'contributor'],
  can_approve_stage_3: ['admin', 'maintainer'],
  can_approve_stage_4: ['admin'],
  can_edit_schedules: ['admin', 'maintainer'],
};

export function normalizeRole(raw: string | undefined | null): UserRole {
  const value = (raw || '').trim().toLowerCase();
  if (value === 'member') return 'contributor';
  // Same least-privilege default as the backend for a missing/unknown role.
  return (USER_ROLES as string[]).includes(value) ? (value as UserRole) : 'viewer';
}

export function permissionsForRole(role: UserRole): PermissionFlags {
  return Object.fromEntries(
    Object.entries(PERMISSION_ROLES).map(([perm, roles]) => [perm, roles.includes(role)])
  ) as PermissionFlags;
}

function requiredRolesText(perm: PermissionKey): string {
  const labels = PERMISSION_ROLES[perm].map((r) => ROLE_LABELS[r]);
  if (labels.length === 1) return `${labels[0]} role`;
  return `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]} role`;
}

/** Tooltip shown on a control the active role may not use. */
export const DENIED_REASONS: Record<PermissionKey, string> = {
  can_view: 'Viewing requires a recognized upstream role',
  can_edit_planner: `Read-only for Viewer: editing planner.json requires ${requiredRolesText('can_edit_planner')}`,
  can_run_pipeline: `Running the pipeline requires ${requiredRolesText('can_run_pipeline')}`,
  can_edit_profiles: `Editing profiles.yml requires ${requiredRolesText('can_edit_profiles')}`,
  can_init_runtime: `dbt Runtime init requires ${requiredRolesText('can_init_runtime')}`,
  can_request_promotion: `Stage 4 promotion requests require ${requiredRolesText('can_request_promotion')}`,
  can_approve_production: 'Admin role required for production approval',
  can_view_unmasked_pii: `Unmasked PII requires ${requiredRolesText('can_view_unmasked_pii')}`,
  can_approve_stage_1: 'Requires Contributor, Maintainer or Admin role',
  can_approve_stage_2: 'Requires Contributor, Maintainer or Admin role',
  can_approve_stage_3: 'Requires Maintainer or Admin role',
  can_approve_stage_4: 'Requires Admin role',
  can_edit_schedules: 'Requires Maintainer or Admin role',
};
