import React, { useMemo } from 'react';
import ReactFlow, { Background, Controls, MiniMap } from 'reactflow';
import 'reactflow/dist/style.css';
import { ExecutionReport, LineageNodeData, PlannerContract } from '../../types';
import { buildPlannerDag } from './graphUtils';
import { DAG_NODE_TYPES } from './nodeTypes';
import './GraphView.css';

interface GraphViewProps {
  planner: PlannerContract | null;
  report: ExecutionReport | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeData: LineageNodeData) => void;
  onClearSelection: () => void;
  onFocusModelLineage: (modelName: string) => void;
  /** Optional trailing control (e.g. the inspector toggle) rendered in the legend bar. */
  toolbarEnd?: React.ReactNode;
}

/** Legend for tiers plus, while a node is selected, the lineage highlight swatches. */
export const LineageLegend: React.FC<{ hasSelection: boolean }> = ({ hasSelection }) => (
  <div className="graph-legend-items">
    {hasSelection ? (
      <>
        <span className="graph-legend-item">
          <i className="legend-swatch legend-swatch--selected" /> Selected
        </span>
        <span className="graph-legend-item">
          <i className="legend-swatch legend-swatch--upstream" /> Upstream
        </span>
        <span className="graph-legend-item">
          <i className="legend-swatch legend-swatch--downstream" /> Downstream
        </span>
      </>
    ) : (
      <>
        <span className="graph-legend-item">
          <i className="legend-dot legend-dot--source" /> Source
        </span>
        <span className="graph-legend-item">
          <i className="legend-dot legend-dot--bronze" /> Bronze
        </span>
        <span className="graph-legend-item">
          <i className="legend-dot legend-dot--silver" /> Silver
        </span>
        <span className="graph-legend-item">
          <i className="legend-dot legend-dot--gold" /> Gold
        </span>
        <span className="graph-legend-item">
          <i className="legend-dot legend-dot--platinum" /> Platinum
        </span>
      </>
    )}
  </div>
);

export const GraphView: React.FC<GraphViewProps> = ({
  planner,
  report,
  selectedNodeId,
  onSelectNode,
  onClearSelection,
  onFocusModelLineage,
  toolbarEnd,
}) => {
  const { nodes, edges, cycleNodeIds } = useMemo(
    () => buildPlannerDag(planner, selectedNodeId, report),
    [planner, selectedNodeId, report]
  );

  if (!planner || nodes.length === 0) {
    return (
      <div className="graph-empty-state">
        <h3>No lineage to show yet</h3>
        <p>
          Add <code>sources</code> and <code>models</code> to <code>planner.json</code> (or upload a
          contract from Files) to render the project graph.
        </p>
      </div>
    );
  }

  return (
    <div className="graph-canvas-wrapper">
      <div className="graph-legend-bar">
        <LineageLegend hasSelection={Boolean(selectedNodeId)} />
        <div className="graph-legend-end">
          {cycleNodeIds.size > 0 && (
            <span className="ide-badge badge-failed">Cycle · {cycleNodeIds.size} nodes</span>
          )}
          <span className="graph-legend-hint">
            {selectedNodeId
              ? 'Click empty canvas to clear'
              : 'Click a node to trace lineage · double-click to focus'}
          </span>
          {toolbarEnd}
        </div>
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
          onPaneClick={onClearSelection}
          onNodeDoubleClick={(_, node) => {
            if (node.data.modelSpec) {
              onSelectNode(node.data);
              onFocusModelLineage(node.data.modelSpec.name);
            }
          }}
        >
          <Background color="#24262c" gap={20} size={1} />
          <Controls showInteractive={false} />
          <MiniMap
            nodeStrokeWidth={2}
            maskColor="rgba(14, 15, 17, 0.72)"
            style={{ background: '#141518', border: '1px solid #2a2c32' }}
          />
        </ReactFlow>
      </div>
    </div>
  );
};
