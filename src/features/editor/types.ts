import type React from 'react';
import {
  EditorTab,
  ExecutionReport,
  LineageNodeData,
  PlannerContract,
  WorkspaceViewMode,
} from '../../types';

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

export interface EditorProps {
  tabs: EditorTab[];
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  lineageSubMode: 'project' | 'model';
  planner: PlannerContract | null;
  plannerJsonError: string | null;
  report: ExecutionReport | null;
  selectedNodeId: string | null;
  focusedModelName: string | null;
  canEditPlanner: boolean;
  /** Inspector toggle rendered at the end of each view's toolbar. */
  inspectorToggle: React.ReactNode;
  profiles: ProfilesEditorControls;
  /** The Review view (stage evidence + HITL decision footer), rendered when viewMode is 'review'. */
  reviewPanel: React.ReactNode;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangePlannerText: (text: string) => void;
  onFormatPlanner: () => void;
  onChangeLineageSubMode: (subMode: 'project' | 'model') => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  onFocusModelLineage: (modelName: string) => void;
}
