// Katalog Etappe 2: Die 30 neuen Einträge halten dieselben Regeln wie die ersten 72.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SUBSTANCES, substanceById, canLog } from '../js/core/supplements/catalog.js';
import { searchSubstances } from '../js/core/supplements/search.js';

test('catalog: Etappe 2 brings the catalogue past 100 entries', () => {
  assert.ok(SUBSTANCES.length >= 100, `nur ${SUBSTANCES.length}`);
});

test('catalog: new entries are found by their second name', () => {
  // Der Nutzer sucht selten den Katalognamen: „MK-677“ statt „Ibutamoren“, „Q10“ statt „Coenzym Q10“.
  for (const [query, id] of [['MK-677', 'ibutamoren'], ['Q10', 'coq10'], ['Brahmi', 'bacopa'], ['Lions Mane', 'lionsMane'], ['GW501516', 'cardarine'], ['Kortison', 'glucocorticoids'], ['Retinol', 'vitaminA']]) {
    const hit = searchSubstances(query).map((r) => r.s.id);
    assert.ok(hit.includes(id), `„${query}“ findet ${id} nicht`);
  }
});

test('catalog: the new banned entries cannot be logged', () => {
  for (const id of ['modafinil', 'cardarine', 'ibutamoren', 'trimetazidine', 'cannabis', 'glucocorticoids', 'aicar', 'hcg', 'bloodDoping', 'geneDoping']) {
    const s = substanceById(id);
    assert.ok(s, `${id} fehlt`);
    assert.equal(canLog(s), false, `${id} ließe sich eintragen`);
  }
});

test('catalog: entries without human data carry no dosing', () => {
  // Alpha-GPC steht bewusst ohne Dosierung drin: Für den Menschen ist keine belastbar veröffentlicht.
  assert.equal(substanceById('alphaGpc').dosing, null);
  assert.equal(substanceById('phosphorus').dosing, null);
});
