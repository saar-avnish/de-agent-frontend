import { describe, expect, it } from 'vitest';
import { makePlanner } from '../../test/fixtures';
import {
  SCHEDULE_DEFAULTS,
  clamp,
  formatRun,
  localScheduleErrors,
  nextScheduleName,
  normalizeSchedule,
  parseChannels,
  schedulesFromPlanner,
} from './scheduleUtils';

describe('normalizeSchedule', () => {
  it('fills backend defaults for partial planner.json entries', () => {
    const s = normalizeSchedule({ name: 'hourly', cron: '0 * * * *' });
    expect(s).toMatchObject({
      name: 'hourly',
      cron: '0 * * * *',
      orchestrator: 'airflow',
      timezone: 'UTC',
      retries: 2,
      max_active_runs: 1,
      catchup: false,
      sla_minutes: null,
      alert_channels: [],
    });
  });

  it('reads schedules from the planner', () => {
    const planner = makePlanner([], { schedules: [{ name: 'a', cron: '0 1 * * *' }] });
    expect(schedulesFromPlanner(planner).map((s) => s.name)).toEqual(['a']);
    expect(schedulesFromPlanner(null)).toEqual([]);
  });
});

describe('schedule helpers', () => {
  it('picks a free name', () => {
    expect(nextScheduleName([])).toBe('nightly');
    expect(nextScheduleName([SCHEDULE_DEFAULTS, { ...SCHEDULE_DEFAULTS, name: 'nightly_2' }])).toBe(
      'nightly_3'
    );
  });

  it('clamps reliability inputs to the backend bounds', () => {
    expect(clamp(9, 0, 5)).toBe(5);
    expect(clamp(Number.NaN, 1, 60)).toBe(1);
  });

  it('parses alert channels', () => {
    expect(parseChannels(' #data-alerts, , email:oncall@x ')).toEqual([
      '#data-alerts',
      'email:oncall@x',
    ]);
  });

  it('flags duplicate and malformed names locally', () => {
    const errors = localScheduleErrors([
      SCHEDULE_DEFAULTS,
      SCHEDULE_DEFAULTS,
      { ...SCHEDULE_DEFAULTS, name: 'bad name' },
    ]);
    expect(errors).toHaveLength(2);
  });

  it('formats runs in the schedule timezone', () => {
    expect(formatRun('2026-12-11T20:30:00+00:00', 'Asia/Kolkata').time).toBe('02:00');
    expect(formatRun('not-a-date', 'UTC').day).toBe('not-a-date');
  });
});
