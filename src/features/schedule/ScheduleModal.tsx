import React, { useEffect, useMemo, useState } from 'react';
import MonacoEditor from '@monaco-editor/react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Code2,
  Lock,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import {
  DEFAULT_MONACO_OPTIONS,
  DE_AGENT_THEME_NAME,
  defineDeAgentTheme,
} from '../../config/monaco';
import { DENIED_REASONS } from '../../config/rbac';
import { GuardedButton } from '../../components/GuardedButton';
import { PlannerContract, SchedulePreviewResponse, ScheduleSpec } from '../../types';
import { errorMessage } from '../../utils/errors';
import {
  CRON_PRESETS,
  ORCHESTRATORS,
  RELIABILITY_FIELDS,
  SCHEDULE_DEFAULTS,
  TIMEZONES,
  clamp,
  formatRun,
  localScheduleErrors,
  nextScheduleName,
  parseChannels,
  schedulesFromPlanner,
} from './scheduleUtils';
import './ScheduleModal.css';

const PREVIEW_DEBOUNCE_MS = 300;

interface ScheduleModalProps {
  onClose: () => void;
  planner: PlannerContract | null;
  /** Maintainer / Admin (can_edit_schedules); everyone else gets a read-only studio. */
  canEdit: boolean;
  /** Persists the schedules; resolves to a status line, rejects with a readable error. */
  onSave: (schedules: ScheduleSpec[]) => Promise<string>;
}

const Toggle: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}> = ({ label, hint, checked, disabled, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    className={`sched-toggle ${checked ? 'is-on' : ''}`}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    title={hint}
  >
    <span className="sched-toggle-track" aria-hidden="true">
      <span className="sched-toggle-thumb" />
    </span>
    <span>{label}</span>
  </button>
);

/**
 * Schedule Studio: edits planner.json `schedules[]` with a live, debounced server preview
 * (validation, human summary, next 5 runs and the generated Airflow / GitHub Actions code).
 * Mounted only while open, so its draft state always starts from the current planner.
 */
export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  onClose,
  planner,
  canEdit,
  onSave,
}) => {
  const [drafts, setDrafts] = useState<ScheduleSpec[]>(() => {
    const existing = schedulesFromPlanner(planner);
    return existing.length > 0 || !canEdit ? existing : [{ ...SCHEDULE_DEFAULTS }];
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [preview, setPreview] = useState<SchedulePreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [codePath, setCodePath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [selectorEditing, setSelectorEditing] = useState(false);
  const [channelsText, setChannelsText] = useState(() =>
    (drafts[0]?.alert_channels ?? []).join(', ')
  );

  const active = drafts[Math.min(activeIndex, drafts.length - 1)] ?? null;
  const readOnly = !canEdit;
  const activeKey = useMemo(() => (active ? JSON.stringify(active) : ''), [active]);
  const localErrors = useMemo(() => localScheduleErrors(drafts), [drafts]);

  // Debounced server preview of the schedule being edited.
  useEffect(() => {
    if (!activeKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setPreviewing(true);
      apiClient
        .previewSchedule(JSON.parse(activeKey) as ScheduleSpec, planner, controller.signal)
        .then((res) => {
          setPreview(res);
          setPreviewError(null);
        })
        .catch((err) => {
          if (!controller.signal.aborted) setPreviewError(errorMessage(err, 'Preview failed'));
        })
        .finally(() => {
          if (!controller.signal.aborted) setPreviewing(false);
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [activeKey, planner]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const update = (patch: Partial<ScheduleSpec>) => {
    if (readOnly) return;
    setSavedMessage(null);
    setDrafts((prev) => prev.map((s, i) => (i === activeIndex ? { ...s, ...patch } : s)));
  };

  const selectSchedule = (index: number) => {
    setActiveIndex(index);
    setSelectorEditing(false);
    setChannelsText((drafts[index]?.alert_channels ?? []).join(', '));
    setCodePath(null);
  };

  const addSchedule = () => {
    if (readOnly) return;
    const next = { ...SCHEDULE_DEFAULTS, name: nextScheduleName(drafts) };
    setDrafts((prev) => [...prev, next]);
    setActiveIndex(drafts.length);
    setChannelsText('');
    setSavedMessage(null);
  };

  const removeSchedule = () => {
    if (readOnly || !active) return;
    setDrafts((prev) => prev.filter((_, i) => i !== activeIndex));
    const nextIndex = Math.max(0, activeIndex - 1);
    setActiveIndex(nextIndex);
    setChannelsText(
      (drafts.filter((_, i) => i !== activeIndex)[nextIndex]?.alert_channels ?? []).join(', ')
    );
    setSavedMessage(null);
  };

  const handleSave = async () => {
    if (readOnly || localErrors.length > 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      setSavedMessage(await onSave(drafts));
    } catch (err) {
      setSaveError(errorMessage(err, 'Failed to save schedules'));
    } finally {
      setSaving(false);
    }
  };

  const files = preview?.generated_files ?? {};
  const filePaths = Object.keys(files);
  const shownPath = codePath && files[codePath] !== undefined ? codePath : (filePaths[0] ?? null);
  const validation = preview?.validation ?? null;
  const usesGha = active?.orchestrator === 'github_actions' || active?.orchestrator === 'both';
  // An exact UTC translation returns just the offset label; an inexact one explains itself.
  const utcNote = validation?.utc_note ?? null;
  const utcWarning = usesGha && utcNote?.includes(';') ? utcNote : null;
  const selectorMode = Boolean(active?.dbt_selector) || selectorEditing;

  return (
    <div
      className="ide-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="ide-modal-dialog schedule-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-modal-title"
      >
        <header className="ide-modal-header">
          <div className="ide-modal-title" id="schedule-modal-title">
            <CalendarClock size={16} className="sched-title-icon" />
            <span>Schedule Studio</span>
            <span className="sched-title-sub">
              {planner?.project_name ? `${planner.project_name} · ` : ''}Schedule-as-Code
            </span>
            {readOnly && (
              <span className="ide-badge badge-neutral" title={DENIED_REASONS.can_edit_schedules}>
                <Lock size={10} /> Read-only
              </span>
            )}
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </header>

        <div className="schedule-modal-body">
          {/* ------------------------------------------------------------ config column */}
          <section className="sched-config" aria-label="Schedule configuration">
            <div className="sched-tabs" role="tablist" aria-label="Schedules">
              {drafts.map((s, i) => (
                <button
                  key={`${i}-${s.name}`}
                  type="button"
                  role="tab"
                  aria-selected={i === activeIndex}
                  className={`sched-tab ${i === activeIndex ? 'is-active' : ''}`}
                  onClick={() => selectSchedule(i)}
                >
                  <span className={`sched-tab-dot ${s.enabled ? 'is-on' : ''}`} />
                  <span>{s.name || 'untitled'}</span>
                </button>
              ))}
              {!readOnly && (
                <button type="button" className="sched-tab sched-tab--add" onClick={addSchedule}>
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              )}
            </div>

            {!active ? (
              <div className="sched-empty">
                <CalendarClock size={22} />
                <strong>No schedules in planner.json</strong>
                <span>{DENIED_REASONS.can_edit_schedules} to add one.</span>
              </div>
            ) : (
              <fieldset className="sched-fields" disabled={readOnly}>
                <div className="sched-row sched-row--name">
                  <label className="sched-field sched-field--grow">
                    <span className="sched-label">Name</span>
                    <input
                      className="text-input text-input--mono"
                      value={active.name}
                      onChange={(e) => update({ name: e.target.value.trim() })}
                      spellCheck={false}
                    />
                  </label>
                  <Toggle
                    label="Enabled"
                    checked={active.enabled}
                    onChange={(enabled) => update({ enabled })}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm sched-delete"
                      onClick={removeSchedule}
                      aria-label={`Remove schedule ${active.name}`}
                      title="Remove schedule"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <div className="sched-field">
                  <span className="sched-label">Orchestrator</span>
                  <div className="segmented sched-segmented" role="radiogroup">
                    {ORCHESTRATORS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={active.orchestrator === o.value}
                        className={`seg-btn ${active.orchestrator === o.value ? 'is-active' : ''}`}
                        onClick={() => update({ orchestrator: o.value })}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sched-field">
                  <span className="sched-label">Cadence</span>
                  <div className="sched-presets">
                    {CRON_PRESETS.map((p) => (
                      <button
                        key={p.cron}
                        type="button"
                        className={`sched-chip ${active.cron === p.cron ? 'is-active' : ''}`}
                        onClick={() => update({ cron: p.cron })}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="sched-row">
                    <input
                      className="text-input text-input--mono sched-cron"
                      value={active.cron}
                      onChange={(e) => update({ cron: e.target.value })}
                      aria-label="Cron expression"
                      placeholder="m h dom mon dow"
                      spellCheck={false}
                    />
                    <select
                      className="text-input sched-tz"
                      value={active.timezone}
                      onChange={(e) => update({ timezone: e.target.value })}
                      aria-label="Timezone"
                    >
                      {(TIMEZONES.includes(active.timezone)
                        ? TIMEZONES
                        : [active.timezone, ...TIMEZONES]
                      ).map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sched-field">
                  <span className="sched-label">Scope</span>
                  <div className="segmented sched-segmented" role="radiogroup">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!selectorMode}
                      className={`seg-btn ${!selectorMode ? 'is-active' : ''}`}
                      onClick={() => {
                        setSelectorEditing(false);
                        update({ dbt_selector: '' });
                      }}
                    >
                      All layers in order
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectorMode}
                      className={`seg-btn ${selectorMode ? 'is-active' : ''}`}
                      onClick={() => setSelectorEditing(true)}
                    >
                      dbt selector
                    </button>
                  </div>
                  {selectorMode && (
                    <input
                      className="text-input text-input--mono"
                      value={active.dbt_selector}
                      onChange={(e) => update({ dbt_selector: e.target.value })}
                      placeholder="tag:daily path:models/marts"
                      aria-label="dbt selector"
                      spellCheck={false}
                    />
                  )}
                </div>

                <div className="sched-row sched-row--toggles">
                  <Toggle
                    label="Source freshness"
                    hint="Run `dbt source freshness` before building"
                    checked={active.run_source_freshness}
                    onChange={(v) => update({ run_source_freshness: v })}
                  />
                  <Toggle
                    label="Full refresh"
                    hint="Rebuild incremental models from scratch on every run"
                    checked={active.full_refresh}
                    onChange={(v) => update({ full_refresh: v })}
                  />
                </div>

                <div className="sched-field">
                  <span className="sched-label">Reliability</span>
                  <div className="sched-reliability">
                    {RELIABILITY_FIELDS.map((f) => (
                      <label key={f.key} className="sched-num">
                        <span>
                          {f.label}
                          {f.unit ? ` (${f.unit})` : ''}
                        </span>
                        <input
                          type="number"
                          className="text-input text-input--mono"
                          min={f.min}
                          max={f.max}
                          value={active[f.key]}
                          onChange={(e) =>
                            update({ [f.key]: clamp(Number(e.target.value), f.min, f.max) })
                          }
                        />
                      </label>
                    ))}
                    <label className="sched-num">
                      <span>SLA (min)</span>
                      <input
                        type="number"
                        className="text-input text-input--mono"
                        min={1}
                        max={1440}
                        placeholder="none"
                        value={active.sla_minutes ?? ''}
                        onChange={(e) =>
                          update({
                            sla_minutes:
                              e.target.value === '' ? null : clamp(Number(e.target.value), 1, 1440),
                          })
                        }
                      />
                    </label>
                  </div>
                </div>

                <label className="sched-field">
                  <span className="sched-label">Alert channels</span>
                  <input
                    className="text-input text-input--mono"
                    value={channelsText}
                    onChange={(e) => {
                      setChannelsText(e.target.value);
                      update({ alert_channels: parseChannels(e.target.value) });
                    }}
                    placeholder="#data-alerts, email:oncall@company.com"
                    spellCheck={false}
                  />
                </label>
              </fieldset>
            )}
          </section>

          {/* ------------------------------------------------------------ preview column */}
          <section className="sched-preview" aria-label="Schedule preview" aria-busy={previewing}>
            <div className="sched-preview-head">
              <span className="sched-label">Preview</span>
              {filePaths.length > 0 && (
                <button
                  type="button"
                  className={`ide-btn ide-btn-ghost ${showCode ? 'is-active' : ''}`}
                  onClick={() => setShowCode((v) => !v)}
                  aria-pressed={showCode}
                >
                  <Code2 size={13} />
                  <span>{showCode ? 'Hide code' : 'View generated code'}</span>
                </button>
              )}
            </div>
            <div className={`sched-progress ${previewing ? 'is-active' : ''}`} aria-hidden="true" />

            {!active ? (
              <div className="sched-empty sched-empty--preview">Nothing to preview.</div>
            ) : previewError ? (
              <div className="sched-status sched-status--error">
                <XCircle size={15} />
                <span>{previewError}</span>
              </div>
            ) : preview && !preview.valid ? (
              <div className="sched-status sched-status--error">
                <XCircle size={15} />
                <div>
                  <strong>Invalid schedule</strong>
                  <span className="wrap-anywhere">{preview.error}</span>
                </div>
              </div>
            ) : preview ? (
              <div className="sched-status sched-status--ok">
                <Check size={15} />
                <div>
                  <strong>{preview.human_summary}</strong>
                  <span>
                    {active.enabled ? 'Enabled' : 'Paused'} · retries {active.retries} · max{' '}
                    {active.max_active_runs} active · catchup off
                  </span>
                </div>
              </div>
            ) : (
              <div className="sched-status">Validating…</div>
            )}

            {validation && validation.warnings.length + (utcWarning ? 1 : 0) > 0 && (
              <div className="sched-status sched-status--warn">
                <AlertTriangle size={15} />
                <div>
                  {validation.warnings.map((w) => (
                    <span key={w}>{w}</span>
                  ))}
                  {utcWarning && <span>{utcWarning}</span>}
                </div>
              </div>
            )}

            {showCode && shownPath ? (
              <div className="sched-code">
                <div className="sched-code-tabs" role="tablist">
                  {filePaths.map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="tab"
                      aria-selected={p === shownPath}
                      className={`sched-code-tab ${p === shownPath ? 'is-active' : ''}`}
                      onClick={() => setCodePath(p)}
                      title={p}
                    >
                      {p.split('/').pop()}
                    </button>
                  ))}
                </div>
                <div className="sched-code-editor">
                  <MonacoEditor
                    key={shownPath}
                    height="100%"
                    path={`schedule-preview/${shownPath}`}
                    language={shownPath.endsWith('.py') ? 'python' : 'yaml'}
                    value={files[shownPath]}
                    theme={DE_AGENT_THEME_NAME}
                    beforeMount={defineDeAgentTheme}
                    options={{
                      ...DEFAULT_MONACO_OPTIONS,
                      readOnly: true,
                      fontSize: 12,
                      lineHeight: 18,
                    }}
                  />
                </div>
              </div>
            ) : (
              preview?.valid && (
                <>
                  <div className="sched-timeline-head">
                    <span className="sched-label">Next 5 runs</span>
                    <span className="sched-tz-chip">{active?.timezone}</span>
                  </div>
                  <ol className="sched-timeline">
                    {preview.next_runs.map((iso, i) => {
                      const { day, time } = formatRun(iso, active?.timezone || 'UTC');
                      return (
                        <li key={iso} className={i === 0 ? 'is-next' : ''}>
                          <span className="sched-timeline-dot" aria-hidden="true" />
                          <span className="sched-timeline-day">{day}</span>
                          <code className="sched-timeline-time">{time}</code>
                          {i === 0 && <span className="sched-timeline-tag">next</span>}
                        </li>
                      );
                    })}
                  </ol>
                  {usesGha && validation?.utc_cron && (
                    <div className="sched-utc">
                      <span>
                        GitHub Actions cron (UTC
                        {utcNote && !utcWarning && utcNote !== 'UTC' ? `, from ${utcNote}` : ''})
                      </span>
                      <code>{validation.utc_cron}</code>
                    </div>
                  )}
                  <div className="sched-files">
                    {filePaths.map((p) => (
                      <code key={p}>{p}</code>
                    ))}
                  </div>
                </>
              )
            )}
          </section>
        </div>

        <footer className="ide-modal-footer sched-footer">
          <div className="sched-footer-msg" role="status">
            {localErrors[0] ? (
              <span className="sched-msg--error">{localErrors[0]}</span>
            ) : saveError ? (
              <span className="sched-msg--error">{saveError}</span>
            ) : savedMessage ? (
              <span className="sched-msg--ok">{savedMessage}</span>
            ) : readOnly ? (
              <span className="sched-msg--muted">
                <Lock size={11} /> {DENIED_REASONS.can_edit_schedules} to change schedules
              </span>
            ) : (
              <span className="sched-msg--muted">
                Saved to planner.json and the active execution
              </span>
            )}
          </div>
          <button type="button" className="ide-btn" onClick={onClose} disabled={saving}>
            {readOnly ? 'Close' : 'Cancel'}
          </button>
          <GuardedButton
            allowed={canEdit}
            deniedReason={DENIED_REASONS.can_edit_schedules}
            disabledReason={localErrors[0] ?? (saving ? 'Saving…' : null)}
            className="ide-btn ide-btn-primary"
            onClick={handleSave}
            disabled={saving || localErrors.length > 0}
          >
            {saving ? 'Saving…' : 'Save schedules'}
          </GuardedButton>
        </footer>
      </div>
    </div>
  );
};
