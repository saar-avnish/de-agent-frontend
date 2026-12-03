import React from 'react';
import { FolderGit2, PanelLeftClose } from 'lucide-react';

interface SidebarHeaderProps {
  projectName: string;
  warehouse: string;
  onCollapse: () => void;
}

export const SidebarHeader: React.FC<SidebarHeaderProps> = ({
  projectName,
  warehouse,
  onCollapse,
}) => {
  return (
    <div className="sidebar-header">
      <div className="sidebar-brand">
        <FolderGit2 size={16} className="sidebar-brand-icon" />
        <div className="sidebar-brand-meta">
          <span className="sidebar-brand-title" title={projectName || 'workspace'}>
            {projectName || 'workspace'}
          </span>
          <span className="sidebar-brand-sub">
            {warehouse ? `${warehouse} • Stage 1–2` : 'Stage 1–2 IDE'}
          </span>
        </div>
      </div>

      <button
        type="button"
        className="ide-btn ide-btn-ghost"
        onClick={onCollapse}
        title="Collapse Project Explorer"
        aria-label="Collapse Project Explorer"
      >
        <PanelLeftClose size={15} />
      </button>
    </div>
  );
};
