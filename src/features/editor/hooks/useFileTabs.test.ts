// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { FileTreeNode, WorkspaceFile } from '../../../types';
import { makeArtifact } from '../../../test/fixtures';
import { BLUEPRINT_FILE_PATH, PROFILES_FILE_PATH } from '../../files';
import { useFileTabs } from './useFileTabs';

interface Props {
  text: string;
  dirty: boolean;
  artifacts: WorkspaceFile[];
  canEditProfiles: boolean;
}

const fileNode = (path: string, content: string): FileTreeNode => ({
  id: path,
  path,
  name: path.split('/').pop() ?? path,
  type: 'file',
  content,
  readOnly: path !== PROFILES_FILE_PATH,
});

function setup(initial: Partial<Props> = {}) {
  const props: Props = {
    text: '{"a":1}',
    dirty: false,
    artifacts: [],
    canEditProfiles: true,
    ...initial,
  };
  return renderHook(
    (p: Props) =>
      useFileTabs(p.text, p.dirty, p.artifacts, {
        canEditPlanner: true,
        canEditProfiles: p.canEditProfiles,
      }),
    { initialProps: props }
  );
}

describe('useFileTabs', () => {
  it('starts on the pinned planner.json tab', () => {
    const { result } = setup();
    expect(result.current.activeTab.path).toBe(BLUEPRINT_FILE_PATH);
    expect(result.current.activeTab.content).toBe('{"a":1}');
  });

  it('mirrors planner text into the blueprint tab in the same render', () => {
    const { result, rerender } = setup();
    rerender({ text: '{"a":2}', dirty: true, artifacts: [], canEditProfiles: true });
    expect(result.current.activeTab).toMatchObject({ content: '{"a":2}', isDirty: true });
  });

  it('keeps planner.json equal to the latest draft across artifact refreshes and role changes', () => {
    const { result, rerender } = setup();
    act(() => result.current.openFileTab(fileNode('models/staging/_sources.yml', 'version: 2')));
    act(() => result.current.setActiveTabPath(BLUEPRINT_FILE_PATH));
    rerender({ text: '{"a":"typed"}', dirty: true, artifacts: [], canEditProfiles: true });
    // An artifact refresh and a permission change land after the edit: neither may resurrect old text.
    rerender({
      text: '{"a":"typed"}',
      dirty: true,
      artifacts: [makeArtifact('models/staging/_sources.yml', 'version: 2\nsources: []')],
      canEditProfiles: false,
    });
    expect(result.current.activeTab).toMatchObject({
      path: BLUEPRINT_FILE_PATH,
      content: '{"a":"typed"}',
      isDirty: true,
    });
  });

  it('never lets a yml tab touch planner.json content', () => {
    const { result } = setup();
    act(() => result.current.openFileTab(fileNode('models/staging/_sources.yml', 'version: 2')));
    act(() => result.current.setActiveTabPath(BLUEPRINT_FILE_PATH));
    act(() => result.current.updateTabContent(BLUEPRINT_FILE_PATH, 'version: 2'));
    expect(result.current.activeTab.content).toBe('{"a":1}');
  });

  it('discards an unsaved profiles.yml draft when the role loses edit rights', () => {
    const stored = makeArtifact(PROFILES_FILE_PATH, 'stored: true');
    const { result, rerender } = setup({ artifacts: [stored] });
    act(() => result.current.openFileTab(fileNode(PROFILES_FILE_PATH, 'stored: true')));
    act(() => result.current.updateTabContent(PROFILES_FILE_PATH, 'draft: true'));
    expect(result.current.activeTab).toMatchObject({ content: 'draft: true', isDirty: true });

    rerender({ text: '{"a":1}', dirty: false, artifacts: [stored], canEditProfiles: false });
    expect(result.current.activeTab).toMatchObject({
      content: 'stored: true',
      isDirty: false,
      isReadOnly: true,
    });
  });

  it('refreshes clean artifact tabs from new artifacts but keeps dirty drafts', () => {
    const { result, rerender } = setup();
    act(() => result.current.openFileTab(fileNode('models/silver/stg.sql', 'select 1')));
    act(() => result.current.openFileTab(fileNode(PROFILES_FILE_PATH, 'old: 1')));
    act(() => result.current.updateTabContent(PROFILES_FILE_PATH, 'draft: 1'));

    rerender({
      text: '{"a":1}',
      dirty: false,
      canEditProfiles: true,
      artifacts: [
        makeArtifact('models/silver/stg.sql', 'select 2'),
        makeArtifact(PROFILES_FILE_PATH, 'server: 2'),
      ],
    });
    const byPath = Object.fromEntries(result.current.tabs.map((t) => [t.path, t.content]));
    expect(byPath['models/silver/stg.sql']).toBe('select 2');
    expect(byPath[PROFILES_FILE_PATH]).toBe('draft: 1');
  });

  it('falls back to the previous tab when the active tab is closed', () => {
    const { result } = setup();
    act(() => result.current.openFileTab(fileNode('a.sql', 'a')));
    act(() => result.current.openFileTab(fileNode('b.sql', 'b')));
    act(() => result.current.closeTab('b.sql'));
    expect(result.current.activeTab.path).toBe('a.sql');
    act(() => result.current.closeTab(BLUEPRINT_FILE_PATH));
    expect(result.current.tabs.some((t) => t.path === BLUEPRINT_FILE_PATH)).toBe(true);
  });
});
