import { ExecutionReport, GitOpsPullRequest, PromotionStatus } from '../types';

export function getPromotionStatus(report: ExecutionReport | null): PromotionStatus {
  return (report?.promotion_status as PromotionStatus) || 'NOT_REQUESTED';
}

/** Whether Stages 1-3 all passed (the backend's precondition for a promotion request). */
export function isStage3Verified(report: ExecutionReport | null): boolean {
  if (!report || !report.success || report.short_circuited) return false;
  const passed = (prefix: string) =>
    report.stages.some((s) => s.stage_name.startsWith(prefix) && s.success);
  const gate3 = report.gate_3 || report.stages.find((s) => s.stage_name.startsWith('Stage 3:'));
  return passed('Stage 1:') && passed('Stage 2:') && Boolean(gate3?.success);
}

export interface Stage4Eligibility {
  status: PromotionStatus;
  canRequest: boolean;
  canApprove: boolean;
  /** Why the workflow state (not the role) blocks a request, if it does. */
  requestBlockedReason: string | null;
  approveBlockedReason: string | null;
}

export function getStage4Eligibility(report: ExecutionReport | null): Stage4Eligibility {
  const status = getPromotionStatus(report);
  let requestBlockedReason: string | null = null;
  if (!report) requestBlockedReason = 'Run the pipeline first';
  else if (!isStage3Verified(report))
    requestBlockedReason = 'All checks must pass before promotion';
  else if (status === 'PENDING_APPROVAL')
    requestBlockedReason = 'Promotion already awaiting admin approval';
  else if (status === 'PROMOTED' || status === 'APPROVED')
    requestBlockedReason = 'Execution already promoted to production';

  const approveBlockedReason =
    status === 'PENDING_APPROVAL'
      ? null
      : status === 'PROMOTED'
        ? 'Execution already promoted to production'
        : 'Request promotion first';

  return {
    status,
    canRequest: requestBlockedReason === null,
    canApprove: approveBlockedReason === null,
    requestBlockedReason,
    approveBlockedReason,
  };
}

export function getStage4PullRequest(report: ExecutionReport | null): GitOpsPullRequest | null {
  const pr = report?.gate_4?.details?.pull_request;
  return pr && typeof pr === 'object' ? (pr as GitOpsPullRequest) : null;
}
