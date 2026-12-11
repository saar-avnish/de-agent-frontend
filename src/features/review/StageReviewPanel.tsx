import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  ExternalLink,
  FileCode2,
  GitPullRequest,
  Lock,
  Pencil,
  Play,
  Rocket,
  Send,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  STATE_LABELS,
  awaitingStage,
  decisionLockReason,
  findStageTrace,
  lastDecision,
  pipelineHeadline,
  stageMeta,
  stageState,
  stageTone,
} from '../../config/hitl';
import { DENIED_REASONS, ROLE_LABELS, normalizeRole } from '../../config/rbac';
import { getStage4Eligibility, getStage4PullRequest } from '../../config/stage4';
import { DataTable } from '../../components/DataTable';
import { GuardedButton } from '../../components/GuardedButton';
import { inferStrategyInfo } from '../lineage';
import { orchestratorLabel } from '../schedule';
import {
  ActorContext,
  ExecutionReport,
  MaterializationRow,
  PiiRow,
  PlannerContract,
  ScheduleValidation,
  StageApprovalRecord,
  StageDecision,
  StageNumber,
  StageTrace,
} from '../../types';
import './ReviewPanel.css';

const PII_MASK = '***MASKED***';

export interface StageDecisionInput {
  stage: StageNumber;
  decision: StageDecision;
  note: string;
  targetBranch: string;
}

interface StageReviewPanelProps {
  report: ExecutionReport | null;
  planner: PlannerContract | null;
  actor: ActorContext;
  stage: StageNumber;
  /** A run or decision is in flight. */
  busy: boolean;
  error: string | null;
  runError: string | null;
  onDecide: (input: StageDecisionInput) => void;
  onRequestPromotion: () => void;
  onRun: () => void;
  canRun: boolean;
  onOpenLineage: () => void;
  onOpenArtifact: (path: string) => void;
  onOpenSchedules: () => void;
}

const Kpi: React.FC<{ label: string; value: React.ReactNode; tone?: 'ok' | 'bad' | 'warn' }> = ({
  label,
  value,
  tone,
}) => (
  <div className={`review-kpi ${tone ? `review-kpi--${tone}` : ''}`}>
    <span className="review-kpi-label">{label}</span>
    <span className="review-kpi-value">{value}</span>
  </div>
);

const Section: React.FC<{
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, actions, children }) => (
  <section className="review-section">
    <header className="review-section-head">
      <h3>{title}</h3>
      {actions && <div className="review-section-actions">{actions}</div>}
    </header>
    {children}
  </section>
);

const StageErrors: React.FC<{ trace: StageTrace | null }> = ({ trace }) =>
  trace && trace.errors.length > 0 ? (
    <div className="review-errors" role="alert">
      <ShieldAlert size={14} />
      <div>
        {trace.errors.map((err, i) => (
          <pre key={i} className="wrap-anywhere">
            {err}
          </pre>
        ))}
      </div>
    </div>
  ) : null;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
}

function roleLabel(role: string): string {
  return ROLE_LABELS[normalizeRole(role)] ?? role;
}

// ------------------------------------------------------------------ per-stage bodies

const ContractStage: React.FC<{
  report: ExecutionReport;
  trace: StageTrace | null;
  actor: ActorContext;
}> = ({ report, trace, actor }) => {
  const details = trace?.details ?? {};
  const piiRows: PiiRow[] = details.pii_governance ?? [];
  const piiMasked =
    !actor.permissions.can_view_unmasked_pii ||
    Boolean(details.pii_masked) ||
    piiRows.some((r) => r.column === PII_MASK || r.pii_type === PII_MASK);
  const schedules: ScheduleValidation[] = details.schedules ?? report.schedule_previews ?? [];

  return (
    <>
      <div className="review-kpis">
        <Kpi label="Sources" value={details.sources_count ?? '—'} />
        <Kpi label="Models" value={details.models_count ?? '—'} />
        <Kpi
          label="PII Columns"
          value={details.pii_columns_detected ?? piiRows.length}
          tone={(details.pii_columns_detected ?? 0) > 0 ? 'warn' : undefined}
        />
        <Kpi
          label="Schedules"
          value={details.schedules_count ?? schedules.length}
          tone={schedules.some((s) => !s.valid) ? 'bad' : undefined}
        />
      </div>
      <StageErrors trace={trace} />

      <DataTable
        title="PII Governance"
        badge={
          piiMasked && piiRows.length > 0 ? (
            <span
              className="ide-badge badge-masked"
              title="Column names and classifications are redacted for your role. Maintainer or Admin sees unmasked values."
            >
              <Lock size={10} /> PII Masked (Role Policy)
            </span>
          ) : undefined
        }
        columns={[
          { key: 'model', header: 'Model', render: (r) => <code>{r.model}</code> },
          { key: 'column', header: 'Column', render: (r) => <code>{r.column}</code> },
          {
            key: 'pii_type',
            header: 'Classification',
            render: (r) => <span className="ide-badge badge-pii">{r.pii_type}</span>,
          },
        ]}
        rows={piiRows}
        emptyMessage="No PII columns declared in the contract."
      />

      <DataTable
        title="Schedule Validation"
        columns={[
          { key: 'name', header: 'Schedule', render: (s) => <code>{s.name}</code> },
          {
            key: 'orchestrator',
            header: 'Orchestrator',
            width: '130px',
            render: (s) => <span className="diag-muted">{orchestratorLabel(s.orchestrator)}</span>,
          },
          {
            key: 'summary',
            header: 'Cadence',
            render: (s) =>
              s.valid ? (
                <span>{s.human_summary}</span>
              ) : (
                <span className="review-text-bad wrap-anywhere">{s.error}</span>
              ),
          },
          {
            key: 'valid',
            header: 'Status',
            width: '96px',
            render: (s) => (
              <span className={`ide-badge ${s.valid ? 'badge-passed' : 'badge-failed'}`}>
                {s.valid ? 'Valid' : 'Invalid'}
              </span>
            ),
          },
        ]}
        rows={schedules}
        emptyMessage="No schedules in planner.json. Add one in the Schedule Studio."
      />
    </>
  );
};

const ArchitectureStage: React.FC<{
  trace: StageTrace | null;
  planner: PlannerContract | null;
  onOpenLineage: () => void;
  onOpenArtifact: (path: string) => void;
  onOpenSchedules: () => void;
}> = ({ trace, planner, onOpenLineage, onOpenArtifact, onOpenSchedules }) => {
  const details = trace?.details ?? {};
  const order: string[] = details.topological_order ?? [];
  const materializations: MaterializationRow[] =
    details.materializations ??
    (planner?.models ?? []).map((m) => ({
      model: m.name,
      layer: m.layer,
      materialization: inferStrategyInfo(m).materialization,
    }));
  const scheduleFiles: string[] = details.schedule_files ?? [];
  const breaking = details.blast_radius?.changes ?? [];

  return (
    <>
      <div className="review-kpis">
        <Kpi label="Build steps" value={order.length} />
        <Kpi label="Parse attempts" value={details.healing_attempts ?? '—'} />
        <Kpi label="Warehouse" value={details.target_warehouse ?? '—'} />
        <Kpi
          label="Breaking changes"
          value={breaking.length}
          tone={breaking.length > 0 ? 'bad' : undefined}
        />
      </div>
      <StageErrors trace={trace} />

      <Section
        title="DAG build order"
        actions={
          <button type="button" className="ide-btn ide-btn-ghost" onClick={onOpenLineage}>
            <Share2 size={13} />
            <span>Inspect in Lineage</span>
          </button>
        }
      >
        {order.length > 0 ? (
          <div className="review-chips">
            {order.map((node, i) => (
              <React.Fragment key={node}>
                {i > 0 && <ArrowRight size={11} className="review-chip-arrow" />}
                <code className="review-chip">{node}</code>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <span className="diag-muted">The build order appears once Stage 2 has run.</span>
        )}
      </Section>

      <DataTable
        title="Materializations"
        columns={[
          { key: 'model', header: 'Model', render: (m) => <code>{m.model}</code> },
          {
            key: 'layer',
            header: 'Layer',
            width: '120px',
            render: (m) => <span className="ide-badge badge-info">{m.layer}</span>,
          },
          {
            key: 'materialization',
            header: 'Materialization',
            render: (m) => <span className="ide-badge badge-strategy">{m.materialization}</span>,
          },
        ]}
        rows={materializations}
      />

      <Section
        title="Schedule-as-Code"
        actions={
          <button type="button" className="ide-btn ide-btn-ghost" onClick={onOpenSchedules}>
            <CalendarClock size={13} />
            <span>Schedule Studio</span>
          </button>
        }
      >
        {scheduleFiles.length > 0 ? (
          <ul className="review-files">
            {scheduleFiles.map((path) => (
              <li key={path}>
                <FileCode2
                  size={13}
                  className={path.endsWith('.py') ? 'tab-icon--py' : 'tab-icon--yaml'}
                />
                <code className="wrap-anywhere">{path}</code>
                <button
                  type="button"
                  className="ide-btn ide-btn-ghost"
                  onClick={() => onOpenArtifact(path)}
                >
                  <ExternalLink size={12} />
                  <span>Open</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="diag-muted">
            No orchestration files: add a schedule to generate an Airflow DAG or GitHub Actions
            workflow.
          </span>
        )}
      </Section>

      {breaking.length > 0 && (
        <DataTable
          title="Breaking Schema Changes"
          columns={[
            { key: 'model_name', header: 'Model', render: (r) => <code>{r.model_name}</code> },
            { key: 'change_type', header: 'Change', render: (r) => <span>{r.change_type}</span> },
            {
              key: 'description',
              header: 'Description',
              render: (r) => <span className="wrap-anywhere">{r.description}</span>,
            },
          ]}
          rows={breaking}
        />
      )}
    </>
  );
};

const SqlStage: React.FC<{
  trace: StageTrace | null;
  onOpenArtifact: (path: string) => void;
}> = ({ trace, onOpenArtifact }) => {
  const details = trace?.details ?? {};
  const violations = details.lint_violations ?? [];
  const unitTests = details.unit_tests;
  const sqlFiles: string[] = details.generated_sql_files ?? [];
  const parseOnly = details.dbt_validation === 'parse+lint';

  return (
    <>
      <div className="review-kpis">
        <Kpi
          label="SQL Linter"
          value={trace ? (details.lint_passed ? 'Passed' : `${violations.length} issues`) : '—'}
          tone={trace ? (details.lint_passed ? 'ok' : 'bad') : undefined}
        />
        <Kpi label="Models checked" value={details.lint_models_checked ?? '—'} />
        <Kpi
          label="Unit tests"
          value={
            parseOnly ? 'Parse only' : unitTests ? `${unitTests.passed}/${unitTests.total}` : '—'
          }
          tone={unitTests ? (unitTests.failed + unitTests.error === 0 ? 'ok' : 'bad') : undefined}
        />
        <Kpi label="Dialect" value={details.target_dialect ?? '—'} />
      </div>
      <StageErrors trace={trace} />

      <Section
        title={`Generated SQL · ${sqlFiles.length} model${sqlFiles.length === 1 ? '' : 's'}`}
        actions={
          sqlFiles.length > 0 && (
            <button
              type="button"
              className="ide-btn ide-btn-ghost"
              onClick={() => sqlFiles[0] && onOpenArtifact(sqlFiles[0])}
            >
              <FileCode2 size={13} />
              <span>Open SQL in Files</span>
            </button>
          )
        }
      >
        {sqlFiles.length > 0 ? (
          <ul className="review-files">
            {sqlFiles.map((path) => (
              <li key={path}>
                <FileCode2 size={13} className="tab-icon--sql" />
                <code className="wrap-anywhere">{path}</code>
                <button
                  type="button"
                  className="ide-btn ide-btn-ghost"
                  onClick={() => onOpenArtifact(path)}
                >
                  <ExternalLink size={12} />
                  <span>Open</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="diag-muted">SQL is generated when Stage 3 runs.</span>
        )}
      </Section>

      {violations.length > 0 && (
        <DataTable
          title="Linter Violations"
          badge={<span className="ide-badge badge-failed">{violations.length} issues</span>}
          columns={[
            { key: 'model_name', header: 'Model', render: (v) => <code>{v.model_name}</code> },
            { key: 'rule', header: 'Rule', render: (v) => <code>{v.rule}</code> },
            {
              key: 'message',
              header: 'Message',
              render: (v) => <span className="wrap-anywhere">{v.message}</span>,
            },
          ]}
          rows={violations}
        />
      )}

      <DataTable
        title="dbt Unit Tests"
        badge={
          unitTests ? (
            <span
              className={`ide-badge ${
                unitTests.failed + unitTests.error === 0 ? 'badge-passed' : 'badge-failed'
              }`}
            >
              {unitTests.passed}/{unitTests.total} passed
            </span>
          ) : undefined
        }
        columns={[
          { key: 'name', header: 'Unit test', render: (u) => <code>{u.name}</code> },
          { key: 'model', header: 'Model', render: (u) => <code>{u.model}</code> },
          {
            key: 'status',
            header: 'Result',
            width: '92px',
            render: (u) => (
              <span
                className={`ide-badge ${
                  u.status === 'pass'
                    ? 'badge-passed'
                    : u.status === 'skipped'
                      ? 'badge-skipped'
                      : 'badge-failed'
                }`}
              >
                {u.status}
              </span>
            ),
          },
          {
            key: 'message',
            header: 'Message',
            render: (u) => <span className="diag-muted wrap-anywhere">{u.message || 'OK'}</span>,
          },
        ]}
        rows={unitTests?.results ?? []}
        emptyMessage={
          parseOnly
            ? 'Cloud warehouses are verified with dbt parse + SQL linter (no sandbox unit tests).'
            : 'No unit test results yet.'
        }
      />
    </>
  );
};

const ApprovalTrail: React.FC<{ records: StageApprovalRecord[] }> = ({ records }) => (
  <DataTable
    title="HITL Approval Trail"
    columns={[
      {
        key: 'stage',
        header: 'Stage',
        width: '120px',
        render: (r) => (
          <span>
            {r.stage}. {r.stage_name}
          </span>
        ),
      },
      {
        key: 'decision',
        header: 'Decision',
        width: '100px',
        render: (r) => (
          <span
            className={`ide-badge ${r.decision === 'APPROVED' ? 'badge-passed' : 'badge-failed'}`}
          >
            {r.decision}
          </span>
        ),
      },
      { key: 'actor', header: 'Actor', render: (r) => <code>{r.actor_id}</code> },
      { key: 'role', header: 'Role', width: '100px', render: (r) => roleLabel(r.actor_role) },
      {
        key: 'chain',
        header: 'Upstream Chain',
        render: (r) => (
          <span className="diag-muted wrap-anywhere">
            {r.upstream_chain.length ? r.upstream_chain.join(' → ') : 'direct'}
          </span>
        ),
      },
      {
        key: 'note',
        header: 'Note',
        render: (r) => <span className="wrap-anywhere">{r.note || '—'}</span>,
      },
      {
        key: 'timestamp',
        header: 'Timestamp',
        width: '130px',
        render: (r) => <span className="diag-muted">{formatTimestamp(r.timestamp)}</span>,
      },
    ]}
    rows={records}
    emptyMessage="No sign-offs yet. Step-by-step runs record every stage decision here."
  />
);

const ReleaseStage: React.FC<{
  report: ExecutionReport;
  actor: ActorContext;
  busy: boolean;
  awaiting: boolean;
  locked: boolean;
  targetBranch: string;
  onChangeTargetBranch: (value: string) => void;
  onRequestPromotion: () => void;
}> = ({
  report,
  actor,
  busy,
  awaiting,
  locked,
  targetBranch,
  onChangeTargetBranch,
  onRequestPromotion,
}) => {
  const gate4 = report.gate_4 ?? null;
  const pullRequest = getStage4PullRequest(report);
  const eligibility = getStage4Eligibility(report);
  const stage3Done = ['PASSED', 'APPROVED'].includes(stageState(report, 3));
  const schedules = report.schedule_previews ?? [];
  const releaseFiles: string[] = gate4?.details?.release_files ?? pullRequest?.files_changed ?? [];
  const canOfferRequest = stage3Done && eligibility.canRequest;

  return (
    <>
      <div className="review-kpis">
        <Kpi
          label="Promotion"
          value={STATE_LABELS[stageState(report, 4)]}
          tone={
            eligibility.status === 'PROMOTED'
              ? 'ok'
              : eligibility.status === 'REJECTED'
                ? 'bad'
                : eligibility.status === 'PENDING_APPROVAL'
                  ? 'warn'
                  : undefined
          }
        />
        <Kpi label="Target" value={gate4?.details?.target_warehouse ?? report.warehouse ?? '—'} />
        <Kpi
          label="Release commit"
          value={pullRequest?.commit_sha ? <code>{pullRequest.commit_sha.slice(0, 10)}</code> : '—'}
        />
        <Kpi label="Release files" value={releaseFiles.length || '—'} />
      </div>
      <StageErrors trace={gate4} />

      {canOfferRequest && (
        <div className="review-callout">
          <Send size={14} />
          <span>
            Stages 1-3 passed. Request promotion to put this release in front of an admin.
          </span>
          <GuardedButton
            allowed={actor.permissions.can_request_promotion}
            deniedReason={DENIED_REASONS.can_request_promotion}
            className="ide-btn"
            onClick={onRequestPromotion}
            disabled={busy}
          >
            <Send size={13} />
            <span>Request promotion</span>
          </GuardedButton>
        </div>
      )}

      <ApprovalTrail records={report.stage_approvals ?? []} />

      <div className="review-release-row">
        <label className="review-field">
          <span className="review-field-label">Target branch</span>
          <input
            className="text-input text-input--mono"
            value={targetBranch}
            onChange={(e) => onChangeTargetBranch(e.target.value)}
            placeholder="main"
            disabled={!awaiting || locked || busy}
            aria-label="Release pull request target branch"
            spellCheck={false}
          />
        </label>
        <div className="review-field">
          <span className="review-field-label">Schedules</span>
          <span
            className="review-schedule-chip"
            title={schedules.map((s) => s.human_summary).join('\n')}
          >
            <CalendarClock size={12} />
            {schedules[0]
              ? `${schedules.length} · ${schedules[0].human_summary || schedules[0].cron}`
              : 'None'}
          </span>
        </div>
        {pullRequest && (
          <div className="review-field">
            <span className="review-field-label">Pull request</span>
            <span
              className="review-schedule-chip"
              title={`${pullRequest.branch_name} → ${pullRequest.base_branch}`}
            >
              <GitPullRequest size={12} />
              <code className="wrap-anywhere">
                {pullRequest.branch_name} → {pullRequest.base_branch}
              </code>
            </span>
          </div>
        )}
      </div>

      <Section title="PR_SUMMARY.md">
        {pullRequest?.pr_body ? (
          <pre className="review-pr">{pullRequest.pr_body}</pre>
        ) : (
          <span className="diag-muted">
            {awaiting
              ? 'PR_SUMMARY.md (with the approval trail and scheduled orchestration tables) is generated when an admin approves the release.'
              : 'The release summary appears here after the release is approved.'}
          </span>
        )}
      </Section>
    </>
  );
};

// ------------------------------------------------------------------ panel

/**
 * Review view: what each stage produced, and (for the stage awaiting approval) a sticky decision
 * footer. Keyed by the parent on execution + stage, so the note and branch inputs start fresh.
 */
export const StageReviewPanel: React.FC<StageReviewPanelProps> = ({
  report,
  planner,
  actor,
  stage,
  busy,
  error,
  runError,
  onDecide,
  onRequestPromotion,
  onRun,
  canRun,
  onOpenLineage,
  onOpenArtifact,
  onOpenSchedules,
}) => {
  const [note, setNote] = useState('');
  const [targetBranch, setTargetBranch] = useState('main');

  if (!report) {
    return (
      <div className="review-pane">
        <div className={`review-progress ${busy ? 'is-active' : ''}`} aria-hidden="true" />
        <div className="review-empty">
          <div className="review-empty-icon">
            <Play size={18} />
          </div>
          <strong>No runs yet</strong>
          <span>
            Run the pipeline step by step: each stage pauses here for inspection and an explicit
            sign-off before the next one starts.
          </span>
          {runError && <span className="review-text-bad wrap-anywhere">{runError}</span>}
          <GuardedButton
            allowed={actor.permissions.can_run_pipeline}
            deniedReason={DENIED_REASONS.can_run_pipeline}
            className="ide-btn ide-btn-primary"
            onClick={onRun}
            disabled={!canRun || busy}
          >
            <Play size={12} fill="currentColor" />
            <span>Run step by step</span>
          </GuardedButton>
        </div>
      </div>
    );
  }

  const meta = stageMeta(stage);
  const state = stageState(report, stage);
  const tone = stageTone(state);
  const trace = findStageTrace(report, stage);
  const awaitingNow = awaitingStage(report) === stage;
  const warehouse = report.warehouse ?? planner?.warehouse ?? 'duckdb';
  const lockReason = decisionLockReason(actor, stage, warehouse);
  const decision = lastDecision(report, stage);
  const headline = pipelineHeadline(report);

  const decide = (choice: StageDecision) =>
    onDecide({ stage, decision: choice, note, targetBranch: targetBranch.trim() || 'main' });

  const idleFooter = (() => {
    if (decision) {
      return `${decision.decision === 'APPROVED' ? 'Approved' : 'Rejected'} by ${decision.actor_id} (${roleLabel(
        decision.actor_role
      )}) · ${formatTimestamp(decision.timestamp)}${decision.note ? ` · “${decision.note}”` : ''}`;
    }
    switch (state) {
      case 'NOT_STARTED':
        return stage === 1
          ? 'Press Run to start.'
          : stage === 4
            ? 'Stage 4 opens once Stage 3 is approved.'
            : `Runs after Stage ${stage - 1} is approved.`;
      case 'FAILED':
        return 'This stage failed: fix planner.json and run again.';
      case 'REJECTED':
        return 'Rejected: edit planner.json and run again.';
      case 'PASSED':
        return report.hitl_mode ? 'Passed.' : 'Passed in an auto-run (no sign-off required).';
      default:
        return STATE_LABELS[state];
    }
  })();

  return (
    <div className="review-pane">
      <div className={`review-progress ${busy ? 'is-active' : ''}`} aria-hidden="true" />

      <div className="review-scroll">
        <header className="review-head">
          <div className="review-head-main">
            <span className="review-eyebrow">
              Stage {stage} of 4 ·{' '}
              <span className={`review-headline review-headline--${headline.tone}`}>
                {headline.label}
              </span>
            </span>
            <h2 className="review-title">
              {meta.title}
              <span className={`review-state review-state--${tone}`}>{STATE_LABELS[state]}</span>
            </h2>
            <p className="review-hint">{meta.reviewHint}</p>
          </div>
          {trace && trace.duration_ms > 0 && (
            <span className="review-duration">
              {(trace.duration_ms / 1000).toFixed(trace.duration_ms < 10000 ? 1 : 0)} s
            </span>
          )}
        </header>

        {runError && (
          <div className="review-errors" role="alert">
            <ShieldAlert size={14} />
            <pre className="wrap-anywhere">{runError}</pre>
          </div>
        )}

        {stage === 1 && <ContractStage report={report} trace={trace} actor={actor} />}
        {stage === 2 && (
          <ArchitectureStage
            trace={trace}
            planner={planner}
            onOpenLineage={onOpenLineage}
            onOpenArtifact={onOpenArtifact}
            onOpenSchedules={onOpenSchedules}
          />
        )}
        {stage === 3 && <SqlStage trace={trace} onOpenArtifact={onOpenArtifact} />}
        {stage === 4 && (
          <ReleaseStage
            report={report}
            actor={actor}
            busy={busy}
            awaiting={awaitingNow}
            locked={lockReason !== null}
            targetBranch={targetBranch}
            onChangeTargetBranch={setTargetBranch}
            onRequestPromotion={onRequestPromotion}
          />
        )}
      </div>

      <footer className={`review-footer ${awaitingNow ? 'review-footer--decide' : ''}`}>
        {awaitingNow ? (
          <>
            <input
              className="text-input review-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                lockReason
                  ? 'Only an authorized reviewer can sign off'
                  : 'Add a review note (optional)'
              }
              disabled={lockReason !== null || busy}
              aria-label="Review note"
              maxLength={2000}
            />
            {error && (
              <span className="review-footer-error wrap-anywhere" role="alert" title={error}>
                {error}
              </span>
            )}
            {lockReason && (
              <span className="review-lock" title={lockReason}>
                <Lock size={11} />
                {lockReason}
              </span>
            )}
            <button
              type="button"
              className="ide-btn ide-btn-danger"
              onClick={() => decide('reject')}
              disabled={lockReason !== null || busy}
              title={lockReason ?? 'Reject this stage and return to the editor'}
            >
              {stage === 4 ? <X size={13} /> : <Pencil size={13} />}
              <span>{stage === 4 ? 'Reject' : 'Reject & Edit'}</span>
            </button>
            <button
              type="button"
              className="ide-btn ide-btn-primary review-approve"
              onClick={() => decide('approve')}
              disabled={lockReason !== null || busy}
              title={lockReason ?? undefined}
            >
              {stage === 4 ? <Rocket size={13} /> : <Check size={13} />}
              <span>
                {busy ? 'Working…' : stage === 4 ? 'Approve & Promote' : 'Approve & Continue'}
              </span>
              {stage < 4 && !busy && <ArrowRight size={13} />}
            </button>
          </>
        ) : (
          <>
            <span className={`review-footer-status review-footer-status--${tone}`}>
              {idleFooter}
            </span>
            {error && (
              <span className="review-footer-error wrap-anywhere" role="alert" title={error}>
                {error}
              </span>
            )}
          </>
        )}
      </footer>
    </div>
  );
};
