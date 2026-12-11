import React, { useState } from 'react';
import { Check, Copy, Database } from 'lucide-react';
import { getG4Badge } from '../../config/stage4';
import { ExecutionReport } from '../../types';
import { RunStepStatus, RunSteps } from './RunProgress';

interface ExecutionStripProps {
  report: ExecutionReport | null;
  runSteps: RunStepStatus[] | null;
  runError: string | null;
  dialect: string;
  onOpenChecks: () => void;
}

const GATE_TITLES = ['Contract validation', 'Graph & dbt parse', 'SQL linter & unit tests', 'Production release'];

function gateStatus(report: ExecutionReport | null, prefix: string): string {
  if (!report) return 'PENDING';
  const stage =
    prefix === 'Stage 3:' && report.gate_3
      ? report.gate_3
      : report.stages.find((s) => s.stage_name.startsWith(prefix));
  return stage?.status || (report.short_circuited ? 'SKIPPED' : 'PENDING');
}

/**
 * 32px execution strip (hidden until the first run): gate pills on the left, dialect and a
 * copyable execution id on the right; live run steps sit between them while a run is in flight.
 */
export const ExecutionStrip: React.FC<ExecutionStripProps> = ({
  report,
  runSteps,
  runError,
  dialect,
  onOpenChecks,
}) => {
  const [copied, setCopied] = useState(false);
  const g4 = getG4Badge(report);
  const gates: Array<{ label: string; status: string; tone: string }> = [
    { label: 'G1', status: gateStatus(report, 'Stage 1:'), tone: '' },
    { label: 'G2', status: gateStatus(report, 'Stage 2:'), tone: '' },
    { label: 'G3', status: gateStatus(report, 'Stage 3:'), tone: '' },
    { label: 'G4', status: g4.label, tone: g4.tone },
  ].map((g) => ({ ...g, tone: g.tone || g.status.toLowerCase() }));

  const handleCopy = () => {
    if (!report) return;
    navigator.clipboard.writeText(report.execution_id).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="exec-strip" role="region" aria-label="Execution status">
      <div className="exec-strip-left">
        {gates.map((g, i) => (
          <button
            key={g.label}
            type="button"
            className={`gate-pill gate-pill--${g.tone}`}
            onClick={onOpenChecks}
            title={`${GATE_TITLES[i]}: ${g.status}`}
          >
            <span className="gate-pill-dot" />
            <span className="gate-pill-key">{g.label}</span>
            <span className="gate-pill-status">{g.status}</span>
          </button>
        ))}
        {runError && !runSteps && (
          <button type="button" className="exec-strip-error" onClick={onOpenChecks} title={runError}>
            Run failed: {runError}
          </button>
        )}
      </div>

      {runSteps && (
        <div className="exec-strip-center">
          <RunSteps steps={runSteps} />
        </div>
      )}

      <div className="exec-strip-right">
        <span className="strip-chip" title={`Active dialect: ${dialect}`}>
          <Database size={12} />
          <span>{dialect}</span>
        </span>
        {report && (
          <button
            type="button"
            className="strip-chip strip-chip--button"
            onClick={handleCopy}
            title={`Copy execution ID ${report.execution_id}`}
            aria-label="Copy execution ID"
          >
            <code>{report.execution_id}</code>
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </button>
        )}
      </div>
    </div>
  );
};
