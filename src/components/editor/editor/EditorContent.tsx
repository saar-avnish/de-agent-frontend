import React from 'react';
import MonacoEditor, { OnMount } from '@monaco-editor/react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  Lock,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_MONACO_OPTIONS,
  DE_AGENT_THEME_NAME,
  defineDeAgentTheme,
} from '../../../config/monaco';
import {
  EditorTab,
  ExecutionReport,
  LineageNodeData,
  ModelSpec,
  PlannerContract,
  StageTrace,
  WorkspaceFile,
  WorkspaceViewMode,
} from '../../../types';
import { BLUEPRINT_FILE_PATH, PROFILES_FILE_PATH } from '../../main/Sidebar';
import { DataTable, DataTableColumn } from '../DataTable';
import { GraphView, inferStrategyInfo } from '../GraphView';
import { LineageGraph } from '../LineageGraph';
import { Stage4ApprovalCard } from './Stage4ApprovalCard';
import { ProfilesEditorControls, Stage4Controls } from './types';

interface EditorContentProps {
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  lineageSubMode: 'project' | 'model';
  planner: PlannerContract | null;
  plannerJsonError: string | null;
  report: ExecutionReport | null;
  runError: string | null;
  artifacts: WorkspaceFile[];
  selectedNodeId: string | null;
  focusedModelName: string | null;
  inspectorToggle: React.ReactNode;
  profiles: ProfilesEditorControls;
  stage4: Stage4Controls;
  onChangePlannerText: (text: string) => void;
  onChangeLineageSubMode: (subMode: 'project' | 'model') => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  onFocusModelLineage: (modelName: string) => void;
  onOpenLogsModal: () => void;
  onOpenArtifactPath?: (filePath: string) => void;
}

const PII_MASK = '***MASKED***';

interface PiiRow {
  model: string;
  column: string;
  pii_type: string;
}

interface SqlLintViolationRow {
  model_name: string;
  layer: string;
  rule: string;
  message: string;
}

interface UnitTestResultRow {
  unique_id: string;
  name: string;
  model: string;
  status: string;
  execution_time: number;
  message: string;
}

interface SqlPreviewCard {
  modelName: string;
  filePath: string;
  sql: string;
}

export const EditorContent: React.FC<EditorContentProps> = ({
  activeTab,
  viewMode,
  lineageSubMode,
  planner,
  plannerJsonError,
  report,
  runError,
  artifacts,
  selectedNodeId,
  focusedModelName,
  inspectorToggle,
  profiles,
  stage4,
  onChangePlannerText,
  onChangeLineageSubMode,
  onSelectNode,
  onClearSelection,
  onFocusModelLineage,
  onOpenLogsModal,
  onOpenArtifactPath,
}) => {
  // Synchronous view of the tab the user is on *right now*. Updated inline during
  // render (not in an effect) so a Monaco onChange fired mid tab-switch can never
  // observe the previous tab's path through a stale closure.
  const activePathRef = React.useRef<string>(activeTab.path);
  activePathRef.current = activeTab.path;
  const editorRef = React.useRef<Parameters<OnMount>[0] | null>(null);

  const handleMonacoMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    defineDeAgentTheme(monaco);
    monaco.editor.setTheme(DE_AGENT_THEME_NAME);
  };

  if (viewMode === 'lineage') {
    return (
      <div className="editor-content-pane">
        {lineageSubMode === 'model' ? (
          <LineageGraph
            planner={planner}
            report={report}
            focusedModelName={focusedModelName}
            selectedNodeId={selectedNodeId}
            onChangeFocusedModel={onFocusModelLineage}
            onBackToFullDag={() => onChangeLineageSubMode('project')}
            onSelectNode={onSelectNode}
            onClearSelection={onClearSelection}
            toolbarEnd={inspectorToggle}
          />
        ) : (
          <GraphView
            planner={planner}
            report={report}
            selectedNodeId={selectedNodeId}
            onSelectNode={onSelectNode}
            onClearSelection={onClearSelection}
            toolbarEnd={inspectorToggle}
            onFocusModelLineage={(modelName) => {
              onFocusModelLineage(modelName);
              onChangeLineageSubMode('model');
            }}
          />
        )}
      </div>
    );
  }

  if (viewMode === 'diagnostics') {
    const stage1 = report?.stages.find((s) => s.stage_name.includes('Stage 1:'));
    const stage2 = report?.stages.find((s) => s.stage_name.includes('Stage 2:'));
    const stage3 = report?.gate_3 || report?.stages.find((s) => s.stage_name.includes('Stage 3:'));
    const piiRows: PiiRow[] = stage1?.details?.pii_governance || [];
    // Backend redacts PII for roles without can_view_unmasked_pii (viewer / contributor).
    const piiMasked =
      !stage4.actor.permissions.can_view_unmasked_pii ||
      Boolean(stage1?.details?.pii_masked) ||
      piiRows.some((r) => r.column === PII_MASK || r.pii_type === PII_MASK);
    const topologicalOrder: string[] = stage2?.details?.topological_order || [];
    const blastChanges: Array<{ model_name: string; change_type: string; description: string }> =
      stage2?.details?.blast_radius?.changes || [];

    const lintViolations: SqlLintViolationRow[] = stage3?.details?.lint_violations || [];
    const unitTestSummary = stage3?.details?.unit_tests as
      | {
          total: number;
          passed: number;
          failed: number;
          error: number;
          skipped: number;
          results: UnitTestResultRow[];
        }
      | undefined;
    const unitTestRows: UnitTestResultRow[] = unitTestSummary?.results || [];

    const generatedSqlFiles: string[] = stage3?.details?.generated_sql_files || [];
    const generatedSqlMap: Record<string, string> = stage3?.details?.generated_sql || {};
    const sqlPreviewCards: SqlPreviewCard[] =
      generatedSqlFiles.length > 0
        ? generatedSqlFiles.map((filePath) => {
            const stem = (filePath.split('/').pop() || '').replace(/\.sql$/i, '');
            const artifactMatch = artifacts.find(
              (a) => a.path.replace(/\\/g, '/') === filePath
            );
            return {
              modelName: stem,
              filePath,
              sql: generatedSqlMap[stem] || artifactMatch?.content || '',
            };
          })
        : artifacts
            .filter((a) => a.path.toLowerCase().endsWith('.sql') && a.path.includes('models/'))
            .map((a) => ({
              modelName: a.name.replace(/\.sql$/i, ''),
              filePath: a.path.replace(/\\/g, '/'),
              sql: a.content,
            }));

    const stageColumns: DataTableColumn<StageTrace>[] = [
      {
        key: 'stage_name',
        header: 'Check',
        render: (row) => <strong className="wrap-anywhere">{row.stage_name}</strong>,
      },
      {
        key: 'status',
        header: 'Status',
        width: '100px',
        render: (row) => (
          <span className={`ide-badge badge-${row.status.toLowerCase()}`}>{row.status}</span>
        ),
      },
      {
        key: 'duration_ms',
        header: 'Duration',
        width: '100px',
        render: (row) => <code>{row.duration_ms} ms</code>,
      },
      {
        key: 'summary',
        header: 'Summary',
        render: (row) => {
          if (row.errors.length > 0) {
            return <span className="diag-err-inline wrap-anywhere">{row.errors[0]}</span>;
          }
          if (row.stage_name.includes('Stage 1:')) {
            return (
              <span className="diag-muted">
                Models: {row.details?.models_count ?? 0} · Sources: {row.details?.sources_count ?? 0} · PII: {row.details?.pii_columns_detected ?? 0}
              </span>
            );
          }
          if (row.stage_name.includes('Stage 4:')) {
            const approval = row.details?.approval;
            return (
              <span className="diag-muted">
                Approved by: {approval?.approved_by ?? '—'} ({approval?.role ?? '—'}) · Target:{' '}
                {row.details?.target_warehouse ?? '—'} · Branch:{' '}
                {row.details?.pull_request?.branch_name ?? '—'}
              </span>
            );
          }
          if (row.stage_name.includes('Stage 3:')) {
            const ut = row.details?.unit_tests;
            return (
              <span className="diag-muted">
                Dialect: {row.details?.target_dialect || 'duckdb'} · SQL Linter:{' '}
                {row.details?.lint_passed ? 'passed' : 'failed'} · Unit tests:{' '}
                {ut ? `${ut.passed}/${ut.total}` : '0/0'}
              </span>
            );
          }
          return (
            <span className="diag-muted">
              Parse attempts: {row.details?.healing_attempts ?? 0} · Order: {(row.details?.topological_order || []).length} models
            </span>
          );
        },
      },
    ];

    const modelColumns: DataTableColumn<ModelSpec>[] = [
      {
        key: 'name',
        header: 'Model',
        render: (m) => <code>{m.name}</code>,
      },
      {
        key: 'layer',
        header: 'Layer',
        width: '110px',
        render: (m) => <span className="ide-badge badge-info">{m.layer}</span>,
      },
      {
        key: 'strategy',
        header: 'Materialization',
        render: (m) => {
          const info = inferStrategyInfo(m);
          return (
            <span className="ide-badge badge-strategy">
              {info.strategyName} ({info.materialization})
            </span>
          );
        },
      },
      {
        key: 'rows',
        header: 'Rows',
        width: '100px',
        render: (m) => (m.estimated_row_count ?? m.row_count ?? 0).toLocaleString(),
      },
      {
        key: 'grain',
        header: 'Grain',
        render: (m) => <code>[{m.grain?.join(', ')}]</code>,
      },
    ];

    const stage3Passed = stage3?.status === 'PASSED';
    const unitTestsLabel =
      stage3?.details?.dbt_validation === 'parse+lint'
        ? 'Parse only (cloud)'
        : unitTestSummary
          ? `${unitTestSummary.passed} / ${unitTestSummary.total} passed`
          : '—';

    let headline = 'No runs yet';
    let subline = 'Press Run to validate planner.json, build the graph, generate SQL and run unit tests.';
    if (report) {
      headline = report.success
        ? report.promotion_status === 'PROMOTED'
          ? 'Promoted to production'
          : 'All checks passed'
        : report.short_circuited
          ? 'Run stopped at a failing check'
          : 'Run failed';
      subline = `${report.project_name} · ${report.execution_id} · ${new Date(report.timestamp).toLocaleString()}`;
    }

    return (
      <div className="editor-content-pane">
        <div className="checks-toolbar">
          <span className="checks-toolbar-title">Checks</span>
          <div className="checks-toolbar-actions">
            <button type="button" className="ide-btn ide-btn-ghost" onClick={onOpenLogsModal}>
              <Terminal size={13} />
              <span>Logs</span>
            </button>
            <span className="toolbar-divider" aria-hidden="true" />
            {inspectorToggle}
          </div>
        </div>

        <div className="editor-diagnostics-scroll">
          <div className="diag-top-banner">
            <div className="diag-banner-left">
              {report ? (
                report.success ? (
                  <CheckCircle2 size={18} className="diag-icon--ok" />
                ) : (
                  <XCircle size={18} className="diag-icon--err" />
                )
              ) : (
                <AlertCircle size={18} className="diag-icon--muted" />
              )}
              <div>
                <strong>{headline}</strong>
                <span className="wrap-anywhere">{subline}</span>
              </div>
            </div>
          </div>

          {runError && (
            <div className="diag-errors-panel">
              <div className="diag-errors-title">Run request failed</div>
              <pre className="diag-error-pre wrap-anywhere">{runError}</pre>
            </div>
          )}

          {stage3 && (
            <div className="diag-stage3-card">
              <div className="diag-stage3-header">
                <div className="diag-stage3-title">
                  <ShieldCheck size={15} className={stage3Passed ? 'diag-icon--ok' : 'diag-icon--err'} />
                  <span>SQL &amp; Tests</span>
                </div>
                <span className={`ide-badge badge-${stage3.status.toLowerCase()}`}>
                  {stage3.status} · {stage3.duration_ms} ms
                </span>
              </div>

              <div className="diag-stage3-metrics">
                <div className="diag-stage3-metric">
                  <span className="diag-stage3-metric-label">SQL Linter ({stage3.details?.target_dialect || 'duckdb'})</span>
                  <span className="diag-stage3-metric-value">
                    {stage3.details?.lint_passed
                      ? `Passed · ${stage3.details?.lint_models_checked ?? 0} models`
                      : `${lintViolations.length} issue${lintViolations.length === 1 ? '' : 's'}`}
                  </span>
                </div>
                <div className="diag-stage3-metric">
                  <span className="diag-stage3-metric-label">dbt unit tests</span>
                  <span className="diag-stage3-metric-value">{unitTestsLabel}</span>
                </div>
                <div className="diag-stage3-metric">
                  <span className="diag-stage3-metric-label">Sandbox tables seeded</span>
                  <span className="diag-stage3-metric-value">{stage3.details?.sandbox_seeded_tables ?? 0}</span>
                </div>
                <div className="diag-stage3-metric">
                  <span className="diag-stage3-metric-label">Generated SQL models</span>
                  <span className="diag-stage3-metric-value">{sqlPreviewCards.length}</span>
                </div>
              </div>
            </div>
          )}

          <Stage4ApprovalCard report={report} stage4={stage4} />

          {report && report.stages.some((s) => s.errors.length > 0) && (
            <div className="diag-errors-panel">
              <div className="diag-errors-title">Errors</div>
              {report.stages
                .filter((s) => s.errors.length > 0)
                .map((s) => (
                  <div key={s.stage_name} className="diag-error-group">
                    <div className="diag-error-stage">{s.stage_name}</div>
                    {s.errors.map((err, i) => (
                      <pre key={i} className="diag-error-pre wrap-anywhere">
                        {err}
                      </pre>
                    ))}
                  </div>
                ))}
            </div>
          )}

          {lintViolations.length > 0 && (
            <DataTable
              title="SQL Linter Violations"
              badge={<span className="ide-badge badge-failed">{lintViolations.length} issues</span>}
              columns={[
                { key: 'model_name', header: 'Model', render: (v) => <code>{v.model_name}</code> },
                {
                  key: 'layer',
                  header: 'Layer',
                  width: '100px',
                  render: (v) => <span className="ide-badge badge-info">{v.layer}</span>,
                },
                { key: 'rule', header: 'Rule', render: (v) => <code>{v.rule}</code> },
                {
                  key: 'message',
                  header: 'Message',
                  render: (v) => <span className="wrap-anywhere">{v.message}</span>,
                },
              ]}
              rows={lintViolations}
            />
          )}

          {piiRows.length > 0 && (
            <DataTable
              title="PII Governance"
              badge={
                <span className="diag-badge-row">
                  {piiMasked && (
                    <span
                      className="ide-badge badge-masked"
                      title="Column names and PII classifications are redacted for your role (Viewer / Contributor). Maintainer or Admin sees unmasked values."
                    >
                      <Lock size={10} /> PII Masked (Role Policy)
                    </span>
                  )}
                  <span className="ide-badge badge-pii">{piiRows.length} PII cols</span>
                </span>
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
            />
          )}

          {blastChanges.length > 0 && (
            <DataTable
              title="Breaking Schema Changes"
              badge={<span className="ide-badge badge-failed">{blastChanges.length} breaking</span>}
              columns={[
                { key: 'model_name', header: 'Model', render: (r) => <code>{r.model_name}</code> },
                { key: 'change_type', header: 'Change', render: (r) => <span>{r.change_type}</span> },
                {
                  key: 'description',
                  header: 'Description',
                  render: (r) => <span className="wrap-anywhere">{r.description}</span>,
                },
              ]}
              rows={blastChanges}
            />
          )}

          {unitTestRows.length > 0 && (
            <DataTable
              title="dbt Unit Tests"
              badge={
                <span
                  className={`ide-badge ${
                    (unitTestSummary?.failed || 0) + (unitTestSummary?.error || 0) === 0
                      ? 'badge-passed'
                      : 'badge-failed'
                  }`}
                >
                  {unitTestSummary?.passed ?? 0}/{unitTestRows.length} passed
                </span>
              }
              columns={[
                { key: 'name', header: 'Unit test', render: (u) => <code>{u.name}</code> },
                { key: 'model', header: 'Model', render: (u) => <code>{u.model}</code> },
                {
                  key: 'status',
                  header: 'Result',
                  width: '100px',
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
                      {u.status.toUpperCase()}
                    </span>
                  ),
                },
                {
                  key: 'execution_time',
                  header: 'Duration',
                  width: '100px',
                  render: (u) => <code>{u.execution_time}s</code>,
                },
                {
                  key: 'message',
                  header: 'Message',
                  render: (u) => <span className="diag-muted wrap-anywhere">{u.message || 'OK'}</span>,
                },
              ]}
              rows={unitTestRows}
            />
          )}

          {(report || (planner?.models?.length ?? 0) > 0) && (
            <details className="checks-details">
              <summary>
                <span>Run details</span>
                <span className="diag-muted">
                  {report ? `${report.stages.length} checks · ` : ''}
                  {planner?.models?.length ?? 0} models
                  {sqlPreviewCards.length > 0 ? ` · ${sqlPreviewCards.length} SQL files` : ''}
                </span>
              </summary>
              <div className="checks-details-body">
                {report && (
                  <DataTable
                    title="Check Trace"
                    badge={
                      <span className={`ide-badge ${report.success ? 'badge-passed' : 'badge-failed'}`}>
                        {report.stages.length} checks
                      </span>
                    }
                    columns={stageColumns}
                    rows={report.stages}
                  />
                )}

                {topologicalOrder.length > 0 && (
                  <div className="diag-topo-card">
                    <div className="diag-topo-title">Build Order</div>
                    <div className="diag-topo-chips">
                      {topologicalOrder.map((node, i) => (
                        <React.Fragment key={node}>
                          {i > 0 && <span className="diag-topo-arrow">&rarr;</span>}
                          <span className="ide-badge badge-neutral" style={{ textTransform: 'none' }}>
                            {node}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                <DataTable
                  title="Models"
                  badge={<span className="ide-badge badge-info">{planner?.models?.length ?? 0} models</span>}
                  columns={modelColumns}
                  rows={planner?.models || []}
                  emptyMessage="No models parsed from planner.json."
                />

                {sqlPreviewCards.length > 0 && (
                  <div className="diag-sql-cards">
                    <div className="diag-topo-title">Generated SQL</div>
                    {sqlPreviewCards.map((card) => (
                      <div key={card.filePath} className="diag-sql-card">
                        <div className="diag-sql-card-header">
                          <div className="diag-sql-card-meta">
                            <FileCode2 size={14} className="tab-icon--sql" />
                            <span className="diag-sql-card-path">{card.filePath}</span>
                          </div>
                          {onOpenArtifactPath && (
                            <button
                              type="button"
                              className="ide-btn ide-btn-ghost"
                              onClick={() => onOpenArtifactPath(card.filePath)}
                            >
                              <ExternalLink size={12} />
                              <span>Open</span>
                            </button>
                          )}
                        </div>
                        <pre className="diag-sql-preview">{card.sql}</pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </details>
          )}
        </div>
      </div>
    );
  }

  // Default Mode: 'code' (Monaco Editor)
  const isBlueprint = activeTab.path === BLUEPRINT_FILE_PATH;
  const isEditableProfiles =
    activeTab.path === PROFILES_FILE_PATH && profiles.canEdit && !activeTab.isReadOnly;
  const isEditable = (isBlueprint || isEditableProfiles) && !activeTab.isReadOnly;

  return (
    <div className="editor-content-pane">
      {isBlueprint && plannerJsonError && (
        <div className="editor-syntax-banner">
          <AlertCircle size={14} />
          <span className="wrap-anywhere">JSON Syntax Error: {plannerJsonError}</span>
        </div>
      )}

      <div className="editor-monaco-box">
        <MonacoEditor
          key={activeTab.path}
          height="100%"
          width="100%"
          path={activeTab.path}
          language={activeTab.language}
          value={activeTab.content}
          theme={DE_AGENT_THEME_NAME}
          beforeMount={defineDeAgentTheme}
          onMount={handleMonacoMount}
          onChange={(val, ev) => {
            // Programmatic setValue (tab/artifact sync) arrives as a flush: never a user edit.
            if (val === undefined || ev?.isFlush) return;
            // The edit must come from the model of the tab that is active right now.
            const modelPath = editorRef.current?.getModel()?.uri?.path?.replace(/^\/+/, '');
            const activePath = activePathRef.current;
            if (!modelPath || modelPath !== activePath) return;
            if (modelPath === BLUEPRINT_FILE_PATH && activePath === BLUEPRINT_FILE_PATH) {
              if (isBlueprint && isEditable) onChangePlannerText(val);
            } else if (modelPath === PROFILES_FILE_PATH && activePath === PROFILES_FILE_PATH) {
              if (isEditableProfiles) profiles.onChange(val);
            }
          }}
          options={{
            ...DEFAULT_MONACO_OPTIONS,
            readOnly: !isEditable,
            readOnlyMessage: {
              value: isBlueprint
                ? 'planner.json is read-only for your role.'
                : activeTab.path === PROFILES_FILE_PATH
                  ? 'profiles.yml is editable by Maintainer and Admin roles only.'
                  : 'Generated files are read-only.',
            },
          }}
        />
      </div>
    </div>
  );
};
