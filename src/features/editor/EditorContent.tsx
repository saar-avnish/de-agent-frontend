import React from 'react';
import MonacoEditor, { OnMount } from '@monaco-editor/react';
import { AlertCircle } from 'lucide-react';
import {
  DEFAULT_MONACO_OPTIONS,
  DE_AGENT_THEME_NAME,
  defineDeAgentTheme,
} from '../../config/monaco';
import {
  EditorTab,
  ExecutionReport,
  LineageNodeData,
  PlannerContract,
  WorkspaceViewMode,
} from '../../types';
import { BLUEPRINT_FILE_PATH, PROFILES_FILE_PATH } from '../files';
import { GraphView, LineageGraph } from '../lineage';
import { ProfilesEditorControls } from './types';

interface EditorContentProps {
  activeTab: EditorTab;
  viewMode: WorkspaceViewMode;
  lineageSubMode: 'project' | 'model';
  planner: PlannerContract | null;
  plannerJsonError: string | null;
  report: ExecutionReport | null;
  selectedNodeId: string | null;
  focusedModelName: string | null;
  inspectorToggle: React.ReactNode;
  profiles: ProfilesEditorControls;
  /** Rendered as the whole pane in the Review view. */
  reviewPanel: React.ReactNode;
  onChangePlannerText: (text: string) => void;
  onChangeLineageSubMode: (subMode: 'project' | 'model') => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  onFocusModelLineage: (modelName: string) => void;
}

export const EditorContent: React.FC<EditorContentProps> = ({
  activeTab,
  viewMode,
  lineageSubMode,
  planner,
  plannerJsonError,
  report,
  selectedNodeId,
  focusedModelName,
  inspectorToggle,
  profiles,
  reviewPanel,
  onChangePlannerText,
  onChangeLineageSubMode,
  onSelectNode,
  onClearSelection,
  onFocusModelLineage,
}) => {
  // Synchronous view of the tab the user is on *right now*. Updated inline during
  // render (not in an effect) so a Monaco onChange fired mid tab-switch can never
  // observe the previous tab's path through a stale closure.
  const activePathRef = React.useRef<string>(activeTab.path);
  // eslint-disable-next-line react-hooks/refs -- intentional render-time write: the tab-switch race fix needs the path before any effect runs.
  activePathRef.current = activeTab.path;
  const editorRef = React.useRef<Parameters<OnMount>[0] | null>(null);

  const handleMonacoMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    defineDeAgentTheme(monaco);
    monaco.editor.setTheme(DE_AGENT_THEME_NAME);
  };

  if (viewMode === 'lineage') {
    return (
      <div className="editor-content-pane">
        {lineageSubMode === 'model' ? (
          <LineageGraph
            planner={planner}
            report={report}
            focusedModelName={focusedModelName}
            selectedNodeId={selectedNodeId}
            onChangeFocusedModel={onFocusModelLineage}
            onBackToFullDag={() => onChangeLineageSubMode('project')}
            onSelectNode={onSelectNode}
            onClearSelection={onClearSelection}
            toolbarEnd={inspectorToggle}
          />
        ) : (
          <GraphView
            planner={planner}
            report={report}
            selectedNodeId={selectedNodeId}
            onSelectNode={onSelectNode}
            onClearSelection={onClearSelection}
            toolbarEnd={inspectorToggle}
            onFocusModelLineage={(modelName) => {
              onFocusModelLineage(modelName);
              onChangeLineageSubMode('model');
            }}
          />
        )}
      </div>
    );
  }

  if (viewMode === 'review') {
    return <div className="editor-content-pane">{reviewPanel}</div>;
  }

  // Default Mode: 'code' (Monaco Editor)
  const isBlueprint = activeTab.path === BLUEPRINT_FILE_PATH;
  const isEditableProfiles =
    activeTab.path === PROFILES_FILE_PATH && profiles.canEdit && !activeTab.isReadOnly;
  const isEditable = (isBlueprint || isEditableProfiles) && !activeTab.isReadOnly;

  return (
    <div className="editor-content-pane">
      {isBlueprint && plannerJsonError && (
        <div className="editor-syntax-banner">
          <AlertCircle size={14} />
          <span className="wrap-anywhere">JSON Syntax Error: {plannerJsonError}</span>
        </div>
      )}

      <div className="editor-monaco-box">
        <MonacoEditor
          key={activeTab.path}
          height="100%"
          width="100%"
          path={activeTab.path}
          language={activeTab.language}
          value={activeTab.content}
          theme={DE_AGENT_THEME_NAME}
          beforeMount={defineDeAgentTheme}
          onMount={handleMonacoMount}
          onChange={(val, ev) => {
            // Programmatic setValue (tab/artifact sync) arrives as a flush: never a user edit.
            if (val === undefined || ev?.isFlush) return;
            // The edit must come from the model of the tab that is active right now.
            const modelPath = editorRef.current?.getModel()?.uri?.path?.replace(/^\/+/, '');
            const activePath = activePathRef.current;
            if (!modelPath || modelPath !== activePath) return;
            if (modelPath === BLUEPRINT_FILE_PATH && activePath === BLUEPRINT_FILE_PATH) {
              if (isBlueprint && isEditable) onChangePlannerText(val);
            } else if (modelPath === PROFILES_FILE_PATH && activePath === PROFILES_FILE_PATH) {
              if (isEditableProfiles) profiles.onChange(val);
            }
          }}
          options={{
            ...DEFAULT_MONACO_OPTIONS,
            readOnly: !isEditable,
            readOnlyMessage: {
              value: isBlueprint
                ? 'planner.json is read-only for your role.'
                : activeTab.path === PROFILES_FILE_PATH
                  ? 'profiles.yml is editable by Maintainer and Admin roles only.'
                  : activeTab.path.startsWith('dags/') || activeTab.path.startsWith('.github/')
                    ? 'Generated from planner.json schedules: edit them in the Schedule Studio.'
                    : 'Generated files are read-only.',
            },
          }}
        />
      </div>
    </div>
  );
};
