import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '../../test/memoryStorage';
import { loadUiState, saveUiState } from './uiState';

const KEY = 'de_agent_workbench_ui_v2';

describe('uiState persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createMemoryStorage() });
  });

  it('starts in the editor with both drawers collapsed and step-by-step runs', () => {
    expect(loadUiState()).toEqual({
      sidebarCollapsed: true,
      metadataCollapsed: true,
      activeViewMode: 'code',
      selectedLineageSubMode: 'project',
      runMode: 'hitl',
    });
  });

  it('persists only the view preferences, never drawer state', () => {
    saveUiState({
      sidebarCollapsed: false,
      metadataCollapsed: false,
      activeViewMode: 'lineage',
      selectedLineageSubMode: 'model',
      runMode: 'auto',
    });
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({
      activeViewMode: 'lineage',
      selectedLineageSubMode: 'model',
      runMode: 'auto',
    });
    expect(loadUiState()).toMatchObject({
      sidebarCollapsed: true,
      metadataCollapsed: true,
      activeViewMode: 'lineage',
      selectedLineageSubMode: 'model',
      runMode: 'auto',
    });
  });

  it('migrates the old Checks view to Review', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ activeViewMode: 'diagnostics' }));
    expect(loadUiState().activeViewMode).toBe('review');
  });

  it('falls back to defaults for unknown values and corrupt JSON', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ activeViewMode: 'terminal', runMode: 'x' }));
    expect(loadUiState()).toMatchObject({ activeViewMode: 'code', runMode: 'hitl' });
    window.localStorage.setItem(KEY, '{not json');
    expect(loadUiState().activeViewMode).toBe('code');
  });
});
