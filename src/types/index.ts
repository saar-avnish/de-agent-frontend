// Backend Domain & Contract DTOs (exact match to de-agent-backend schemas)

export type ModelLayer =
  'bronze' | 'silver' | 'gold' | 'platinum' | 'staging' | 'intermediate' | 'mart';

export type KimballType =
  | 'source_mirror'
  | 'staging'
  | 'intermediate'
  | 'dimension'
  | 'fact'
  | 'bridge'
  | 'aggregate'
  | 'obt';

export type ColumnRole =
  'primary_key' | 'foreign_key' | 'natural_key' | 'measure' | 'attribute' | 'audit_timestamp';

export type ScdType = 'type_0' | 'type_1' | 'type_2';

export interface ColumnSpec {
  name: string;
  data_type: string;
  description?: string;
  column_role?: ColumnRole;
  is_pii?: boolean;
  pii_type?: string;
  data_tests?: string[];
  quote?: boolean;
}

export interface TddFixtureGivenSpec {
  input: string;
  rows: Record<string, unknown>[];
}

export interface TddFixtureExpectSpec {
  rows: Record<string, unknown>[];
}

export interface TddFixtureSpec {
  test_name: string;
  description?: string;
  given: TddFixtureGivenSpec[];
  expect: TddFixtureExpectSpec;
}

export interface ModelSpec {
  name: string;
  layer: ModelLayer;
  sub_layer?: string | null;
  kimball_type?: KimballType;
  domain: string;
  estimated_row_count: number;
  row_count?: number;
  is_time_series: boolean;
  grain: string[];
  scd_type?: ScdType;
  dependencies: string[];
  columns: ColumnSpec[];
  tdd_fixtures: TddFixtureSpec[];
}

export interface SourceTableSpec {
  name: string;
  description?: string;
  columns?: ColumnSpec[];
}

export interface SourceSpec {
  name: string;
  schema_name?: string;
  database?: string;
  description?: string;
  tables: SourceTableSpec[];
}

export type Orchestrator = 'airflow' | 'github_actions' | 'both';

/** Schedule-as-Code entry of planner.json (`schedules[]`), rendered to Airflow / GitHub Actions. */
export interface ScheduleSpec {
  name: string;
  orchestrator: Orchestrator;
  cron: string;
  timezone: string;
  dbt_selector: string;
  run_source_freshness: boolean;
  full_refresh: boolean;
  retries: number;
  retry_delay_minutes: number;
  timeout_minutes: number;
  sla_minutes: number | null;
  max_active_runs: number;
  catchup: boolean;
  enabled: boolean;
  alert_channels: string[];
}

/** Server-side validation of one schedule (cron syntax, timezone, 5-minute cost guardrail). */
export interface ScheduleValidation {
  name: string;
  orchestrator: Orchestrator | string;
  cron: string;
  timezone: string;
  valid: boolean;
  error: string | null;
  warnings: string[];
  human_summary: string;
  /** ISO-8601 timestamps with the schedule's UTC offset. */
  next_runs: string[];
  utc_cron: string | null;
  utc_note: string | null;
  dbt_selector: string;
  retries: number;
  max_active_runs: number;
  enabled: boolean;
}

/** POST /api/schedules/preview */
export interface SchedulePreviewResponse {
  valid: boolean;
  error: string | null;
  human_summary: string;
  next_runs: string[];
  validation: ScheduleValidation | null;
  generated_files: Record<string, string>;
}

export interface PlannerContract {
  project_name: string;
  warehouse: string;
  domain: string;
  sources: SourceSpec[];
  models: ModelSpec[];
  schedules?: Partial<ScheduleSpec>[];
}

export interface PiiRow {
  model: string;
  column: string;
  pii_type: string;
}

export interface SqlLintViolationRow {
  model_name: string;
  layer: string;
  rule: string;
  message: string;
}

export interface UnitTestResultRow {
  unique_id: string;
  name: string;
  model: string;
  status: string;
  execution_time: number;
  message: string;
}

export interface UnitTestSummary {
  total: number;
  passed: number;
  failed: number;
  error: number;
  skipped: number;
  results: UnitTestResultRow[];
}

export interface BlastRadiusChange {
  model_name: string;
  change_type: string;
  description: string;
}

export interface StageApproval {
  approved_by?: string;
  role?: string;
  timestamp?: string;
  requested_by?: string;
}

/**
 * Per-stage diagnostics payload. Keys are optional because each gate fills only its own; the index
 * signature keeps forward-compatibility with keys the backend adds later.
 */
export interface StageDetails {
  // Gate 1: contract
  models_count?: number;
  sources_count?: number;
  pii_columns_detected?: number;
  pii_governance?: PiiRow[];
  pii_masked?: boolean;
  schedules_count?: number;
  schedules?: ScheduleValidation[];
  // Gate 2: graph & dbt parse
  topological_order?: string[];
  blast_radius?: { changes?: BlastRadiusChange[] };
  healing_attempts?: number;
  healing_report?: unknown;
  parse_output?: string;
  target_warehouse?: string;
  dbt_parse_mode?: string;
  materializations?: MaterializationRow[];
  schedule_files?: string[];
  // Gate 3: SQL synthesis, linter & unit tests
  target_dialect?: string;
  dbt_validation?: string;
  lint_passed?: boolean;
  lint_models_checked?: number;
  lint_violations?: SqlLintViolationRow[];
  unit_tests?: UnitTestSummary;
  generated_sql_files?: string[];
  generated_sql?: Record<string, string>;
  sandbox_seeded_tables?: number;
  compile_output?: string;
  unit_test_output?: string;
  // Gate 4: production release
  approval?: StageApproval;
  pull_request?: GitOpsPullRequest;
  release_files?: string[];
  [key: string]: unknown;
}

export interface MaterializationRow {
  model: string;
  layer: string;
  materialization: string;
}

export interface StageTrace {
  stage_name: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED' | 'RUNNING' | 'AWAITING_APPROVAL' | 'REJECTED';
  success: boolean;
  started_at: string;
  completed_at?: string;
  duration_ms: number;
  details: StageDetails;
  errors: string[];
}

export type PromotionStatus =
  'NOT_REQUESTED' | 'PENDING_APPROVAL' | 'APPROVED' | 'PROMOTED' | 'REJECTED';

/** Lifecycle of one stage in `ExecutionReport.stage_states` (keys "1".."4"). */
export type StageState =
  'NOT_STARTED' | 'RUNNING' | 'AWAITING_APPROVAL' | 'PASSED' | 'APPROVED' | 'REJECTED' | 'FAILED';

export type PipelineStatus =
  'RUNNING' | 'AWAITING_APPROVAL' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'PROMOTED';

export type StageNumber = 1 | 2 | 3 | 4;

/** One human sign-off (or rejection) in the persisted HITL approval audit trail. */
export interface StageApprovalRecord {
  stage: StageNumber;
  stage_name: string;
  decision: 'APPROVED' | 'REJECTED';
  actor_id: string;
  actor_role: string;
  upstream_chain: string[];
  note: string | null;
  timestamp: string;
}

export interface ExecutionReport {
  execution_id: string;
  project_name: string;
  domain?: string | null;
  warehouse?: string | null;
  success: boolean;
  short_circuited: boolean;
  stages: StageTrace[];
  gate_3?: StageTrace | null;
  gate_4?: StageTrace | null;
  actor?: Record<string, unknown> | null;
  promotion_status?: PromotionStatus | string;
  artifacts: Record<string, unknown>;
  timestamp: string;
  // Human-in-the-loop (all optional so older payloads still type-check)
  hitl_mode?: boolean;
  current_stage?: number;
  awaiting_stage_approval?: number | null;
  stage_approvals?: StageApprovalRecord[];
  stage_states?: Partial<Record<string, StageState>>;
  pipeline_status?: PipelineStatus | string;
  schedule_previews?: ScheduleValidation[];
}

export type StageDecision = 'approve' | 'reject';

/** PUT /api/stages/executions/{id}/schedules */
export interface SchedulesUpdateResponse {
  execution_id: string;
  status: string;
  schedules: ScheduleValidation[];
  /** Regenerated files (Stage 2 already ran: they replace the execution's artifacts). */
  generated_files: Record<string, string>;
  /** Files Stage 2 will generate once it runs. */
  pending_files: Record<string, string>;
  report: ExecutionReport;
}

// RBAC (mirrors backend/security/rbac.py)

export type UserRole = 'admin' | 'maintainer' | 'contributor' | 'viewer';

export type PermissionKey =
  | 'can_view'
  | 'can_edit_planner'
  | 'can_run_pipeline'
  | 'can_edit_profiles'
  | 'can_init_runtime'
  | 'can_request_promotion'
  | 'can_approve_production'
  | 'can_view_unmasked_pii'
  | 'can_approve_stage_1'
  | 'can_approve_stage_2'
  | 'can_approve_stage_3'
  | 'can_approve_stage_4'
  | 'can_edit_schedules';

export type PermissionFlags = Record<PermissionKey, boolean>;

/** Upstream-asserted caller (authorization only: identity comes from trusted proxy headers). */
export interface ActorContext {
  user_id: string;
  email: string | null;
  role: UserRole;
  upstream_layers: string[];
  allowed_domains: string[];
  permissions: PermissionFlags;
}

/** GET /api/context/actor */
export interface ActorContextResponse {
  actor: Omit<ActorContext, 'permissions'> & Partial<PermissionFlags>;
  permissions: PermissionFlags;
}

export interface GitOpsPullRequest {
  branch_name: string;
  base_branch: string;
  pr_title: string;
  pr_body: string;
  commit_sha: string;
  files_changed: string[];
}

export interface Stage4PromotionResponse {
  execution_id: string;
  promotion_status: PromotionStatus;
  requested_by: Record<string, unknown>;
}

export interface Stage4ApprovalResponse {
  execution_id: string;
  promotion_status: PromotionStatus;
  gate_4: StageTrace;
  release: {
    execution_id: string;
    project_name: string;
    target_warehouse: string;
    profiles_source: string;
    bundle_sha256: string;
    file_count: number;
    pull_request: GitOpsPullRequest;
  };
  pull_request: GitOpsPullRequest;
  files: Record<string, string>;
}

export interface ProfilesUpdateResponse {
  execution_id: string;
  status: string;
  artifact: WorkspaceFile;
  updated_by: Record<string, unknown>;
}

export interface WorkspaceFile {
  path: string;
  name: string;
  category?: 'yaml' | 'sql' | 'logs' | string;
  extension: string;
  size_bytes: number;
  content: string;
  custom_override?: boolean;
  pii_masked?: boolean;
  secrets_redacted?: boolean;
}

export interface RuntimeConfig {
  project_name: string;
  warehouse: string;
  dialect_path: string;
  artifact_backend: string;
  status: string;
  message: string;
}

export interface DbtInitResponse {
  project_name: string;
  warehouse: string;
  workspace_dir: string;
  status: string;
  message: string;
}

export interface HealthStatus {
  status: string;
  service: string;
  stage_max: string;
  stages: string[];
  rbac?: string;
}

// IDE Workbench Types

export type WorkspaceViewMode = 'code' | 'lineage' | 'review';

export type RunMode = 'hitl' | 'auto';

export type MedallionTier = 'source' | 'bronze' | 'silver' | 'gold' | 'platinum';

export interface FileTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'file';
  category?: 'blueprint' | 'yaml' | 'sql' | 'manifest' | 'logs' | string;
  extension?: string;
  sizeBytes?: number;
  content?: string;
  isBlueprint?: boolean;
  readOnly?: boolean;
  children?: FileTreeNode[];
}

export type EditorLanguage = 'json' | 'yaml' | 'sql' | 'python' | 'plaintext';

export interface EditorTab {
  id: string;
  path: string;
  name: string;
  language: EditorLanguage;
  isPinned?: boolean;
  isDirty?: boolean;
  isReadOnly?: boolean;
  category?: string;
  sizeBytes?: number;
  content: string;
}

export interface LineageNodeData {
  id: string;
  label: string;
  tier: MedallionTier;
  layerLabel: string;
  materialization?: string;
  strategyName?: string;
  domain?: string;
  rowCount?: number;
  grain?: string[];
  hasPii?: boolean;
  tddCount?: number;
  inCycle?: boolean;
  isSelected?: boolean;
  isDimmed?: boolean;
  /** Transitive relation to the selected node: every ancestor is upstream, every descendant downstream. */
  lineageRole?: 'upstream' | 'downstream';
  modelSpec?: ModelSpec;
  sourceSpec?: {
    sourceName: string;
    tableName: string;
    description?: string;
    columns?: ColumnSpec[];
  };
}

export interface LineageNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: LineageNodeData;
}
