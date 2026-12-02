// Gancho de sincronização com Supabase. Sem configuração ou sem sessão, nada sai do aparelho.
// A chave anon (pública por design) e o token do usuário nunca ficam em variáveis globais.
const BunkerSync = (() => {
  'use strict';
  const TABLES = { workouts: 'bunker_workouts', rounds: 'bunker_rounds', profile: 'bunker_profiles' };
  let cfg = null;
  const subOf = (jwt) => {
    try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null; } catch (e) { return null; }
  };
  const listeners = [];

  const api = {
    // configure({ url: 'https://xxx.supabase.co', anonKey, getToken: async () => jwtDoUsuario | null })
    configure(c) {
      try {
        const u = new URL(c.url);
        if (u.protocol !== 'https:' || !u.hostname.endsWith('.supabase.co')) throw new Error('url');
        cfg = { url: u.origin, key: String(c.anonKey), getToken: c.getToken };
      } catch (e) { cfg = null; }
    },
    isConfigured: () => !!cfg,
    onChange(fn) { listeners.push(fn); },
    _emit() { listeners.forEach((f) => { try { f(); } catch (e) { /* ignora */ } }); },

    async pending() {
      let n = 0;
      for (const s of Object.keys(TABLES)) n += (await BunkerDB.getAll(s)).filter((r) => r.sync_status === 'pending').length;
      return n;
    },
    async pushStore(store, token) {
      const rows = (await BunkerDB.getAll(store)).filter((r) => r.sync_status === 'pending');
      if (!rows.length) return 0;
      const uid = subOf(token);
      if (store === 'profile' && !uid) return 0;
      const body = rows.map((r) => {
        const copy = Object.assign({}, r);
        delete copy.avatar; // avatar sobe pelo Storage (ver BACKEND_CONTRACT.md), não no payload
        return { id: store === 'profile' ? uid : r.id, date: r.date || r.updated_at || null, payload: copy };
      });
      const res = await fetch(cfg.url + '/rest/v1/' + TABLES[store], {
        method: 'POST', credentials: 'omit',
        headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + token, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('sync');
      for (const r of rows) await BunkerDB.put(store, Object.assign(r, { sync_status: 'synced' }));
      return rows.length;
    },
    async pushAll() {
      if (!cfg || !navigator.onLine) return 0;
      let total = 0;
      try {
        const token = await cfg.getToken();
        if (!token) return 0;
        for (const s of Object.keys(TABLES)) total += await api.pushStore(s, token);
      } catch (e) { /* silencioso: tenta de novo na próxima vez */ }
      api._emit();
      return total;
    }
  };
  window.addEventListener('online', () => api.pushAll());
  return Object.freeze(api);
})();
