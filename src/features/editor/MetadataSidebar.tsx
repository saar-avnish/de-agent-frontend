import React from 'react';
import { FlaskConical, KeyRound, ShieldAlert, X } from 'lucide-react';
import { ExecutionReport, LineageNodeData, ModelSpec, PlannerContract } from '../../types';
import { inferMedallionTier, inferStrategyInfo } from '../lineage';
import './MetadataSidebar.css';

interface MetadataSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  planner: PlannerContract | null;
  report: ExecutionReport | null;
  selectedNode: LineageNodeData | null;
  activeModelName: string | null;
  onSelectModel: (model: ModelSpec) => void;
}

export const MetadataSidebar: React.FC<MetadataSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  planner,
  report,
  selectedNode,
  activeModelName,
  onSelectModel,
}) => {
  // Hidden by default: opened by a lineage node click or the inspector toggle.
  if (collapsed) return null;

  const resolvedModel: ModelSpec | undefined =
    selectedNode?.modelSpec ||
    (activeModelName
      ? planner?.models?.find((m) => m.name === activeModelName)
      : planner?.models?.[0]);

  const sourceSpec = !selectedNode?.modelSpec ? selectedNode?.sourceSpec : undefined;

  const stage1 = report?.stages.find((s) => s.stage_name.includes('Stage 1:'));
  const stage2 = report?.stages.find((s) => s.stage_name.includes('Stage 2:'));
  const stage3 = report?.gate_3 || report?.stages.find((s) => s.stage_name.includes('Stage 3:'));

  return (
    <aside className="metadata-sidebar" aria-label="Inspector">
      <div className="metadata-header">
        <div className="metadata-header-title">
          <span>Inspector</span>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={onToggleCollapse}
          title="Close inspector"
          aria-label="Close inspector"
        >
          <X size={14} />
        </button>
      </div>

      <div className="metadata-scroll">
        {/* Gate Health Quick Strip */}
        <div className="metadata-section">
          <div className="metadata-section-label">Checks</div>
          <div className="metadata-gate-grid">
            <div className="metadata-gate-box">
              <span>Contract</span>
              <span className={`ide-badge badge-${(stage1?.status || 'PENDING').toLowerCase()}`}>
                {stage1?.status || 'PENDING'}
              </span>
            </div>
            <div className="metadata-gate-box">
              <span>Graph</span>
              <span
                className={`ide-badge badge-${(
                  stage2?.status || (report?.short_circuited ? 'SKIPPED' : 'PENDING')
                ).toLowerCase()}`}
              >
                {stage2?.status || (report?.short_circuited ? 'SKIPPED' : 'PENDING')}
              </span>
            </div>
            <div className="metadata-gate-box">
              <span>SQL &amp; Tests</span>
              <span
                className={`ide-badge badge-${(
                  stage3?.status || (report?.short_circuited ? 'SKIPPED' : 'PENDING')
                ).toLowerCase()}`}
              >
                {stage3?.status || (report?.short_circuited ? 'SKIPPED' : 'PENDING')}
              </span>
            </div>
          </div>
        </div>

        {/* Source Table View when a source node is selected */}
        {sourceSpec ? (
          <div className="metadata-section">
            <div className="metadata-entity-title">
              <strong className="wrap-anywhere">
                {sourceSpec.sourceName}.{sourceSpec.tableName}
              </strong>
              <span className="ide-badge badge-info">Raw Source</span>
            </div>
            {sourceSpec.description && <p className="metadata-desc">{sourceSpec.description}</p>}
            <div className="metadata-section-label" style={{ marginTop: '0.6rem' }}>
              Source Columns ({sourceSpec.columns?.length ?? 0})
            </div>
            <div className="metadata-col-list">
              {(sourceSpec.columns || []).map((col) => (
                <div key={col.name} className="metadata-col-row">
                  <div className="metadata-col-head">
                    <code>{col.name}</code>
                    <span className="metadata-col-type">{col.data_type}</span>
                  </div>
                  {(col.is_pii || (col.data_tests && col.data_tests.length > 0)) && (
                    <div className="metadata-col-tags">
                      {col.is_pii && (
                        <span className="ide-badge badge-pii">
                          PII: {col.pii_type || 'MISSING'}
                        </span>
                      )}
                      {col.data_tests?.map((t) => (
                        <span key={t} className="metadata-test-tag">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : !resolvedModel ? (
          <div className="metadata-empty">
            <p>Nothing selected</p>
            <span>
              Add models to <code>planner.json</code>, or click a node in Lineage to inspect its
              materialization, grain, PII and unit tests.
            </span>
          </div>
        ) : (
          <>
            {/* Model Selector Dropdown when multiple models exist */}
            {planner && planner.models.length > 1 && (
              <div className="metadata-section">
                <label className="metadata-section-label" htmlFor="inspector-model-select">
                  Model ({planner.models.length})
                </label>
                <select
                  id="inspector-model-select"
                  className="metadata-model-select"
                  value={resolvedModel.name}
                  onChange={(e) => {
                    const next = planner.models.find((m) => m.name === e.target.value);
                    if (next) onSelectModel(next);
                  }}
                >
                  {planner.models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} ({m.layer})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Identity & Medallion Tier */}
            {(() => {
              const { tier, layerLabel } = inferMedallionTier(resolvedModel);
              const { strategyName, materialization } = inferStrategyInfo(resolvedModel);
              const rowCount = resolvedModel.estimated_row_count ?? resolvedModel.row_count ?? 0;
              const piiCols = (resolvedModel.columns || []).filter((c) => c.is_pii);

              return (
                <>
                  <div className="metadata-section">
                    <div className="metadata-entity-title">
                      <strong className="wrap-anywhere">{resolvedModel.name}</strong>
                      <span className={`ide-badge badge-${tier}`}>{layerLabel}</span>
                    </div>

                    <div className="metadata-kv-list">
                      <div className="metadata-kv">
                        <span>Strategy</span>
                        <span className="ide-badge badge-neutral" style={{ textTransform: 'none' }}>
                          {strategyName.replace(/Strategy$/, '')}
                        </span>
                      </div>
                      <div className="metadata-kv">
                        <span>Materialized As</span>
                        <code>{materialization}</code>
                      </div>
                      <div className="metadata-kv">
                        <span>Target Rows</span>
                        <strong>{rowCount.toLocaleString()}</strong>
                      </div>
                      <div className="metadata-kv">
                        <span>Time Series</span>
                        <strong>{resolvedModel.is_time_series ? 'YES (merge)' : 'NO'}</strong>
                      </div>
                      <div className="metadata-kv">
                        <span>Grain Keys</span>
                        <code>[{resolvedModel.grain?.join(', ')}]</code>
                      </div>
                      {resolvedModel.kimball_type && (
                        <div className="metadata-kv">
                          <span>Kimball Type</span>
                          <span className="ide-badge badge-info">{resolvedModel.kimball_type}</span>
                        </div>
                      )}
                      {resolvedModel.sub_layer && (
                        <div className="metadata-kv">
                          <span>Sub-Layer</span>
                          <code>{resolvedModel.sub_layer}</code>
                        </div>
                      )}
                      {resolvedModel.scd_type && (
                        <div className="metadata-kv">
                          <span>SCD Type</span>
                          <span className="ide-badge badge-info">{resolvedModel.scd_type}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* PII Governance Indicator */}
                  <div className="metadata-section">
                    <div className="metadata-section-label">
                      <ShieldAlert size={11} /> PII ({piiCols.length})
                    </div>
                    {piiCols.length === 0 ? (
                      <div className="metadata-muted-note">
                        No PII columns flagged on this model.
                      </div>
                    ) : (
                      <div className="metadata-pii-list">
                        {piiCols.map((c) => (
                          <div key={c.name} className="metadata-pii-item">
                            <code>{c.name}</code>
                            <span
                              className={`ide-badge ${c.pii_type ? 'badge-pii' : 'badge-failed'}`}
                            >
                              {c.pii_type || 'MISSING pii_type'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Schema & Data Tests */}
                  <div className="metadata-section">
                    <div className="metadata-section-label">
                      <KeyRound size={11} /> Columns &amp; tests (
                      {resolvedModel.columns?.length ?? 0})
                    </div>
                    <div className="metadata-col-list">
                      {(resolvedModel.columns || []).map((col) => (
                        <div key={col.name} className="metadata-col-row">
                          <div className="metadata-col-head">
                            <code>{col.name}</code>
                            <span className="metadata-col-type">{col.data_type}</span>
                          </div>
                          {(col.column_role || (col.data_tests && col.data_tests.length > 0)) && (
                            <div className="metadata-col-tags">
                              {col.column_role && (
                                <span
                                  className="ide-badge badge-strategy"
                                  style={{ fontSize: '0.62rem', padding: '0.06rem 0.3rem' }}
                                >
                                  {col.column_role}
                                </span>
                              )}
                              {col.data_tests?.map((testName) => (
                                <span key={testName} className="metadata-test-tag">
                                  {testName}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* dbt 1.8+ TDD Unit Tests */}
                  <div className="metadata-section">
                    <div className="metadata-section-label">
                      <FlaskConical size={11} /> Unit tests (
                      {resolvedModel.tdd_fixtures?.length ?? 0})
                    </div>
                    {!resolvedModel.tdd_fixtures || resolvedModel.tdd_fixtures.length === 0 ? (
                      <div className="metadata-muted-note">No unit test fixtures declared.</div>
                    ) : (
                      <div className="metadata-tdd-list">
                        {resolvedModel.tdd_fixtures.map((fix) => (
                          <div key={fix.test_name} className="metadata-tdd-card">
                            <code>{fix.test_name}</code>
                            <span>
                              {fix.given?.length ?? 0} mock input(s) &rarr;{' '}
                              {fix.expect?.rows?.length ?? 0} expected row(s)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </>
        )}
      </div>
    </aside>
  );
};
