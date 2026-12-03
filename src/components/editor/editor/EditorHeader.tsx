import React, { useState } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  FileJson2,
  FileText,
  GitFork,
  Lock,
  ScrollText,
  Sparkles,
  X,
} from 'lucide-react';
import { EditorTab, WorkspaceViewMode } from '../../../types';
import { BLUEPRINT_FILE_PATH } from '../../main/Sidebar';

interface EditorHeaderProps {
  tabs: EditorTab[];
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  plannerJsonError: string | null;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeViewMode: (mode: WorkspaceViewMode) => void;
  onFormatPlanner: () => void;
}

function getTabIcon(tab: EditorTab) {
  if (tab.isPinned || tab.language === 'json') {
    return <FileJson2 size={13} className="tab-icon tab-icon--json" />;
  }
  if (tab.language === 'sql') {
    return <Database size={13} className="tab-icon tab-icon--sql" />;
  }
  if (tab.language === 'yaml') {
    return <FileCode2 size={13} className="tab-icon tab-icon--yaml" />;
  }
  if (tab.name === 'dbt.log' || tab.path.endsWith('.log')) {
    return <ScrollText size={13} className="tab-icon tab-icon--log" />;
  }
  return <FileText size={13} className="tab-icon" />;
}

export const EditorHeader: React.FC<EditorHeaderProps> = ({
  tabs,
  activeTab,
  viewMode,
  plannerJsonError,
  onSelectTab,
  onCloseTab,
  onChangeViewMode,
  onFormatPlanner,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyFile = () => {
    navigator.clipboard.writeText(activeTab.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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

  const breadcrumbs = activeTab.path.split('/');
  const isBlueprint = activeTab.path === BLUEPRINT_FILE_PATH;

  return (
    <div className="editor-header">
      {/* Row 1: File Tab Strip + View Mode Switcher */}
      <div className="editor-header-top">
        <div className="editor-tabs-strip" role="tablist" aria-label="Open Files">
          {tabs.map((tab) => {
            const isActive = tab.path === activeTab.path && viewMode === 'code';
            return (
              <div
                key={tab.path}
                role="tab"
                aria-selected={isActive}
                className={`editor-tab ${isActive ? 'active' : ''}`}
                onClick={() => {
                  onSelectTab(tab.path);
                  if (viewMode !== 'code') onChangeViewMode('code');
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

        <div className="editor-mode-switcher" role="group" aria-label="Workbench View Mode">
          <button
            type="button"
            className={`mode-switch-btn ${viewMode === 'code' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('code')}
          >
            <Code2 size={13} />
            <span>Code</span>
          </button>
          <button
            type="button"
            className={`mode-switch-btn ${viewMode === 'lineage' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('lineage')}
          >
            <GitFork size={13} />
            <span>Lineage</span>
          </button>
          <button
            type="button"
            className={`mode-switch-btn ${viewMode === 'diagnostics' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('diagnostics')}
          >
            <Activity size={13} />
            <span>Gate Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Row 2: Breadcrumb + File Actions */}
      <div className="editor-breadcrumb-bar">
        <div className="editor-breadcrumbs" title={activeTab.path}>
          {breadcrumbs.map((segment, idx) => (
            <React.Fragment key={`${segment}-${idx}`}>
              {idx > 0 && <span className="breadcrumb-sep">/</span>}
              <span className={idx === breadcrumbs.length - 1 ? 'breadcrumb-leaf' : 'breadcrumb-seg'}>
                {segment}
              </span>
            </React.Fragment>
          ))}

          <span className="ide-badge badge-info" style={{ fontSize: '0.62rem', marginLeft: '0.4rem' }}>
            {activeTab.language.toUpperCase()}
          </span>

          {activeTab.isReadOnly && (
            <span className="ide-badge badge-skipped" style={{ fontSize: '0.62rem' }}>
              <Lock size={9} /> Read-Only Artifact
            </span>
          )}

          {isBlueprint && (
            <span
              className={`ide-badge ${plannerJsonError ? 'badge-failed' : 'badge-passed'}`}
              style={{ fontSize: '0.62rem' }}
            >
              {plannerJsonError ? 'JSON Syntax Error' : 'Valid JSON'}
            </span>
          )}
        </div>

        <div className="editor-file-actions">
          {isBlueprint && viewMode === 'code' && (
            <button
              type="button"
              className="ide-btn ide-btn-ghost"
              onClick={onFormatPlanner}
              disabled={Boolean(plannerJsonError)}
              title="Format planner.json"
            >
              <Sparkles size={13} />
              <span>Format</span>
            </button>
          )}

          <button
            type="button"
            className="ide-btn ide-btn-ghost"
            onClick={handleCopyFile}
            title="Copy active file content"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            className="ide-btn ide-btn-ghost"
            onClick={handleDownloadFile}
            title={`Download ${activeTab.name}`}
          >
            <Download size={13} />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};
