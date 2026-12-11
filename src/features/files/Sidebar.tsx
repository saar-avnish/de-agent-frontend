import React, { useMemo } from 'react';
import './Sidebar.css';
import { SidebarProps } from './types';
import { buildProjectTree } from './utils';
import { SidebarActions } from './SidebarActions';
import { FileTree } from './FileTree';

/** Left Files drawer. Rendered only while open; the header's Files toggle opens it. */
export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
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

  if (collapsed) return null;

  return (
    <aside id="files-drawer" className="ide-sidebar" aria-label="Files">
      <SidebarActions
        onUploadFile={onUploadFile}
        onFormatJson={onFormatJson}
        onResetBlueprint={onResetBlueprint}
        onRefreshArtifacts={onRefreshArtifacts}
        onClose={onToggleCollapse}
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
        <span>
          {artifacts.length} generated file{artifacts.length === 1 ? '' : 's'}
        </span>
      </div>
    </aside>
  );
};
