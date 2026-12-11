import { describe, expect, it } from 'vitest';
import { DENIED_REASONS, USER_ROLES, normalizeRole, permissionsForRole } from './rbac';

describe('normalizeRole', () => {
  it('accepts known roles case-insensitively', () => {
    expect(normalizeRole(' Admin ')).toBe('admin');
    expect(normalizeRole('MAINTAINER')).toBe('maintainer');
  });

  it('maps the legacy member role to contributor', () => {
    expect(normalizeRole('member')).toBe('contributor');
  });

  it('defaults a missing or unknown role to least-privilege viewer', () => {
    expect(normalizeRole(undefined)).toBe('viewer');
    expect(normalizeRole('superuser')).toBe('viewer');
  });
});

describe('permissionsForRole', () => {
  it('grants production approval to admin only', () => {
    expect(USER_ROLES.filter((r) => permissionsForRole(r).can_approve_production)).toEqual([
      'admin',
    ]);
  });

  it('keeps viewer read-only and PII-masked', () => {
    expect(permissionsForRole('viewer')).toMatchObject({
      can_view: true,
      can_edit_planner: false,
      can_run_pipeline: false,
      can_view_unmasked_pii: false,
    });
  });

  it('lets contributors run the pipeline but not edit profiles.yml', () => {
    expect(permissionsForRole('contributor')).toMatchObject({
      can_run_pipeline: true,
      can_edit_profiles: false,
    });
  });

  it('names the required roles in denial tooltips', () => {
    expect(DENIED_REASONS.can_edit_profiles).toContain('Admin or Maintainer');
  });
});
