import { FileTreeNode, WorkspaceFile } from '../../../types';

export const BLUEPRINT_FILE_PATH = 'blueprint/planner.json';
/** Root-level dbt profile; editable only for roles holding can_edit_profiles (admin / maintainer). */
export const PROFILES_FILE_PATH = 'profiles.yml';

export interface TreeAccessOptions {
  canEditPlanner: boolean;
  canEditProfiles: boolean;
}

export function normalizeArtifactPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

/** Read-only flag for a workspace file under the active role. */
export function isArtifactReadOnly(cleanPath: string, access: TreeAccessOptions): boolean {
  if (cleanPath === PROFILES_FILE_PATH) return !access.canEditProfiles;
  return true;
}

function inferCategory(name: string, ext: string, backendCategory?: string): string {
  const lower = name.toLowerCase();
  if (lower === 'manifest.json' || ext === '.json') return 'manifest';
  if (lower === 'dbt.log' || ext === '.log') return 'logs';
  if (ext === '.sql' || backendCategory === 'sql') return 'sql';
  if (ext === '.yml' || ext === '.yaml' || backendCategory === 'yaml') return 'yaml';
  return backendCategory || 'logs';
}

export function buildProjectTree(
  plannerContent: string,
  artifacts: WorkspaceFile[],
  access: TreeAccessOptions = { canEditPlanner: true, canEditProfiles: false }
): FileTreeNode[] {
  const rootChildren: FileTreeNode[] = [];

  // 1. Always pin blueprint/planner.json folder at top
  const blueprintFile: FileTreeNode = {
    id: BLUEPRINT_FILE_PATH,
    name: 'planner.json',
    path: BLUEPRINT_FILE_PATH,
    type: 'file',
    category: 'blueprint',
    extension: '.json',
    sizeBytes: new Blob([plannerContent]).size,
    content: plannerContent,
    isBlueprint: true,
    readOnly: !access.canEditPlanner,
  };

  rootChildren.push({
    id: 'folder:blueprint',
    name: 'blueprint',
    path: 'blueprint',
    type: 'folder',
    children: [blueprintFile],
  });

  // 2. Build nested folders from flat backend artifact paths
  const folderMap = new Map<string, FileTreeNode>();
  const dbtRootFiles: FileTreeNode[] = [];

  const ensureFolder = (folderPath: string): FileTreeNode => {
    const existing = folderMap.get(folderPath);
    if (existing) return existing;

    const parts = folderPath.split('/');
    const name = parts[parts.length - 1];
    const node: FileTreeNode = {
      id: `folder:${folderPath}`,
      name,
      path: folderPath,
      type: 'folder',
      children: [],
    };
    folderMap.set(folderPath, node);

    if (parts.length === 1) {
      rootChildren.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolder(parentPath);
      parent.children = parent.children || [];
      parent.children.push(node);
    }
    return node;
  };

  for (const art of artifacts) {
    const cleanPath = normalizeArtifactPath(art.path);
    if (!cleanPath || cleanPath === BLUEPRINT_FILE_PATH) continue;

    const parts = cleanPath.split('/');
    const fileName = parts[parts.length - 1];
    const fileNode: FileTreeNode = {
      id: cleanPath,
      name: fileName,
      path: cleanPath,
      type: 'file',
      category: inferCategory(fileName, art.extension, art.category),
      extension: art.extension,
      sizeBytes: art.size_bytes,
      content: art.content,
      isBlueprint: false,
      readOnly: isArtifactReadOnly(cleanPath, access),
    };

    if (parts.length === 1) {
      dbtRootFiles.push(fileNode);
    } else {
      const parentFolder = ensureFolder(parts.slice(0, -1).join('/'));
      parentFolder.children = parentFolder.children || [];
      parentFolder.children.push(fileNode);
    }
  }

  // Sort nested folders recursively (folders first, then files alphabetically)
  const sortNodes = (nodes: FileTreeNode[]): FileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.path === 'blueprint') return -1;
      if (b.path === 'blueprint') return 1;
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.type === 'folder' && node.children) {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  const combined = [...rootChildren, ...dbtRootFiles];
  return sortNodes(combined);
}

export function filterTreeNodes(
  nodes: FileTreeNode[],
  query: string
): FileTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const result: FileTreeNode[] = [];
  for (const node of nodes) {
    if (node.type === 'file') {
      if (
        node.name.toLowerCase().includes(q) ||
        node.path.toLowerCase().includes(q)
      ) {
        result.push(node);
      }
    } else if (node.children) {
      const filteredChildren = filterTreeNodes(node.children, q);
      if (
        filteredChildren.length > 0 ||
        node.name.toLowerCase().includes(q)
      ) {
        result.push({
          ...node,
          children: filteredChildren.length > 0 ? filteredChildren : node.children,
        });
      }
    }
  }
  return result;
}
