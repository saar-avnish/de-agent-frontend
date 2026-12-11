import React, { useState } from 'react';
import { Check, Copy, Database, X } from 'lucide-react';
import { STAGES, STATE_LABELS, isStageDone, stageState, stageTone } from '../../config/hitl';
import { ExecutionReport, StageNumber, StageState } from '../../types';

interface StageStepperProps {
  report: ExecutionReport | null;
  /** Stage currently executing on the server (shown animated even before the report updates). */
  busyStage: StageNumber | null;
  /** Stage open in the Review view, if Review is showing. */
  selectedStage: StageNumber | null;
  dialect: string;
  onSelectStage: (stage: StageNumber) => void;
}

function effectiveState(
  report: ExecutionReport | null,
  stage: StageNumber,
  busyStage: StageNumber | null
): StageState {
  if (busyStage === stage) return 'RUNNING';
  const state = stageState(report, stage);
  // Optimistic: approving stage n starts stage n + 1, so n is already signed off.
  if (busyStage !== null && stage < busyStage && state === 'AWAITING_APPROVAL') return 'APPROVED';
  return state;
}

/**
 * 42px stage rail: `1. Contract ─ 2. Architecture ─ 3. SQL & Tests ─ 4. Release`. Each step opens
 * the Review view on that stage; the dialect and a copyable execution id sit on the right.
 */
export const StageStepper: React.FC<StageStepperProps> = ({
  report,
  busyStage,
  selectedStage,
  dialect,
  onSelectStage,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!report) return;
    navigator.clipboard?.writeText(report.execution_id).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <nav className="stage-rail" aria-label="Pipeline stages">
      <ol className="stage-rail-steps">
        {STAGES.map((meta, i) => {
          const state = effectiveState(report, meta.number, busyStage);
          const tone = stageTone(state);
          const prev = i > 0 ? STAGES[i - 1] : undefined;
          const prevDone = prev
            ? isStageDone(effectiveState(report, prev.number, busyStage))
            : false;
          return (
            <li
              key={meta.number}
              className={`stage-step stage-step--${tone} ${
                selectedStage === meta.number ? 'is-selected' : ''
              }`}
            >
              {i > 0 && (
                <span
                  className={`stage-connector ${prevDone ? 'is-done' : ''}`}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                className="stage-step-btn"
                onClick={() => onSelectStage(meta.number)}
                title={`Stage ${meta.number} · ${meta.title}: ${STATE_LABELS[state]}`}
                aria-current={selectedStage === meta.number ? 'step' : undefined}
              >
                <span className="stage-step-mark" aria-hidden="true">
                  {tone === 'done' ? (
                    <Check size={11} strokeWidth={3} />
                  ) : tone === 'failed' ? (
                    <X size={11} strokeWidth={3} />
                  ) : tone === 'running' ? null : (
                    meta.number
                  )}
                </span>
                <span className="stage-step-title">
                  <span className="stage-step-num">{meta.number}.</span> {meta.title}
                </span>
                {tone === 'review' && <span className="stage-step-tag">Review</span>}
                <span className="visually-hidden">{STATE_LABELS[state]}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="stage-rail-right">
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
    </nav>
  );
};
