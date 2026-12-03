import { useState, useCallback, useEffect } from 'react';
import { getLanguageFromFileName } from '../../../../config/monaco';
import { EditorTab, FileTreeNode, WorkspaceFile } from '../../../../types';
import { BLUEPRINT_FILE_PATH } from '../../../main/Sidebar';

export function useFileTabs(
  plannerText: string,
  plannerDirty: boolean,
  artifacts: WorkspaceFile[]
) {
  const [openTabs, setOpenTabs] = useState<EditorTab[]>(() => [
    {
      id: BLUEPRINT_FILE_PATH,
      path: BLUEPRINT_FILE_PATH,
      name: 'planner.json',
      language: 'json',
      isPinned: true,
      isDirty: false,
      isReadOnly: false,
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

  // Refresh open artifact tabs when backend artifacts update
  useEffect(() => {
    if (artifacts.length === 0) return;
    const artifactMap = new Map(
      artifacts.map((a) => [a.path.replace(/\\/g, '/').replace(/^\/+/, ''), a])
    );
    setOpenTabs((prev) =>
      prev.map((tab) => {
        if (tab.isPinned) return tab;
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

  const openFileTab = useCallback((node: FileTreeNode) => {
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
        isReadOnly: Boolean(node.readOnly),
        category: node.category,
        sizeBytes: node.sizeBytes,
        content: node.content || '',
      };
      return [...prev, newTab];
    });
    setActiveTabPath(node.path);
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
  };
}
