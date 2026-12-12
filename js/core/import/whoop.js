// Maps WHOOP API v2 records (cycles, recoveries, sleeps) to measurements.
// IDs match the CSV import (whoop:<kind>:<cycle day>), so CSV and API never create duplicates.
import { uuid } from '../util.js';
import { iso, dayKey, isValidDate } from '../dates.js';
import { validateMeasurement } from '../model.js';

const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
const scored = (r) => r && r.score_state === 'SCORED' && r.score;

export function mapWhoopRecords({ cycles = [], recoveries = [], sleeps = [] }) {
  const samples = []; const errors = [];
  const cycleStart = new Map(cycles.filter((c) => isValidDate(c.start)).map((c) => [String(c.id), c.start]));
  const sleepCycle = new Map();
  const add = (kind, value, unit, at, estimate = false) => {
    if (value === null || value === undefined || !Number.isFinite(value) || !isValidDate(at)) return;
    const m = { id: uuid(), kind, value, unit, measuredAt: iso(at), origin: 'whoop', externalID: `whoop:${kind}:${dayKey(at)}`, isEstimate: estimate };
    try { validateMeasurement(m); samples.push(m); } catch (e) { errors.push(`${kind} ${dayKey(at)}: ${e.message}`); }
  };

  for (const c of cycles) {
    if (!scored(c) || !isValidDate(c.start)) continue;
    add('strain', round(c.score.strain, 1), '', c.start);
    if (Number.isFinite(c.score.kilojoule)) add('caloriesExpended', round(c.score.kilojoule / 4.184), 'kcal', c.start, true);
  }
  for (const r of recoveries) {
    const at = cycleStart.get(String(r.cycle_id)) || r.created_at;
    if (r.sleep_id) sleepCycle.set(String(r.sleep_id), at);
    if (!scored(r)) continue;
    add('recoveryScore', round(r.score.recovery_score), '%', at);
    add('restingHeartRate', round(r.score.resting_heart_rate), 'bpm', at);
    add('hrv', round(r.score.hrv_rmssd_milli, 1), 'ms', at);
  }
  for (const s of sleeps) {
    if (s.nap || !scored(s)) continue;
    const at = sleepCycle.get(String(s.id)) || cycleStart.get(String(s.cycle_id)) || s.start;
    const st = s.score.stage_summary || {};
    const asleepMs = (st.total_light_sleep_time_milli || 0) + (st.total_slow_wave_sleep_time_milli || 0) + (st.total_rem_sleep_time_milli || 0);
    if (asleepMs > 0) add('sleepDuration', round(asleepMs / 3_600_000, 2), 'h', at);
    if (Number.isFinite(s.score.sleep_performance_percentage)) add('sleepQuality', round(s.score.sleep_performance_percentage), '%', at);
    if (Number.isFinite(s.score.respiratory_rate)) add('respiratoryRate', round(s.score.respiratory_rate, 1), 'rpm', at);
  }
  return { samples, errors };
}
