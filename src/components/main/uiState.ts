import { WorkspaceViewMode } from '../../types';

const UI_STATE_STORAGE_KEY = 'de_agent_workbench_ui_v2';

export interface IdeUiState {
  /** Files drawer: always starts collapsed, opened only from the header's Files toggle. */
  sidebarCollapsed: boolean;
  /** Inspector: hidden until a lineage node is clicked or the inspector toggle is used. */
  metadataCollapsed: boolean;
  activeViewMode: WorkspaceViewMode;
  selectedLineageSubMode: 'project' | 'model';
}

const DEFAULT_UI_STATE: IdeUiState = {
  sidebarCollapsed: true,
  metadataCollapsed: true,
  activeViewMode: 'code',
  selectedLineageSubMode: 'project',
};

/** Restores only the view preferences; drawers always start collapsed (progressive disclosure). */
export function loadUiState(): IdeUiState {
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return DEFAULT_UI_STATE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_UI_STATE,
      activeViewMode:
        parsed.activeViewMode === 'lineage' ||
        parsed.activeViewMode === 'diagnostics' ||
        parsed.activeViewMode === 'code'
          ? parsed.activeViewMode
          : 'code',
      selectedLineageSubMode: parsed.selectedLineageSubMode === 'model' ? 'model' : 'project',
    };
  } catch {
    return DEFAULT_UI_STATE;
  }
}

export function saveUiState(state: IdeUiState): void {
  try {
    window.localStorage.setItem(
      UI_STATE_STORAGE_KEY,
      JSON.stringify({
        activeViewMode: state.activeViewMode,
        selectedLineageSubMode: state.selectedLineageSubMode,
      })
    );
  } catch {
    // Ignore storage quota or restricted context errors
  }
}
