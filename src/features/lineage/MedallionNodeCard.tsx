import React from 'react';
import { Handle, NodeProps, Position } from 'reactflow';
import { LineageNodeData } from '../../types';

export const MedallionNodeCard: React.FC<NodeProps<LineageNodeData>> = ({ data }) => {
  return (
    <div
      className={[
        'dag-node',
        `dag-node--${data.tier}`,
        data.isSelected ? 'dag-node--selected' : '',
        data.lineageRole ? `dag-node--${data.lineageRole}` : '',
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
        <span className={`dag-tier-pill dag-tier-pill--${data.tier}`}>{data.layerLabel}</span>
        {data.inCycle ? (
          <span
            className="ide-badge badge-failed"
            style={{ fontSize: '0.6rem', padding: '0.06rem 0.3rem' }}
          >
            CYCLE
          </span>
        ) : (
          data.materialization && <span className="dag-mat-pill">{data.materialization}</span>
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
            {data.hasPii && (
              <span className="dag-pii-dot" title="Contains PII column">
                PII
              </span>
            )}
            {(data.tddCount ?? 0) > 0 && <span>{data.tddCount} TDD</span>}
          </>
        )}
      </div>

      <Handle type="source" position={Position.Right} className="dag-handle" />
    </div>
  );
};
