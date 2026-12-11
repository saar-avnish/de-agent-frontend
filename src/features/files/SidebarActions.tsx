import React, { useRef } from 'react';
import { RefreshCw, RotateCcw, Upload, WandSparkles, X } from 'lucide-react';
import { DENIED_REASONS } from '../../config/rbac';
import { GuardedButton } from '../../components/GuardedButton';

interface SidebarActionsProps {
  onUploadFile: (file: File) => void;
  onFormatJson: () => void;
  onResetBlueprint: () => void;
  onRefreshArtifacts: () => void;
  onClose: () => void;
  loadingArtifacts: boolean;
  plannerJsonError: string | null;
  canEditPlanner: boolean;
}

/** Files drawer header: title plus Upload / Format / Reset / Refresh and close. */
export const SidebarActions: React.FC<SidebarActionsProps> = ({
  onUploadFile,
  onFormatJson,
  onResetBlueprint,
  onRefreshArtifacts,
  onClose,
  loadingArtifacts,
  plannerJsonError,
  canEditPlanner,
}) => {
  const lockedReason = DENIED_REASONS.can_edit_planner;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadFile(file);
    e.target.value = '';
  };

  return (
    <div className="drawer-header">
      <span className="drawer-title">Files</span>

      <div className="drawer-actions">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        <GuardedButton
          allowed={canEditPlanner}
          deniedReason={lockedReason}
          className="icon-btn icon-btn--sm"
          onClick={() => fileInputRef.current?.click()}
          title="Upload planner.json"
          aria-label="Upload planner.json"
        >
          <Upload size={14} />
        </GuardedButton>

        <GuardedButton
          allowed={canEditPlanner}
          deniedReason={lockedReason}
          disabledReason={plannerJsonError ? 'Fix the JSON syntax error before formatting' : null}
          className="icon-btn icon-btn--sm"
          onClick={onFormatJson}
          disabled={Boolean(plannerJsonError)}
          title="Format planner.json"
          aria-label="Format planner.json"
        >
          <WandSparkles size={14} />
        </GuardedButton>

        <GuardedButton
          allowed={canEditPlanner}
          deniedReason={lockedReason}
          className="icon-btn icon-btn--sm"
          onClick={onResetBlueprint}
          title="Reset planner.json"
          aria-label="Reset planner.json"
        >
          <RotateCcw size={14} />
        </GuardedButton>

        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={onRefreshArtifacts}
          disabled={loadingArtifacts}
          title="Refresh generated files"
          aria-label="Refresh generated files"
        >
          <RefreshCw size={14} className={loadingArtifacts ? 'spin-icon' : ''} />
        </button>

        <span className="drawer-divider" aria-hidden="true" />

        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={onClose}
          title="Close Files"
          aria-label="Close Files"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
