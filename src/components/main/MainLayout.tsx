import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Play,
  Rocket,
  Send,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiClient } from '../../config/api';
import { DENIED_REASONS, ROLE_LABELS, USER_ROLES } from '../../config/rbac';
import { getG4Badge, getStage4Eligibility } from '../../config/stage4';
import {
  ExecutionReport,
  FileTreeNode,
  HealthStatus,
  LineageNodeData,
  ModelSpec,
  RuntimeConfig,
  Stage4ApprovalResponse,
  UserRole,
  WorkspaceViewMode,
} from '../../types';
import { DbtInitModal } from '../dbt/DbtInitModal';
import {
  Editor,
  Stage4Action,
  useFileTabs,
  usePlannerDraft,
} from '../editor/Editor';
import { inferMedallionTier } from '../editor/GraphView';
import { MetadataSidebar } from '../editor/MetadataSidebar';
import { ConfirmModal } from './ConfirmModal';
import { GuardedButton } from './GuardedButton';
import { LogResultModal } from './LogResultModal';
import {
  BLUEPRINT_FILE_PATH,
  PROFILES_FILE_PATH,
  Sidebar,
  isArtifactReadOnly,
  normalizeArtifactPath,
  useProjectArtifacts,
} from './Sidebar';
import { IdeUiState, loadUiState, saveUiState } from './uiState';
import { useActorContext } from './useActorContext';

const PROFILES_LOCKED_STATUSES = new Set(['PENDING_APPROVAL', 'APPROVED', 'PROMOTED']);
import './MainLayout.css';

export const MainLayout: React.FC = () => {
  const [uiState, setUiState] = useState<IdeUiState>(() => loadUiState());

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [executionReport, setExecutionReport] = useState<ExecutionReport | null>(null);

  const [runningPipeline, setRunningPipeline] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  const [lookupExecId, setLookupExecId] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [copiedExecId, setCopiedExecId] = useState(false);

  const [selectedNode, setSelectedNode] = useState<LineageNodeData | null>(null);
  const [focusedModelName, setFocusedModelName] = useState<string | null>(null);

  // RBAC caller identity (role switcher drives X-User-Role on every API request)
  const { actor, role, setRole, rbacStrict, resolvedByBackend } = useActorContext();
  const perms = actor.permissions;
  const canEditPlanner = perms.can_edit_planner;
  const canEditProfiles = perms.can_edit_profiles;

  // profiles.yml save state
  const [profilesSaving, setProfilesSaving] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [profilesSavedAt, setProfilesSavedAt] = useState<string | null>(null);

  // Stage 4 promotion / approval state
  const [stage4Busy, setStage4Busy] = useState<Stage4Action | null>(null);
  const [stage4Error, setStage4Error] = useState<string | null>(null);
  const [stage4Release, setStage4Release] = useState<Stage4ApprovalResponse | null>(null);
  const [targetBranch, setTargetBranch] = useState('main');
  const [commitMessage, setCommitMessage] = useState('');

  const [isDbtModalOpen, setIsDbtModalOpen] = useState(false);
  const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  const {
    plannerText,
    parsedPlanner,
    jsonError: plannerJsonError,
    isDirty: plannerDirty,
    updatePlannerText,
    formatPlannerJson,
    applyUploadedText,
    resetPlannerDraft,
    syncRuntimeMetadata,
    markClean,
  } = usePlannerDraft();

  const {
    artifacts,
    loading: loadingArtifacts,
    refreshArtifacts,
  } = useProjectArtifacts(executionReport);

  const {
    tabs,
    activeTab,
    activeTabPath,
    setActiveTabPath,
    openFileTab,
    closeTab,
    updateTabContent,
    markTabSaved,
  } = useFileTabs(plannerText, plannerDirty, artifacts, { canEditPlanner, canEditProfiles });

  // Persist UI panel state changes
  const updateUiState = useCallback((patch: Partial<IdeUiState>) => {
    setUiState((prev) => {
      const next = { ...prev, ...patch };
      saveUiState(next);
      return next;
    });
  }, []);

  // Poll health & sync initial runtime + latest execution from backend
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const data = await apiClient.getHealth();
        setHealth(data);
        setIsOnline(true);
      } catch {
        setIsOnline(false);
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    apiClient.getRuntimeConfig().then(setRuntimeConfig).catch(() => {});
    apiClient.getLatestExecution().then(setExecutionReport).catch(() => {});
  }, []);

  // Role switch: re-read the active execution and its artifacts, since the backend masks PII
  // per role (can_view_unmasked_pii) and the previous role's errors no longer apply.
  const executionIdRef = useRef<string | null>(null);
  executionIdRef.current = executionReport?.execution_id ?? null;
  const isFirstRoleRender = useRef(true);
  useEffect(() => {
    if (isFirstRoleRender.current) {
      isFirstRoleRender.current = false;
      return;
    }
    setStage4Error(null);
    setProfilesError(null);
    setPipelineError(null);
    const execId = executionIdRef.current;
    if (!execId) return;
    apiClient
      .getExecution(execId)
      .then(setExecutionReport)
      .catch(() => {});
    refreshArtifacts();
    // refreshArtifacts is recreated each render; the role is the only trigger here.
  }, [role]);

  const reloadExecution = useCallback(async (execId: string) => {
    const fresh = await apiClient.getExecution(execId);
    setExecutionReport(fresh);
    return fresh;
  }, []);

  const syncModelFocusFromFilePath = useCallback(
    (path: string) => {
      if (!parsedPlanner?.models) return;
      const fileName = path.split('/').pop() || '';
      let stem = '';
      if (fileName.endsWith('.sql')) {
        stem = fileName.slice(0, -4);
      } else if (fileName.startsWith('_') && fileName.endsWith('_properties.yml')) {
        stem = fileName.slice(1, -'_properties.yml'.length);
      }
      if (!stem) return;
      const matched = parsedPlanner.models.find((m) => m.name === stem);
      if (matched) {
        const { tier, layerLabel } = inferMedallionTier(matched);
        setFocusedModelName(matched.name);
        setSelectedNode({
          id: `model:${matched.name}`,
          label: matched.name,
          tier,
          layerLabel,
          modelSpec: matched,
        });
      }
    },
    [parsedPlanner]
  );

  const handleSelectTreeFile = (node: FileTreeNode) => {
    openFileTab(node);
    syncModelFocusFromFilePath(node.path);
    if (uiState.activeViewMode !== 'code') {
      updateUiState({ activeViewMode: 'code' });
    }
  };

  const handleUploadFile = (file: File) => {
    if (!canEditPlanner) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result ?? '');
      const applyFile = () => {
        applyUploadedText(content);
        setActiveTabPath(BLUEPRINT_FILE_PATH);
        setSelectedNode(null);
        setFocusedModelName(null);
        updateUiState({ activeViewMode: 'code' });
      };

      if (plannerDirty) {
        setConfirmState({
          isOpen: true,
          title: 'Overwrite Unsaved Blueprint?',
          message: `You have unsaved edits in planner.json. Replace the editor buffer with "${file.name}"?`,
          confirmLabel: 'Overwrite Blueprint',
          onConfirm: () => {
            setConfirmState((s) => ({ ...s, isOpen: false }));
            applyFile();
          },
        });
      } else {
        applyFile();
      }
    };
    reader.readAsText(file);
  };

  const handleResetBlueprint = () => {
    if (!canEditPlanner) return;
    setConfirmState({
      isOpen: true,
      title: 'Reset planner.json Blueprint?',
      message: 'This clears the current editor blueprint back to an empty ProjectContract skeleton.',
      confirmLabel: 'Reset Blueprint',
      onConfirm: () => {
        setConfirmState((s) => ({ ...s, isOpen: false }));
        resetPlannerDraft(
          runtimeConfig?.warehouse || 'duckdb',
          runtimeConfig?.project_name || 'de_agent_project'
        );
        setActiveTabPath(BLUEPRINT_FILE_PATH);
        setSelectedNode(null);
        setFocusedModelName(null);
      },
    });
  };

  const handleOpenArtifactPath = useCallback(
    (filePath: string) => {
      const normalized = normalizeArtifactPath(filePath);
      const matched = artifacts.find((a) => normalizeArtifactPath(a.path) === normalized);
      if (!matched) return;
      const cleanPath = normalizeArtifactPath(matched.path);
      openFileTab({
        id: cleanPath,
        name: matched.name,
        path: cleanPath,
        type: 'file',
        category: matched.category,
        extension: matched.extension,
        sizeBytes: matched.size_bytes,
        content: matched.content,
        readOnly: isArtifactReadOnly(cleanPath, { canEditPlanner, canEditProfiles }),
      });
      syncModelFocusFromFilePath(cleanPath);
      updateUiState({ activeViewMode: 'code' });
    },
    [artifacts, openFileTab, syncModelFocusFromFilePath, updateUiState, canEditPlanner, canEditProfiles]
  );

  const handleRunPipeline = async () => {
    if (!parsedPlanner || !perms.can_run_pipeline) return;
    setRunningPipeline(true);
    setPipelineError(null);
    try {
      const report = await apiClient.runStagesToStage3(parsedPlanner);
      setExecutionReport(report);
      setStage4Error(null);
      setProfilesSavedAt(null);
      markClean();
      if (!report.success || report.short_circuited) {
        updateUiState({ activeViewMode: 'diagnostics' });
      }
    } catch (err: any) {
      setPipelineError(err.message || 'Stage 1 -> Stage 3 execution failed');
      updateUiState({ activeViewMode: 'diagnostics' });
    } finally {
      setRunningPipeline(false);
    }
  };

  // ---------------------------------------------------------------- profiles.yml (Maintainer/Admin)

  const promotionStatus = executionReport?.promotion_status || 'NOT_REQUESTED';
  const profilesSaveBlockedReason = !executionReport
    ? 'Run Stage 1 → 3 first: profiles.yml overrides are stored per execution'
    : PROFILES_LOCKED_STATUSES.has(promotionStatus)
      ? `profiles.yml is locked while the execution is ${promotionStatus.replace(/_/g, ' ')}`
      : null;

  const handleSaveProfiles = async () => {
    if (!executionReport || !canEditProfiles || profilesSaveBlockedReason) return;
    const tab = tabs.find((t) => t.path === PROFILES_FILE_PATH);
    if (!tab) return;
    setProfilesSaving(true);
    setProfilesError(null);
    try {
      await apiClient.updateExecutionProfiles(executionReport.execution_id, tab.content);
      markTabSaved(PROFILES_FILE_PATH, tab.content);
      setProfilesSavedAt(new Date().toISOString());
      refreshArtifacts();
    } catch (err: any) {
      setProfilesError(err.message || 'Failed to save profiles.yml');
    } finally {
      setProfilesSaving(false);
    }
  };

  // ---------------------------------------------------------------- Stage 4 (RBAC promotion)

  const stage4Eligibility = getStage4Eligibility(executionReport);
  const g4Badge = getG4Badge(executionReport);

  const runStage4Action = async (action: Stage4Action, fn: (execId: string) => Promise<void>) => {
    if (!executionReport) return;
    const execId = executionReport.execution_id;
    setStage4Busy(action);
    setStage4Error(null);
    try {
      await fn(execId);
    } catch (err: any) {
      setStage4Error(err.message || `Stage 4 ${action} failed`);
      // The backend may have changed state (e.g. a failed export records gate_4): resync.
      reloadExecution(execId).catch(() => {});
    } finally {
      setStage4Busy(null);
      updateUiState({ activeViewMode: 'diagnostics' });
    }
  };

  const handleRequestPromotion = () => {
    if (!perms.can_request_promotion || !stage4Eligibility.canRequest) return;
    runStage4Action('request', async (execId) => {
      await apiClient.requestStage4Promotion(execId);
      await reloadExecution(execId);
    });
  };

  const handleApproveProduction = () => {
    if (!executionReport || !perms.can_approve_production || !stage4Eligibility.canApprove) return;
    const execId = executionReport.execution_id;
    const branch = targetBranch.trim() || 'main';
    setConfirmState({
      isOpen: true,
      title: 'Approve & Promote to Production?',
      message: `Run Stage 4 for ${execId} and export the GitOps release PR against "${branch}". This approval is recorded in the audit log under ${actor.user_id} (${ROLE_LABELS[actor.role]}).`,
      confirmLabel: 'Approve & Promote',
      onConfirm: () => {
        setConfirmState((s) => ({ ...s, isOpen: false }));
        runStage4Action('approve', async (id) => {
          const release = await apiClient.approveStage4Production(id, branch, commitMessage);
          setStage4Release(release);
          await reloadExecution(id);
          refreshArtifacts();
        });
      },
    });
  };

  const handleRejectProduction = () => {
    if (!perms.can_approve_production) return;
    runStage4Action('reject', async (execId) => {
      await apiClient.rejectStage4Production(execId, commitMessage || undefined);
      await reloadExecution(execId);
    });
  };

  const handleExecutionLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = lookupExecId.trim();
    setLookupError(null);
    try {
      const fetched = targetId
        ? await apiClient.getExecution(targetId)
        : await apiClient.getLatestExecution();
      setExecutionReport(fetched);
      setLookupExecId('');
    } catch (err: any) {
      setLookupError(err.message || 'Not found');
    }
  };

  const handleCopyExecId = () => {
    if (!executionReport) return;
    navigator.clipboard.writeText(executionReport.execution_id);
    setCopiedExecId(true);
    setTimeout(() => setCopiedExecId(false), 1600);
  };

  const handleSelectModelFromInspector = (model: ModelSpec) => {
    const { tier, layerLabel } = inferMedallionTier(model);
    setFocusedModelName(model.name);
    setSelectedNode({
      id: `model:${model.name}`,
      label: model.name,
      tier,
      layerLabel,
      modelSpec: model,
    });
  };

  const stage1 = executionReport?.stages.find((s) => s.stage_name.includes('Stage 1:'));
  const stage2 = executionReport?.stages.find((s) => s.stage_name.includes('Stage 2:'));
  const stage3 =
    executionReport?.gate_3 ||
    executionReport?.stages.find((s) => s.stage_name.includes('Stage 3:'));
  const stage1Status = stage1?.status || 'PENDING';
  const stage2Status =
    stage2?.status || (executionReport?.short_circuited ? 'SKIPPED' : 'PENDING');
  const stage3Status =
    stage3?.status || (executionReport?.short_circuited ? 'SKIPPED' : 'PENDING');

  const warehouseBadge = (
    runtimeConfig?.warehouse ||
    parsedPlanner?.warehouse ||
    'duckdb'
  ).toUpperCase();
  const dialectBadge =
    warehouseBadge === 'DUCKDB'
      ? ':sandbox:'
      : runtimeConfig?.dialect_path || warehouseBadge.toLowerCase();

  return (
    <div className="main-layout">
      {/* Top IDE Command Bar */}
      <header className="ide-topbar">
        <div className="ide-topbar-left">
          <div className="ide-topbar-brand">
            <Zap size={16} className="ide-topbar-bolt" />
            <span>DE-AGENT</span>
            <span className="ide-badge badge-info">Stage 1–4 IDE</span>
          </div>

          <div
            className={`ide-role-pill ide-role-pill--${role}`}
            title={[
              `User: ${actor.user_id}${actor.email ? ` <${actor.email}>` : ''}`,
              `Role: ${ROLE_LABELS[actor.role]}`,
              `Upstream chain: ${actor.upstream_layers.join(' → ') || 'direct'}`,
              `RBAC: ${rbacStrict ? 'strict' : 'permissive'} • ${resolvedByBackend ? 'resolved by backend' : 'local (backend unreachable)'}`,
            ].join('\n')}
          >
            <ShieldCheck size={12} />
            <select
              className="ide-role-select"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              aria-label="Active RBAC role"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <span className="ide-role-layers" aria-label="Upstream layer hops">
              {actor.upstream_layers.length > 0
                ? `via ${actor.upstream_layers[actor.upstream_layers.length - 1]}${
                    actor.upstream_layers.length > 1 ? ` +${actor.upstream_layers.length - 1}` : ''
                  }`
                : 'direct'}
            </span>
          </div>

          <div
            className="ide-health-pill"
            title={health ? `${health.service} (${health.stage_max})` : 'Backend Gateway Status'}
          >
            <span className={`status-dot ${isOnline ? 'status-dot--online' : 'status-dot--offline'}`} />
            <span>{isOnline ? 'API Online' : 'API Offline'}</span>
          </div>

          {executionReport && (
            <div className="ide-exec-summary">
              <div className="ide-exec-id-chip" title={`Execution ID: ${executionReport.execution_id}`}>
                <code>{executionReport.execution_id}</code>
                <button
                  type="button"
                  className="ide-mini-icon-btn"
                  onClick={handleCopyExecId}
                  title="Copy Execution ID"
                  aria-label="Copy Execution ID"
                >
                  {copiedExecId ? <Check size={11} /> : <Copy size={11} />}
                </button>
              </div>

              <button
                type="button"
                className={`ide-badge ide-gate-btn badge-${stage1Status.toLowerCase()}`}
                onClick={() => updateUiState({ activeViewMode: 'diagnostics' })}
                title="Inspect Stage 1 Gate Diagnostics"
              >
                G1: {stage1Status}
              </button>

              <button
                type="button"
                className={`ide-badge ide-gate-btn badge-${stage2Status.toLowerCase()}`}
                onClick={() => updateUiState({ activeViewMode: 'diagnostics' })}
                title="Inspect Stage 2 Gate Diagnostics"
              >
                G2: {stage2Status}
              </button>

              <button
                type="button"
                className={`ide-badge ide-gate-btn badge-${stage3Status.toLowerCase()}`}
                onClick={() => updateUiState({ activeViewMode: 'diagnostics' })}
                title="Inspect Stage 3 SQL Synthesis & Unit Test Diagnostics"
              >
                G3: {stage3Status}
              </button>

              <button
                type="button"
                className={`ide-badge ide-gate-btn badge-${g4Badge.tone}`}
                onClick={() => updateUiState({ activeViewMode: 'diagnostics' })}
                title={`Inspect Stage 4 RBAC Production Approval & GitOps Release (promotion_status: ${stage4Eligibility.status})`}
              >
                G4: {g4Badge.label}
              </button>
            </div>
          )}

          {pipelineError && (
            <span className="ide-badge badge-failed wrap-anywhere" title={pipelineError}>
              Error: {pipelineError}
            </span>
          )}
        </div>

        <div className="ide-topbar-right">
          <form className="ide-exec-lookup-form" onSubmit={handleExecutionLookup}>
            <input
              type="text"
              className="ide-exec-lookup-input"
              placeholder="exec_id / latest"
              value={lookupExecId}
              onChange={(e) => {
                setLookupExecId(e.target.value);
                if (lookupError) setLookupError(null);
              }}
              title={lookupError || 'Load execution by ID (leave empty for latest)'}
              aria-label="Execution ID lookup"
            />
            <button type="submit" className="ide-btn" title="Fetch execution report">
              Load
            </button>
          </form>

          {lookupError && (
            <span className="ide-lookup-err" title={lookupError}>
              Not found
            </span>
          )}

          <GuardedButton
            allowed={perms.can_init_runtime}
            deniedReason={DENIED_REASONS.can_init_runtime}
            className="ide-btn ide-runtime-btn"
            onClick={() => setIsDbtModalOpen(true)}
            title="Configure dialect and run dbt debug / init"
          >
            <span className="status-dot status-dot--cyan" />
            <Cpu size={13} />
            <span>
              {warehouseBadge} ({dialectBadge})
            </span>
          </GuardedButton>

          <button
            type="button"
            className="ide-btn"
            onClick={() => setIsLogsModalOpen(true)}
            title="Open raw CLI logs & GoF trace modal"
          >
            <Terminal size={13} />
            <span>Logs</span>
          </button>

          <GuardedButton
            allowed={perms.can_run_pipeline}
            deniedReason={DENIED_REASONS.can_run_pipeline}
            className="ide-btn ide-btn-primary"
            onClick={handleRunPipeline}
            disabled={runningPipeline || Boolean(plannerJsonError) || !parsedPlanner}
          >
            <Play size={13} />
            <span>{runningPipeline ? 'Running Stage 1 → 3...' : 'Run Stage 1 → 3'}</span>
          </GuardedButton>

          <div className="ide-stage4-group" role="group" aria-label="Stage 4 production release">
            <GuardedButton
              allowed={perms.can_request_promotion}
              deniedReason={DENIED_REASONS.can_request_promotion}
              disabledReason={stage4Eligibility.requestBlockedReason}
              className="ide-btn ide-btn-collapsible"
              onClick={handleRequestPromotion}
              disabled={!stage4Eligibility.canRequest || stage4Busy !== null}
              title="Request Stage 4 Promotion (admin approval required)"
              aria-label="Request Stage 4 Promotion"
            >
              <Send size={13} />
              <span>{stage4Busy === 'request' ? 'Requesting…' : 'Request Stage 4 Promotion'}</span>
            </GuardedButton>

            <GuardedButton
              allowed={perms.can_approve_production}
              deniedReason={DENIED_REASONS.can_approve_production}
              disabledReason={stage4Eligibility.approveBlockedReason}
              className="ide-btn ide-btn-collapsible stage4-approve-btn"
              onClick={handleApproveProduction}
              disabled={!stage4Eligibility.canApprove || stage4Busy !== null}
              title="Approve & Promote to Prod (Stage 4)"
              aria-label="Approve & Promote to Prod (Stage 4)"
            >
              <Rocket size={13} />
              <span>{stage4Busy === 'approve' ? 'Promoting…' : 'Approve & Promote to Prod'}</span>
            </GuardedButton>
          </div>
        </div>
      </header>

      {/* Three-Pane IDE Workbench */}
      <div className="ide-workbench-body">
        <Sidebar
          collapsed={uiState.sidebarCollapsed}
          onToggleCollapse={() =>
            updateUiState({ sidebarCollapsed: !uiState.sidebarCollapsed })
          }
          projectName={parsedPlanner?.project_name || runtimeConfig?.project_name || 'blueprint'}
          warehouse={parsedPlanner?.warehouse || runtimeConfig?.warehouse || 'duckdb'}
          plannerContent={plannerText}
          plannerDirty={plannerDirty}
          plannerJsonError={plannerJsonError}
          artifacts={artifacts}
          loadingArtifacts={loadingArtifacts}
          activeFilePath={activeTabPath}
          onSelectFile={handleSelectTreeFile}
          onUploadFile={handleUploadFile}
          onFormatJson={formatPlannerJson}
          onResetBlueprint={handleResetBlueprint}
          onRefreshArtifacts={refreshArtifacts}
          canEditPlanner={canEditPlanner}
          canEditProfiles={canEditProfiles}
        />

        <Editor
          tabs={tabs}
          activeTab={activeTab}
          viewMode={uiState.activeViewMode}
          lineageSubMode={uiState.selectedLineageSubMode}
          planner={parsedPlanner}
          plannerJsonError={plannerJsonError}
          report={executionReport}
          artifacts={artifacts}
          selectedNodeId={selectedNode?.id || null}
          focusedModelName={focusedModelName}
          canEditPlanner={canEditPlanner}
          profiles={{
            canEdit: canEditProfiles,
            saving: profilesSaving,
            error: profilesError,
            savedAt: profilesSavedAt,
            saveBlockedReason: profilesSaveBlockedReason,
            onChange: (content) => {
              setProfilesError(null);
              updateTabContent(PROFILES_FILE_PATH, content);
            },
            onSave: handleSaveProfiles,
          }}
          stage4={{
            actor,
            rbacStrict,
            busy: stage4Busy,
            error: stage4Error,
            lastRelease: stage4Release,
            targetBranch,
            commitMessage,
            onChangeTargetBranch: setTargetBranch,
            onChangeCommitMessage: setCommitMessage,
            onRequestPromotion: handleRequestPromotion,
            onApproveProduction: handleApproveProduction,
            onRejectProduction: handleRejectProduction,
          }}
          onSelectTab={(path) => {
            setActiveTabPath(path);
            syncModelFocusFromFilePath(path);
          }}
          onCloseTab={closeTab}
          onChangePlannerText={updatePlannerText}
          onFormatPlanner={formatPlannerJson}
          onChangeViewMode={(mode: WorkspaceViewMode) =>
            updateUiState({ activeViewMode: mode })
          }
          onChangeLineageSubMode={(subMode) =>
            updateUiState({ selectedLineageSubMode: subMode })
          }
          onSelectNode={(nodeData) => {
            setSelectedNode(nodeData);
            if (nodeData.modelSpec) {
              setFocusedModelName(nodeData.modelSpec.name);
            }
          }}
          onFocusModelLineage={(modelName) => setFocusedModelName(modelName)}
          onOpenLogsModal={() => setIsLogsModalOpen(true)}
          onOpenArtifactPath={handleOpenArtifactPath}
        />

        <MetadataSidebar
          collapsed={uiState.metadataCollapsed}
          onToggleCollapse={() =>
            updateUiState({ metadataCollapsed: !uiState.metadataCollapsed })
          }
          planner={parsedPlanner}
          report={executionReport}
          selectedNode={selectedNode}
          activeModelName={focusedModelName}
          onSelectModel={handleSelectModelFromInspector}
        />
      </div>

      {/* Modals */}
      <DbtInitModal
        isOpen={isDbtModalOpen}
        onClose={() => setIsDbtModalOpen(false)}
        initialProjectName={parsedPlanner?.project_name || runtimeConfig?.project_name || 'enterprise_dw'}
        initialWarehouse={parsedPlanner?.warehouse || runtimeConfig?.warehouse || 'duckdb'}
        onRuntimeUpdated={(cfg) => {
          setRuntimeConfig(cfg);
          syncRuntimeMetadata(cfg.project_name, cfg.warehouse);
        }}
        onOpenLogs={() => setIsLogsModalOpen(true)}
      />

      <LogResultModal
        isOpen={isLogsModalOpen}
        onClose={() => setIsLogsModalOpen(false)}
        report={executionReport}
        runtimeConfig={runtimeConfig}
        artifacts={artifacts}
      />

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, isOpen: false }))}
      />
    </div>
  );
};
