// Maps WHOOP API v2 records (cycles, recoveries, sleeps) to measurements.
// IDs match the CSV import (whoop:<kind>:<cycle day>), so CSV and API never create duplicates.
import { uuid } from '../util.js';
import { iso, dayKey, isValidDate } from '../dates.js';
import { validateMeasurement, validateActivity } from '../model.js';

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
    if (Number.isFinite(c.score.average_heart_rate)) add('dayAverageHeartRate', round(c.score.average_heart_rate), 'bpm', c.start);
  }
  for (const r of recoveries) {
    const at = cycleStart.get(String(r.cycle_id)) || r.created_at;
    if (r.sleep_id) sleepCycle.set(String(r.sleep_id), at);
    if (!scored(r)) continue;
    add('recoveryScore', round(r.score.recovery_score), '%', at);
    add('restingHeartRate', round(r.score.resting_heart_rate), 'bpm', at);
    add('hrv', round(r.score.hrv_rmssd_milli, 1), 'ms', at);
    if (Number.isFinite(r.score.spo2_percentage)) add('spo2', round(r.score.spo2_percentage, 1), '%', at);
    if (Number.isFinite(r.score.skin_temp_celsius)) add('skinTemperature', round(r.score.skin_temp_celsius, 2), '°C', at);
  }
  for (const s of sleeps) {
    if (s.nap || !scored(s)) continue;
    const at = sleepCycle.get(String(s.id)) || cycleStart.get(String(s.cycle_id)) || s.start;
    const st = s.score.stage_summary || {};
    const asleepMs = (st.total_light_sleep_time_milli || 0) + (st.total_slow_wave_sleep_time_milli || 0) + (st.total_rem_sleep_time_milli || 0);
    if (asleepMs > 0) add('sleepDuration', round(asleepMs / 3_600_000, 2), 'h', at);
    if (Number.isFinite(s.score.sleep_performance_percentage)) add('sleepQuality', round(s.score.sleep_performance_percentage), '%', at);
    if (Number.isFinite(s.score.respiratory_rate)) add('respiratoryRate', round(s.score.respiratory_rate, 1), 'rpm', at);
    if (Number.isFinite(s.score.sleep_efficiency_percentage)) add('sleepEfficiency', round(s.score.sleep_efficiency_percentage), '%', at);
    if (Number.isFinite(s.score.sleep_consistency_percentage)) add('sleepConsistency', round(s.score.sleep_consistency_percentage), '%', at);
    const h = (ms) => (Number.isFinite(ms) ? round(ms / 3_600_000, 2) : null);
    if (asleepMs > 0) {
      add('deepSleep', h(st.total_slow_wave_sleep_time_milli), 'h', at);
      add('remSleep', h(st.total_rem_sleep_time_milli), 'h', at);
      add('lightSleep', h(st.total_light_sleep_time_milli), 'h', at);
      add('awakeTime', h(st.total_awake_time_milli), 'h', at);
      if (Number.isFinite(st.disturbance_count)) add('sleepDisturbances', Math.round(st.disturbance_count), 'x', at);
    }
    const need = s.score.sleep_needed;
    if (need && Number.isFinite(need.baseline_milli)) {
      const total = need.baseline_milli + (need.need_from_sleep_debt_milli || 0) + (need.need_from_recent_strain_milli || 0) - (need.need_from_recent_nap_milli || 0);
      add('sleepNeed', h(Math.max(0, total)), 'h', at);
      if (Number.isFinite(need.need_from_sleep_debt_milli)) add('sleepDebt', h(need.need_from_sleep_debt_milli), 'h', at);
    }
  }
  return { samples, errors };
}

const ZONES = ['zone_zero_milli', 'zone_one_milli', 'zone_two_milli', 'zone_three_milli', 'zone_four_milli', 'zone_five_milli'];

/** WHOOP workouts → activities (heart rate, strain, energy, HR zones). Unscored workouts are skipped. */
export function mapWhoopWorkouts(records = []) {
  const out = []; const errors = [];
  for (const w of records) {
    if (!scored(w) || !isValidDate(w.start) || !isValidDate(w.end)) continue;
    const sc = w.score; const z = sc.zone_durations || sc.zone_duration || {};
    const a = {
      id: `whoop-${w.id}`, origin: 'whoop', externalID: `whoop:workout:${w.id}`,
      sport: String(w.sport_name || (w.sport_id !== undefined ? `Sport ${w.sport_id}` : 'Workout')),
      start: iso(w.start), end: iso(w.end),
      strain: Number.isFinite(sc.strain) ? round(sc.strain, 1) : null,
      averageHeartRate: Number.isFinite(sc.average_heart_rate) ? Math.round(sc.average_heart_rate) : null,
      maxHeartRate: Number.isFinite(sc.max_heart_rate) ? Math.round(sc.max_heart_rate) : null,
      kilocalories: Number.isFinite(sc.kilojoule) ? Math.round(sc.kilojoule / 4.184) : null,
      distanceMeters: Number.isFinite(sc.distance_meter) ? Math.round(sc.distance_meter) : null,
      percentRecorded: Number.isFinite(sc.percent_recorded) ? round(sc.percent_recorded) : null,
      zoneMinutes: ZONES.map((k) => (Number.isFinite(z[k]) ? round(z[k] / 60000, 1) : 0)),
      updatedAt: w.updated_at || null
    };
    try { validateActivity(a); out.push(a); } catch (e) { errors.push(`Workout ${dayKey(w.start)}: ${e.message}`); }
  }
  return { activities: out, errors };
}

const STRENGTH_SPORT = /weight|power|lift|strength|functional|crossfit|bodybuild|kraft|gym/i;
const SWIM_SPORT = /swim|schwimm/i;
const CARDIO_SPORT = /cycl|bik|spin|^rad|rowing|ruder|run|lauf|jog|ergo|ellipt|stair|stepper|ski|hiit|triathlon|duathlon|track|assault|treadmill|cross.?trainer|kayak|kajak|paddl|canoe/i;
const SPORT_LABELS = {
  weightlifting: 'Krafttraining', 'powerlifting': 'Powerlifting', 'functional-fitness': 'Functional Fitness', crossfit: 'CrossFit',
  'strength-trainer': 'Krafttraining', swimming: 'Schwimmen', running: 'Laufen', cycling: 'Radfahren', walking: 'Gehen',
  hiit: 'HIIT', yoga: 'Yoga', rowing: 'Rudern', 'spin': 'Spinning', activity: 'Aktivität', stretching: 'Dehnen',
  hiking: 'Wandern', 'hiking/rucking': 'Wandern', boxing: 'Boxen', tennis: 'Tennis', soccer: 'Fußball', basketball: 'Basketball',
  elliptical: 'Crosstrainer', stairmaster: 'Stepper', pilates: 'Pilates', climbing: 'Klettern', 'rock-climbing': 'Klettern'
};
/** Sports offered when correcting a workout by hand: [WHOOP-style key, German label]. */
export const SPORT_CHOICES = [['swimming', 'Schwimmen'], ['weightlifting', 'Krafttraining'], ['cycling', 'Radfahren'], ['spin', 'Spinning / Rad-Ergometer'], ['rowing', 'Rudern / Ruder-Ergometer'], ['running', 'Laufen'], ['elliptical', 'Crosstrainer'], ['hiit', 'HIIT'], ['walking', 'Gehen'], ['hiking', 'Wandern'], ['yoga', 'Yoga'], ['stretching', 'Dehnen'], ['activity', 'Sonstige Aktivität']];

/** A new WHOOP version of a workout keeps the athlete's corrections (sport, note); all measured values come from WHOOP. */
export function mergeWorkoutUpdate(old, fresh) {
  if (!old?.editedByUser) return fresh;
  return { ...fresh, sport: old.sport, note: old.note || '', editedByUser: true, editedAt: old.editedAt || null, whoopSport: fresh.sport };
}

/** German display name for a WHOOP sport_name ("weightlifting" → "Krafttraining"). */
export function sportLabel(sport) {
  const key = String(sport || '').trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (SPORT_LABELS[key]) return SPORT_LABELS[key];
  const t = String(sport || 'Workout').replace(/[-_]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** swim | strength | cardio (bike, ergometer, running …) | other (walking, yoga, sport games …). */
export const sportKind = (sport) => (SWIM_SPORT.test(sport) ? 'swim' : STRENGTH_SPORT.test(sport) ? 'strength' : CARDIO_SPORT.test(sport) ? 'cardio' : 'other');

/**
 * Finds the WHOOP activity belonging to a logged workout: same kind of sport (or unknown),
 * start within 2 hours of the logged time, closest one wins.
 */
export function activityFor(record, kind, activities = []) {
  const t = new Date(record.date).getTime();
  let best = null; let bestGap = Infinity;
  for (const a of activities) {
    const k = sportKind(a.sport);
    if (k !== kind && k !== 'other') continue;
    const s = new Date(a.start).getTime(); const e = new Date(a.end).getTime();
    const gap = t >= s && t <= e ? 0 : Math.min(Math.abs(t - s), Math.abs(t - e));
    const penalty = k === kind ? 0 : 30 * 60_000;
    if (gap <= 2 * 3600_000 && gap + penalty < bestGap) { best = a; bestGap = gap + penalty; }
  }
  return best;
}
