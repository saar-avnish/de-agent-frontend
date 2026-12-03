import React, { useEffect, useState } from 'react';
import { Check, Copy, Terminal, X } from 'lucide-react';
import { ExecutionReport, RuntimeConfig, WorkspaceFile } from '../../types';
import './LogResultModal.css';

interface LogResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: ExecutionReport | null;
  runtimeConfig: RuntimeConfig | null;
  artifacts: WorkspaceFile[];
}

export const LogResultModal: React.FC<LogResultModalProps> = ({
  isOpen,
  onClose,
  report,
  runtimeConfig,
  artifacts,
}) => {
  const [activeTab, setActiveTab] = useState<'trace' | 'cli' | 'runtime'>('trace');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const stage2 = report?.stages.find((s) => s.stage_name.includes('Stage 2:'));
  const stage3 = report?.gate_3 || report?.stages.find((s) => s.stage_name.includes('Stage 3:'));
  const dbtLogArtifact = artifacts.find(
    (a) => a.name.toLowerCase() === 'dbt.log' || a.path.toLowerCase().endsWith('/dbt.log')
  );
  const parseOutput = stage2?.details?.parse_output as string | undefined;
  const compileOutput = stage3?.details?.compile_output as string | undefined;
  const unitTestOutput = stage3?.details?.unit_test_output as string | undefined;
  const lintViolations = stage3?.details?.lint_violations as Array<Record<string, any>> | undefined;
  const healingReport = stage2?.details?.healing_report;

  const buildCliOutputText = (): string => {
    const sections: string[] = [];
    if (parseOutput) {
      sections.push(`=== Stage 2: dbt parse stdout ===\n${parseOutput}`);
    }
    if (stage2?.errors?.length) {
      sections.push(`=== Stage 2 CLI / Graph Errors ===\n${stage2.errors.join('\n\n')}`);
    }
    if (healingReport) {
      sections.push(`=== Bounded Self-Healing Report ===\n${JSON.stringify(healingReport, null, 2)}`);
    }
    if (compileOutput) {
      sections.push(`=== Stage 3: dbt compile stdout ===\n${compileOutput}`);
    }
    if (lintViolations && lintViolations.length > 0) {
      sections.push(`=== Stage 3: SQLGlot AST Linting Violations ===\n${JSON.stringify(lintViolations, null, 2)}`);
    }
    if (unitTestOutput) {
      sections.push(`=== Stage 3: dbt test --select test_type:unit stdout ===\n${unitTestOutput}`);
    }
    if (stage3?.errors?.length) {
      sections.push(`=== Stage 3 Execution / Lint Errors ===\n${stage3.errors.join('\n\n')}`);
    }
    if (dbtLogArtifact?.content) {
      sections.push(`=== ${dbtLogArtifact.path} ===\n${dbtLogArtifact.content}`);
    }
    if (sections.length === 0) {
      return 'No dbt CLI output recorded yet. Run Stage 1 -> 3 to inspect live dbt logs.';
    }
    return sections.join('\n\n');
  };

  const buildActiveText = (): string => {
    if (activeTab === 'cli') return buildCliOutputText();
    if (activeTab === 'runtime') {
      return runtimeConfig
        ? JSON.stringify(runtimeConfig, null, 2)
        : 'No runtime configuration retrieved yet.';
    }
    return report ? JSON.stringify(report, null, 2) : 'No pipeline execution report yet.';
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(buildActiveText());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="ide-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-result-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ide-modal-dialog log-modal-dialog">
        <div className="ide-modal-header">
          <div className="ide-modal-title" id="log-result-title">
            <Terminal size={16} className="log-modal-icon" />
            <span>CLI Execution Output &amp; GoF Gate Trace</span>
            {report && (
              <span className={`ide-badge ${report.success ? 'badge-passed' : 'badge-failed'}`}>
                {report.success ? 'PASSED' : 'FAILED'}
              </span>
            )}
          </div>

          <div className="log-modal-header-actions">
            <button type="button" className="ide-btn" onClick={handleCopy}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              className="ide-btn ide-btn-ghost"
              onClick={onClose}
              aria-label="Close logs modal"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="log-modal-tabs">
          <button
            type="button"
            className={`log-tab-btn ${activeTab === 'trace' ? 'active' : ''}`}
            onClick={() => setActiveTab('trace')}
          >
            GoF Chain-of-Responsibility Trace
          </button>
          <button
            type="button"
            className={`log-tab-btn ${activeTab === 'cli' ? 'active' : ''}`}
            onClick={() => setActiveTab('cli')}
          >
            dbt parse stdout / dbt.log
          </button>
          <button
            type="button"
            className={`log-tab-btn ${activeTab === 'runtime' ? 'active' : ''}`}
            onClick={() => setActiveTab('runtime')}
          >
            dbt debug Runtime Info
          </button>
        </div>

        <div className="ide-modal-body log-modal-body">
          {activeTab === 'trace' && (
            <div className="log-trace-list">
              {!report ? (
                <div className="log-empty-state">
                  No pipeline run has executed yet. Trigger <strong>Run Stage 1 &rarr; 2</strong> from the top bar.
                </div>
              ) : (
                <>
                  <div className="log-summary-strip">
                    <span>
                      Execution: <code>{report.execution_id}</code>
                    </span>
                    <span>
                      Project: <strong>{report.project_name}</strong>
                    </span>
                    <span>
                      Short-circuited: <strong>{report.short_circuited ? 'YES' : 'NO'}</strong>
                    </span>
                  </div>

                  {report.stages.map((stage, idx) => (
                    <div key={idx} className="log-stage-card">
                      <div className="log-stage-header">
                        <strong>{stage.stage_name}</strong>
                        <div className="log-stage-meta">
                          <span>{stage.duration_ms} ms</span>
                          <span className={`ide-badge badge-${stage.status.toLowerCase()}`}>
                            {stage.status}
                          </span>
                        </div>
                      </div>

                      {stage.errors.length > 0 && (
                        <div className="log-error-box">
                          {stage.errors.map((err, eIdx) => (
                            <div key={eIdx} className="wrap-anywhere">
                              {err}
                            </div>
                          ))}
                        </div>
                      )}

                      {stage.details && Object.keys(stage.details).length > 0 && (
                        <pre className="log-code-block">
                          {JSON.stringify(stage.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {activeTab === 'cli' && (
            <pre className="log-code-block log-code-block--tall">{buildCliOutputText()}</pre>
          )}

          {activeTab === 'runtime' && (
            <div className="log-trace-list">
              {runtimeConfig ? (
                <div className="log-stage-card">
                  <div className="log-stage-header">
                    <strong>Active Runtime Verification ({runtimeConfig.warehouse})</strong>
                    <span className="ide-badge badge-passed">{runtimeConfig.status}</span>
                  </div>
                  <p className="log-runtime-msg">{runtimeConfig.message}</p>
                  <pre className="log-code-block">
                    {JSON.stringify(runtimeConfig, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="log-empty-state">
                  No runtime verification status recorded yet. Open <strong>Runtime Setup</strong> to verify dbt connectivity.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="ide-modal-footer">
          <button type="button" className="ide-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
