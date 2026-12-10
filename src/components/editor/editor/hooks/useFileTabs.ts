import { useState, useCallback, useEffect } from 'react';
import { getLanguageFromFileName } from '../../../../config/monaco';
import { EditorTab, FileTreeNode, WorkspaceFile } from '../../../../types';
import {
  BLUEPRINT_FILE_PATH,
  PROFILES_FILE_PATH,
  TreeAccessOptions,
  isArtifactReadOnly,
  normalizeArtifactPath,
} from '../../../main/Sidebar';

export function useFileTabs(
  plannerText: string,
  plannerDirty: boolean,
  artifacts: WorkspaceFile[],
  access: TreeAccessOptions = { canEditPlanner: true, canEditProfiles: false }
) {
  const { canEditPlanner, canEditProfiles } = access;

  const [openTabs, setOpenTabs] = useState<EditorTab[]>(() => [
    {
      id: BLUEPRINT_FILE_PATH,
      path: BLUEPRINT_FILE_PATH,
      name: 'planner.json',
      language: 'json',
      isPinned: true,
      isDirty: false,
      isReadOnly: !canEditPlanner,
      category: 'blueprint',
      content: plannerText,
    },
  ]);

  const [activeTabPath, setActiveTabPath] = useState<string>(BLUEPRINT_FILE_PATH);

  // Keep pinned blueprint tab synchronized with live planner draft text
  useEffect(() => {
    setOpenTabs((prev) =>
      prev.map((tab) =>
        tab.path === BLUEPRINT_FILE_PATH
          ? {
              ...tab,
              content: plannerText,
              isDirty: plannerDirty,
              sizeBytes: new Blob([plannerText]).size,
            }
          : tab
      )
    );
  }, [plannerText, plannerDirty]);

  // Re-apply role-based read-only flags whenever the active role's permissions change.
  // Losing edit rights on profiles.yml discards its unsaved draft back to the stored artifact.
  useEffect(() => {
    const artifactMap = new Map(artifacts.map((a) => [normalizeArtifactPath(a.path), a]));
    setOpenTabs((prev) =>
      prev.map((tab) => {
        if (tab.path === BLUEPRINT_FILE_PATH) {
          return { ...tab, isReadOnly: !canEditPlanner };
        }
        const isReadOnly = isArtifactReadOnly(tab.path, { canEditPlanner, canEditProfiles });
        if (isReadOnly && tab.isDirty) {
          const stored = artifactMap.get(tab.path);
          return { ...tab, isReadOnly, isDirty: false, content: stored?.content ?? tab.content };
        }
        return { ...tab, isReadOnly };
      })
    );
    // artifacts intentionally omitted: content refresh is handled by the effect below.
  }, [canEditPlanner, canEditProfiles]);

  // Refresh open artifact tabs when backend artifacts update (never clobbering unsaved drafts)
  useEffect(() => {
    if (artifacts.length === 0) return;
    const artifactMap = new Map(artifacts.map((a) => [normalizeArtifactPath(a.path), a]));
    setOpenTabs((prev) =>
      prev.map((tab) => {
        if (tab.isPinned || tab.isDirty) return tab;
        const fresh = artifactMap.get(tab.path);
        if (!fresh) return tab;
        return {
          ...tab,
          content: fresh.content,
          sizeBytes: fresh.size_bytes,
          category: fresh.category,
        };
      })
    );
  }, [artifacts]);

  const openFileTab = useCallback(
    (node: FileTreeNode) => {
      if (node.type !== 'file') return;

      setOpenTabs((prev) => {
        if (prev.some((t) => t.path === node.path)) {
          return prev;
        }
        const newTab: EditorTab = {
          id: node.path,
          path: node.path,
          name: node.name,
          language: getLanguageFromFileName(node.name),
          isPinned: Boolean(node.isBlueprint),
          isReadOnly: node.isBlueprint
            ? !canEditPlanner
            : node.path === PROFILES_FILE_PATH
              ? !canEditProfiles
              : Boolean(node.readOnly),
          category: node.category,
          sizeBytes: node.sizeBytes,
          content: node.content || '',
        };
        return [...prev, newTab];
      });
      setActiveTabPath(node.path);
    },
    [canEditPlanner, canEditProfiles]
  );

  /** Live edit buffer for editable (non-blueprint) tabs such as profiles.yml. */
  const updateTabContent = useCallback((path: string, content: string) => {
    setOpenTabs((prev) =>
      prev.map((tab) =>
        tab.path === path && !tab.isPinned && !tab.isReadOnly
          ? { ...tab, content, isDirty: true, sizeBytes: new Blob([content]).size }
          : tab
      )
    );
  }, []);

  /** Marks a tab clean after its buffer was persisted to the backend. */
  const markTabSaved = useCallback((path: string, content: string) => {
    setOpenTabs((prev) =>
      prev.map((tab) =>
        tab.path === path
          ? { ...tab, content, isDirty: false, sizeBytes: new Blob([content]).size }
          : tab
      )
    );
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      if (path === BLUEPRINT_FILE_PATH) return;
      setOpenTabs((prev) => {
        const idx = prev.findIndex((t) => t.path === path);
        const filtered = prev.filter((t) => t.path !== path);
        if (activeTabPath === path && filtered.length > 0) {
          const fallbackIdx = Math.max(0, idx - 1);
          setActiveTabPath(filtered[fallbackIdx].path);
        }
        return filtered;
      });
    },
    [activeTabPath]
  );

  const activeTab =
    openTabs.find((t) => t.path === activeTabPath) || openTabs[0];

  return {
    tabs: openTabs,
    activeTab,
    activeTabPath,
    setActiveTabPath,
    openFileTab,
    closeTab,
    updateTabContent,
    markTabSaved,
  };
}
