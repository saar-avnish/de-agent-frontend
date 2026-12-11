import type {
  ExecutionReport,
  ModelSpec,
  PlannerContract,
  StageTrace,
  WorkspaceFile,
} from '../types';

export function makeStage(stage_name: string, overrides: Partial<StageTrace> = {}): StageTrace {
  const status = overrides.status ?? 'PASSED';
  return {
    stage_name,
    status,
    success: status === 'PASSED',
    started_at: '2026-01-01T00:00:00Z',
    duration_ms: 10,
    details: {},
    errors: [],
    ...overrides,
  };
}

/** A fully passing Stage 1-3 run; override any field to model failures or promotion states. */
export function makeReport(overrides: Partial<ExecutionReport> = {}): ExecutionReport {
  return {
    execution_id: 'exec-1',
    project_name: 'demo',
    success: true,
    short_circuited: false,
    stages: [
      makeStage('Stage 1: Contract Validation'),
      makeStage('Stage 2: Graph & dbt Parse'),
      makeStage('Stage 3: SQL Synthesis, SQL Linter & dbt Unit Tests'),
    ],
    artifacts: {},
    timestamp: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function makeModel(name: string, overrides: Partial<ModelSpec> = {}): ModelSpec {
  return {
    name,
    layer: 'silver',
    domain: 'sales',
    estimated_row_count: 1000,
    is_time_series: false,
    grain: ['id'],
    dependencies: [],
    columns: [],
    tdd_fixtures: [],
    ...overrides,
  };
}

export function makePlanner(models: ModelSpec[], overrides: Partial<PlannerContract> = {}) {
  return {
    project_name: 'demo',
    warehouse: 'duckdb',
    domain: 'sales',
    sources: [{ name: 'raw', tables: [{ name: 'orders', columns: [] }] }],
    models,
    ...overrides,
  } satisfies PlannerContract;
}

export function makeArtifact(path: string, content = '', overrides: Partial<WorkspaceFile> = {}) {
  const name = path.split('/').pop() ?? path;
  const dot = name.lastIndexOf('.');
  return {
    path,
    name,
    extension: dot >= 0 ? name.slice(dot) : '',
    size_bytes: content.length,
    content,
    ...overrides,
  } satisfies WorkspaceFile;
}
