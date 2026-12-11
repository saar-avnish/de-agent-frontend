import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  FileJson2,
  FileText,
  Lock,
  PencilLine,
  Save,
  ScrollText,
  WandSparkles,
  X,
} from 'lucide-react';
import { DENIED_REASONS } from '../../config/rbac';
import { EditorTab } from '../../types';
import { GuardedButton } from '../../components/GuardedButton';
import { BLUEPRINT_FILE_PATH, PROFILES_FILE_PATH } from '../files';
import { ProfilesEditorControls } from './types';

interface EditorHeaderProps {
  tabs: EditorTab[];
  activeTab: EditorTab;
  plannerJsonError: string | null;
  canEditPlanner: boolean;
  profiles: ProfilesEditorControls;
  inspectorToggle: React.ReactNode;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onFormatPlanner: () => void;
}

function getTabIcon(tab: EditorTab) {
  if (tab.isPinned || tab.language === 'json') {
    return <FileJson2 size={13} className="tab-icon tab-icon--json" />;
  }
  if (tab.language === 'sql') {
    return <Database size={13} className="tab-icon tab-icon--sql" />;
  }
  if (tab.language === 'python') {
    return <FileCode2 size={13} className="tab-icon tab-icon--py" />;
  }
  if (tab.language === 'yaml') {
    return <FileCode2 size={13} className="tab-icon tab-icon--yaml" />;
  }
  if (tab.name === 'dbt.log' || tab.path.endsWith('.log')) {
    return <ScrollText size={13} className="tab-icon tab-icon--log" />;
  }
  return <FileText size={13} className="tab-icon" />;
}

/** Single-row editor toolbar: open-file tabs on the left, file status and actions on the right. */
export const EditorHeader: React.FC<EditorHeaderProps> = ({
  tabs,
  activeTab,
  plannerJsonError,
  canEditPlanner,
  profiles,
  inspectorToggle,
  onSelectTab,
  onCloseTab,
  onFormatPlanner,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyFile = () => {
    navigator.clipboard.writeText(activeTab.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadFile = () => {
    const blob = new Blob([activeTab.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isBlueprint = activeTab.path === BLUEPRINT_FILE_PATH;
  const isProfiles = activeTab.path === PROFILES_FILE_PATH;
  const profilesEditable = isProfiles && profiles.canEdit;
  const saveDisabled = !activeTab.isDirty || profiles.saving || Boolean(profiles.saveBlockedReason);
  const saveTitle = profiles.saveBlockedReason
    ? profiles.saveBlockedReason
    : activeTab.isDirty
      ? 'Validate YAML and save this profiles.yml override for the execution'
      : 'No unsaved changes';

  let statusBadge: React.ReactNode = null;
  if (isProfiles) {
    if (profiles.error) {
      statusBadge = (
        <span className="ide-badge badge-failed file-status-text" title={profiles.error}>
          Save failed: {profiles.error}
        </span>
      );
    } else if (profilesEditable && activeTab.isDirty) {
      statusBadge = <span className="ide-badge badge-awaiting">Unsaved</span>;
    } else if (profilesEditable && profiles.savedAt) {
      statusBadge = (
        <span className="ide-badge badge-passed">
          Saved {new Date(profiles.savedAt).toLocaleTimeString()}
        </span>
      );
    } else if (profilesEditable) {
      statusBadge = (
        <span
          className="ide-badge badge-editable"
          title="Your role may edit and save this dbt profile override"
        >
          <PencilLine size={10} /> Editable
        </span>
      );
    } else {
      statusBadge = (
        <span className="ide-badge badge-neutral" title={DENIED_REASONS.can_edit_profiles}>
          <Lock size={10} /> Read-only
        </span>
      );
    }
  } else if (isBlueprint) {
    statusBadge = activeTab.isReadOnly ? (
      <span className="ide-badge badge-neutral" title={DENIED_REASONS.can_edit_planner}>
        <Lock size={10} /> Read-only
      </span>
    ) : (
      <span
        className={`ide-badge ${plannerJsonError ? 'badge-failed' : 'badge-passed'}`}
        title={plannerJsonError || 'planner.json parses as valid JSON'}
      >
        {plannerJsonError ? 'Invalid JSON' : 'Valid JSON'}
      </span>
    );
  } else if (activeTab.isReadOnly) {
    statusBadge = (
      <span className="ide-badge badge-neutral" title="Generated files are read-only">
        <Lock size={10} /> Read-only
      </span>
    );
  }

  return (
    <div className="editor-header">
      <div className="editor-tabs-strip" role="tablist" aria-label="Open files">
        {tabs.map((tab) => {
          const isActive = tab.path === activeTab.path;
          return (
            <div
              key={tab.path}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              className={`editor-tab ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(tab.path)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTab(tab.path);
                }
              }}
              title={tab.path}
            >
              {getTabIcon(tab)}
              <span className="editor-tab-name">{tab.name}</span>
              {tab.isDirty && <span className="editor-tab-dirty" title="Modified" />}
              {!tab.isPinned && (
                <button
                  type="button"
                  className="editor-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.path);
                  }}
                  title={`Close ${tab.name}`}
                  aria-label={`Close ${tab.name}`}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="editor-file-actions">
        {statusBadge}

        {isBlueprint && (
          <GuardedButton
            allowed={canEditPlanner}
            deniedReason={DENIED_REASONS.can_edit_planner}
            disabledReason={plannerJsonError ? 'Fix the JSON syntax error before formatting' : null}
            className="icon-btn icon-btn--sm"
            onClick={onFormatPlanner}
            disabled={Boolean(plannerJsonError)}
            title="Format planner.json"
            aria-label="Format planner.json"
          >
            <WandSparkles size={14} />
          </GuardedButton>
        )}

        {profilesEditable && (
          <GuardedButton
            allowed={profiles.canEdit}
            deniedReason={DENIED_REASONS.can_edit_profiles}
            disabledReason={saveTitle}
            className="ide-btn ide-btn-primary editor-save-btn"
            onClick={profiles.onSave}
            disabled={saveDisabled}
            title={saveTitle}
          >
            <Save size={13} />
            <span>{profiles.saving ? 'Saving…' : 'Save'}</span>
          </GuardedButton>
        )}

        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={handleCopyFile}
          title={copied ? 'Copied' : 'Copy file contents'}
          aria-label="Copy file contents"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>

        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={handleDownloadFile}
          title={`Download ${activeTab.name}`}
          aria-label={`Download ${activeTab.name}`}
        >
          <Download size={14} />
        </button>

        <span className="toolbar-divider" aria-hidden="true" />
        {inspectorToggle}
      </div>
    </div>
  );
};
