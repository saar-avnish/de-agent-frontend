import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Play,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiClient } from '../../config/api';
import {
  ExecutionReport,
  FileTreeNode,
  HealthStatus,
  LineageNodeData,
  ModelSpec,
  RuntimeConfig,
  WorkspaceViewMode,
} from '../../types';
import { DbtInitModal } from '../dbt/DbtInitModal';
import {
  Editor,
  useFileTabs,
  usePlannerDraft,
} from '../editor/Editor';
import { inferMedallionTier } from '../editor/GraphView';
import { MetadataSidebar } from '../editor/MetadataSidebar';
import { ConfirmModal } from './ConfirmModal';
import { LogResultModal } from './LogResultModal';
import {
  BLUEPRINT_FILE_PATH,
  Sidebar,
  useProjectArtifacts,
} from './Sidebar';
import { IdeUiState, loadUiState, saveUiState } from './uiState';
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
  } = useFileTabs(plannerText, plannerDirty, artifacts);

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
      const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
      const matched = artifacts.find(
        (a) => a.path.replace(/\\/g, '/').replace(/^\/+/, '') === normalized
      );
      if (!matched) return;
      const cleanPath = matched.path.replace(/\\/g, '/').replace(/^\/+/, '');
      openFileTab({
        id: cleanPath,
        name: matched.name,
        path: cleanPath,
        type: 'file',
        category: matched.category,
        extension: matched.extension,
        sizeBytes: matched.size_bytes,
        content: matched.content,
        readOnly: true,
      });
      syncModelFocusFromFilePath(cleanPath);
      updateUiState({ activeViewMode: 'code' });
    },
    [artifacts, openFileTab, syncModelFocusFromFilePath, updateUiState]
  );

  const handleRunPipeline = async () => {
    if (!parsedPlanner) return;
    setRunningPipeline(true);
    setPipelineError(null);
    try {
      const report = await apiClient.runStagesToStage3(parsedPlanner);
      setExecutionReport(report);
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
            <span className="ide-badge badge-info">Stage 1–3 IDE</span>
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

          <button
            type="button"
            className="ide-btn ide-runtime-btn"
            onClick={() => setIsDbtModalOpen(true)}
            title="Configure dialect and run dbt debug / init"
          >
            <span className="status-dot status-dot--cyan" />
            <Cpu size={13} />
            <span>
              {warehouseBadge} ({dialectBadge})
            </span>
          </button>

          <button
            type="button"
            className="ide-btn"
            onClick={() => setIsLogsModalOpen(true)}
            title="Open raw CLI logs & GoF trace modal"
          >
            <Terminal size={13} />
            <span>Logs</span>
          </button>

          <button
            type="button"
            className="ide-btn ide-btn-primary"
            onClick={handleRunPipeline}
            disabled={runningPipeline || Boolean(plannerJsonError) || !parsedPlanner}
          >
            <Play size={13} />
            <span>{runningPipeline ? 'Running Stage 1 → 3...' : 'Run Stage 1 → 3'}</span>
          </button>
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
