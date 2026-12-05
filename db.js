(() => {
  'use strict';

  const DB_NAME = 'bunker-db';
  const DB_VERSION = 3;
  let dbPromise = null;

  const DEFAULT_EXERCISES = [
    { id: 'ex-supino', name: 'Supino reto', group: 'Peito', equipment: 'barra', minReps: 6, maxReps: 10, increment: 2.5 },
    { id: 'ex-inclinado', name: 'Supino inclinado halter', group: 'Peito', equipment: 'halter', minReps: 8, maxReps: 12, increment: 2 },
    { id: 'ex-agacho', name: 'Agachamento livre', group: 'Pernas', equipment: 'barra', minReps: 5, maxReps: 8, increment: 5 },
    { id: 'ex-terra', name: 'Levantamento terra', group: 'Costas', equipment: 'barra', minReps: 5, maxReps: 8, increment: 5 },
    { id: 'ex-remada', name: 'Remada curvada', group: 'Costas', equipment: 'barra', minReps: 8, maxReps: 12, increment: 2.5 },
    { id: 'ex-puxada', name: 'Puxada frontal', group: 'Costas', equipment: 'cabo', minReps: 8, maxReps: 12, increment: 2.5 },
    { id: 'ex-desenv', name: 'Desenvolvimento militar', group: 'Ombros', equipment: 'barra', minReps: 6, maxReps: 10, increment: 2.5 },
    { id: 'ex-rosca', name: 'Rosca direta', group: 'Braços', equipment: 'barra', minReps: 8, maxReps: 12, increment: 1 },
    { id: 'ex-triceps', name: 'Tríceps testa', group: 'Braços', equipment: 'barra', minReps: 8, maxReps: 12, increment: 1 },
    { id: 'ex-flexao', name: 'Flexão de braço', group: 'Peito', equipment: 'peso corporal', minReps: 10, maxReps: 20, increment: 0 }
  ];

  const DEFAULT_PROFILE = {
    id: 'me',
    name: 'Atleta',
    tag: 'atleta#5349',
    bio: 'Foco em força bruta, combinações rápidas no saco e rounds de condicionamento.',
    goal: 'Hipertrofia',
    color: '#8B5CF6',
    avatar: '',
    spotify: {
      url: '',
      title: 'Bunker Heavy Bag Mix',
      subtitle: '142 BPM · Treino & Boxe',
      cover: '',
      tracks: [
        { name: 'Combustão Lenta', artist: 'Fundição', duration: '3:42' },
        { name: 'Ritmo Cardíaco', artist: 'Pulso Seco', duration: '2:58' },
        { name: 'Quarto Round', artist: 'Canto Neutro', duration: '4:11' }
      ]
    },
    updatedAt: null,
    sync_status: 'synced'
  };

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('exercises')) db.createObjectStore('exercises', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('workouts')) db.createObjectStore('workouts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('rounds')) db.createObjectStore('rounds', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('profile')) db.createObjectStore('profile', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('sets')) {
          const s = db.createObjectStore('sets', { keyPath: 'id' });
          s.createIndex('byWorkout', 'workoutId');
          s.createIndex('byExercise', 'exerciseId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(stores, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let result;
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      result = fn(t);
    });
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  const getAll = (store) => tx([store], 'readonly', (t) => reqToPromise(t.objectStore(store).getAll()));
  const get = (store, key) => tx([store], 'readonly', (t) => reqToPromise(t.objectStore(store).get(key)));
  const put = (store, val) => tx([store], 'readwrite', (t) => reqToPromise(t.objectStore(store).put(val)));
  const del = (store, key) => tx([store], 'readwrite', (t) => reqToPromise(t.objectStore(store).delete(key)));

  async function getMeta(key) {
    const row = await get('meta', key);
    return row ? row.value : undefined;
  }

  const setMeta = (key, value) => put('meta', { key, value });

  async function getProfile() {
    const row = await get('profile', 'me');
    if (row) return row;
    const tag = 'atleta#' + String(Math.floor(1000 + Math.random() * 9000));
    const fresh = { ...DEFAULT_PROFILE, tag, spotify: { ...DEFAULT_PROFILE.spotify } };
    await put('profile', fresh);
    return fresh;
  }

  async function saveProfile(patch) {
    const cur = await getProfile();
    const next = {
      ...cur,
      ...patch,
      id: 'me',
      updatedAt: new Date().toISOString(),
      sync_status: 'pending'
    };
    await put('profile', next);
    return next;
  }

  async function markProfileSynced(remoteUpdatedAt) {
    const cur = await getProfile();
    await put('profile', { ...cur, updatedAt: remoteUpdatedAt || cur.updatedAt, sync_status: 'synced' });
  }

  async function seedIfEmpty() {
    const existing = await getAll('exercises');
    if (!existing.length) {
      await tx(['exercises'], 'readwrite', (t) => {
        const s = t.objectStore('exercises');
        DEFAULT_EXERCISES.forEach((e) => s.put(e));
      });
    }
    await getProfile();
    if (!(await getMeta('seeded_v3'))) {
      await setMeta('seeded_v3', true);
    }
  }

  async function saveWorkout(workout) {
    const record = {
      ...workout,
      id: workout.id || ('w-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      date: workout.date || new Date().toISOString(),
      sync_status: 'pending'
    };
    await tx(['workouts', 'sets'], 'readwrite', (t) => {
      t.objectStore('workouts').put(record);
      const setStore = t.objectStore('sets');
      (record.exercises || []).forEach((ex) => {
        (ex.sets || []).forEach((s, idx) => {
          setStore.put({
            id: `${record.id}-${ex.exerciseId}-${idx}`,
            workoutId: record.id,
            exerciseId: ex.exerciseId,
            date: record.date,
            weight: Number(s.weight) || 0,
            reps: Number(s.reps) || 0
          });
        });
      });
    });
    return record;
  }

  async function saveRound(round) {
    const record = {
      ...round,
      id: round.id || ('r-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      date: round.date || new Date().toISOString(),
      sync_status: 'pending'
    };
    await put('rounds', record);
    return record;
  }

  async function markSynced(store, id) {
    const row = await get(store, id);
    if (row) await put(store, { ...row, sync_status: 'synced' });
  }

  window.BunkerDB = Object.freeze({
    seedIfEmpty, getAll, get, put, del,
    getMeta, setMeta, getProfile, saveProfile, markProfileSynced,
    saveWorkout, saveRound, markSynced
  });
})();
