import {
  ActorContext,
  AuthMeResponse,
  DbtInitResponse,
  ExecutionReport,
  HealthStatus,
  PlannerContract,
  ProfilesUpdateResponse,
  RuntimeConfig,
  Stage4ApprovalResponse,
  Stage4PromotionResponse,
  UserRole,
  WorkspaceFile,
} from '../types';
import { normalizeRole, permissionsForRole } from './rbac';

const ENV_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE = !ENV_BASE
  ? '/api'
  : ENV_BASE.endsWith('/api')
    ? ENV_BASE
    : `${ENV_BASE}/api`;
const HEALTH_URL = !ENV_BASE
  ? '/health'
  : `${ENV_BASE.replace(/\/api$/, '')}/health`;

// ---------------------------------------------------------------------------
// Caller context: forwarded on every request as the upstream identity headers
// consumed by backend/security/rbac.py (X-User-Role, X-User-Id, X-Upstream-Chain).
// ---------------------------------------------------------------------------

export interface CallerContext {
  role: UserRole;
  userId: string;
  upstreamChain: string[];
}

function parseChain(raw: string | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
}

let callerContext: CallerContext = {
  role: normalizeRole(import.meta.env.VITE_DEFAULT_ROLE || 'admin'),
  userId: (import.meta.env.VITE_DEFAULT_USER_ID || 'ide-user').trim() || 'ide-user',
  upstreamChain: parseChain(import.meta.env.VITE_UPSTREAM_CHAIN || 'de-agent-frontend'),
};

export function getCallerContext(): CallerContext {
  return callerContext;
}

export function setCallerContext(patch: Partial<CallerContext>): CallerContext {
  callerContext = { ...callerContext, ...patch };
  return callerContext;
}

function callerHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-User-Role': callerContext.role,
    'X-User-Id': callerContext.userId,
  };
  if (callerContext.upstreamChain.length > 0) {
    headers['X-Upstream-Chain'] = callerContext.upstreamChain.join(',');
  }
  return headers;
}

/** fetch() wrapper that attaches the active caller context to every request. */
function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  for (const [key, value] of Object.entries(callerHeaders())) {
    headers.set(key, value);
  }
  return fetch(url, { ...init, headers });
}

/** Extracts a readable message from FastAPI error bodies (string detail or Pydantic 422 list). */
async function readError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d: any) => [Array.isArray(d?.loc) ? d.loc.join('.') : '', d?.msg].filter(Boolean).join(': '))
      .join('; ') || fallback;
  }
  return `${fallback} (HTTP ${res.status})`;
}

const execPath = (executionId: string) =>
  `${API_BASE}/stages/executions/${encodeURIComponent(executionId)}`;

export const apiClient = {
  async getHealth(): Promise<HealthStatus> {
    const res = await apiFetch(HEALTH_URL);
    if (!res.ok) {
      throw new Error('Health check failed');
    }
    return res.json();
  },

  async getRuntimeConfig(): Promise<RuntimeConfig> {
    const res = await apiFetch(`${API_BASE}/dbt/runtime`);
    if (!res.ok) {
      throw new Error('Failed to retrieve runtime configuration');
    }
    return res.json();
  },

  async initDbtWorkspace(projectName: string, warehouse: string): Promise<DbtInitResponse> {
    const res = await apiFetch(`${API_BASE}/dbt/init`, {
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
    const res = await apiFetch(`${API_BASE}/stages/run-to-stage-2`, {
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
    const res = await apiFetch(`${API_BASE}/stages/run-to-stage-3`, {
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
    const res = await apiFetch(`${API_BASE}/stages/executions/latest`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to fetch latest execution' }));
      throw new Error(err.detail || 'No prior execution');
    }
    return res.json();
  },

  async getExecution(executionId: string): Promise<ExecutionReport> {
    const res = await apiFetch(`${API_BASE}/stages/executions/${encodeURIComponent(executionId)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Execution not found' }));
      throw new Error(err.detail || 'Execution not found');
    }
    return res.json();
  },

  async getExecutionArtifacts(
    executionId: string
  ): Promise<{ execution_id: string; count: number; artifacts: WorkspaceFile[] }> {
    const res = await apiFetch(`${API_BASE}/stages/executions/${encodeURIComponent(executionId)}/artifacts`);
    if (!res.ok) {
      throw new Error('Failed to fetch execution artifacts');
    }
    return res.json();
  },

  async getWorkspaceFiles(): Promise<{ workspace_dir: string; files: WorkspaceFile[] }> {
    const res = await apiFetch(`${API_BASE}/stages/workspace-files`);
    if (!res.ok) {
      throw new Error('Failed to retrieve workspace files');
    }
    return res.json();
  },

  async getCurrentActor(): Promise<{ actor: ActorContext; rbacStrict: boolean }> {
    const res = await apiFetch(`${API_BASE}/auth/me`);
    if (!res.ok) {
      throw new Error(await readError(res, 'Failed to resolve caller identity'));
    }
    const body: AuthMeResponse = await res.json();
    const role = normalizeRole(body.actor.role);
    return {
      actor: {
        user_id: body.actor.user_id,
        email: body.actor.email ?? null,
        role,
        upstream_layers: body.actor.upstream_layers || [],
        permissions: body.permissions || permissionsForRole(role),
      },
      rbacStrict: Boolean(body.rbac_strict),
    };
  },

  async updateExecutionProfiles(executionId: string, content: string): Promise<ProfilesUpdateResponse> {
    const res = await apiFetch(`${execPath(executionId)}/profiles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) {
      throw new Error(await readError(res, 'Failed to save profiles.yml'));
    }
    return res.json();
  },

  async requestStage4Promotion(executionId: string, note?: string): Promise<Stage4PromotionResponse> {
    const res = await apiFetch(`${execPath(executionId)}/request-promotion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: note || null }),
    });
    if (!res.ok) {
      throw new Error(await readError(res, 'Stage 4 promotion request failed'));
    }
    return res.json();
  },

  /** Admin only. `targetBranch` is the PR base branch; `commitMessage` is recorded as the approval comment. */
  async approveStage4Production(
    executionId: string,
    targetBranch: string,
    commitMessage: string
  ): Promise<Stage4ApprovalResponse> {
    const res = await apiFetch(`${execPath(executionId)}/approve-production`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base_branch: targetBranch.trim() || 'main',
        comment: commitMessage.trim() || null,
        export_format: 'pr',
      }),
    });
    if (!res.ok) {
      throw new Error(await readError(res, 'Stage 4 production approval failed'));
    }
    return res.json();
  },

  async rejectStage4Production(executionId: string, reason?: string): Promise<Stage4PromotionResponse> {
    const res = await apiFetch(`${execPath(executionId)}/reject-production`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason || null }),
    });
    if (!res.ok) {
      throw new Error(await readError(res, 'Stage 4 rejection failed'));
    }
    return res.json();
  },
};
