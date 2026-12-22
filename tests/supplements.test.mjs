// Supplemente: Katalogregeln, Datenmodell und Sicherung.
// Die Katalogtests sind die Bremse gegen erfundene Zahlen: Jede Zahl braucht eine Quelle,
// und verbotene Substanzen dürfen weder Dosierung noch Kinetik oder Einträge haben.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SUBSTANCES, substanceById, isBanned, canLog, UNITS, unitOf, bestEvidence, pkText, CATEGORIES, SOURCES, sourceList } from '../js/core/supplements/catalog.js';

const EVIDENCE = ['A', 'B', 'C', 'D'];
const DOPING = ['erlaubt', 'grenzwert', 'im-wettkampf-verboten', 'verboten'];
const CONTAMINATION = ['gering', 'mittel', 'hoch'];

test('catalog: ids, names and aliases are unique', () => {
  const ids = SUBSTANCES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'IDs doppelt');
  const norm = (x) => x.toLowerCase().replace(/[\s-]/g, '');
  const seen = new Map();
  for (const s of SUBSTANCES) {
    for (const a of [s.name, ...(s.aliases || [])]) {
      const k = norm(a);
      assert.ok(!seen.has(k) || seen.get(k) === s.id, `„${a}“ gehört zu ${seen.get(k)} und ${s.id}`);
      seen.set(k, s.id);
    }
  }
});

test('catalog: every entry carries the required fields', () => {
  assert.ok(SUBSTANCES.length >= 100, `nur ${SUBSTANCES.length} Einträge`);
  for (const s of SUBSTANCES) {
    assert.ok(s.name && s.mechanism && s.explain, `${s.id}: Text fehlt`);
    assert.ok(CATEGORIES[s.category], `${s.id}: unbekannte Kategorie ${s.category}`);
    assert.ok(DOPING.includes(s.doping?.status), `${s.id}: unbekannter Doping-Status`);
    assert.ok(CONTAMINATION.includes(s.contamination), `${s.id}: unbekanntes Verunreinigungsrisiko`);
    assert.ok(s.effects?.length, `${s.id}: keine Wirkung beschrieben`);
    for (const e of s.effects) assert.ok(EVIDENCE.includes(e.evidence), `${s.id}: Stufe ${e.evidence}`);
    assert.ok(s.sources?.length, `${s.id}: keine Quelle`);
    for (const k of s.sources) assert.ok(SOURCES[k], `${s.id}: Quelle ${k} unbekannt`);
    if (!isBanned(s)) assert.ok(UNITS.includes(s.unit) || s.unit === null, `${s.id}: Einheit ${s.unit}`);
  }
});

test('catalog: every number names a source', () => {
  for (const s of SUBSTANCES) {
    for (const key of ['halfLife', 'tmax', 'duration']) {
      const v = s.pk?.[key];
      if (!v) continue;
      assert.ok(Number.isFinite(v.value), `${s.id}.${key}: kein Wert`);
      assert.ok(v.unit, `${s.id}.${key}: keine Einheit`);
      assert.ok(SOURCES[v.src], `${s.id}.${key}: Quelle fehlt`);
    }
    if (s.dosing) assert.ok(SOURCES[s.dosing.src], `${s.id}: Dosierung ohne Quelle`);
  }
});

test('catalog: banned substances show no dosing, no kinetics and cannot be logged', () => {
  const banned = SUBSTANCES.filter(isBanned);
  assert.ok(banned.length >= 5, 'zu wenige verbotene Beispiele');
  for (const s of banned) {
    assert.equal(s.pk, null, `${s.id}: hat Kinetik`);
    assert.equal(s.dosing, null, `${s.id}: hat Dosierung`);
    assert.equal(canLog(s), false, `${s.id}: ließe sich eintragen`);
    assert.ok(s.doping.wadaClass, `${s.id}: WADA-Klasse fehlt`);
    assert.ok(s.sideEffects, `${s.id}: Risiken fehlen`);
  }
  assert.equal(canLog(substanceById('caffeine')), true);
  assert.equal(canLog(substanceById('pseudoephedrine')), true, 'Grenzwert-Substanzen bleiben eintragbar');
});

test('catalog: the five check-in supplements all exist', () => {
  for (const id of ['creatine', 'magnesium', 'vitaminD', 'ashwagandha', 'melatonin']) {
    assert.ok(substanceById(id), `${id} fehlt im Katalog`);
  }
});

test('pkText: a measured value shows with source, a missing one says so', () => {
  const caff = substanceById('caffeine');
  const hl = pkText(caff.pk.halfLife);
  assert.match(hl.text, /^5 h \(Spanne 2,5–10 h\)$/);
  assert.equal(hl.src, 'pkCaffeine');
  assert.equal(pkText(null).text, 'nicht untersucht');
  assert.equal(pkText(substanceById('creatine').pk.halfLife).text, 'nicht untersucht');
});

test('helpers: unit, evidence and source links', () => {
  assert.equal(unitOf('caffeine'), 'mg');
  assert.equal(unitOf('creatine'), 'g');
  assert.equal(unitOf('unbekannt'), 'mg');
  assert.equal(bestEvidence(substanceById('caffeine')), 'A');
  assert.equal(bestEvidence(substanceById('hmb')), 'C');
  const list = sourceList(['pkMelatonin', 'nada', 'gibtsnicht']);
  assert.equal(list.length, 2);
  assert.equal(list[0].url, 'https://doi.org/10.1007/s00228-015-1873-4');
  assert.equal(list[0].pmid, '26008214');
  assert.match(list[1].url, /nada\.de/);
});

// ---------- Datenmodell und Sicherung ----------
import { validateSupplementIntake, ValidationError } from '../js/core/model.js';
import { COLLECTIONS, buildBackup, inspectBackup, emptyData } from '../js/core/backup.js';
import { IDB_VERSION } from '../js/data/db.js';

const intake = (over = {}) => ({ id: 'i1', substanceId: 'caffeine', takenAt: '2026-12-20T07:30:00.000Z', amount: 200, unit: 'mg', form: 'Tablette', note: '', origin: 'manual', createdAt: '2026-12-20T07:31:00.000Z', updatedAt: '2026-12-20T07:31:00.000Z', ...over });
const bad = (over, field) => {
  assert.throws(() => validateSupplementIntake(intake(over)), (e) => e instanceof ValidationError && (!field || e.field === field), JSON.stringify(over));
};

test('intake: a valid entry passes', () => {
  validateSupplementIntake(intake());
  validateSupplementIntake(intake({ substanceId: 'creatine', unit: 'g', amount: 5 }));
  validateSupplementIntake(intake({ substanceId: 'wheyProtein', unit: 'g', amount: 30, kcal: 120, proteinGrams: 24 }));
});

test('intake: bad entries are rejected with a field', () => {
  bad({ substanceId: 'gibtsnicht' }, 'substanceId');
  bad({ substanceId: 'anabolicSteroids', unit: 'mg' }, 'substanceId');
  bad({ substanceId: 'epo', unit: 'mg' }, 'substanceId');
  bad({ takenAt: 'morgen' }, 'takenAt');
  bad({ amount: 0 }, 'amount');
  bad({ amount: -5 }, 'amount');
  bad({ amount: null }, 'amount');
  bad({ unit: 'Löffel' }, 'unit');
  bad({ kcal: -1 }, 'kcal');
});

test('storage: the new collection exists and the database version was raised', () => {
  assert.ok(COLLECTIONS.includes('supplementIntakes'));
  assert.deepEqual(emptyData().supplementIntakes, []);
  assert.equal(IDB_VERSION, 4);
});

test('backup: intakes survive export and import, old backups still load', () => {
  const data = emptyData();
  data.supplementIntakes = [intake(), intake({ id: 'i2', substanceId: 'creatine', unit: 'g', amount: 5 })];
  const round = inspectBackup(JSON.stringify(buildBackup(data)));
  assert.equal(round.ok, true, round.errors.join(' '));
  assert.equal(round.backup.data.supplementIntakes.length, 2);

  const old = buildBackup(emptyData());
  delete old.data.supplementIntakes;
  const rep = inspectBackup(JSON.stringify(old));
  assert.equal(rep.ok, true, rep.errors.join(' '));
  assert.deepEqual(rep.backup.data.supplementIntakes, []);
});

test('backup: an intake of a banned substance is dropped, not imported', () => {
  const data = emptyData();
  data.supplementIntakes = [intake(), { ...intake({ id: 'x' }), substanceId: 'sarms' }];
  const rep = inspectBackup(JSON.stringify(buildBackup(data)));
  assert.equal(rep.ok, true);
  assert.equal(rep.backup.data.supplementIntakes.length, 1);
  assert.equal(rep.invalid.supplementIntakes, 1);
});
