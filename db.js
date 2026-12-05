// IndexedDB v3: exercises, workouts, rounds, profile, meta e sets (histórico de séries por exercício).
// Nunca guarda senha nem token.
const BunkerDB = (() => {
  'use strict';
  const NAME = 'bunker', VERSION = 3;
  const STORES = ['exercises', 'workouts', 'rounds', 'profile', 'meta', 'sets'];
  const CARDIO_ID = 'cardio-rounds';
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
        const d = r.result, tx = r.transaction;
        STORES.forEach((s) => {
          const st = d.objectStoreNames.contains(s) ? tx.objectStore(s) : d.createObjectStore(s, { keyPath: 'id' });
          const has = (n) => st.indexNames.contains(n);
          if (s === 'exercises' && !has('name')) st.createIndex('name', 'name');
          if ((s === 'workouts' || s === 'rounds') && !has('date')) { st.createIndex('date', 'date'); st.createIndex('sync_status', 'sync_status'); }
          if (s === 'sets' && !has('exercise_id')) { st.createIndex('exercise_id', 'exercise_id'); st.createIndex('workout_id', 'workout_id'); st.createIndex('date', 'date'); }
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
  // Várias operações na mesma transação (escrita em lote).
  function batch(store, fn) {
    return open().then((d) => new Promise((res, rej) => {
      const t = d.transaction(store, 'readwrite');
      fn(t.objectStore(store));
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    }));
  }

  const api = {
    uid,
    CARDIO_ID,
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

    // ---- Histórico por exercício: cada série concluída, ligada a exercise_id e data ----
    addSets: (list) => batch('sets', (s) => list.forEach((r) => s.put(r))),
    setsFor: (exerciseId) => run('sets', 'readonly', (s) => s.index('exercise_id').getAll(IDBKeyRange.only(exerciseId))),
    async removeSetsOfWorkout(workoutId) {
      const keys = await run('sets', 'readonly', (s) => s.index('workout_id').getAllKeys(IDBKeyRange.only(workoutId)));
      if (keys && keys.length) await batch('sets', (s) => keys.forEach((k) => s.delete(k)));
    },
    // Converte treinos salvos antes da versão 3 em registros de série (executa uma única vez).
    async backfillSets() {
      if (await api.getMeta('sets_backfill_v1')) return;
      const [workouts, exercises] = await Promise.all([api.getAll('workouts'), api.getAll('exercises')]);
      const byName = new Map(exercises.map((e) => [e.name.toLowerCase(), e.id]));
      const list = [];
      workouts.forEach((w) => (w.exercises || []).forEach((e) => {
        const exId = byName.get(String(e.name).toLowerCase()) || 'x-' + String(e.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
        e.sets.forEach((s, i) => list.push({ id: w.id + ':' + exId + ':' + i, exercise_id: exId, exercise_name: e.name, workout_id: w.id, date: w.date, set_index: i, kg: s.kg, reps: s.reps }));
      }));
      if (list.length) await api.addSets(list);
      await api.setMeta('sets_backfill_v1', true);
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
