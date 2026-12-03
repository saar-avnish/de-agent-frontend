import React, { useRef } from 'react';
import { Upload, Sparkles, RotateCcw, RefreshCw } from 'lucide-react';

interface SidebarActionsProps {
  onUploadFile: (file: File) => void;
  onFormatJson: () => void;
  onResetBlueprint: () => void;
  onRefreshArtifacts: () => void;
  loadingArtifacts: boolean;
  plannerJsonError: string | null;
}

export const SidebarActions: React.FC<SidebarActionsProps> = ({
  onUploadFile,
  onFormatJson,
  onResetBlueprint,
  onRefreshArtifacts,
  loadingArtifacts,
  plannerJsonError,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="sidebar-actions">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <button
        type="button"
        className="ide-btn sidebar-action-btn"
        onClick={() => fileInputRef.current?.click()}
        title="Upload local planner.json contract"
      >
        <Upload size={13} />
        <span>Upload JSON</span>
      </button>

      <button
        type="button"
        className="ide-btn ide-btn-ghost"
        onClick={onFormatJson}
        disabled={Boolean(plannerJsonError)}
        title="Format planner.json"
        aria-label="Format planner.json"
      >
        <Sparkles size={13} />
      </button>

      <button
        type="button"
        className="ide-btn ide-btn-ghost"
        onClick={onResetBlueprint}
        title="Clear / Reset planner.json blueprint"
        aria-label="Clear / Reset planner.json blueprint"
      >
        <RotateCcw size={13} />
      </button>

      <button
        type="button"
        className="ide-btn ide-btn-ghost"
        onClick={onRefreshArtifacts}
        disabled={loadingArtifacts}
        title="Refresh synthesized workspace artifacts"
        aria-label="Refresh artifacts"
      >
        <RefreshCw size={13} className={loadingArtifacts ? 'spin-icon' : ''} />
      </button>
    </div>
  );
};
