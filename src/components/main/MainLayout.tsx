import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  FolderOpen,
  ListChecks,
  PanelRight,
  Play,
  Rocket,
  Share2,
  Terminal,
} from 'lucide-react';
import { apiClient } from '../../config/api';
import { DENIED_REASONS, ROLE_LABELS } from '../../config/rbac';
import { getStage4Eligibility } from '../../config/stage4';
import {
  ExecutionReport,
  FileTreeNode,
  HealthStatus,
  LineageNodeData,
  ModelSpec,
  RuntimeConfig,
  Stage4ApprovalResponse,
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
import { ExecutionStrip } from './ExecutionStrip';
import { GuardedButton } from './GuardedButton';
import { LogResultModal } from './LogResultModal';
import { RunProgressBar, RunStepStatus } from './RunProgress';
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
import { WorkspacePopover } from './WorkspacePopover';
import './MainLayout.css';

const PROFILES_LOCKED_STATUSES = new Set(['PENDING_APPROVAL', 'APPROVED', 'PROMOTED']);

const VIEW_MODES: Array<{ mode: WorkspaceViewMode; label: string; icon: React.ReactNode }> = [
  { mode: 'code', label: 'Editor', icon: <Code2 size={14} /> },
  { mode: 'lineage', label: 'Lineage', icon: <Share2 size={14} /> },
  { mode: 'diagnostics', label: 'Checks', icon: <ListChecks size={14} /> },
];

/** Simulated step cadence while the single synchronous run request is in flight. */
const RUN_STEP_ADVANCE_MS = [1200, 4200];
const RUN_RESULT_LINGER_MS = 3200;

function stepFromStatus(status: string | undefined): RunStepStatus {
  if (status === 'PASSED') return 'passed';
  if (status === 'FAILED') return 'failed';
  return 'skipped';
}

export const MainLayout: React.FC = () => {
  const [uiState, setUiState] = useState<IdeUiState>(() => loadUiState());

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [executionReport, setExecutionReport] = useState<ExecutionReport | null>(null);

  const [runningPipeline, setRunningPipeline] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [runSteps, setRunSteps] = useState<RunStepStatus[] | null>(null);
  const runTimersRef = useRef<number[]>([]);


  const [selectedNode, setSelectedNode] = useState<LineageNodeData | null>(null);
  const [focusedModelName, setFocusedModelName] = useState<string | null>(null);

  // Upstream Context (role + allowed domains drive X-User-Role / X-Allowed-Domains on every request)
  const { actor, role, setRole, allowedDomains, setAllowedDomains, resolvedByBackend } =
    useActorContext();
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

  // Upstream context switch (role or allowed domains): re-read the active execution and its
  // artifacts, since the backend redacts PII per role and scopes reads to X-Allowed-Domains.
  // If the execution falls outside the new domain scope, fall back to the latest accessible one.
  const executionIdRef = useRef<string | null>(null);
  executionIdRef.current = executionReport?.execution_id ?? null;
  const isFirstContextRender = useRef(true);
  useEffect(() => {
    if (isFirstContextRender.current) {
      isFirstContextRender.current = false;
      return;
    }
    setStage4Error(null);
    setProfilesError(null);
    setPipelineError(null);
    const execId = executionIdRef.current;
    if (!execId) return;
    apiClient
      .getExecution(execId)
      .then((fresh) => {
        setExecutionReport(fresh);
        refreshArtifacts();
      })
      .catch(() =>
        apiClient
          .getLatestExecution()
          .then(setExecutionReport)
          .catch(() => setExecutionReport(null))
      );
    // refreshArtifacts is recreated each render; the upstream context is the only trigger here.
  }, [role, allowedDomains]);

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

  const clearRunTimers = () => {
    runTimersRef.current.forEach((t) => window.clearTimeout(t));
    runTimersRef.current = [];
  };
  useEffect(() => clearRunTimers, []);

  const handleRunPipeline = async () => {
    if (!parsedPlanner || !perms.can_run_pipeline || runningPipeline) return;
    clearRunTimers();
    setRunningPipeline(true);
    setPipelineError(null);
    setRunSteps(['active', 'pending', 'pending', 'pending']);
    RUN_STEP_ADVANCE_MS.forEach((delay, i) => {
      runTimersRef.current.push(
        window.setTimeout(() => {
          setRunSteps((prev) => {
            if (!prev || prev[i] !== 'active') return prev;
            const next = [...prev];
            next[i] = 'passed';
            next[i + 1] = 'active';
            return next;
          });
        }, delay)
      );
    });

    let finalSteps: RunStepStatus[];
    try {
      const report = await apiClient.runStagesToStage3(parsedPlanner);
      setExecutionReport(report);
      setStage4Error(null);
      setProfilesSavedAt(null);
      markClean();
      const s1 = report.stages.find((s) => s.stage_name.startsWith('Stage 1:'));
      const s2 = report.stages.find((s) => s.stage_name.startsWith('Stage 2:'));
      const s3 = report.gate_3 || report.stages.find((s) => s.stage_name.startsWith('Stage 3:'));
      const passed = report.success && !report.short_circuited;
      finalSteps = [
        stepFromStatus(s1?.status),
        stepFromStatus(s2?.status),
        stepFromStatus(s3?.status),
        passed ? 'passed' : 'failed',
      ];
      if (!passed) updateUiState({ activeViewMode: 'diagnostics' });
    } catch (err: any) {
      setPipelineError(err.message || 'Pipeline run failed');
      updateUiState({ activeViewMode: 'diagnostics' });
      finalSteps = ['failed', 'skipped', 'skipped', 'failed'];
    } finally {
      clearRunTimers();
      setRunningPipeline(false);
    }
    setRunSteps(finalSteps);
    runTimersRef.current.push(window.setTimeout(() => setRunSteps(null), RUN_RESULT_LINGER_MS));
  };

  // ---------------------------------------------------------------- profiles.yml (Maintainer/Admin)

  const promotionStatus = executionReport?.promotion_status || 'NOT_REQUESTED';
  const profilesSaveBlockedReason = !executionReport
    ? 'Run the pipeline first: profiles.yml overrides are stored per execution'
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

  const runStage4Action = async (action: Stage4Action, fn: (execId: string) => Promise<void>) => {
    if (!executionReport) return;
    const execId = executionReport.execution_id;
    setStage4Busy(action);
    setStage4Error(null);
    try {
      await fn(execId);
    } catch (err: any) {
      setStage4Error(err.message || `Promotion ${action} failed`);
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
      title: 'Approve and promote to production?',
      message: `Export the release pull request for ${execId} against "${branch}". This approval is recorded in the audit log under ${actor.user_id} (${ROLE_LABELS[actor.role]}).`,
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

  const handleExecutionLookup = async (execId: string) => {
    const fetched = execId ? await apiClient.getExecution(execId) : await apiClient.getLatestExecution();
    setExecutionReport(fetched);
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

  const warehouse = (runtimeConfig?.warehouse || parsedPlanner?.warehouse || 'duckdb').toLowerCase();
  const dialectLabel = warehouse === 'duckdb' ? 'duckdb · sandbox' : warehouse;
  const projectName = parsedPlanner?.project_name || runtimeConfig?.project_name || 'Untitled project';
  const filesOpen = !uiState.sidebarCollapsed;
  const inspectorOpen = !uiState.metadataCollapsed;
  const showStrip = Boolean(executionReport) || runSteps !== null;

  // Contextual Promote: only after a passing run, and only for roles that hold a Stage 4 permission.
  const promoteMode: 'approve' | 'request' | null =
    perms.can_approve_production && stage4Eligibility.canApprove
      ? 'approve'
      : perms.can_request_promotion && stage4Eligibility.canRequest
        ? 'request'
        : null;
  const handlePromote = () => {
    if (promoteMode === 'approve') handleApproveProduction();
    else if (promoteMode === 'request') handleRequestPromotion();
  };

  const runBlockedReason = !parsedPlanner
    ? plannerJsonError
      ? 'Fix the planner.json syntax error first'
      : 'Add a planner.json contract first'
    : null;

  const inspectorToggle = (
    <button
      type="button"
      className={`icon-btn icon-btn--sm ${inspectorOpen ? 'is-active' : ''}`}
      onClick={() => updateUiState({ metadataCollapsed: inspectorOpen })}
      title={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
      aria-label={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
      aria-pressed={inspectorOpen}
    >
      <PanelRight size={14} />
    </button>
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-left">
          <span className="app-wordmark">DE-Agent</span>
          <span className="app-header-divider" aria-hidden="true" />
          <button
            type="button"
            className={`ide-btn ide-btn-ghost files-toggle ${filesOpen ? 'is-active' : ''}`}
            onClick={() => updateUiState({ sidebarCollapsed: filesOpen })}
            aria-expanded={filesOpen}
            aria-controls="files-drawer"
            title={filesOpen ? 'Close Files' : 'Open Files'}
          >
            <FolderOpen size={14} />
            <span>Files</span>
          </button>
          <span className="app-project" title={projectName}>
            <span className="app-project-name">{projectName}</span>
            {plannerDirty && <span className="app-project-dirty" title="Unsaved planner.json changes" />}
          </span>
        </div>

        <nav className="segmented" aria-label="Workspace view">
          {VIEW_MODES.map(({ mode, label, icon }) => (
            <button
              key={mode}
              type="button"
              className={`seg-btn ${uiState.activeViewMode === mode ? 'is-active' : ''}`}
              aria-pressed={uiState.activeViewMode === mode}
              onClick={() => updateUiState({ activeViewMode: mode })}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="app-header-right">
          <GuardedButton
            allowed={perms.can_run_pipeline}
            deniedReason={DENIED_REASONS.can_run_pipeline}
            disabledReason={runningPipeline ? 'A run is in progress' : runBlockedReason}
            className="ide-btn ide-btn-primary run-btn"
            onClick={handleRunPipeline}
            disabled={runningPipeline || Boolean(runBlockedReason)}
            title="Validate the contract, build the graph, generate SQL and run unit tests"
            aria-busy={runningPipeline}
          >
            <Play size={13} fill="currentColor" />
            <span>Run</span>
          </GuardedButton>

          {promoteMode && (
            <button
              type="button"
              className="ide-btn promote-btn"
              onClick={handlePromote}
              disabled={stage4Busy !== null}
              title={
                promoteMode === 'approve'
                  ? 'Approve and export the production release'
                  : 'Request production promotion (admin approval required)'
              }
            >
              <Rocket size={13} />
              <span>Promote</span>
            </button>
          )}

          <span className="app-header-divider" aria-hidden="true" />

          <GuardedButton
            allowed={perms.can_init_runtime}
            deniedReason={DENIED_REASONS.can_init_runtime}
            className="icon-btn"
            onClick={() => setIsDbtModalOpen(true)}
            title={`Runtime · ${dialectLabel}`}
            aria-label="Runtime"
          >
            <Cpu size={16} />
            <span
              className={`icon-btn-dot ${
                runtimeConfig?.status === 'INITIALIZED' ? 'icon-btn-dot--ok' : 'icon-btn-dot--warn'
              }`}
            />
          </GuardedButton>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setIsLogsModalOpen(true)}
            title="Logs"
            aria-label="Logs"
          >
            <Terminal size={16} />
          </button>

          <WorkspacePopover
            actor={actor}
            role={role}
            onChangeRole={setRole}
            allowedDomains={allowedDomains}
            onChangeAllowedDomains={setAllowedDomains}
            resolvedByBackend={resolvedByBackend}
            health={health}
            isOnline={isOnline}
            onLookupExecution={handleExecutionLookup}
          />
        </div>
      </header>

      <RunProgressBar steps={runSteps} />

      {showStrip && (
        <ExecutionStrip
          report={executionReport}
          runSteps={runSteps}
          runError={pipelineError}
          dialect={dialectLabel}
          onOpenChecks={() => updateUiState({ activeViewMode: 'diagnostics' })}
        />
      )}

      <div className="app-body">
        <Sidebar
          collapsed={uiState.sidebarCollapsed}
          onToggleCollapse={() => updateUiState({ sidebarCollapsed: true })}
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
          runError={pipelineError}
          artifacts={artifacts}
          selectedNodeId={selectedNode?.id || null}
          focusedModelName={focusedModelName}
          canEditPlanner={canEditPlanner}
          inspectorToggle={inspectorToggle}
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
          onChangeLineageSubMode={(subMode) =>
            updateUiState({ selectedLineageSubMode: subMode })
          }
          onSelectNode={(nodeData) => {
            setSelectedNode(nodeData);
            if (nodeData.modelSpec) {
              setFocusedModelName(nodeData.modelSpec.name);
            }
            // A lineage node click reveals the inspector for that node.
            if (uiState.metadataCollapsed) updateUiState({ metadataCollapsed: false });
          }}
          onClearSelection={() => setSelectedNode(null)}
          onFocusModelLineage={(modelName) => setFocusedModelName(modelName)}
          onOpenLogsModal={() => setIsLogsModalOpen(true)}
          onOpenArtifactPath={handleOpenArtifactPath}
        />

        <MetadataSidebar
          collapsed={uiState.metadataCollapsed}
          onToggleCollapse={() => updateUiState({ metadataCollapsed: true })}
          planner={parsedPlanner}
          report={executionReport}
          selectedNode={selectedNode}
          activeModelName={focusedModelName}
          onSelectModel={handleSelectModelFromInspector}
        />
      </div>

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
