import React from 'react';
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
  artifacts,
  selectedNodeId,
  focusedModelName,
  canEditPlanner,
  profiles,
  stage4,
  onSelectTab,
  onCloseTab,
  onChangePlannerText,
  onFormatPlanner,
  onChangeViewMode,
  onChangeLineageSubMode,
  onSelectNode,
  onFocusModelLineage,
  onOpenLogsModal,
  onOpenArtifactPath,
}) => {
  return (
    <main className="ide-editor-pane" aria-label="Editor Workbench">
      <EditorHeader
        tabs={tabs}
        activeTab={activeTab}
        viewMode={viewMode}
        plannerJsonError={plannerJsonError}
        canEditPlanner={canEditPlanner}
        profiles={profiles}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onChangeViewMode={onChangeViewMode}
        onFormatPlanner={onFormatPlanner}
      />

      <EditorContent
        activeTab={activeTab}
        viewMode={viewMode}
        lineageSubMode={lineageSubMode}
        planner={planner}
        plannerJsonError={plannerJsonError}
        report={report}
        artifacts={artifacts}
        selectedNodeId={selectedNodeId}
        focusedModelName={focusedModelName}
        profiles={profiles}
        stage4={stage4}
        onChangePlannerText={onChangePlannerText}
        onChangeLineageSubMode={onChangeLineageSubMode}
        onSelectNode={onSelectNode}
        onFocusModelLineage={onFocusModelLineage}
        onOpenLogsModal={onOpenLogsModal}
        onOpenArtifactPath={onOpenArtifactPath}
      />
    </main>
  );
};
