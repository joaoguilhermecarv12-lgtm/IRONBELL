(() => {
  'use strict';

  const DB = window.BunkerDB;
  let cfg = { url: '', anonKey: '', getToken: () => null };
  const listeners = new Set();

  function configure(next) {
    cfg = { ...cfg, ...next };
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function notify() {
    listeners.forEach((fn) => { try { fn(); } catch {} });
  }

  async function pending() {
    const [workouts, rounds, profile] = await Promise.all([
      DB.getAll('workouts'),
      DB.getAll('rounds'),
      DB.getProfile()
    ]);
    let count = 0;
    workouts.forEach((w) => { if (w.sync_status === 'pending') count++; });
    rounds.forEach((r) => { if (r.sync_status === 'pending') count++; });
    if (profile && profile.sync_status === 'pending') count++;
    return count;
  }

  function decodeJwtSub(token) {
    try {
      const part = token.split('.')[1];
      const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
      return json.sub || null;
    } catch {
      return null;
    }
  }

  async function pushAll() {
    if (!navigator.onLine) { notify(); return; }
    const token = cfg.getToken ? cfg.getToken() : null;
    if (!token || !cfg.url) { notify(); return; }
    const uid = decodeJwtSub(token);
    if (!uid) { notify(); return; }

    const headers = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    };

    try {
      const workouts = await DB.getAll('workouts');
      for (const w of workouts) {
        if (w.sync_status !== 'pending') continue;
        const res = await fetch(`${cfg.url}bunker_workouts`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: w.id,
            user_id: uid,
            date: w.date,
            exercises: w.exercises || []
          })
        });
        if (res.ok) await DB.markSynced('workouts', w.id);
      }

      const rounds = await DB.getAll('rounds');
      for (const r of rounds) {
        if (r.sync_status !== 'pending') continue;
        const res = await fetch(`${cfg.url}bunker_rounds`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: r.id,
            user_id: uid,
            date: r.date,
            rounds: r.rounds,
            work_seconds: r.workSeconds,
            rest_seconds: r.restSeconds,
            total_seconds: r.totalSeconds
          })
        });
        if (res.ok) await DB.markSynced('rounds', r.id);
      }

      const profile = await DB.getProfile();
      if (profile && profile.sync_status === 'pending') {
        const res = await fetch(`${cfg.url}bunker_profiles`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: uid,
            name: profile.name,
            tag: profile.tag,
            bio: profile.bio || '',
            goal: profile.goal || 'Hipertrofia',
            color: profile.color || '#8B5CF6',
            spotify: profile.spotify || {},
            updated_at: profile.updatedAt || new Date().toISOString()
          })
        });
        if (res.ok) await DB.markProfileSynced(profile.updatedAt);
      }
    } catch {}
    notify();
  }

  window.addEventListener('online', () => { pushAll(); });
  window.addEventListener('offline', () => { notify(); });

  window.BunkerSync = Object.freeze({ configure, pending, onChange, pushAll });
})();
