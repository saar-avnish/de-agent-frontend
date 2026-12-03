import {
  EditorTab,
  ExecutionReport,
  LineageNodeData,
  PlannerContract,
  WorkspaceFile,
  WorkspaceViewMode,
} from '../../../types';

export interface EditorProps {
  tabs: EditorTab[];
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  lineageSubMode: 'project' | 'model';
  planner: PlannerContract | null;
  plannerJsonError: string | null;
  report: ExecutionReport | null;
  artifacts: WorkspaceFile[];
  selectedNodeId: string | null;
  focusedModelName: string | null;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangePlannerText: (text: string) => void;
  onFormatPlanner: () => void;
  onChangeViewMode: (mode: WorkspaceViewMode) => void;
  onChangeLineageSubMode: (subMode: 'project' | 'model') => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onFocusModelLineage: (modelName: string) => void;
  onOpenLogsModal: () => void;
  onOpenArtifactPath?: (filePath: string) => void;
}
