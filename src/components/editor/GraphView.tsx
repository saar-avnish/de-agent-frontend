import React, { useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
} from 'reactflow';
import { graphlib, layout } from 'dagre';
import 'reactflow/dist/style.css';
import {
  ExecutionReport,
  LineageNodeData,
  MedallionTier,
  ModelSpec,
  PlannerContract,
} from '../../types';
import './GraphView.css';

export function inferStrategyInfo(model: ModelSpec): {
  strategyName: string;
  materialization: string;
} {
  const rows = model.estimated_row_count ?? model.row_count ?? 0;
  if (rows >= 1_000_000 && model.is_time_series) {
    return { strategyName: 'IncrementalMergeStrategy', materialization: 'incremental' };
  }
  if (rows >= 100_000) {
    return { strategyName: 'TableStrategy', materialization: 'table' };
  }
  return { strategyName: 'ViewStrategy', materialization: 'view' };
}

export function inferMedallionTier(model: ModelSpec): {
  tier: MedallionTier;
  layerLabel: string;
} {
  const name = model.name.toLowerCase();
  const detail = model.kimball_type || model.sub_layer;

  if (model.layer === 'bronze') {
    return { tier: 'bronze', layerLabel: detail ? `Bronze • ${detail}` : 'Bronze (brz_)' };
  }
  if (model.layer === 'silver') {
    return { tier: 'silver', layerLabel: detail ? `Silver • ${detail}` : 'Silver (stg_/int_)' };
  }
  if (model.layer === 'gold') {
    return { tier: 'gold', layerLabel: detail ? `Gold • ${detail}` : 'Gold (Kimball)' };
  }
  if (model.layer === 'platinum') {
    return { tier: 'platinum', layerLabel: detail ? `Platinum • ${detail}` : 'Platinum (Agg/OBT)' };
  }
  if (model.layer === 'staging') {
    return { tier: 'bronze', layerLabel: 'Bronze • Staging' };
  }
  if (model.layer === 'intermediate') {
    return { tier: 'silver', layerLabel: 'Silver • Intermediate' };
  }
  if (name.startsWith('fct_')) {
    return { tier: 'platinum', layerLabel: 'Platinum • Fact' };
  }
  return { tier: 'gold', layerLabel: 'Gold • Dimension' };
}

export interface DagBuildOutput {
  nodes: Node<LineageNodeData>[];
  edges: Edge[];
  cycleNodeIds: Set<string>;
  cycleEdgeIds: Set<string>;
}

const NODE_WIDTH = 228;
const NODE_HEIGHT = 84;

/** Lineage highlight palette for the selected node's directly connected edges. */
export const LINEAGE_COLORS = {
  upstream: '#f59e0b',
  downstream: '#10b981',
  base: '#38bdf8',
  cycle: '#f43f5e',
} as const;

/**
 * Applies click-selection lineage styling (pure: returns new node/edge arrays).
 * Incoming edges into the selected node are amber (upstream), outgoing edges green (downstream),
 * both animated and thickened; nodes that are neither selected nor directly adjacent are dimmed.
 * Cycle edges keep their red error styling so a selection never hides a DAG violation.
 */
export function applySelectionHighlight(
  nodes: Node<LineageNodeData>[],
  edges: Edge[],
  selectedNodeId: string | null
): { nodes: Node<LineageNodeData>[]; edges: Edge[] } {
  const hasSelection = Boolean(selectedNodeId) && nodes.some((n) => n.id === selectedNodeId);
  if (!hasSelection) {
    return {
      nodes: nodes.map((n) => ({ ...n, data: { ...n.data, isSelected: false, isDimmed: false } })),
      edges,
    };
  }

  const adjacent = new Set<string>([selectedNodeId as string]);
  for (const e of edges) {
    if (e.target === selectedNodeId) adjacent.add(e.source);
    if (e.source === selectedNodeId) adjacent.add(e.target);
  }

  const styledNodes = nodes.map((n) => ({
    ...n,
    data: {
      ...n.data,
      isSelected: n.id === selectedNodeId,
      isDimmed: !adjacent.has(n.id),
    },
  }));

  const styledEdges = edges.map((e): Edge => {
    const isUpstream = e.target === selectedNodeId;
    const isDownstream = e.source === selectedNodeId;
    const isCycle = Boolean((e.data as { isCycle?: boolean } | undefined)?.isCycle);

    if (!isUpstream && !isDownstream) {
      return { ...e, zIndex: 0, style: { ...e.style, opacity: 0.22 } };
    }

    const color = isCycle
      ? LINEAGE_COLORS.cycle
      : isUpstream
        ? LINEAGE_COLORS.upstream
        : LINEAGE_COLORS.downstream;
    return {
      ...e,
      animated: true,
      zIndex: 10,
      markerEnd: { type: MarkerType.ArrowClosed, color },
      style: {
        ...e.style,
        stroke: color,
        strokeWidth: 2.6,
        opacity: 1,
      },
    };
  });

  return { nodes: styledNodes, edges: styledEdges };
}

export function applyDagreLayout(
  rawNodes: Node<LineageNodeData>[],
  rawEdges: Edge[],
  cycleEdgeIds: Set<string>
): Node<LineageNodeData>[] {
  if (rawNodes.length === 0) return [];

  const g = new graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 40, ranksep: 92, marginx: 24, marginy: 24 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of rawNodes) {
    g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  for (const e of rawEdges) {
    if (!cycleEdgeIds.has(e.id) && e.source !== e.target) {
      g.setEdge(e.source, e.target);
    }
  }

  try {
    layout(g);
  } catch {
    // Fallback deterministic grid placement if graph fails layout
    return rawNodes.map((n, idx) => ({
      ...n,
      position: { x: (idx % 4) * 260, y: Math.floor(idx / 4) * 120 },
    }));
  }

  return rawNodes.map((n) => {
    const pos = g.node(n.id);
    return {
      ...n,
      position: {
        x: (pos?.x ?? 0) - NODE_WIDTH / 2,
        y: (pos?.y ?? 0) - NODE_HEIGHT / 2,
      },
    };
  });
}

export function buildPlannerDag(
  planner: PlannerContract | null,
  selectedNodeId: string | null,
  report: ExecutionReport | null
): DagBuildOutput {
  if (!planner) {
    return { nodes: [], edges: [], cycleNodeIds: new Set(), cycleEdgeIds: new Set() };
  }

  const nodeMap = new Map<string, Node<LineageNodeData>>();
  const sourceKeyToId = new Map<string, string>();
  const sourceTableToId = new Map<string, string>();

  // 1. Register declared sources
  for (const src of planner.sources || []) {
    for (const tbl of src.tables || []) {
      const id = `source:${src.name}.${tbl.name}`;
      sourceKeyToId.set(`${src.name}.${tbl.name}`, id);
      sourceTableToId.set(tbl.name, id);
      nodeMap.set(id, {
        id,
        type: 'medallionNode',
        position: { x: 0, y: 0 },
        data: {
          id,
          label: `${src.name}.${tbl.name}`,
          tier: 'source',
          layerLabel: 'Raw Source',
          isSelected: selectedNodeId === id,
          sourceSpec: {
            sourceName: src.name,
            tableName: tbl.name,
            description: tbl.description,
            columns: tbl.columns,
          },
        },
      });
    }
  }

  // 2. Register models
  for (const model of planner.models || []) {
    const id = `model:${model.name}`;
    const { tier, layerLabel } = inferMedallionTier(model);
    const { strategyName, materialization } = inferStrategyInfo(model);
    const rowCount = model.estimated_row_count ?? model.row_count ?? 0;
    const hasPii = (model.columns || []).some((c) => Boolean(c.is_pii));

    nodeMap.set(id, {
      id,
      type: 'medallionNode',
      position: { x: 0, y: 0 },
      data: {
        id,
        label: model.name,
        tier,
        layerLabel,
        materialization,
        strategyName,
        domain: model.domain,
        rowCount,
        grain: model.grain,
        hasPii,
        tddCount: model.tdd_fixtures?.length ?? 0,
        isSelected: selectedNodeId === id,
        modelSpec: model,
      },
    });
  }

  // 3. Resolve edges from model dependencies
  const rawEdges: Edge[] = [];
  const edgePairSeen = new Set<string>();
  const srcMacroRegex = /source\(['"]([a-zA-Z0-9_]+)['"]\s*,\s*['"]([a-zA-Z0-9_]+)['"]\)/;
  const refMacroRegex = /ref\(['"]([a-zA-Z0-9_]+)['"]\)/;

  const resolveDepToId = (rawDep: string): string | null => {
    const dep = rawDep.trim();
    if (!dep) return null;

    const srcMatch = srcMacroRegex.exec(dep);
    if (srcMatch) {
      const key = `${srcMatch[1]}.${srcMatch[2]}`;
      const id = `source:${key}`;
      if (!nodeMap.has(id)) {
        nodeMap.set(id, {
          id,
          type: 'medallionNode',
          position: { x: 0, y: 0 },
          data: {
            id,
            label: key,
            tier: 'source',
            layerLabel: 'External Source',
            isSelected: selectedNodeId === id,
            sourceSpec: { sourceName: srcMatch[1], tableName: srcMatch[2] },
          },
        });
      }
      return id;
    }

    const refMatch = refMacroRegex.exec(dep);
    if (refMatch) {
      return `model:${refMatch[1]}`;
    }

    if (dep.includes('.')) {
      const [sName, tName] = dep.split('.', 2).map((p) => p.trim().replace(/['"]/g, ''));
      const id = `source:${sName}.${tName}`;
      if (!nodeMap.has(id)) {
        nodeMap.set(id, {
          id,
          type: 'medallionNode',
          position: { x: 0, y: 0 },
          data: {
            id,
            label: `${sName}.${tName}`,
            tier: 'source',
            layerLabel: 'Source Ref',
            isSelected: selectedNodeId === id,
            sourceSpec: { sourceName: sName, tableName: tName },
          },
        });
      }
      return id;
    }

    if (sourceTableToId.has(dep) && !nodeMap.has(`model:${dep}`)) {
      return sourceTableToId.get(dep) || null;
    }

    return `model:${dep.replace(/['"]/g, '')}`;
  };

  for (const model of planner.models || []) {
    const targetId = `model:${model.name}`;
    for (const rawDep of model.dependencies || []) {
      const sourceId = resolveDepToId(rawDep);
      if (!sourceId || !nodeMap.has(sourceId)) continue;
      const edgeKey = `${sourceId}->${targetId}`;
      if (edgePairSeen.has(edgeKey)) continue;
      edgePairSeen.add(edgeKey);
      rawEdges.push({
        id: edgeKey,
        source: sourceId,
        target: targetId,
        type: 'smoothstep',
      });
    }
  }

  // 4. Detect cycles via DFS
  const adj = new Map<string, Edge[]>();
  for (const e of rawEdges) {
    const list = adj.get(e.source) || [];
    list.push(e);
    adj.set(e.source, list);
  }

  const color = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const stack: string[] = [];
  const cycleNodeIds = new Set<string>();
  const cycleEdgeIds = new Set<string>();

  const dfs = (u: string) => {
    color.set(u, 1);
    stack.push(u);

    for (const edge of adj.get(u) || []) {
      const v = edge.target;
      const vColor = color.get(v) || 0;
      if (vColor === 1) {
        cycleEdgeIds.add(edge.id);
        const startIdx = stack.indexOf(v);
        if (startIdx >= 0) {
          for (let i = startIdx; i < stack.length; i++) {
            cycleNodeIds.add(stack[i]);
          }
          // Mark edges along the cycle loop too
          for (let i = startIdx; i < stack.length - 1; i++) {
            cycleEdgeIds.add(`${stack[i]}->${stack[i + 1]}`);
          }
        }
      } else if (vColor === 0) {
        dfs(v);
      }
    }

    stack.pop();
    color.set(u, 2);
  };

  for (const id of nodeMap.keys()) {
    if ((color.get(id) || 0) === 0) {
      dfs(id);
    }
  }

  // Enrich with Stage 2 error cycle notice if present
  const stage2 = report?.stages.find((s) => s.stage_name.includes('Stage 2:'));
  if (stage2 && stage2.errors.some((err) => err.toLowerCase().includes('cycle'))) {
    for (const id of cycleNodeIds) {
      const node = nodeMap.get(id);
      if (node) node.data.inCycle = true;
    }
  }
  for (const id of cycleNodeIds) {
    const node = nodeMap.get(id);
    if (node) node.data.inCycle = true;
  }

  const styledEdges: Edge[] = rawEdges.map((e) => {
    const isCycle = cycleEdgeIds.has(e.id);
    return {
      ...e,
      data: { isCycle },
      animated: isCycle,
      label: isCycle ? 'CYCLE' : undefined,
      labelStyle: isCycle ? { fill: '#fda4af', fontWeight: 700, fontSize: 10 } : undefined,
      labelBgStyle: isCycle ? { fill: '#4c0519', fillOpacity: 0.9 } : undefined,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isCycle ? LINEAGE_COLORS.cycle : LINEAGE_COLORS.base,
      },
      style: {
        stroke: isCycle ? LINEAGE_COLORS.cycle : LINEAGE_COLORS.base,
        strokeWidth: isCycle ? 2.4 : 1.6,
        strokeDasharray: isCycle ? '5 4' : undefined,
      },
    };
  });

  const nodesArray = Array.from(nodeMap.values());
  const layoutedNodes = applyDagreLayout(nodesArray, styledEdges, cycleEdgeIds);
  const highlighted = applySelectionHighlight(layoutedNodes, styledEdges, selectedNodeId);

  return { nodes: highlighted.nodes, edges: highlighted.edges, cycleNodeIds, cycleEdgeIds };
}

export const MedallionNodeCard: React.FC<NodeProps<LineageNodeData>> = ({ data }) => {
  return (
    <div
      className={[
        'dag-node',
        `dag-node--${data.tier}`,
        data.isSelected ? 'dag-node--selected' : '',
        data.isDimmed ? 'dag-node--dimmed' : '',
        data.inCycle ? 'dag-node--cycle' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-selected={Boolean(data.isSelected)}
    >
      <Handle type="target" position={Position.Left} className="dag-handle" />

      {data.isSelected && <span className="dag-selected-pill">SELECTED</span>}

      <div className="dag-node-top">
        <span className={`dag-tier-pill dag-tier-pill--${data.tier}`}>
          {data.layerLabel}
        </span>
        {data.inCycle ? (
          <span className="ide-badge badge-failed" style={{ fontSize: '0.6rem', padding: '0.06rem 0.3rem' }}>
            CYCLE
          </span>
        ) : (
          data.materialization && (
            <span className="dag-mat-pill">{data.materialization}</span>
          )
        )}
      </div>

      <div className="dag-node-name" title={data.label}>
        {data.label}
      </div>

      <div className="dag-node-meta">
        {data.tier === 'source' ? (
          <span>{data.sourceSpec?.columns?.length ?? 0} cols</span>
        ) : (
          <>
            <span>{(data.rowCount ?? 0).toLocaleString()} rows</span>
            {data.hasPii && <span className="dag-pii-dot" title="Contains PII column">PII</span>}
            {(data.tddCount ?? 0) > 0 && <span>{data.tddCount} TDD</span>}
          </>
        )}
      </div>

      <Handle type="source" position={Position.Right} className="dag-handle" />
    </div>
  );
};

export const DAG_NODE_TYPES = { medallionNode: MedallionNodeCard };

interface GraphViewProps {
  planner: PlannerContract | null;
  report: ExecutionReport | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onFocusModelLineage: (modelName: string) => void;
}

export const GraphView: React.FC<GraphViewProps> = ({
  planner,
  report,
  selectedNodeId,
  onSelectNode,
  onFocusModelLineage,
}) => {
  const { nodes, edges, cycleNodeIds } = useMemo(
    () => buildPlannerDag(planner, selectedNodeId, report),
    [planner, selectedNodeId, report]
  );

  if (!planner || nodes.length === 0) {
    return (
      <div className="graph-empty-state">
        <h3>No Medallion DAG Nodes Found</h3>
        <p>
          Add <code>sources</code> and <code>models</code> inside <code>planner.json</code> (or upload a contract file) to render the interactive Dagre lineage graph.
        </p>
      </div>
    );
  }

  return (
    <div className="graph-canvas-wrapper">
      <div className="graph-legend-bar">
        <div className="graph-legend-items">
          <span className="graph-legend-item">
            <i className="legend-dot legend-dot--source" /> Sources
          </span>
          <span className="graph-legend-item">
            <i className="legend-dot legend-dot--bronze" /> Bronze (stg_)
          </span>
          <span className="graph-legend-item">
            <i className="legend-dot legend-dot--silver" /> Silver (int_)
          </span>
          <span className="graph-legend-item">
            <i className="legend-dot legend-dot--gold" /> Gold (dim_)
          </span>
          <span className="graph-legend-item">
            <i className="legend-dot legend-dot--platinum" /> Platinum (fct_)
          </span>
          {cycleNodeIds.size > 0 && (
            <span className="ide-badge badge-failed">
              ⚠ Cycle Detected ({cycleNodeIds.size} nodes)
            </span>
          )}
        </div>
        <span className="graph-legend-hint">
          {selectedNodeId ? (
            <>
              <i className="legend-line legend-line--upstream" /> Upstream
              <i className="legend-line legend-line--downstream" /> Downstream •
            </>
          ) : null}{' '}
          Click node to inspect • Double-click model for focused lineage
        </span>
      </div>

      <div className="graph-flow-area">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={DAG_NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.22 }}
          minZoom={0.25}
          maxZoom={1.75}
          onNodeClick={(_, node) => onSelectNode(node.data)}
          onNodeDoubleClick={(_, node) => {
            if (node.data.modelSpec) {
              onSelectNode(node.data);
              onFocusModelLineage(node.data.modelSpec.name);
            }
          }}
        >
          <Background color="#1e293b" gap={18} size={1} />
          <Controls showInteractive={false} />
          <MiniMap
            nodeStrokeWidth={2}
            maskColor="rgba(9, 13, 22, 0.72)"
            style={{ background: '#0f1624', border: '1px solid #243146' }}
          />
        </ReactFlow>
      </div>
    </div>
  );
};
