// Shared page fragments.
import { html, icon, confirmDialog, toast } from '../dom.js';
import { daysBetween } from '../../core/dates.js';

/** Back/after-save target: pages opened from the home screen's quick actions return home. */
export const backTo = (params, fallback) => (params?.query?.from === 'home' ? '#/home' : fallback);

export function demoBanner(repo) {
  if (repo.mode !== 'demo') return '';
  return html`<div class="banner-strip demo" role="note">${icon('flask')}<div class="grow"><strong>Demo-Modus mit Beispieldaten</strong>
    <p class="small muted">Du siehst erfundene Beispieldaten in einer getrennten Datenbank. Deine echten Daten bleiben unberührt.</p>
    <a class="btn small" href="#/profile/demo">Demo-Modus verwalten</a></div></div>`;
}

export function storageBanner(repo) {
  if (!repo.isPersistent) {
    return html`<div class="banner-strip warn" role="alert">${icon('alert')}<div class="grow"><strong>Daten werden nicht gespeichert</strong>
      <p class="small">Dieser Browser erlaubt keinen lokalen Speicher (z. B. privater Modus). Eingaben gehen beim Schließen verloren.</p></div></div>`;
  }
  if (repo.mode === 'demo') return '';
  const total = repo.data.swims.length + repo.data.strength.length + repo.data.measurements.length + repo.data.meals.length + repo.data.wellness.length;
  if (total < 10) return '';
  const last = repo.setting('lastExportAt');
  const days = last ? daysBetween(last, new Date()) : null;
  if (days !== null && days < 14) return '';
  return html`<div class="banner-strip warn">${icon('download')}<div class="grow"><strong>${last ? `Letzte Sicherungsdatei vor ${days} Tagen` : 'Noch keine Sicherungsdatei erstellt'}</strong>
    <p class="small">Browserdaten können durch Löschen des Verlaufs oder Speicherbereinigung verloren gehen. Exportiere regelmäßig eine Sicherung.</p>
    <a class="btn small" href="#/profile/data">Jetzt sichern</a></div></div>`;
}

/** Binds a delete button; asks for confirmation and navigates afterwards. */
export function bindDelete(root, selector, { repo, collection, id, what, back, extra = '' }) {
  const btn = root.querySelector(selector);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `${what} löschen?`, body: `Dieser Eintrag wird dauerhaft aus dem lokalen Speicher entfernt. ${extra}`, confirmLabel: 'Löschen', danger: true });
    if (!ok) return;
    const r = await repo.remove(collection, id);
    toast(r.cascaded ? `${what} gelöscht (inkl. ${r.cascaded} VBT-Messungen).` : `${what} gelöscht.`);
    location.hash = back;
  });
}

export const courseLabel = (c) => (String(c) === '50m' || Number(c) === 50 ? '50-m-Becken' : '25-m-Becken');
