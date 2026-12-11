import {
  ActorContext,
  ExecutionReport,
  PermissionKey,
  StageApprovalRecord,
  StageNumber,
  StageState,
  StageTrace,
} from '../types';
import { DENIED_REASONS } from './rbac';

/** Human-in-the-loop stage model shared by the stepper rail, the Review panel and the top bar. */

export interface StageMeta {
  number: StageNumber;
  title: string;
  /** Short description of what a reviewer signs off on. */
  reviewHint: string;
  permission: PermissionKey;
}

export const STAGES: [StageMeta, StageMeta, StageMeta, StageMeta] = [
  {
    number: 1,
    title: 'Contract',
    reviewHint: 'Sources, models, PII governance and schedules validated against the contract.',
    permission: 'can_approve_stage_1',
  },
  {
    number: 2,
    title: 'Architecture',
    reviewHint: 'Build order, materializations and Schedule-as-Code artifacts.',
    permission: 'can_approve_stage_2',
  },
  {
    number: 3,
    title: 'SQL & Tests',
    reviewHint: 'Warehouse-native SQL, linter scorecard and dbt unit tests.',
    permission: 'can_approve_stage_3',
  },
  {
    number: 4,
    title: 'Release',
    reviewHint: 'Approval trail and the GitOps release pull request.',
    permission: 'can_approve_stage_4',
  },
];

export const STAGE_NUMBERS: StageNumber[] = [1, 2, 3, 4];

/** Warehouses a contributor may act on (mirrors ActorContext.assert_warehouse_access). */
const CONTRIBUTOR_WAREHOUSES = new Set(['duckdb']);

export function stageMeta(stage: number): StageMeta {
  return STAGES.find((s) => s.number === stage) ?? STAGES[0];
}

export function findStageTrace(report: ExecutionReport | null, stage: number): StageTrace | null {
  if (!report) return null;
  if (stage === 3 && report.gate_3) return report.gate_3;
  if (stage === 4) return report.gate_4 ?? null;
  return report.stages.find((s) => s.stage_name.startsWith(`Stage ${stage}:`)) ?? null;
}

/** Fallback for payloads without `stage_states` (older backends). */
function deriveState(report: ExecutionReport, stage: number): StageState {
  if (stage === 4) {
    switch (report.promotion_status) {
      case 'PENDING_APPROVAL':
        return 'AWAITING_APPROVAL';
      case 'PROMOTED':
        return 'APPROVED';
      case 'REJECTED':
        return 'REJECTED';
      default:
        return report.gate_4?.status === 'FAILED' ? 'FAILED' : 'NOT_STARTED';
    }
  }
  const status = findStageTrace(report, stage)?.status;
  if (status === 'PASSED' || status === 'AWAITING_APPROVAL' || status === 'REJECTED') return status;
  if (status === 'FAILED') return 'FAILED';
  if (status === 'RUNNING') return 'RUNNING';
  return 'NOT_STARTED';
}

export function stageState(report: ExecutionReport | null, stage: number): StageState {
  if (!report) return 'NOT_STARTED';
  return report.stage_states?.[String(stage)] ?? deriveState(report, stage);
}

export function awaitingStage(report: ExecutionReport | null): StageNumber | null {
  if (!report) return null;
  const explicit = report.awaiting_stage_approval;
  if (explicit && STAGE_NUMBERS.includes(explicit as StageNumber)) return explicit as StageNumber;
  return STAGE_NUMBERS.find((n) => stageState(report, n) === 'AWAITING_APPROVAL') ?? null;
}

/** Stage the Review panel opens on: the awaiting stage, else the furthest stage that ran. */
export function defaultReviewStage(report: ExecutionReport | null): StageNumber {
  const awaiting = awaitingStage(report);
  if (awaiting) return awaiting;
  const reached = [...STAGE_NUMBERS].reverse().find((n) => stageState(report, n) !== 'NOT_STARTED');
  return reached ?? 1;
}

export function isStageDone(state: StageState): boolean {
  return state === 'PASSED' || state === 'APPROVED';
}

/** Visual tone of a stage in the stepper rail. */
export type StageTone = 'muted' | 'running' | 'review' | 'done' | 'failed';

export function stageTone(state: StageState): StageTone {
  switch (state) {
    case 'RUNNING':
      return 'running';
    case 'AWAITING_APPROVAL':
      return 'review';
    case 'PASSED':
    case 'APPROVED':
      return 'done';
    case 'FAILED':
    case 'REJECTED':
      return 'failed';
    default:
      return 'muted';
  }
}

export const STATE_LABELS: Record<StageState, string> = {
  NOT_STARTED: 'Not started',
  RUNNING: 'Running',
  AWAITING_APPROVAL: 'Awaiting review',
  PASSED: 'Passed',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FAILED: 'Failed',
};

/**
 * Why the actor may not decide `stage`, or null when they may. Mirrors the backend's
 * StageDecisionService.authorize (role matrix + contributor warehouse scope).
 */
export function decisionLockReason(
  actor: ActorContext,
  stage: number,
  warehouse: string | null | undefined
): string | null {
  const meta = stageMeta(stage);
  if (!actor.permissions[meta.permission]) return DENIED_REASONS[meta.permission];
  const target = (warehouse || 'duckdb').toLowerCase();
  if (
    (stage === 1 || stage === 2) &&
    actor.role === 'contributor' &&
    !CONTRIBUTOR_WAREHOUSES.has(target)
  ) {
    return `Requires Maintainer or Admin role for ${target}`;
  }
  return null;
}

export function lastDecision(
  report: ExecutionReport | null,
  stage: number
): StageApprovalRecord | null {
  const records = (report?.stage_approvals ?? []).filter((r) => r.stage === stage);
  return records[records.length - 1] ?? null;
}

export type PipelineTone = 'idle' | 'running' | 'review' | 'done' | 'failed';

/** One-line lifecycle headline for the Review panel and the top bar. */
export function pipelineHeadline(report: ExecutionReport | null): {
  tone: PipelineTone;
  label: string;
} {
  if (!report) return { tone: 'idle', label: 'No runs yet' };
  const awaiting = awaitingStage(report);
  const status = report.pipeline_status;
  if (status === 'PROMOTED' || report.promotion_status === 'PROMOTED')
    return { tone: 'done', label: 'Promoted to production' };
  if (awaiting) return { tone: 'review', label: `Stage ${awaiting} awaiting review` };
  if (status === 'REJECTED') return { tone: 'failed', label: 'Rejected by reviewer' };
  if (status === 'FAILED' || !report.success || report.short_circuited)
    return { tone: 'failed', label: 'Run stopped at a failing stage' };
  return { tone: 'done', label: 'Stages 1-3 passed' };
}
