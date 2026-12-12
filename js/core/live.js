// Live strength session: pure helpers. The running session is a plain object that the UI keeps
// in localStorage until it is finished and stored as a normal strength workout.
import { uuid, localeCompare } from './util.js';
import { iso, toDate } from './dates.js';
import { makeStrengthSet } from './model.js';

export const REST_CHOICES = [60, 90, 120, 150, 180, 240];

export function newSet(prev = {}, target = null, type = 'working') {
  return { id: uuid(), weightKg: prev.weightKg ?? null, reps: prev.reps ?? null, rir: null, done: false, target, type };
}

export function newSession({ name = 'Krafttraining', exercises = [], restSeconds = 120, routineID = null, program = '' } = {}, now = new Date()) {
  return { version: 1, startedAt: iso(now), name, restSeconds, exercises, rest: null, routineID, program };
}

export function newExercise(name, sets = [newSet()], restSeconds = null) {
  return { id: uuid(), name: name.trim(), sets, restSeconds };
}

/** Rest after a set of this exercise: exercise setting, else session default. */
export const restFor = (session, ex) => ex.restSeconds ?? session.restSeconds;

/** Position of a set among sets of the same kind (warm-up vs. working/failure) – used for numbering and "previous". */
export function typeIndex(sets, i) {
  const warm = (s) => s.type === 'warmup';
  return sets.slice(0, i).filter((s) => warm(s) === warm(sets[i])).length;
}

const norm = (s) => String(s || '').trim().toLowerCase();

/**
 * Sets of the most recent workout (before `before`) that contains the exercise.
 * kind 'working' = completed working/failure sets, 'warmup' = warm-up sets.
 */
export function previousSets(strength, exercise, before = new Date(), kind = 'working') {
  const key = norm(exercise);
  const cutoff = toDate(before).getTime();
  const pick = (s) => norm(s.exercise) === key && (kind === 'warmup' ? s.setType === 'warmup' : s.completed && s.setType !== 'warmup');
  const last = strength
    .filter((w) => toDate(w.date).getTime() < cutoff && w.sets.some(pick))
    .sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  if (!last) return [];
  return last.sets.filter(pick).map((s) => ({ weightKg: s.weightKg, reps: s.reps, rir: s.rir }));
}

/** Exercises ordered by how often they were trained (for the picker), then alphabetically. */
export function knownExercises(strength) {
  const count = new Map();
  for (const w of strength) for (const s of w.sets) {
    const name = s.exercise.trim();
    if (name) count.set(name, (count.get(name) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || localeCompare(a[0], b[0])).map(([name]) => name);
}

/** Recent distinct training days to repeat, newest first. */
export function recentTemplates(strength, limit = 6) {
  const seen = new Set(); const out = [];
  for (const w of strength.slice().sort((a, b) => toDate(b.date) - toDate(a.date))) {
    const key = norm(w.trainingDay);
    if (!key || seen.has(key) || !w.sets.length) continue;
    seen.add(key); out.push(w);
    if (out.length >= limit) break;
  }
  return out;
}

/** Turns a past workout into a new session plan: same exercises and set count, values as targets. */
export function sessionFromWorkout(w, now = new Date()) {
  const groups = new Map();
  for (const s of w.sets) {
    const k = norm(s.exercise);
    if (!groups.has(k)) groups.set(k, newExercise(s.exercise, []));
    // Values stay empty: the previous workout shows as grey suggestion and is taken over on ✓.
    groups.get(k).sets.push(newSet({}, null, s.setType === 'warmup' ? 'warmup' : s.setType === 'failure' ? 'failure' : 'working'));
  }
  return newSession({ name: w.trainingDay, exercises: [...groups.values()] }, now);
}

export function sessionStats(session) {
  let done = 0; let volume = 0; let open = 0;
  for (const ex of session.exercises) for (const s of ex.sets) {
    if (s.done && s.type !== 'warmup') { done++; volume += (s.weightKg || 0) * (s.reps || 0); } else if (!s.done) open++;
  }
  return { done, open, volume };
}

/** Builds the strength workout to store. Only ticked sets with reps are kept. */
export function sessionToWorkout(session, end = new Date()) {
  const sets = [];
  for (const ex of session.exercises) {
    let n = 0;
    for (const s of ex.sets) {
      if (!s.done || !(s.reps > 0)) continue;
      n++;
      const type = s.type || 'working';
      // Warm-up sets are kept (marked) but never count as completed working sets.
      sets.push(makeStrengthSet({ exercise: ex.name, setNumber: n, reps: Math.round(s.reps), weightKg: s.weightKg ?? 0, rir: type === 'failure' ? 0 : s.rir ?? null, completed: type !== 'warmup', setType: type }));
    }
  }
  const minutes = Math.max(1, Math.round((toDate(end) - toDate(session.startedAt)) / 60000));
  return { date: session.startedAt, programName: session.program || '', routineID: session.routineID || null, trainingDay: session.name.trim() || 'Krafttraining', sets, notes: `Live-Training · ${minutes} min`, durationMinutes: minutes };
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

// ---------- Routines ----------
/** Starts a session from a routine: its sets become targets (shown as suggestion, taken over on ✓). */
export function sessionFromRoutine(r, now = new Date()) {
  return newSession({
    name: r.name, routineID: r.id, program: r.program || '', restSeconds: r.restSeconds || 120,
    exercises: r.exercises.map((ex) => newExercise(ex.name, ex.sets.map((s) => newSet({}, { reps: s.reps ?? null, weightKg: s.weightKg ?? null }, s.type || 'working')), ex.restSeconds ?? null))
  }, now);
}

/** Converts a logged workout into routine exercises (completed sets, grouped by exercise in order). */
export function routineExercisesFromWorkout(w) {
  const groups = new Map();
  for (const s of w.sets.filter((x) => x.completed || x.setType === 'warmup')) {
    const k = norm(s.exercise);
    if (!groups.has(k)) groups.set(k, { name: s.exercise.trim(), sets: [] });
    groups.get(k).sets.push({ reps: s.reps, weightKg: s.weightKg, type: s.setType || 'working' });
  }
  return [...groups.values()];
}

/** Routines grouped by program in stored order; each program marks the routine that is due next. */
export function routinePrograms(routines, strength) {
  const lastDone = new Map();
  for (const w of strength) if (w.routineID) {
    const t = toDate(w.date).getTime();
    if (!lastDone.has(w.routineID) || lastDone.get(w.routineID) < t) lastDone.set(w.routineID, t);
  }
  const programs = new Map();
  for (const r of routines.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || localeCompare(a.name, b.name))) {
    const p = (r.program || '').trim() || 'Ohne Programm';
    if (!programs.has(p)) programs.set(p, []);
    programs.get(p).push({ ...r, lastDoneAt: lastDone.has(r.id) ? new Date(lastDone.get(r.id)).toISOString() : null });
  }
  return [...programs.entries()].map(([name, list]) => {
    let next = list[0]?.id;
    const done = list.filter((r) => r.lastDoneAt);
    if (done.length) {
      const latest = done.reduce((a, b) => (a.lastDoneAt > b.lastDoneAt ? a : b));
      next = list[(list.indexOf(latest) + 1) % list.length].id;
    }
    return { name, routines: list, nextID: list.length > 1 ? next : null };
  });
}

