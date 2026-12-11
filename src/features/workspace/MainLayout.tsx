import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  Code2,
  Cpu,
  FastForward,
  FolderOpen,
  ListChecks,
  PanelRight,
  Play,
  Share2,
  Terminal,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { awaitingStage, defaultReviewStage, stageState } from '../../config/hitl';
import { DENIED_REASONS, ROLE_LABELS } from '../../config/rbac';
import {
  ExecutionReport,
  FileTreeNode,
  HealthStatus,
  LineageNodeData,
  ModelSpec,
  RunMode,
  RuntimeConfig,
  ScheduleSpec,
  StageNumber,
  WorkspaceViewMode,
} from '../../types';
import { DbtInitModal, LogResultModal } from '../runtime';
import { Editor, MetadataSidebar, useFileTabs, usePlannerDraft } from '../editor';
import { inferMedallionTier } from '../lineage';
import { StageDecisionInput, StageReviewPanel, StageStepper } from '../review';
import { ScheduleModal } from '../schedule';
import { ConfirmModal } from '../../components/ConfirmModal';
import { GuardedButton } from '../../components/GuardedButton';
import {
  BLUEPRINT_FILE_PATH,
  PROFILES_FILE_PATH,
  Sidebar,
  isArtifactReadOnly,
  normalizeArtifactPath,
  useProjectArtifacts,
} from '../files';
import { IdeUiState, loadUiState, saveUiState } from './uiState';
import { useActorContext } from './useActorContext';
import { WorkspacePopover } from './WorkspacePopover';
import { errorMessage } from '../../utils/errors';
import './MainLayout.css';

const PROFILES_LOCKED_STATUSES = new Set(['PENDING_APPROVAL', 'APPROVED', 'PROMOTED']);
const SCHEDULE_EDITABLE_PROMOTION = new Set(['NOT_REQUESTED', 'REJECTED']);

const VIEW_MODES: Array<{ mode: WorkspaceViewMode; label: string; icon: React.ReactNode }> = [
  { mode: 'code', label: 'Editor', icon: <Code2 size={14} /> },
  { mode: 'lineage', label: 'Lineage', icon: <Share2 size={14} /> },
  { mode: 'review', label: 'Review', icon: <ListChecks size={14} /> },
];

const RUN_MODES: Array<{ mode: RunMode; label: string; hint: string; icon: React.ReactNode }> = [
  {
    mode: 'hitl',
    label: 'Step-by-Step Approval (HITL)',
    hint: 'Pause after every stage for review and sign-off',
    icon: <ClipboardCheck size={14} />,
  },
  {
    mode: 'auto',
    label: 'Auto-Run to Stage 3',
    hint: 'Contract, architecture, SQL & tests in one pass',
    icon: <FastForward size={14} />,
  },
];

/** Simulated stage cadence while a single synchronous auto-run request is in flight. */
const AUTO_RUN_STAGE_MS: Array<[number, StageNumber]> = [
  [1500, 2],
  [4500, 3],
];

type ConfirmState = {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
};

const CLOSED_CONFIRM: ConfirmState = {
  isOpen: false,
  title: '',
  message: '',
  confirmLabel: 'Confirm',
  onConfirm: () => {},
};

export const MainLayout: React.FC = () => {
  const [uiState, setUiState] = useState<IdeUiState>(() => loadUiState());

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [executionReport, setExecutionReport] = useState<ExecutionReport | null>(null);

  // Run / HITL decision state
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [busyStage, setBusyStage] = useState<StageNumber | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [reviewStageOverride, setReviewStageOverride] = useState<StageNumber | null>(null);
  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const runMenuRef = useRef<HTMLDivElement>(null);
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

  const [isDbtModalOpen, setIsDbtModalOpen] = useState(false);
  const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(CLOSED_CONFIRM);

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

  const busy = runningPipeline || deciding;
  const awaiting = awaitingStage(executionReport);
  const reviewStage = reviewStageOverride ?? defaultReviewStage(executionReport);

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
    apiClient
      .getRuntimeConfig()
      .then(setRuntimeConfig)
      .catch(() => {});
    apiClient
      .getLatestExecution()
      .then(setExecutionReport)
      .catch(() => {});
  }, []);

  // Upstream context switch (role or allowed domains): re-read the active execution and its
  // artifacts, since the backend redacts PII per role and scopes reads to X-Allowed-Domains.
  // If the execution falls outside the new domain scope, fall back to the latest accessible one.
  const executionIdRef = useRef<string | null>(null);
  useEffect(() => {
    executionIdRef.current = executionReport?.execution_id ?? null;
  }, [executionReport?.execution_id]);
  const contextKey = `${role}|${allowedDomains}`;
  const lastContextKeyRef = useRef(contextKey);
  useEffect(() => {
    // Only a real context switch re-reads; the mount (and StrictMode's re-run) is a no-op.
    if (lastContextKeyRef.current === contextKey) return;
    lastContextKeyRef.current = contextKey;
    setDecisionError(null);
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
  }, [contextKey, refreshArtifacts]);

  // Close the Run menu on any outside click.
  useEffect(() => {
    if (!runMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!runMenuRef.current?.contains(e.target as Node)) setRunMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRunMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [runMenuOpen]);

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
          title: 'Overwrite unsaved blueprint?',
          message: `You have unsaved edits in planner.json. Replace the editor buffer with "${file.name}"?`,
          confirmLabel: 'Overwrite',
          onConfirm: () => {
            setConfirmState(CLOSED_CONFIRM);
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
      title: 'Reset planner.json?',
      message: 'This clears the current blueprint back to an empty contract skeleton.',
      confirmLabel: 'Reset',
      onConfirm: () => {
        setConfirmState(CLOSED_CONFIRM);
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
    (filePath: string, revealInFiles = false) => {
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
      updateUiState(
        revealInFiles
          ? { activeViewMode: 'code', sidebarCollapsed: false }
          : { activeViewMode: 'code' }
      );
    },
    [
      artifacts,
      openFileTab,
      syncModelFocusFromFilePath,
      updateUiState,
      canEditPlanner,
      canEditProfiles,
    ]
  );

  const openReview = useCallback(
    (stage: StageNumber | null = null) => {
      setReviewStageOverride(stage);
      updateUiState({ activeViewMode: 'review' });
    },
    [updateUiState]
  );

  // ---------------------------------------------------------------- run (HITL or auto)

  const clearRunTimers = () => {
    runTimersRef.current.forEach((t) => window.clearTimeout(t));
    runTimersRef.current = [];
  };
  useEffect(() => clearRunTimers, []);

  const handleRunPipeline = async (mode: RunMode = uiState.runMode) => {
    setRunMenuOpen(false);
    if (!parsedPlanner || !perms.can_run_pipeline || busy) return;
    clearRunTimers();
    setRunningPipeline(true);
    setPipelineError(null);
    setDecisionError(null);
    setBusyStage(1);
    if (mode === 'auto') {
      AUTO_RUN_STAGE_MS.forEach(([delay, stage]) => {
        runTimersRef.current.push(window.setTimeout(() => setBusyStage(stage), delay));
      });
    }

    try {
      const report = await apiClient.runPipeline(parsedPlanner, mode === 'hitl');
      setExecutionReport(report);
      setProfilesSavedAt(null);
      markClean();
      const failed = !report.success && !awaitingStage(report);
      if (mode === 'hitl' || failed) openReview(null);
    } catch (err) {
      setPipelineError(errorMessage(err, 'Pipeline run failed'));
      openReview(1);
    } finally {
      clearRunTimers();
      setRunningPipeline(false);
      setBusyStage(null);
    }
  };

  const chooseRunMode = (mode: RunMode) => {
    updateUiState({ runMode: mode });
    handleRunPipeline(mode);
  };

  // ---------------------------------------------------------------- HITL decisions

  const performDecision = async ({ stage, decision, note, targetBranch }: StageDecisionInput) => {
    if (!executionReport || busy) return;
    const execId = executionReport.execution_id;
    setDeciding(true);
    setDecisionError(null);
    setBusyStage(decision === 'approve' && stage < 3 ? ((stage + 1) as StageNumber) : null);
    try {
      const report = await apiClient.decideStage(execId, stage, decision, { note, targetBranch });
      setExecutionReport(report);
      refreshArtifacts();
      setReviewStageOverride(null);
      if (decision === 'reject' && stage < 4) {
        // Reject & Edit: back to the contract with the reviewer's note on record.
        setActiveTabPath(BLUEPRINT_FILE_PATH);
        updateUiState({ activeViewMode: 'code' });
      }
    } catch (err) {
      setDecisionError(errorMessage(err, `Stage ${stage} decision failed`));
      // The backend may have advanced or recorded state before failing: resync.
      reloadExecution(execId).catch(() => {});
    } finally {
      setDeciding(false);
      setBusyStage(null);
    }
  };

  const handleDecide = (input: StageDecisionInput) => {
    if (input.stage === 4 && input.decision === 'approve' && executionReport) {
      setConfirmState({
        isOpen: true,
        title: 'Approve and promote to production?',
        message: `Export the release pull request for ${executionReport.execution_id} against "${input.targetBranch}". The approval is recorded under ${actor.user_id} (${ROLE_LABELS[actor.role]}).`,
        confirmLabel: 'Approve & Promote',
        onConfirm: () => {
          setConfirmState(CLOSED_CONFIRM);
          performDecision(input);
        },
      });
      return;
    }
    performDecision(input);
  };

  const handleRequestPromotion = async () => {
    if (!executionReport || !perms.can_request_promotion || busy) return;
    const execId = executionReport.execution_id;
    setDeciding(true);
    setDecisionError(null);
    try {
      await apiClient.requestStage4Promotion(execId);
      await reloadExecution(execId);
      setReviewStageOverride(4);
    } catch (err) {
      setDecisionError(errorMessage(err, 'Promotion request failed'));
    } finally {
      setDeciding(false);
    }
  };

  // ---------------------------------------------------------------- schedules (Maintainer/Admin)

  const plannerSchedules = parsedPlanner?.schedules ?? [];

  const handleSaveSchedules = async (schedules: ScheduleSpec[]): Promise<string> => {
    if (!perms.can_edit_schedules) throw new Error(DENIED_REASONS.can_edit_schedules);
    if (!parsedPlanner) throw new Error('Fix the planner.json syntax error first');
    updatePlannerText(JSON.stringify({ ...parsedPlanner, schedules }, null, 2));

    const report = executionReport;
    const stage1Ran = report !== null && stageState(report, 1) !== 'NOT_STARTED';
    const stage1Ok =
      report !== null &&
      ['PASSED', 'APPROVED', 'AWAITING_APPROVAL'].includes(stageState(report, 1));
    if (!report || !stage1Ran) return 'Saved to planner.json: schedules apply on the next run';
    if (
      !stage1Ok ||
      !SCHEDULE_EDITABLE_PROMOTION.has(String(report.promotion_status ?? 'NOT_REQUESTED'))
    ) {
      return `Saved to planner.json (execution ${report.execution_id} is locked: schedules apply on the next run)`;
    }
    const res = await apiClient.updateSchedules(report.execution_id, schedules);
    setExecutionReport(res.report);
    refreshArtifacts();
    const regenerated = Object.keys(res.generated_files).length;
    return regenerated > 0
      ? `Saved · ${regenerated} orchestration file${regenerated === 1 ? '' : 's'} regenerated`
      : 'Saved to planner.json and the active execution';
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
    } catch (err) {
      setProfilesError(errorMessage(err, 'Failed to save profiles.yml'));
    } finally {
      setProfilesSaving(false);
    }
  };

  const handleExecutionLookup = async (execId: string) => {
    const fetched = execId
      ? await apiClient.getExecution(execId)
      : await apiClient.getLatestExecution();
    setExecutionReport(fetched);
    setReviewStageOverride(null);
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

  const warehouse = (
    executionReport?.warehouse ||
    parsedPlanner?.warehouse ||
    runtimeConfig?.warehouse ||
    'duckdb'
  ).toLowerCase();
  const dialectLabel = warehouse === 'duckdb' ? 'duckdb · sandbox' : warehouse;
  const projectName =
    parsedPlanner?.project_name || runtimeConfig?.project_name || 'Untitled project';
  const filesOpen = !uiState.sidebarCollapsed;
  const inspectorOpen = !uiState.metadataCollapsed;
  const activeRunLabel =
    RUN_MODES.find((m) => m.mode === uiState.runMode)?.label ?? 'Step-by-Step Approval (HITL)';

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

  const reviewPanel = (
    <StageReviewPanel
      key={`${executionReport?.execution_id ?? 'none'}:${reviewStage}`}
      report={executionReport}
      planner={parsedPlanner}
      actor={actor}
      stage={reviewStage}
      busy={busy}
      error={decisionError}
      runError={pipelineError}
      onDecide={handleDecide}
      onRequestPromotion={handleRequestPromotion}
      onRun={() => chooseRunMode('hitl')}
      canRun={Boolean(parsedPlanner) && !busy}
      onOpenLineage={() => updateUiState({ activeViewMode: 'lineage' })}
      onOpenArtifact={(path) => handleOpenArtifactPath(path, true)}
      onOpenSchedules={() => setIsScheduleOpen(true)}
    />
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-left">
          <span className="app-brand">
            <span className="app-mark" aria-hidden="true" />
            <span className="app-wordmark">DE-Agent</span>
          </span>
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
          <span className="app-project" title={`${projectName} · ${warehouse}`}>
            <span className="app-project-name">{projectName}</span>
            <span className="app-project-wh">{warehouse}</span>
            {plannerDirty && (
              <span className="app-project-dirty" title="Unsaved planner.json changes" />
            )}
          </span>
        </div>

        <nav className="segmented" aria-label="Workspace view">
          {VIEW_MODES.map(({ mode, label, icon }) => (
            <button
              key={mode}
              type="button"
              className={`seg-btn ${uiState.activeViewMode === mode ? 'is-active' : ''}`}
              aria-pressed={uiState.activeViewMode === mode}
              onClick={() =>
                mode === 'review' ? openReview(null) : updateUiState({ activeViewMode: mode })
              }
            >
              {icon}
              <span>{label}</span>
              {mode === 'review' && awaiting !== null && (
                <span
                  className="seg-dot"
                  title={`Stage ${awaiting} is awaiting a decision`}
                  aria-label={`Stage ${awaiting} awaiting a decision`}
                />
              )}
            </button>
          ))}
        </nav>

        <div className="app-header-right">
          <div className="run-split" ref={runMenuRef}>
            <GuardedButton
              allowed={perms.can_run_pipeline}
              deniedReason={DENIED_REASONS.can_run_pipeline}
              disabledReason={busy ? 'A run is in progress' : runBlockedReason}
              className="ide-btn ide-btn-primary run-btn"
              onClick={() => handleRunPipeline()}
              disabled={busy || Boolean(runBlockedReason)}
              title={`Run · ${activeRunLabel}`}
              aria-busy={runningPipeline}
            >
              <Play size={12} fill="currentColor" />
              <span>Run</span>
              <span className="run-btn-mode">{uiState.runMode === 'hitl' ? 'HITL' : 'Auto'}</span>
            </GuardedButton>
            {perms.can_run_pipeline && (
              <button
                type="button"
                className="ide-btn ide-btn-primary run-caret"
                onClick={() => setRunMenuOpen((open) => !open)}
                disabled={busy}
                aria-haspopup="menu"
                aria-expanded={runMenuOpen}
                aria-label="Choose run mode"
              >
                <ChevronDown size={13} />
              </button>
            )}
            {runMenuOpen && (
              <div className="run-menu" role="menu">
                {RUN_MODES.map((m) => (
                  <button
                    key={m.mode}
                    type="button"
                    role="menuitemradio"
                    aria-checked={uiState.runMode === m.mode}
                    className="run-menu-item"
                    onClick={() => chooseRunMode(m.mode)}
                    disabled={Boolean(runBlockedReason)}
                    title={runBlockedReason ?? undefined}
                  >
                    <span className="run-menu-icon">{m.icon}</span>
                    <span className="run-menu-text">
                      <strong>{m.label}</strong>
                      <span>{m.hint}</span>
                    </span>
                    {uiState.runMode === m.mode && <Check size={13} className="run-menu-check" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <span className="app-header-divider" aria-hidden="true" />

          <button
            type="button"
            className="icon-btn"
            onClick={() => setIsScheduleOpen(true)}
            title={`Schedules · ${plannerSchedules.length} defined`}
            aria-label="Schedules"
          >
            <CalendarClock size={16} />
            {plannerSchedules.length > 0 && (
              <span className="icon-btn-count">{plannerSchedules.length}</span>
            )}
          </button>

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

      <div className={`run-bar ${busy ? 'run-bar--active' : ''}`} aria-hidden="true" />

      <StageStepper
        report={executionReport}
        busyStage={busyStage}
        selectedStage={uiState.activeViewMode === 'review' ? reviewStage : null}
        dialect={dialectLabel}
        onSelectStage={(stage) => openReview(stage)}
      />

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
          selectedNodeId={selectedNode?.id || null}
          focusedModelName={focusedModelName}
          canEditPlanner={canEditPlanner}
          inspectorToggle={inspectorToggle}
          reviewPanel={reviewPanel}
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
          onSelectTab={(path) => {
            setActiveTabPath(path);
            syncModelFocusFromFilePath(path);
          }}
          onCloseTab={closeTab}
          onChangePlannerText={updatePlannerText}
          onFormatPlanner={formatPlannerJson}
          onChangeLineageSubMode={(subMode) => updateUiState({ selectedLineageSubMode: subMode })}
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

      {isScheduleOpen && (
        <ScheduleModal
          onClose={() => setIsScheduleOpen(false)}
          planner={parsedPlanner}
          canEdit={perms.can_edit_schedules}
          onSave={handleSaveSchedules}
        />
      )}

      <DbtInitModal
        isOpen={isDbtModalOpen}
        onClose={() => setIsDbtModalOpen(false)}
        initialProjectName={
          parsedPlanner?.project_name || runtimeConfig?.project_name || 'enterprise_dw'
        }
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
        onCancel={() => setConfirmState(CLOSED_CONFIRM)}
      />
    </div>
  );
};
