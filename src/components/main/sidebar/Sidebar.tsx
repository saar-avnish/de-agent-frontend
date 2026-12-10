import React, { useMemo } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { SidebarProps } from './types';
import { buildProjectTree } from './utils';
import { SidebarHeader } from './SidebarHeader';
import { SidebarActions } from './SidebarActions';
import { FileTree } from './FileTree';

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  projectName,
  warehouse,
  plannerContent,
  plannerDirty,
  plannerJsonError,
  artifacts,
  loadingArtifacts,
  activeFilePath,
  onSelectFile,
  onUploadFile,
  onFormatJson,
  onResetBlueprint,
  onRefreshArtifacts,
  canEditPlanner,
  canEditProfiles,
}) => {
  const tree = useMemo(
    () => buildProjectTree(plannerContent, artifacts, { canEditPlanner, canEditProfiles }),
    [plannerContent, artifacts, canEditPlanner, canEditProfiles]
  );

  if (collapsed) {
    return (
      <aside className="ide-sidebar ide-sidebar--collapsed" aria-label="Project Explorer">
        <button
          type="button"
          className="ide-btn ide-btn-ghost"
          onClick={onToggleCollapse}
          title="Expand Project Explorer"
          aria-label="Expand Project Explorer"
        >
          <PanelLeftOpen size={16} />
        </button>
      </aside>
    );
  }

  return (
    <aside className="ide-sidebar" aria-label="Project Explorer">
      <SidebarHeader
        projectName={projectName}
        warehouse={warehouse}
        onCollapse={onToggleCollapse}
      />

      <SidebarActions
        onUploadFile={onUploadFile}
        onFormatJson={onFormatJson}
        onResetBlueprint={onResetBlueprint}
        onRefreshArtifacts={onRefreshArtifacts}
        loadingArtifacts={loadingArtifacts}
        plannerJsonError={plannerJsonError}
        canEditPlanner={canEditPlanner}
      />

      <FileTree
        tree={tree}
        activeFilePath={activeFilePath}
        plannerDirty={plannerDirty}
        plannerJsonError={plannerJsonError}
        onSelectFile={onSelectFile}
      />

      <div className="sidebar-footer">
        <span>{artifacts.length} generated artifact{artifacts.length === 1 ? '' : 's'}</span>
        <span>:memory:</span>
      </div>
    </aside>
  );
};
