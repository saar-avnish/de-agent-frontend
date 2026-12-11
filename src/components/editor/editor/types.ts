import type React from 'react';
import {
  ActorContext,
  EditorTab,
  ExecutionReport,
  LineageNodeData,
  PlannerContract,
  Stage4ApprovalResponse,
  WorkspaceFile,
  WorkspaceViewMode,
} from '../../../types';

/** Role-gated profiles.yml editing state (Maintainer / Admin may edit). */
export interface ProfilesEditorControls {
  canEdit: boolean;
  saving: boolean;
  error: string | null;
  savedAt: string | null;
  /** Workflow reason saving is unavailable (no execution, promotion locked), if any. */
  saveBlockedReason: string | null;
  onChange: (content: string) => void;
  onSave: () => void;
}

export type Stage4Action = 'request' | 'approve' | 'reject';

/** Stage 4 promotion / approval controls rendered in the diagnostics view. */
export interface Stage4Controls {
  actor: ActorContext;
  busy: Stage4Action | null;
  error: string | null;
  lastRelease: Stage4ApprovalResponse | null;
  targetBranch: string;
  commitMessage: string;
  onChangeTargetBranch: (value: string) => void;
  onChangeCommitMessage: (value: string) => void;
  onRequestPromotion: () => void;
  onApproveProduction: () => void;
  onRejectProduction: () => void;
}

export interface EditorProps {
  tabs: EditorTab[];
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  lineageSubMode: 'project' | 'model';
  planner: PlannerContract | null;
  plannerJsonError: string | null;
  report: ExecutionReport | null;
  /** Transport-level run failure (no report produced), surfaced in Checks. */
  runError: string | null;
  artifacts: WorkspaceFile[];
  selectedNodeId: string | null;
  focusedModelName: string | null;
  canEditPlanner: boolean;
  /** Inspector toggle rendered at the end of each view's toolbar. */
  inspectorToggle: React.ReactNode;
  profiles: ProfilesEditorControls;
  stage4: Stage4Controls;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangePlannerText: (text: string) => void;
  onFormatPlanner: () => void;
  onChangeLineageSubMode: (subMode: 'project' | 'model') => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  onFocusModelLineage: (modelName: string) => void;
  onOpenLogsModal: () => void;
  onOpenArtifactPath?: (filePath: string) => void;
}
