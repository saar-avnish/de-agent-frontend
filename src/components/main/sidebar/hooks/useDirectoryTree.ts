import { useState, useMemo, useCallback } from 'react';
import { FileTreeNode } from '../../../../types';
import { filterTreeNodes } from '../utils';

const DEFAULT_EXPANDED = [
  'blueprint',
  'models',
  'models/bronze',
  'models/silver',
  'models/gold',
  'models/platinum',
  'models/staging',
  'models/intermediate',
  'models/marts',
  'target',
  'logs',
];

export function useDirectoryTree(tree: FileTreeNode[]) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(DEFAULT_EXPANDED)
  );
  const [searchQuery, setSearchQuery] = useState('');

  const toggleFolder = useCallback((folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  }, []);

  const expandFolder = useCallback((folderPath: string) => {
    setExpandedFolders((prev) => {
      if (prev.has(folderPath)) return prev;
      const next = new Set(prev);
      next.add(folderPath);
      return next;
    });
  }, []);

  const filteredTree = useMemo(
    () => filterTreeNodes(tree, searchQuery),
    [tree, searchQuery]
  );

  const isExpanded = useCallback(
    (folderPath: string) => {
      if (searchQuery.trim()) return true;
      return expandedFolders.has(folderPath);
    },
    [expandedFolders, searchQuery]
  );

  return {
    filteredTree,
    searchQuery,
    setSearchQuery,
    toggleFolder,
    expandFolder,
    isExpanded,
  };
}
