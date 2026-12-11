import { RunMode, WorkspaceViewMode } from '../../types';

const UI_STATE_STORAGE_KEY = 'de_agent_workbench_ui_v2';

export interface IdeUiState {
  /** Files drawer: always starts collapsed, opened only from the header's Files toggle. */
  sidebarCollapsed: boolean;
  /** Inspector: hidden until a lineage node is clicked or the inspector toggle is used. */
  metadataCollapsed: boolean;
  activeViewMode: WorkspaceViewMode;
  selectedLineageSubMode: 'project' | 'model';
  /** Run button default: step-by-step approval (HITL) or auto-run to Stage 3. */
  runMode: RunMode;
}

const DEFAULT_UI_STATE: IdeUiState = {
  sidebarCollapsed: true,
  metadataCollapsed: true,
  activeViewMode: 'code',
  selectedLineageSubMode: 'project',
  runMode: 'hitl',
};

function parseViewMode(raw: unknown): WorkspaceViewMode {
  if (raw === 'lineage' || raw === 'review' || raw === 'code') return raw;
  // The Checks view ("diagnostics") became Review.
  if (raw === 'diagnostics') return 'review';
  return 'code';
}

/** Restores only the view preferences; drawers always start collapsed (progressive disclosure). */
export function loadUiState(): IdeUiState {
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return DEFAULT_UI_STATE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_UI_STATE,
      activeViewMode: parseViewMode(parsed.activeViewMode),
      selectedLineageSubMode: parsed.selectedLineageSubMode === 'model' ? 'model' : 'project',
      runMode: parsed.runMode === 'auto' ? 'auto' : 'hitl',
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
        runMode: state.runMode,
      })
    );
  } catch {
    // Ignore storage quota or restricted context errors
  }
}
