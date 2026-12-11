import { describe, expect, it } from 'vitest';
import type { FileTreeNode } from '../../types';
import { makeArtifact } from '../../test/fixtures';
import {
  BLUEPRINT_FILE_PATH,
  PROFILES_FILE_PATH,
  buildProjectTree,
  filterTreeNodes,
  isArtifactReadOnly,
  normalizeArtifactPath,
} from './utils';

const ADMIN = { canEditPlanner: true, canEditProfiles: true };
const CONTRIBUTOR = { canEditPlanner: true, canEditProfiles: false };

const findNode = (nodes: FileTreeNode[], path: string): FileTreeNode | undefined => {
  for (const n of nodes) {
    if (n.path === path) return n;
    const hit = n.children && findNode(n.children, path);
    if (hit) return hit;
  }
  return undefined;
};

describe('normalizeArtifactPath', () => {
  it('converts Windows separators and strips leading slashes', () => {
    expect(normalizeArtifactPath('\\models\\staging\\_sources.yml')).toBe(
      'models/staging/_sources.yml'
    );
    expect(normalizeArtifactPath('//profiles.yml')).toBe(PROFILES_FILE_PATH);
  });
});

describe('isArtifactReadOnly', () => {
  it('makes profiles.yml editable only for roles with can_edit_profiles', () => {
    expect(isArtifactReadOnly(PROFILES_FILE_PATH, ADMIN)).toBe(false);
    expect(isArtifactReadOnly(PROFILES_FILE_PATH, CONTRIBUTOR)).toBe(true);
  });

  it('keeps every generated artifact read-only, even for admins', () => {
    expect(isArtifactReadOnly('models/silver/stg_orders.sql', ADMIN)).toBe(true);
    expect(isArtifactReadOnly('models/staging/_sources.yml', ADMIN)).toBe(true);
  });
});

describe('buildProjectTree', () => {
  const artifacts = [
    makeArtifact('models/silver/stg_orders.sql', 'select 1'),
    makeArtifact('models/staging/_sources.yml', 'version: 2'),
    makeArtifact('profiles.yml', 'demo:'),
    makeArtifact('dbt_project.yml', 'name: demo'),
  ];

  it('pins the blueprint folder first and lists folders before root files', () => {
    const tree = buildProjectTree('{}', artifacts, ADMIN);
    expect(tree[0]?.path).toBe('blueprint');
    const firstFile = tree.findIndex((n) => n.type === 'file');
    const lastFolder = tree.map((n) => n.type).lastIndexOf('folder');
    expect(lastFolder).toBeLessThan(firstFile);
    expect(findNode(tree, BLUEPRINT_FILE_PATH)?.content).toBe('{}');
  });

  it('flags profiles.yml read-only according to the active role', () => {
    expect(findNode(buildProjectTree('{}', artifacts, ADMIN), PROFILES_FILE_PATH)?.readOnly).toBe(
      false
    );
    expect(
      findNode(buildProjectTree('{}', artifacts, CONTRIBUTOR), PROFILES_FILE_PATH)?.readOnly
    ).toBe(true);
  });
});

describe('filterTreeNodes', () => {
  it('keeps the folders that lead to a matching file', () => {
    const tree = buildProjectTree('{}', [makeArtifact('models/silver/stg_orders.sql')], ADMIN);
    const filtered = filterTreeNodes(tree, 'STG_ORD');
    expect(findNode(filtered, 'models/silver/stg_orders.sql')).toBeDefined();
    expect(findNode(filtered, BLUEPRINT_FILE_PATH)).toBeUndefined();
  });

  it('returns the tree unchanged for a blank query', () => {
    const tree = buildProjectTree('{}', [], ADMIN);
    expect(filterTreeNodes(tree, '   ')).toBe(tree);
  });
});
