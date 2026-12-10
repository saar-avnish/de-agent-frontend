import React from 'react';
import { GitPullRequest, Rocket, Send, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { DENIED_REASONS, ROLE_LABELS } from '../../../config/rbac';
import {
  STAGE4_TITLE,
  getG4Badge,
  getStage4Eligibility,
  getStage4PullRequest,
} from '../../../config/stage4';
import { ExecutionReport } from '../../../types';
import { GuardedButton } from '../../main/GuardedButton';
import { Stage4Controls } from './types';

interface Stage4ApprovalCardProps {
  report: ExecutionReport | null;
  stage4: Stage4Controls;
}

const shortSha = (sha?: string) => (sha ? sha.slice(0, 12) : '—');

export const Stage4ApprovalCard: React.FC<Stage4ApprovalCardProps> = ({ report, stage4 }) => {
  const { actor } = stage4;
  const eligibility = getStage4Eligibility(report);
  const badge = getG4Badge(report);
  const gate4 = report?.gate_4 || null;
  const pullRequest = getStage4PullRequest(report);
  const releaseForReport =
    stage4.lastRelease && stage4.lastRelease.execution_id === report?.execution_id
      ? stage4.lastRelease
      : null;
  const prSummary =
    releaseForReport?.files?.['PR_SUMMARY.md'] || pullRequest?.pr_body || '';
  const approval = gate4?.details?.approval as
    | { approved_by?: string; role?: string; timestamp?: string; requested_by?: string }
    | undefined;
  const upstream = actor.upstream_layers.length > 0 ? actor.upstream_layers.join(' → ') : 'direct';
  const isAdmin = actor.permissions.can_approve_production;
  const showApprovalInputs = isAdmin && eligibility.status === 'PENDING_APPROVAL';

  return (
    <div className="diag-stage3-card diag-stage4-card">
      <div className="diag-stage3-header">
        <div className="diag-stage3-title">
          <ShieldCheck size={15} className="stage4-icon" />
          <span>{STAGE4_TITLE}</span>
        </div>
        <span className={`ide-badge badge-${badge.tone}`} title={`promotion_status: ${eligibility.status}`}>
          {eligibility.status.replace(/_/g, ' ')}
          {gate4 ? ` (${gate4.duration_ms} ms)` : ''}
        </span>
      </div>

      <div className="diag-stage3-metrics">
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">Active Actor</span>
          <span className="diag-stage3-metric-value">
            {ROLE_LABELS[actor.role]} • {actor.user_id}
          </span>
        </div>
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">Upstream Chain</span>
          <span className="diag-stage3-metric-value wrap-anywhere">{upstream}</span>
        </div>
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">Gate 4 Telemetry</span>
          <span className="diag-stage3-metric-value">
            {gate4 ? `${gate4.status} • ${gate4.details?.target_warehouse ?? '—'}` : 'Not executed'}
          </span>
        </div>
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">Approved By</span>
          <span className="diag-stage3-metric-value">
            {approval?.approved_by ? `${approval.approved_by} (${approval.role})` : '—'}
          </span>
        </div>
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">Release Commit</span>
          <span className="diag-stage3-metric-value" title={pullRequest?.commit_sha}>
            {shortSha(pullRequest?.commit_sha)}
          </span>
        </div>
        <div className="diag-stage3-metric">
          <span className="diag-stage3-metric-label">RBAC Mode</span>
          <span className="diag-stage3-metric-value">{stage4.rbacStrict ? 'STRICT' : 'PERMISSIVE'}</span>
        </div>
      </div>

      {showApprovalInputs && (
        <div className="stage4-approval-form">
          <label className="stage4-field">
            <span>Target branch</span>
            <input
              type="text"
              className="ide-exec-lookup-input"
              value={stage4.targetBranch}
              onChange={(e) => stage4.onChangeTargetBranch(e.target.value)}
              placeholder="main"
              aria-label="Release PR target branch"
            />
          </label>
          <label className="stage4-field stage4-field--wide">
            <span>Commit message / approval note</span>
            <input
              type="text"
              className="ide-exec-lookup-input"
              value={stage4.commitMessage}
              onChange={(e) => stage4.onChangeCommitMessage(e.target.value)}
              placeholder="Promote verified Stage 3 release to production"
              aria-label="Release commit message"
            />
          </label>
        </div>
      )}

      <div className="stage4-actions">
        <GuardedButton
          allowed={actor.permissions.can_request_promotion}
          deniedReason={DENIED_REASONS.can_request_promotion}
          disabledReason={eligibility.requestBlockedReason}
          className="ide-btn"
          onClick={stage4.onRequestPromotion}
          disabled={!eligibility.canRequest || stage4.busy !== null}
          title="Submit this verified execution for admin production approval"
        >
          <Send size={13} />
          <span>{stage4.busy === 'request' ? 'Requesting…' : 'Request Promotion'}</span>
        </GuardedButton>

        <GuardedButton
          allowed={actor.permissions.can_approve_production}
          deniedReason={DENIED_REASONS.can_approve_production}
          disabledReason={eligibility.approveBlockedReason}
          className="ide-btn ide-btn-primary stage4-approve-btn"
          onClick={stage4.onApproveProduction}
          disabled={!eligibility.canApprove || stage4.busy !== null}
          title="Run Stage 4 and export the GitOps release PR"
        >
          <Rocket size={13} />
          <span>{stage4.busy === 'approve' ? 'Promoting…' : 'Approve & Promote to Prod'}</span>
        </GuardedButton>

        {isAdmin && eligibility.status === 'PENDING_APPROVAL' && (
          <button
            type="button"
            className="ide-btn ide-btn-danger"
            onClick={stage4.onRejectProduction}
            disabled={stage4.busy !== null}
            title="Reject this promotion request"
          >
            <XCircle size={13} />
            <span>{stage4.busy === 'reject' ? 'Rejecting…' : 'Reject'}</span>
          </button>
        )}

        {approval?.requested_by && (
          <span className="diag-muted">Requested by {approval.requested_by}</span>
        )}
      </div>

      {stage4.error && (
        <div className="stage4-error wrap-anywhere">
          <ShieldAlert size={13} />
          <span>{stage4.error}</span>
        </div>
      )}

      {gate4 && gate4.errors.length > 0 && (
        <pre className="diag-error-pre wrap-anywhere">{gate4.errors.join('\n')}</pre>
      )}

      {pullRequest && (
        <div className="stage4-pr-meta">
          <GitPullRequest size={13} className="stage4-icon" />
          <code className="wrap-anywhere">
            {pullRequest.branch_name} → {pullRequest.base_branch}
          </code>
          <span className="diag-muted">{pullRequest.files_changed.length} files changed</span>
        </div>
      )}

      {prSummary ? (
        <div className="stage4-pr-preview">
          <div className="diag-stage3-metric-label">PR_SUMMARY.md</div>
          <pre className="diag-sql-preview">{prSummary}</pre>
        </div>
      ) : (
        <span className="diag-muted">
          {eligibility.status === 'PENDING_APPROVAL'
            ? 'Awaiting admin approval. PR_SUMMARY.md is generated when the release is promoted.'
            : 'PR_SUMMARY.md and the GitOps release payload appear here after an admin approves the promotion.'}
        </span>
      )}
    </div>
  );
};
