import { WorkspaceViewMode } from '../../types';

const UI_STATE_STORAGE_KEY = 'de_agent_ide_ui_state_v1';

export interface IdeUiState {
  sidebarCollapsed: boolean;
  metadataCollapsed: boolean;
  activeViewMode: WorkspaceViewMode;
  selectedLineageSubMode: 'project' | 'model';
}

const DEFAULT_UI_STATE: IdeUiState = {
  sidebarCollapsed: false,
  metadataCollapsed: false,
  activeViewMode: 'code',
  selectedLineageSubMode: 'project',
};

export function loadUiState(): IdeUiState {
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return DEFAULT_UI_STATE;
    const parsed = JSON.parse(raw);
    return {
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      metadataCollapsed: Boolean(parsed.metadataCollapsed),
      activeViewMode:
        parsed.activeViewMode === 'lineage' ||
        parsed.activeViewMode === 'diagnostics' ||
        parsed.activeViewMode === 'code'
          ? parsed.activeViewMode
          : 'code',
      selectedLineageSubMode:
        parsed.selectedLineageSubMode === 'model' ? 'model' : 'project',
    };
  } catch {
    return DEFAULT_UI_STATE;
  }
}

export function saveUiState(state: IdeUiState): void {
  try {
    window.localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}
