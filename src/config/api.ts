import {
  DbtInitResponse,
  ExecutionReport,
  HealthStatus,
  PlannerContract,
  RuntimeConfig,
  WorkspaceFile,
} from '../types';

const ENV_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE = !ENV_BASE
  ? '/api'
  : ENV_BASE.endsWith('/api')
    ? ENV_BASE
    : `${ENV_BASE}/api`;
const HEALTH_URL = !ENV_BASE
  ? '/health'
  : `${ENV_BASE.replace(/\/api$/, '')}/health`;

export const apiClient = {
  async getHealth(): Promise<HealthStatus> {
    const res = await fetch(HEALTH_URL);
    if (!res.ok) {
      throw new Error('Health check failed');
    }
    return res.json();
  },

  async getRuntimeConfig(): Promise<RuntimeConfig> {
    const res = await fetch(`${API_BASE}/dbt/runtime`);
    if (!res.ok) {
      throw new Error('Failed to retrieve runtime configuration');
    }
    return res.json();
  },

  async initDbtWorkspace(projectName: string, warehouse: string): Promise<DbtInitResponse> {
    const res = await fetch(`${API_BASE}/dbt/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_name: projectName, warehouse }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to initialize dbt runtime' }));
      throw new Error(err.detail || 'dbt init failed');
    }
    return res.json();
  },

  async runStagesToStage2(
    planner: PlannerContract,
    manifestModels?: Record<string, any>
  ): Promise<ExecutionReport> {
    const res = await fetch(`${API_BASE}/stages/run-to-stage-2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planner,
        manifest_models: manifestModels,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Pipeline execution failed' }));
      throw new Error(err.detail || 'Stage run failed');
    }
    return res.json();
  },

  async runStagesToStage3(
    planner: PlannerContract,
    manifestModels?: Record<string, any>
  ): Promise<ExecutionReport> {
    const res = await fetch(`${API_BASE}/stages/run-to-stage-3`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planner,
        manifest_models: manifestModels,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Stage 1 -> 3 pipeline execution failed' }));
      throw new Error(err.detail || 'Stage 3 run failed');
    }
    return res.json();
  },

  async getLatestExecution(): Promise<ExecutionReport> {
    const res = await fetch(`${API_BASE}/stages/executions/latest`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to fetch latest execution' }));
      throw new Error(err.detail || 'No prior execution');
    }
    return res.json();
  },

  async getExecution(executionId: string): Promise<ExecutionReport> {
    const res = await fetch(`${API_BASE}/stages/executions/${encodeURIComponent(executionId)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Execution not found' }));
      throw new Error(err.detail || 'Execution not found');
    }
    return res.json();
  },

  async getExecutionArtifacts(
    executionId: string
  ): Promise<{ execution_id: string; count: number; artifacts: WorkspaceFile[] }> {
    const res = await fetch(`${API_BASE}/stages/executions/${encodeURIComponent(executionId)}/artifacts`);
    if (!res.ok) {
      throw new Error('Failed to fetch execution artifacts');
    }
    return res.json();
  },

  async getWorkspaceFiles(): Promise<{ workspace_dir: string; files: WorkspaceFile[] }> {
    const res = await fetch(`${API_BASE}/stages/workspace-files`);
    if (!res.ok) {
      throw new Error('Failed to retrieve workspace files');
    }
    return res.json();
  },
};
