import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Database,
  FileCode2,
  FileJson2,
  FileText,
  Folder,
  FolderOpen,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { FileTreeNode } from '../../types';
import { useDirectoryTree } from './hooks/useDirectoryTree';

interface FileTreeProps {
  tree: FileTreeNode[];
  activeFilePath: string;
  plannerDirty: boolean;
  plannerJsonError: string | null;
  onSelectFile: (node: FileTreeNode) => void;
}

function renderFileIcon(node: FileTreeNode) {
  if (node.isBlueprint || node.extension === '.json') {
    return <FileJson2 size={14} className="tree-icon tree-icon--json" />;
  }
  if (node.extension === '.sql') {
    return <Database size={14} className="tree-icon tree-icon--sql" />;
  }
  if (node.extension === '.yml' || node.extension === '.yaml') {
    return <FileCode2 size={14} className="tree-icon tree-icon--yaml" />;
  }
  if (node.extension === '.py') {
    return <FileCode2 size={14} className="tree-icon tree-icon--py" />;
  }
  if (node.extension === '.log' || node.name === 'dbt.log') {
    return <ScrollText size={14} className="tree-icon tree-icon--log" />;
  }
  return <FileText size={14} className="tree-icon" />;
}

export const FileTree: React.FC<FileTreeProps> = ({
  tree,
  activeFilePath,
  plannerDirty,
  plannerJsonError,
  onSelectFile,
}) => {
  const { filteredTree, searchQuery, setSearchQuery, toggleFolder, isExpanded } =
    useDirectoryTree(tree);

  const renderNode = (node: FileTreeNode, depth: number) => {
    const paddingLeft = 10 + depth * 14;

    if (node.type === 'folder') {
      const open = isExpanded(node.path);
      return (
        <div key={node.id} className="tree-folder-group">
          <button
            type="button"
            className="tree-row tree-row--folder"
            style={{ paddingLeft }}
            onClick={() => toggleFolder(node.path)}
          >
            {open ? (
              <ChevronDown size={13} className="tree-chevron" />
            ) : (
              <ChevronRight size={13} className="tree-chevron" />
            )}
            {open ? (
              <FolderOpen size={14} className="tree-icon tree-icon--folder" />
            ) : (
              <Folder size={14} className="tree-icon tree-icon--folder" />
            )}
            <span className="tree-label">{node.name}</span>
          </button>

          {open && node.children && (
            <div className="tree-children">
              {node.children.map((child) => renderNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const isActive = node.path === activeFilePath;
    return (
      <button
        key={node.id}
        type="button"
        className={`tree-row tree-row--file ${isActive ? 'active' : ''}`}
        style={{ paddingLeft: paddingLeft + 14 }}
        onClick={() => onSelectFile(node)}
        title={node.path}
      >
        {renderFileIcon(node)}
        <span className="tree-label">{node.name}</span>

        {node.isBlueprint && (
          <span className="tree-badges">
            {plannerDirty && <span className="tree-dirty-dot" title="Modified blueprint" />}
            <span
              className={`tree-validity-dot ${
                plannerJsonError ? 'tree-validity-dot--err' : 'tree-validity-dot--ok'
              }`}
              title={plannerJsonError ? 'Invalid JSON syntax' : 'Valid JSON'}
            />
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="file-tree-wrapper">
      <div className="file-tree-search">
        <Search size={13} className="file-tree-search-icon" />
        <input
          type="text"
          className="file-tree-search-input"
          placeholder="Filter files..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Filter workspace files"
        />
        {searchQuery && (
          <button
            type="button"
            className="file-tree-clear-btn"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="file-tree-scroll" role="tree" aria-label="Workspace Files">
        {filteredTree.length === 0 ? (
          <div className="file-tree-empty">No matching files</div>
        ) : (
          filteredTree.map((node) => renderNode(node, 0))
        )}
      </div>
    </div>
  );
};
