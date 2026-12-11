import { describe, expect, it } from 'vitest';
import { ActorContext, UserRole } from '../types';
import { makeReport, makeStage } from '../test/fixtures';
import {
  awaitingStage,
  decisionLockReason,
  defaultReviewStage,
  lastDecision,
  pipelineHeadline,
  stageState,
  stageTone,
} from './hitl';
import { permissionsForRole } from './rbac';

const actor = (role: UserRole): ActorContext => ({
  user_id: role,
  email: null,
  role,
  upstream_layers: [],
  allowed_domains: ['*'],
  permissions: permissionsForRole(role),
});

describe('stage states', () => {
  it('reads stage_states when the backend sends them', () => {
    const report = makeReport({
      hitl_mode: true,
      stages: [makeStage('Stage 1: Contract', { status: 'AWAITING_APPROVAL' })],
      stage_states: { '1': 'AWAITING_APPROVAL', '2': 'NOT_STARTED' },
      awaiting_stage_approval: 1,
    });
    expect(stageState(report, 1)).toBe('AWAITING_APPROVAL');
    expect(awaitingStage(report)).toBe(1);
    expect(defaultReviewStage(report)).toBe(1);
    expect(pipelineHeadline(report)).toEqual({ tone: 'review', label: 'Stage 1 awaiting review' });
  });

  it('derives states from traces and promotion status for older payloads', () => {
    const report = makeReport({ promotion_status: 'PENDING_APPROVAL' });
    expect(stageState(report, 3)).toBe('PASSED');
    expect(stageState(report, 4)).toBe('AWAITING_APPROVAL');
    expect(awaitingStage(report)).toBe(4);
    expect(stageState(null, 2)).toBe('NOT_STARTED');
  });

  it('opens Review on the furthest stage that ran when nothing awaits', () => {
    const failed = makeReport({
      success: false,
      short_circuited: true,
      stages: [makeStage('Stage 1: C'), makeStage('Stage 2: G', { status: 'FAILED' })],
    });
    expect(defaultReviewStage(failed)).toBe(2);
    expect(pipelineHeadline(failed).tone).toBe('failed');
    expect(defaultReviewStage(null)).toBe(1);
  });

  it('maps states to stepper tones', () => {
    expect(stageTone('AWAITING_APPROVAL')).toBe('review');
    expect(stageTone('APPROVED')).toBe('done');
    expect(stageTone('REJECTED')).toBe('failed');
    expect(stageTone('NOT_STARTED')).toBe('muted');
  });
});

describe('decisionLockReason', () => {
  it('mirrors the backend role matrix', () => {
    expect(decisionLockReason(actor('viewer'), 1, 'duckdb')).toBe(
      'Requires Contributor, Maintainer or Admin role'
    );
    expect(decisionLockReason(actor('contributor'), 2, 'duckdb')).toBeNull();
    expect(decisionLockReason(actor('contributor'), 3, 'duckdb')).toBe(
      'Requires Maintainer or Admin role'
    );
    expect(decisionLockReason(actor('maintainer'), 3, 'snowflake')).toBeNull();
    expect(decisionLockReason(actor('maintainer'), 4, 'duckdb')).toBe('Requires Admin role');
    expect(decisionLockReason(actor('admin'), 4, 'bigquery')).toBeNull();
  });

  it('limits contributors to DuckDB for Stages 1-2', () => {
    expect(decisionLockReason(actor('contributor'), 1, 'bigquery')).toContain(
      'Maintainer or Admin'
    );
  });
});

describe('lastDecision', () => {
  it('returns the latest record for a stage', () => {
    const report = makeReport({
      stage_approvals: [
        {
          stage: 4,
          stage_name: 'Release',
          decision: 'REJECTED',
          actor_id: 'alice',
          actor_role: 'admin',
          upstream_chain: [],
          note: 'no',
          timestamp: '2026-01-01T00:00:00Z',
        },
        {
          stage: 4,
          stage_name: 'Release',
          decision: 'APPROVED',
          actor_id: 'alice',
          actor_role: 'admin',
          upstream_chain: [],
          note: 'ok',
          timestamp: '2026-01-02T00:00:00Z',
        },
      ],
    });
    expect(lastDecision(report, 4)?.decision).toBe('APPROVED');
    expect(lastDecision(report, 1)).toBeNull();
  });
});
