import { Orchestrator, PlannerContract, ScheduleSpec } from '../../types';

export const SCHEDULE_DEFAULTS: ScheduleSpec = {
  name: 'nightly',
  orchestrator: 'airflow',
  cron: '0 2 * * *',
  timezone: 'UTC',
  dbt_selector: '',
  run_source_freshness: true,
  full_refresh: false,
  retries: 2,
  retry_delay_minutes: 5,
  timeout_minutes: 60,
  sla_minutes: null,
  max_active_runs: 1,
  catchup: false,
  enabled: true,
  alert_channels: [],
};

export const ORCHESTRATORS: Array<{ value: Orchestrator; label: string }> = [
  { value: 'airflow', label: 'Airflow' },
  { value: 'github_actions', label: 'GitHub Actions' },
  { value: 'both', label: 'Both' },
];

export const CRON_PRESETS: Array<{ label: string; cron: string }> = [
  { label: 'Hourly', cron: '0 * * * *' },
  { label: 'Every 6h', cron: '0 */6 * * *' },
  { label: 'Daily 02:00', cron: '0 2 * * *' },
  { label: 'Weekly Mon', cron: '0 6 * * MON' },
];

export const TIMEZONES = ['UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London'];

/** Numeric reliability fields with the backend's ScheduleSpec bounds. */
export const RELIABILITY_FIELDS: Array<{
  key: 'retries' | 'retry_delay_minutes' | 'timeout_minutes' | 'max_active_runs';
  label: string;
  min: number;
  max: number;
  unit?: string;
}> = [
  { key: 'retries', label: 'Retries', min: 0, max: 5 },
  { key: 'retry_delay_minutes', label: 'Retry delay', min: 1, max: 60, unit: 'min' },
  { key: 'timeout_minutes', label: 'Timeout', min: 5, max: 720, unit: 'min' },
  { key: 'max_active_runs', label: 'Max active runs', min: 1, max: 3 },
];

/** Fills a (possibly partial) planner.json schedule with the backend defaults. */
export function normalizeSchedule(raw: Partial<ScheduleSpec> | null | undefined): ScheduleSpec {
  const merged = { ...SCHEDULE_DEFAULTS, ...(raw ?? {}) };
  return {
    ...merged,
    alert_channels: Array.isArray(merged.alert_channels) ? merged.alert_channels : [],
    sla_minutes:
      merged.sla_minutes === undefined || merged.sla_minutes === null
        ? null
        : Number(merged.sla_minutes),
  };
}

export function schedulesFromPlanner(planner: PlannerContract | null): ScheduleSpec[] {
  return (planner?.schedules ?? []).map(normalizeSchedule);
}

/** A schedule name not yet used in `existing` (`nightly`, `nightly_2`, ...). */
export function nextScheduleName(existing: ScheduleSpec[], base = 'nightly'): string {
  const taken = new Set(existing.map((s) => s.name));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}_${i}`)) i += 1;
  return `${base}_${i}`;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function parseChannels(text: string): string[] {
  return text
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

/** Local problems caught before asking the server (duplicate / malformed names). */
export function localScheduleErrors(schedules: ScheduleSpec[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const s of schedules) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s.name)) {
      errors.push(`"${s.name || '(empty)'}" is not a valid name: use letters, digits and _`);
    }
    if (seen.has(s.name)) errors.push(`Duplicate schedule name "${s.name}"`);
    seen.add(s.name);
  }
  return errors;
}

/** Formats a backend ISO timestamp in the schedule's own timezone ("Fri, 12 Dec · 02:00"). */
export function formatRun(iso: string, timeZone: string): { day: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: iso, time: '' };
  try {
    const day = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      timeZone,
    }).format(date);
    const time = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(date);
    return { day, time };
  } catch {
    return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
}

export function orchestratorLabel(value: string): string {
  return ORCHESTRATORS.find((o) => o.value === value)?.label ?? value;
}
