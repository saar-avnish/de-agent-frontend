import { FileTreeNode, WorkspaceFile } from '../../../types';

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  projectName: string;
  warehouse: string;
  plannerContent: string;
  plannerDirty: boolean;
  plannerJsonError: string | null;
  artifacts: WorkspaceFile[];
  loadingArtifacts: boolean;
  activeFilePath: string;
  onSelectFile: (node: FileTreeNode) => void;
  onUploadFile: (file: File) => void;
  onFormatJson: () => void;
  onResetBlueprint: () => void;
  onRefreshArtifacts: () => void;
  canEditPlanner: boolean;
  canEditProfiles: boolean;
}
