import React, { useMemo } from 'react';
import ReactFlow, { Background, Controls, Edge, Node } from 'reactflow';
import 'reactflow/dist/style.css';
import { GitFork, ArrowLeft } from 'lucide-react';
import { ExecutionReport, LineageNodeData, PlannerContract } from '../../types';
import { LineageLegend } from './GraphView';
import { applyDagreLayout, applySelectionHighlight, buildPlannerDag } from './graphUtils';
import { DAG_NODE_TYPES } from './nodeTypes';
import './LineageGraph.css';

interface LineageGraphProps {
  planner: PlannerContract | null;
  report: ExecutionReport | null;
  focusedModelName: string | null;
  selectedNodeId: string | null;
  onChangeFocusedModel: (modelName: string) => void;
  onBackToFullDag: () => void;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  toolbarEnd?: React.ReactNode;
}

export const LineageGraph: React.FC<LineageGraphProps> = ({
  planner,
  report,
  focusedModelName,
  selectedNodeId,
  onChangeFocusedModel,
  onBackToFullDag,
  onSelectNode,
  onClearSelection,
  toolbarEnd,
}) => {
  // Unhighlighted base DAG; selection styling is applied to the focused subgraph below.
  const fullDag = useMemo(() => buildPlannerDag(planner, null, report), [planner, report]);

  const models = planner?.models || [];
  const activeModel =
    models.find((m) => m.name === focusedModelName)?.name || models[0]?.name || null;

  const { subNodes, subEdges, cycleAlert } = useMemo(() => {
    if (!activeModel || fullDag.nodes.length === 0) {
      return { subNodes: [] as Node<LineageNodeData>[], subEdges: [] as Edge[], cycleAlert: false };
    }

    const focusId = `model:${activeModel}`;
    const includedIds = new Set<string>([focusId]);

    // Traverse upstream ancestors
    const upstreamQueue = [focusId];
    while (upstreamQueue.length > 0) {
      const curr = upstreamQueue.shift()!;
      for (const e of fullDag.edges) {
        if (e.target === curr && !includedIds.has(e.source)) {
          includedIds.add(e.source);
          upstreamQueue.push(e.source);
        }
      }
    }

    // Traverse downstream descendants
    const downstreamQueue = [focusId];
    const visitedDown = new Set<string>([focusId]);
    while (downstreamQueue.length > 0) {
      const curr = downstreamQueue.shift()!;
      for (const e of fullDag.edges) {
        if (e.source === curr) {
          includedIds.add(e.target);
          if (!visitedDown.has(e.target)) {
            visitedDown.add(e.target);
            downstreamQueue.push(e.target);
          }
        }
      }
    }

    const filteredNodes = fullDag.nodes.filter((n) => includedIds.has(n.id));
    const filteredEdges = fullDag.edges.filter(
      (e) => includedIds.has(e.source) && includedIds.has(e.target)
    );

    const hasCycle = filteredNodes.some((n) => n.data.inCycle);
    const layouted = applyDagreLayout(filteredNodes, filteredEdges, fullDag.cycleEdgeIds);

    // Highlight the clicked node's transitive lineage; a cleared selection shows the plain subgraph.
    const effectiveSelection =
      selectedNodeId && includedIds.has(selectedNodeId) ? selectedNodeId : null;
    const highlighted = applySelectionHighlight(layouted, filteredEdges, effectiveSelection);
    return { subNodes: highlighted.nodes, subEdges: highlighted.edges, cycleAlert: hasCycle };
  }, [activeModel, fullDag, selectedNodeId]);

  if (!planner || models.length === 0) {
    return (
      <div className="graph-empty-state">
        <h3>No models to trace</h3>
        <p>
          Define at least one model in <code>planner.json</code> to trace its upstream sources and
          downstream marts.
        </p>
      </div>
    );
  }

  return (
    <div className="lineage-wrapper">
      <div className="lineage-toolbar">
        <div className="lineage-toolbar-left">
          <button
            type="button"
            className="ide-btn"
            onClick={onBackToFullDag}
            title="Back to the full project graph"
          >
            <ArrowLeft size={13} />
            <span>All models</span>
          </button>

          <div className="lineage-model-picker">
            <GitFork size={13} className="lineage-icon" />
            <span>Focus</span>
            <select
              className="lineage-select"
              value={activeModel || ''}
              onChange={(e) => onChangeFocusedModel(e.target.value)}
              aria-label="Focused Lineage Model"
            >
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.layer})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="lineage-toolbar-right">
          <LineageLegend
            hasSelection={Boolean(selectedNodeId) && subNodes.some((n) => n.data.isSelected)}
          />
          {cycleAlert && <span className="ide-badge badge-failed">Cycle</span>}
          <span className="lineage-count-pill">
            {subNodes.length} nodes · {subEdges.length} edges
          </span>
          {toolbarEnd}
        </div>
      </div>

      <div className="graph-flow-area">
        <ReactFlow
          nodes={subNodes}
          edges={subEdges}
          nodeTypes={DAG_NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.25 }}
          minZoom={0.3}
          maxZoom={1.75}
          onNodeClick={(_, node) => {
            onSelectNode(node.data);
            if (node.data.modelSpec) {
              onChangeFocusedModel(node.data.modelSpec.name);
            }
          }}
          onPaneClick={onClearSelection}
        >
          <Background color="#24262c" gap={20} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
};
