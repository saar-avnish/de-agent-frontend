import React from 'react';
import { Check, X } from 'lucide-react';

export type RunStepStatus = 'pending' | 'active' | 'passed' | 'failed' | 'skipped';

export const RUN_STEP_LABELS = ['Contract', 'Graph', 'SQL & Tests', 'Done'] as const;

/** Overall tone: running until every step settles, then green on pass and red on any failure. */
export function runTone(steps: RunStepStatus[]): 'running' | 'passed' | 'failed' {
  if (steps.some((s) => s === 'failed')) return 'failed';
  if (steps.every((s) => s === 'passed')) return 'passed';
  return 'running';
}

/** 3px stepped progress bar rendered flush under the header while a run is in flight. */
export const RunProgressBar: React.FC<{ steps: RunStepStatus[] | null }> = ({ steps }) => {
  if (!steps) return <div className="run-bar run-bar--idle" aria-hidden="true" />;
  const tone = runTone(steps);
  return (
    <div
      className={`run-bar run-bar--${tone}`}
      role="progressbar"
      aria-label="Pipeline run progress"
      aria-valuemin={0}
      aria-valuemax={steps.length}
      aria-valuenow={steps.filter((s) => s === 'passed').length}
    >
      {steps.map((status, i) => (
        <span key={RUN_STEP_LABELS[i]} className={`run-bar-seg run-bar-seg--${status}`} />
      ))}
    </div>
  );
};

/** Inline step labels (Contract → Graph → SQL & Tests → Done) shown in the execution strip. */
export const RunSteps: React.FC<{ steps: RunStepStatus[] }> = ({ steps }) => (
  <ol className="run-steps" aria-label="Run steps">
    {steps.map((status, i) => (
      <li key={RUN_STEP_LABELS[i]} className={`run-step run-step--${status}`}>
        <span className="run-step-mark" aria-hidden="true">
          {status === 'passed' ? <Check size={9} strokeWidth={3} /> : status === 'failed' ? <X size={9} strokeWidth={3} /> : null}
        </span>
        <span>{RUN_STEP_LABELS[i]}</span>
      </li>
    ))}
  </ol>
);
