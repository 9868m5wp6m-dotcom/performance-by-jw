// Hevy public API (Pro) → strength workouts of this app. Pure mapping, no network.
// Set types: warmup → W, failure → F, normal/dropset → working set. RPE → RIR (10 − RPE).
// Sets without reps (cardio: distance/duration) are kept as a note instead of a set.
import { makeStrengthSet, validateStrengthWorkout } from '../model.js';
import { iso, toDate } from '../dates.js';
import { isNum } from '../util.js';

const TYPE = { warmup: 'warmup', failure: 'failure', normal: 'working', dropset: 'working' };
export const hevyId = (id) => `hevy-${String(id).replace(/[^A-Za-z0-9-]/g, '')}`;

function cardioText(set) {
  const parts = [];
  if (isNum(set.distance_meters) && set.distance_meters > 0) parts.push(set.distance_meters >= 1000 ? `${(set.distance_meters / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(set.distance_meters)} m`);
  if (isNum(set.duration_seconds) && set.duration_seconds > 0) { const s = Math.round(set.duration_seconds); parts.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`); }
  if (isNum(set.weight_kg) && set.weight_kg > 0) parts.push(`${set.weight_kg} kg`);
  return parts.join(' · ');
}

/** Maps one Hevy workout; returns null if it holds no usable data. */
export function mapHevyWorkout(w) {
  if (!w || !w.id || !w.start_time || Number.isNaN(new Date(w.start_time).getTime())) return null;
  const sets = []; const extras = [];
  for (const ex of (w.exercises || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
    const name = String(ex.title || 'Übung').trim().slice(0, 120);
    let n = 0; const cardio = [];
    for (const s of (ex.sets || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
      const reps = Math.round(Number(s.reps));
      if (!(reps > 0)) { const t = cardioText(s); if (t) cardio.push(t); continue; }
      const type = TYPE[s.type] || 'working';
      const rir = type === 'failure' ? 0 : isNum(s.rpe) && s.rpe >= 5 && s.rpe <= 10 ? Math.round(10 - s.rpe) : null;
      sets.push(makeStrengthSet({ exercise: name, setNumber: ++n, reps: Math.min(200, reps), weightKg: Math.max(0, Math.min(1000, Number(s.weight_kg) || 0)), rir, completed: type !== 'warmup', setType: type }));
    }
    if (cardio.length) extras.push(`${name}: ${cardio.join(', ')}`);
    if (ex.notes) extras.push(`${name} – Notiz: ${String(ex.notes).slice(0, 300)}`);
  }
  if (!sets.length && !extras.length) return null;
  const durationMin = w.end_time ? Math.round((toDate(w.end_time) - toDate(w.start_time)) / 60000) : null;
  const workout = {
    id: hevyId(w.id), date: iso(new Date(w.start_time)), trainingDay: String(w.title || 'Hevy-Training').trim().slice(0, 120) || 'Hevy-Training',
    sets, notes: ['Aus Hevy übernommen', w.description ? String(w.description).slice(0, 500) : '', ...extras].filter(Boolean).join('\n'),
    origin: 'hevy', externalID: `hevy:${w.id}`, durationMinutes: isNum(durationMin) && durationMin > 0 ? durationMin : null, updatedAt: w.updated_at || null
  };
  validateStrengthWorkout(workout);
  return workout;
}

/** A manually logged / text-imported workout that is the same session (start within 10 min). */
export function sameSession(existing, mapped) {
  return (existing || []).find((x) => x.origin !== 'hevy' && Math.abs(toDate(x.date) - toDate(mapped.date)) <= 10 * 60_000) || null;
}
