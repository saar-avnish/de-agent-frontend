import React from 'react';
import './Editor.css';
import { EditorProps } from './types';
import { EditorHeader } from './EditorHeader';
import { EditorContent } from './EditorContent';

export const Editor: React.FC<EditorProps> = ({
  tabs,
  activeTab,
  viewMode,
  lineageSubMode,
  planner,
  plannerJsonError,
  report,
  selectedNodeId,
  focusedModelName,
  canEditPlanner,
  inspectorToggle,
  profiles,
  reviewPanel,
  onSelectTab,
  onCloseTab,
  onChangePlannerText,
  onFormatPlanner,
  onChangeLineageSubMode,
  onSelectNode,
  onClearSelection,
  onFocusModelLineage,
}) => {
  return (
    <main className="ide-editor-pane" aria-label="Workspace">
      {viewMode === 'code' && (
        <EditorHeader
          tabs={tabs}
          activeTab={activeTab}
          plannerJsonError={plannerJsonError}
          canEditPlanner={canEditPlanner}
          profiles={profiles}
          inspectorToggle={inspectorToggle}
          onSelectTab={onSelectTab}
          onCloseTab={onCloseTab}
          onFormatPlanner={onFormatPlanner}
        />
      )}

      <EditorContent
        activeTab={activeTab}
        viewMode={viewMode}
        lineageSubMode={lineageSubMode}
        planner={planner}
        plannerJsonError={plannerJsonError}
        report={report}
        selectedNodeId={selectedNodeId}
        focusedModelName={focusedModelName}
        inspectorToggle={inspectorToggle}
        profiles={profiles}
        reviewPanel={reviewPanel}
        onChangePlannerText={onChangePlannerText}
        onChangeLineageSubMode={onChangeLineageSubMode}
        onSelectNode={onSelectNode}
        onClearSelection={onClearSelection}
        onFocusModelLineage={onFocusModelLineage}
      />
    </main>
  );
};
