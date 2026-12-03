// Backend Domain & Contract DTOs (exact match to de-agent-backend schemas)

export type ModelLayer =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'staging'
  | 'intermediate'
  | 'mart';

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
  | 'primary_key'
  | 'foreign_key'
  | 'natural_key'
  | 'measure'
  | 'attribute'
  | 'audit_timestamp';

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
  rows: Record<string, any>[];
}

export interface TddFixtureExpectSpec {
  rows: Record<string, any>[];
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

export interface PlannerContract {
  project_name: string;
  warehouse: string;
  domain: string;
  sources: SourceSpec[];
  models: ModelSpec[];
}

export interface StageTrace {
  stage_name: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED' | 'RUNNING';
  success: boolean;
  started_at: string;
  completed_at?: string;
  duration_ms: number;
  details: Record<string, any>;
  errors: string[];
}

export interface ExecutionReport {
  execution_id: string;
  project_name: string;
  success: boolean;
  short_circuited: boolean;
  stages: StageTrace[];
  gate_3?: StageTrace | null;
  artifacts: Record<string, any>;
  timestamp: string;
}

export interface WorkspaceFile {
  path: string;
  name: string;
  category?: 'yaml' | 'sql' | 'logs' | string;
  extension: string;
  size_bytes: number;
  content: string;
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
}

// IDE Workbench Types

export type WorkspaceViewMode = 'code' | 'lineage' | 'diagnostics';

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

export interface EditorTab {
  id: string;
  path: string;
  name: string;
  language: 'json' | 'yaml' | 'sql' | 'plaintext';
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
