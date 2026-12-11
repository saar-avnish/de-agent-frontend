import type { Edge, Node } from 'reactflow';
import { describe, expect, it } from 'vitest';
import type { LineageNodeData } from '../../types';
import { makeModel, makePlanner } from '../../test/fixtures';
import {
  LINEAGE_COLORS,
  applySelectionHighlight,
  buildPlannerDag,
  collectReachable,
  inferMedallionTier,
  inferStrategyInfo,
} from './graphUtils';

const edge = (source: string, target: string, isCycle = false): Edge => ({
  id: `${source}->${target}`,
  source,
  target,
  data: { isCycle },
});

const node = (id: string): Node<LineageNodeData> => ({
  id,
  position: { x: 0, y: 0 },
  data: { id, label: id, tier: 'silver', layerLabel: 'Silver' },
});

// a -> b -> c -> d, plus a side branch x -> c and an unrelated z
const EDGES = [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('x', 'c')];
const NODES = ['a', 'b', 'c', 'd', 'x', 'z'].map(node);

describe('collectReachable', () => {
  it('walks the full transitive closure downstream, excluding the start node', () => {
    expect([...collectReachable(EDGES, 'a', 'down')].sort()).toEqual(['b', 'c', 'd']);
  });

  it('walks every ancestor upstream, including side branches', () => {
    expect([...collectReachable(EDGES, 'd', 'up')].sort()).toEqual(['a', 'b', 'c', 'x']);
  });

  it('terminates on cycles and never includes the start node', () => {
    const cyclic = [edge('a', 'b'), edge('b', 'a')];
    expect([...collectReachable(cyclic, 'a', 'down')]).toEqual(['b']);
  });
});

describe('applySelectionHighlight', () => {
  it('clears every highlight flag when nothing is selected', () => {
    const { nodes, edges } = applySelectionHighlight(NODES, EDGES, null);
    expect(nodes.every((n) => !n.data.isSelected && !n.data.isDimmed && !n.data.lineageRole)).toBe(
      true
    );
    expect(edges).toBe(EDGES);
  });

  it('treats a selection that is not in the graph as no selection', () => {
    const { nodes } = applySelectionHighlight(NODES, EDGES, 'missing');
    expect(nodes.some((n) => n.data.isDimmed)).toBe(false);
  });

  it('tags ancestors upstream, descendants downstream and dims the rest', () => {
    const { nodes } = applySelectionHighlight(NODES, EDGES, 'c');
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n.data]));
    expect(byId.c).toMatchObject({ isSelected: true, isDimmed: false });
    expect(byId.a?.lineageRole).toBe('upstream');
    expect(byId.b?.lineageRole).toBe('upstream');
    expect(byId.x?.lineageRole).toBe('upstream');
    expect(byId.d?.lineageRole).toBe('downstream');
    expect(byId.z).toMatchObject({ isDimmed: true, lineageRole: undefined });
  });

  it('animates and colours path edges and fades off-path edges', () => {
    const { edges } = applySelectionHighlight(NODES, EDGES, 'b');
    const byId = Object.fromEntries(edges.map((e) => [e.id, e]));
    expect(byId['a->b']).toMatchObject({ animated: true });
    expect(byId['a->b']?.style).toMatchObject({
      stroke: LINEAGE_COLORS.upstream,
      strokeWidth: 2.4,
    });
    expect(byId['b->c']?.style).toMatchObject({ stroke: LINEAGE_COLORS.downstream });
    expect(byId['c->d']?.style).toMatchObject({ stroke: LINEAGE_COLORS.downstream });
    // x -> c feeds a descendant but is not on any path through b.
    expect(byId['x->c']).toMatchObject({ animated: false });
    expect(byId['x->c']?.style).toMatchObject({ opacity: 0.22 });
  });

  it('keeps cycle edges red even when they are on the highlighted path', () => {
    const { edges } = applySelectionHighlight(NODES, [edge('a', 'b', true)], 'a');
    expect(edges[0]?.style).toMatchObject({ stroke: LINEAGE_COLORS.cycle });
  });
});

describe('buildPlannerDag', () => {
  it('returns an empty graph without a planner', () => {
    const dag = buildPlannerDag(null, null, null);
    expect(dag.nodes).toEqual([]);
    expect(dag.edges).toEqual([]);
  });

  it('resolves source() and ref() dependencies into edges, deduplicated', () => {
    const planner = makePlanner([
      makeModel('stg_orders', {
        dependencies: ["source('raw', 'orders')", "source('raw', 'orders')"],
      }),
      makeModel('fct_orders', { layer: 'gold', dependencies: ["ref('stg_orders')"] }),
    ]);
    const dag = buildPlannerDag(planner, null, null);
    expect(dag.edges.map((e) => e.id).sort()).toEqual([
      'model:stg_orders->model:fct_orders',
      'source:raw.orders->model:stg_orders',
    ]);
    expect(dag.cycleNodeIds.size).toBe(0);
  });

  it('detects dependency cycles and marks their nodes and edges', () => {
    const planner = makePlanner([
      makeModel('a', { dependencies: ["ref('b')"] }),
      makeModel('b', { dependencies: ["ref('a')"] }),
    ]);
    const dag = buildPlannerDag(planner, null, null);
    expect([...dag.cycleNodeIds].sort()).toEqual(['model:a', 'model:b']);
    expect(dag.nodes.filter((n) => n.data.inCycle)).toHaveLength(2);
    expect(dag.edges.some((e) => e.label === 'CYCLE')).toBe(true);
  });
});

describe('inference helpers', () => {
  it('picks the materialization strategy from volume and time-series shape', () => {
    expect(inferStrategyInfo(makeModel('m', { estimated_row_count: 10 })).materialization).toBe(
      'view'
    );
    expect(
      inferStrategyInfo(makeModel('m', { estimated_row_count: 200_000 })).materialization
    ).toBe('table');
    expect(
      inferStrategyInfo(makeModel('m', { estimated_row_count: 5_000_000, is_time_series: true }))
        .materialization
    ).toBe('incremental');
  });

  it('maps layers onto medallion tiers', () => {
    expect(inferMedallionTier(makeModel('m', { layer: 'staging' })).tier).toBe('bronze');
    expect(inferMedallionTier(makeModel('m', { layer: 'intermediate' })).tier).toBe('silver');
    expect(inferMedallionTier(makeModel('m', { layer: 'platinum' })).tier).toBe('platinum');
    expect(inferMedallionTier(makeModel('fct_x', { layer: 'mart' })).tier).toBe('platinum');
    expect(inferMedallionTier(makeModel('dim_x', { layer: 'mart' })).tier).toBe('gold');
  });
});
