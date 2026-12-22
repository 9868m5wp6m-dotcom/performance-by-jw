// Thin promise wrapper around IndexedDB with versioned store migrations.
// Falls back to an in-memory store if IndexedDB is unavailable (data is then not persistent).
import { COLLECTIONS } from '../core/backup.js';

export const IDB_VERSION = 4;
const STORES = [...COLLECTIONS, 'settings'];
const ALL_STORES = [...STORES, 'snapshots'];
const MEMORY = new Map();

// Structural migrations per IndexedDB version. Each entry upgrades from (version - 1).
const UPGRADES = {
  1: (db) => {
    // v1 collections only; later ones are created by their own upgrade step.
    for (const name of ['measurements', 'swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'vbt', 'importQueue', 'externalRecords']) {
      const store = db.createObjectStore(name, { keyPath: name === 'externalRecords' ? 'key' : 'id' });
      if (['swims', 'strength', 'meals', 'wellness', 'races'].includes(name)) store.createIndex('date', 'date');
      if (name === 'measurements') { store.createIndex('measuredAt', 'measuredAt'); store.createIndex('kind', 'kind'); }
      if (name === 'vbt') store.createIndex('workoutID', 'workoutID');
      if (name === 'importQueue') store.createIndex('status', 'status');
    }
    db.createObjectStore('settings', { keyPath: 'key' });
  },
  // v2: local backup snapshots (kept separately from the data stores, never part of replaceAll).
  2: (db) => {
    db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
  },
  // v3: gym routines and wearable activities (WHOOP workouts with heart rate).
  3: (db) => {
    db.createObjectStore('routines', { keyPath: 'id' });
    db.createObjectStore('activities', { keyPath: 'id' }).createIndex('start', 'start');
  },
  // v4: Einnahmen aus dem Supplemente-Tagebuch. Nur ein neuer Speicher – bestehende bleiben unberührt.
  4: (db) => {
    db.createObjectStore('supplementIntakes', { keyPath: 'id' }).createIndex('takenAt', 'takenAt');
  }
};

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen')); });

export class IDBStore {
  constructor(name) { this.name = name; this.db = null; this.persistent = true; }

  async open() {
    if (!globalThis.indexedDB) return this.#memory();
    try {
      this.db = await new Promise((resolve, reject) => {
        const r = indexedDB.open(this.name, IDB_VERSION);
        r.onupgradeneeded = (e) => {
          const db = r.result;
          for (let v = e.oldVersion + 1; v <= IDB_VERSION; v++) UPGRADES[v](db, r.transaction);
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.onblocked = () => reject(new Error('Die Datenbank ist in einem anderen Tab geöffnet. Bitte andere Tabs schließen.'));
      });
      this.db.onversionchange = () => { this.db.close(); location.reload(); };
      return this;
    } catch (e) {
      // Nur wenn der Browser gar keinen Speicher erlaubt (privater Modus, Speicher aus), darf die App
      // in den flüchtigen Speicher ausweichen. Ein blockiertes Upgrade (anderer Tab offen) oder eine
      // Datenbank aus einer neueren App-Version sind behebbare Fehler mit echter Ursache: die muss die
      // App zeigen, statt dem Nutzer eine leere App hinzustellen – sonst hält er seine Daten für weg
      // und die leere Datenlage würde sogar die GitHub-Sicherung überschreiben.
      if (e && /anderen Tab|neueren App-Version/.test(e.message || '')) throw e;
      if (e && e.name === 'VersionError') throw new Error('Die lokale Datenbank stammt aus einer neueren App-Version. Bitte die App aktualisieren (Seite neu laden) und erneut öffnen.');
      console.warn('IndexedDB nicht verfügbar, nutze flüchtigen Speicher', e);
      return this.#memory();
    }
  }

  #memory() {
    this.persistent = false;
    // Keyed by database name so switching between demo and real data keeps both for the session.
    if (!MEMORY.has(this.name)) MEMORY.set(this.name, Object.fromEntries(ALL_STORES.map((s) => [s, new Map()])));
    this.mem = MEMORY.get(this.name);
    return this;
  }

  #key(store, value) { return store === 'externalRecords' || store === 'settings' ? value.key : value.id; }

  async getAll(store) {
    if (this.mem) return [...this.mem[store].values()].map((v) => structuredClone(v));
    return req(this.db.transaction(store).objectStore(store).getAll());
  }

  async put(store, value) {
    if (this.mem) { this.mem[store].set(this.#key(store, value), structuredClone(value)); return; }
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await done(tx);
  }

  async putMany(store, values) {
    if (this.mem) { for (const v of values) this.mem[store].set(this.#key(store, v), structuredClone(v)); return; }
    const tx = this.db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    await done(tx);
  }

  async delete(store, key) {
    if (this.mem) { this.mem[store].delete(key); return; }
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await done(tx);
  }

  /** Atomic multi-store write: ops = [{ store, put?: value, delete?: key }]. */
  async batch(ops) {
    if (this.mem) {
      for (const op of ops) { if (op.put) this.mem[op.store].set(this.#key(op.store, op.put), structuredClone(op.put)); else this.mem[op.store].delete(op.delete); }
      return;
    }
    const stores = [...new Set(ops.map((o) => o.store))];
    const tx = this.db.transaction(stores, 'readwrite');
    for (const op of ops) {
      const os = tx.objectStore(op.store);
      if (op.put) os.put(op.put); else os.delete(op.delete);
    }
    await done(tx);
  }

  /** Replaces all data in one transaction (used by restore). Rolls back completely on failure. */
  async replaceAll(data, settings) {
    if (this.mem) {
      for (const s of STORES) this.mem[s].clear();
      for (const c of COLLECTIONS) for (const v of data[c] || []) this.mem[c].set(this.#key(c, v), structuredClone(v));
      for (const [key, value] of Object.entries(settings || {})) this.mem.settings.set(key, { key, value });
      return;
    }
    const tx = this.db.transaction(STORES, 'readwrite');
    for (const s of STORES) tx.objectStore(s).clear();
    for (const c of COLLECTIONS) { const os = tx.objectStore(c); for (const v of data[c] || []) os.put(v); }
    const st = tx.objectStore('settings');
    for (const [key, value] of Object.entries(settings || {})) st.put({ key, value });
    await done(tx);
  }

  async clearAll() { await this.replaceAll({}, {}); }

  async counts() {
    const out = {};
    for (const s of STORES) {
      out[s] = this.mem ? this.mem[s].size : await req(this.db.transaction(s).objectStore(s).count());
    }
    return out;
  }

  // ---------- Local snapshots ----------
  async listSnapshots() {
    const all = this.mem ? [...this.mem.snapshots.values()] : await req(this.db.transaction('snapshots').objectStore('snapshots').getAll());
    return all.map(({ backup, ...meta }) => meta).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSnapshot(id) {
    if (this.mem) return structuredClone(this.mem.snapshots.get(id) || null);
    return (await req(this.db.transaction('snapshots').objectStore('snapshots').get(id))) || null;
  }

  /** Stores a snapshot and keeps only the newest `keep` entries. */
  async addSnapshot(snapshot, keep = 5) {
    await this.put('snapshots', snapshot);
    const list = await this.listSnapshots();
    for (const old of list.slice(keep)) await this.delete('snapshots', old.id);
  }

  close() { this.db?.close(); }

  static async deleteDatabase(name) {
    if (!globalThis.indexedDB) return;
    await new Promise((resolve, reject) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = resolve; r.onerror = () => reject(r.error); r.onblocked = resolve; });
  }
}
