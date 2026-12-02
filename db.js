// IndexedDB v2: exercises, workouts, rounds, profile, meta (kv). Nunca guarda senha nem token.
const BunkerDB = (() => {
  'use strict';
  const NAME = 'bunker', VERSION = 2;
  const STORES = ['exercises', 'workouts', 'rounds', 'profile', 'meta'];
  const BASE = ['Supino reto', 'Agachamento livre', 'Levantamento terra', 'Desenvolvimento militar',
    'Remada curvada', 'Barra fixa', 'Rosca direta', 'Tríceps testa', 'Leg press', 'Stiff'];
  let dbp = null;

  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        STORES.forEach((s) => {
          if (d.objectStoreNames.contains(s)) return;
          const st = d.createObjectStore(s, { keyPath: 'id' });
          if (s === 'exercises') st.createIndex('name', 'name');
          if (s === 'workouts' || s === 'rounds') { st.createIndex('date', 'date'); st.createIndex('sync_status', 'sync_status'); }
        });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function run(store, mode, fn) {
    return open().then((d) => new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      let out;
      const rq = fn(t.objectStore(store));
      if (rq) rq.onsuccess = () => { out = rq.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = () => rej(t.error);
    }));
  }

  const api = {
    uid,
    getAll: (store) => run(store, 'readonly', (s) => s.getAll()),
    get: (store, id) => run(store, 'readonly', (s) => s.get(id)),
    put(store, obj) {
      if (!obj.id) obj.id = uid();
      if ((store === 'workouts' || store === 'rounds') && !obj.sync_status) obj.sync_status = 'pending';
      return run(store, 'readwrite', (s) => s.put(obj)).then(() => obj);
    },
    remove: (store, id) => run(store, 'readwrite', (s) => s.delete(id)),
    async getMeta(key) { const r = await api.get('meta', key); return r ? r.value : null; },
    setMeta: (key, value) => run('meta', 'readwrite', (s) => s.put({ id: key, value })),

    async seed() {
      const n = await run('exercises', 'readonly', (s) => s.count());
      if (n > 0) return;
      for (const name of BASE) await api.put('exercises', { name, base: true });
    },
    // Melhor série (maior carga, depois reps) do treino salvo mais recente com esse exercício.
    async lastFor(name) {
      const all = (await api.getAll('workouts')).sort((a, b) => (a.date < b.date ? 1 : -1));
      for (const w of all) {
        const ex = (w.exercises || []).find((e) => e.name.toLowerCase() === name.toLowerCase());
        if (ex && ex.sets.length) {
          const best = ex.sets.reduce((a, s) => (s.kg > a.kg || (s.kg === a.kg && s.reps > a.reps) ? s : a));
          return { kg: best.kg, reps: best.reps, date: w.date };
        }
      }
      return null;
    }
  };
  return Object.freeze(api);
})();
