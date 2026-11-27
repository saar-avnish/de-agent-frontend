import React, { useState, useRef, useEffect } from 'react';
import { PlannerContract, ExecutionReport } from '../types';
import { apiClient } from '../services/api';

interface PlanStudioPageProps {
  planner: PlannerContract;
  setPlanner: (p: PlannerContract) => void;
  onExecute: (report: ExecutionReport) => void;
}

export const PlanStudioPage: React.FC<PlanStudioPageProps> = ({
  planner,
  setPlanner,
  onExecute,
}) => {
  const [jsonText, setJsonText] = useState(JSON.stringify(planner, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync editor text when external state updates planner (e.g. runtime modal updates warehouse/project_name)
  useEffect(() => {
    try {
      const currentParsed = JSON.parse(jsonText);
      if (
        currentParsed.warehouse !== planner.warehouse ||
        currentParsed.project_name !== planner.project_name
      ) {
        setJsonText(JSON.stringify(planner, null, 2));
      }
    } catch {
      // Preserve user's in-progress editor buffer while invalid JSON
    }
  }, [planner.warehouse, planner.project_name]);

  const handleJsonChange = (val: string) => {
    setJsonText(val);
    try {
      const parsed = JSON.parse(val);
      setPlanner(parsed);
      setJsonError(null);
    } catch (e: any) {
      setJsonError(e.message);
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(jsonText);
      const formatted = JSON.stringify(parsed, null, 2);
      setJsonText(formatted);
      setPlanner(parsed);
      setJsonError(null);
    } catch (e: any) {
      setJsonError(e.message);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);
        setPlanner(parsed);
        setJsonText(JSON.stringify(parsed, null, 2));
        setJsonError(null);
      } catch (err: any) {
        setJsonError(`File parse failed: ${err.message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRunToStage2 = async () => {
    setExecuting(true);
    try {
      const report = await apiClient.runStagesToStage2(planner);
      onExecute(report);
    } catch (err: any) {
      alert(`Pipeline execution error: ${err.message}`);
    } finally {
      setExecuting(false);
    }
  };

  const getStrategyLabel = (m: any) => {
    const rowCount = m.estimated_row_count ?? m.row_count ?? 0;
    if (rowCount >= 1000000 && m.is_time_series) {
      return { name: 'IncrementalMergeStrategy', tag: '>=1M + time_series -> incremental' };
    } else if (rowCount >= 100000) {
      return { name: 'TableStrategy', tag: '>=100k -> table' };
    }
    return { name: 'ViewStrategy', tag: '<100k -> view' };
  };

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div>
          <h1 className="page-title">Page 1: Plan Studio &amp; Synthesis Hub</h1>
          <p className="page-desc">
            Author or upload a Kimball &amp; Medallion <code>planner.json</code> contract with column-level data tests and dbt 1.8+ TDD fixtures.
            Inspect inferred GoF materialization strategies and run Stage 1 &rarr; Stage 2 validation and synthesis.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ fontSize: '0.95rem', padding: '0.75rem 1.5rem', flexShrink: 0 }}
          onClick={handleRunToStage2}
          disabled={executing || !!jsonError}
        >
          {executing ? 'Executing Validation & Synthesis...' : 'Run Validation & Synthesis →'}
        </button>
      </div>

      {/* Contract Toolbar */}
      <div className="card" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.04em' }}>
            CONTRACT ACTIONS:
          </span>

          <input
            type="file"
            ref={fileInputRef}
            style={{ display: 'none' }}
            accept=".json"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', borderColor: 'var(--accent-blue)', color: '#38bdf8' }}
            onClick={() => fileInputRef.current?.click()}
          >
            📁 Upload planner.json
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
            onClick={handleFormatJson}
            title="Prettify JSON indentation"
          >
            ✨ Format JSON
          </button>
        </div>

        <div style={{ display: 'flex', gap: '1rem', fontSize: '0.85rem' }}>
          <span>Project: <strong style={{ color: '#f8fafc' }}>{planner.project_name || '—'}</strong></span>
          <span>Warehouse: <strong style={{ color: '#38bdf8' }}>{planner.warehouse || '—'}</strong></span>
          <span>Domain: <strong style={{ color: '#818cf8' }}>{planner.domain || '—'}</strong></span>
          <span>Sources: <strong style={{ color: '#fbbf24' }}>{planner.sources?.length || 0}</strong></span>
          <span>Models: <strong style={{ color: '#34d399' }}>{planner.models?.length || 0}</strong></span>
        </div>
      </div>

      <div className="grid-2">
        {/* Pre-Flight Visual Model Hierarchy & Strategy Routing */}
        <div className="card">
          <div className="card-title">
            <span>Pre-Flight Model Hierarchy &amp; Strategy Preview</span>
            <span className="badge badge-strategy">Medallion / Kimball</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '560px', overflowY: 'auto' }}>
            {!planner.models || planner.models.length === 0 ? (
              <div
                style={{
                  padding: '2.5rem 1.5rem',
                  background: '#0b111e',
                  borderRadius: '0.5rem',
                  border: '1px dashed var(--border-color)',
                  textAlign: 'center',
                  color: 'var(--text-secondary)',
                  fontSize: '0.88rem',
                }}
              >
                <p style={{ marginBottom: '0.5rem', color: '#f8fafc', fontWeight: 600 }}>
                  No Models Configured
                </p>
                <p>
                  Paste your <code>planner.json</code> specification in the editor on the right or click{' '}
                  <strong>Upload planner.json</strong> to preview Medallion layers, inferred GoF materialization strategies, and dbt 1.8+ unit test fixtures.
                </p>
              </div>
            ) : (
              planner.models.map((model, idx) => {
                const strat = getStrategyLabel(model);
                const rowCount = model.estimated_row_count ?? model.row_count ?? 0;
                return (
                  <div
                    key={model.name || idx}
                    style={{
                      padding: '1rem',
                      background: '#0b111e',
                      borderRadius: '0.5rem',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1rem', color: '#f8fafc' }}>{model.name}</strong>
                        <span className={`badge badge-${model.layer}`}>{model.layer}</span>
                        {model.scd_type && <span className="badge badge-staging">{model.scd_type}</span>}
                      </div>
                      <span className="badge badge-strategy">{strat.name}</span>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: '#94a3b8', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                      <span>Grain: <code>[{model.grain?.join(', ')}]</code></span>
                      <span>Rows: <strong>{rowCount.toLocaleString()}</strong></span>
                      <span>Time Series: <strong>{model.is_time_series ? 'YES' : 'NO'}</strong></span>
                    </div>

                    {model.tdd_fixtures && model.tdd_fixtures.length > 0 && (
                      <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed #1e293b' }}>
                        <span className="badge badge-staging" style={{ fontSize: '0.7rem', marginBottom: '0.3rem' }}>
                          🧪 Native dbt 1.8+ Unit Tests ({model.tdd_fixtures.length})
                        </span>
                        <ul style={{ fontSize: '0.75rem', color: '#cbd5e1', paddingLeft: '1rem', marginTop: '0.25rem' }}>
                          {model.tdd_fixtures.map((f) => (
                            <li key={f.test_name}>{f.test_name} ({f.given?.length} inputs &rarr; expected rows)</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Live Monospace JSON Editor */}
        <div className="card">
          <div className="card-title">
            <span>planner.json Contract Editor</span>
            {jsonError ? (
              <span className="badge badge-failed">Invalid JSON</span>
            ) : (
              <span className="badge badge-passed">Valid JSON</span>
            )}
          </div>

          {jsonError && (
            <div style={{ padding: '0.5rem', marginBottom: '0.75rem', borderRadius: '0.375rem', background: 'rgba(244, 63, 94, 0.15)', color: '#fb7185', fontSize: '0.8rem' }}>
              JSON Syntax Error: {jsonError}
            </div>
          )}

          <textarea
            className="form-textarea"
            style={{ width: '100%', height: '520px' }}
            value={jsonText}
            onChange={(e) => handleJsonChange(e.target.value)}
            placeholder="Paste planner.json payload here..."
          />
        </div>
      </div>
    </div>
  );
};
