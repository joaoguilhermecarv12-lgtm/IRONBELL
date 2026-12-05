// Camada de API: Supabase Auth + REST (fetch nativo, sem SDK) e Spotify (URL pública + OAuth PKCE).
// access_token e refresh_token vivem apenas em variáveis de closure (memória): sem localStorage,
// IndexedDB ou window. Ao recarregar a página é preciso entrar de novo.
const BunkerAPI = (() => {
  'use strict';
  const DB = BunkerDB;
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  // Valores públicos por design (URL do projeto e publishable key). Nunca coloque service_role ou client_secret aqui.
  const BASE = 'https://tymlptebtyxvesxzmwvc.supabase.co';
  const KEY = 'sb_publishable__Gt-pkfnCV1G42lf_SHMDA_iqwICYaZ';
  const SPOTIFY = Object.freeze({
    clientId: '29981fbeea8c40f986312a478de1fd69',
    scopes: 'user-top-read',
    authUrl: 'https://accounts.spotify.com/authorize',
    tokenUrl: 'https://accounts.spotify.com/api/token'
  });
  const FOCUS = ['Hipertrofia', 'Força', 'Boxe', 'Condicionamento'];
  const COLORS = ['#FF5A1F', '#22C55E', '#F59E0B', '#EF4444', '#9CA3AF'];
  const isUuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  let demo = false; // modo demonstração: amigos fictícios locais, nenhuma chamada de rede
  let auth = null; // { access, refresh, exp, uid, provider }
  let accessToken = null; // token do Spotify, também só em memória
  let authBusy = false, fails = 0, lockUntil = 0, refreshing = null;
  const tagCache = new Map(), avatarCache = new Map();

  function timed(url, opts) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    return fetch(url, Object.assign({ credentials: 'omit', signal: ctl.signal }, opts)).finally(() => clearTimeout(t));
  }

  /* ================= Auth (Supabase) ================= */
  function setAuth(j, uid, provider) {
    demo = false;
    auth = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, uid, provider };
  }
  function clearAuth() { auth = null; tagCache.clear(); avatarCache.clear(); }

  async function doRefresh() {
    const rt = auth && auth.refresh;
    if (!rt) { clearAuth(); return false; }
    try {
      const r = await timed(BASE + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) });
      if (!r.ok) { if (r.status >= 400 && r.status < 500) clearAuth(); return false; }
      const j = await r.json();
      if (!j.access_token) return false;
      auth.access = j.access_token; auth.refresh = j.refresh_token || rt;
      auth.exp = Date.now() + (Number(j.expires_in) || 3600) * 1000;
      return true;
    } catch (e) { return false; }
  }
  async function ensureToken(force) {
    if (!auth) return null;
    if (!force && auth.exp - Date.now() > 60000) return auth.access;
    if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
    return (await refreshing) && auth ? auth.access : null;
  }
  const getSyncToken = () => ensureToken(false);

  // Retorno do OAuth Google (fluxo implícito do Supabase): tokens chegam no #hash e são validados em /auth/v1/user.
  async function init() {
    try { await DB.setMeta('session', null); await DB.setMeta('social', null); } catch (e) { /* legado do mock */ }
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (!h.has('access_token') && !h.has('error')) return !!auth;
    history.replaceState(null, '', location.pathname + location.search);
    const access = h.get('access_token');
    if (!access) return false;
    try {
      const r = await timed(BASE + '/auth/v1/user', { headers: { apikey: KEY, Authorization: 'Bearer ' + access } });
      if (!r.ok) return false;
      const u = await r.json();
      if (!isUuid(u.id)) return false;
      setAuth({ access_token: access, refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in') }, u.id.toLowerCase(), u.app_metadata && u.app_metadata.provider === 'google' ? 'google' : 'email');
      return true;
    } catch (e) { return false; }
  }
  const getSession = () => (auth ? { provider: auth.provider, uid: auth.uid } : null);

  function nameFromEmail(email) {
    const w = email.split('@')[0].replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ')[0] || 'Atleta';
    return (w[0].toUpperCase() + w.slice(1)).slice(0, 24);
  }
  async function signInEmail({ email, password, mode, hp }) {
    if (authBusy) return { error: 'busy' };
    if (Date.now() < lockUntil) return { error: 'locked' };
    if (hp) { await delay(800); return { error: 'invalid' }; }
    const okEmail = typeof email === 'string' && email.length <= 254 && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email);
    const okPass = typeof password === 'string' && password.length >= 8 && password.length <= 128;
    if (!okEmail || !okPass) return { error: 'invalid' };
    authBusy = true;
    try {
      const signup = mode === 'signup';
      const url = BASE + (signup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password');
      let r;
      try { r = await timed(url, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }); }
      catch (e) { return { error: 'network' }; }
      if (r.status === 429) return { error: 'locked' };
      let j = null;
      try { j = await r.json(); } catch (e) { /* sem corpo */ }
      if (!r.ok || !j) {
        if (++fails >= 5) { lockUntil = Date.now() + 30000; fails = 0; }
        return { error: 'invalid' };
      }
      if (!j.access_token) return signup ? { error: 'confirm' } : { error: 'invalid' };
      const uid = j.user && j.user.id;
      if (!isUuid(uid)) return { error: 'invalid' };
      fails = 0;
      setAuth(j, uid.toLowerCase(), 'email');
      return { ok: true, suggestedName: nameFromEmail(email) };
    } finally { authBusy = false; }
  }
  async function signInGoogle() {
    if (authBusy) return { error: 'busy' };
    authBusy = true;
    const back = encodeURIComponent(location.origin + location.pathname);
    location.assign(BASE + '/auth/v1/authorize?provider=google&redirect_to=' + back);
    // A página navega para o Google; se a navegação não ocorrer, libera a tela depois de 8 s.
    return new Promise((res) => setTimeout(() => { authBusy = false; res({ error: 'network' }); }, 8000));
  }
  async function signOut() {
    const t = auth && auth.access;
    clearAuth();
    if (t) { try { await timed(BASE + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }); } catch (e) { /* sessão local já foi limpa */ } }
  }

  /* ================= REST (PostgREST) ================= */
  async function rest(method, table, params, body, prefer) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const t = await ensureToken(attempt > 0);
      if (!t) return { ok: false, status: 401, data: null };
      const headers = { apikey: KEY, Authorization: 'Bearer ' + t, Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (prefer) headers.Prefer = prefer;
      let res;
      try { res = await timed(BASE + '/rest/v1/' + table + (params ? '?' + new URLSearchParams(params) : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
      catch (e) { return { ok: false, status: 0, data: null }; }
      if (res.status === 401 && attempt === 0) continue;
      let data = null;
      if (res.status !== 204) { try { data = await res.json(); } catch (e) { /* sem corpo */ } }
      return { ok: res.ok, status: res.status, data };
    }
    return { ok: false, status: 401, data: null };
  }

  /* ================= Spotify ================= */
  function parseSpotifyUrl(input) {
    if (typeof input !== 'string' || input.length > 200) return null;
    let u;
    try { u = new URL(input.trim()); } catch (e) { return null; }
    if (u.protocol !== 'https:' || u.hostname !== 'open.spotify.com' || u.username || u.password || u.port) return null;
    const m = /^\/(playlist|track|album)\/([a-zA-Z0-9]{22})\/?$/.exec(u.pathname);
    if (!m) return null;
    return Object.freeze({ kind: m[1], id: m[2], url: 'https://open.spotify.com/' + m[1] + '/' + m[2] });
  }
  const cdnOk = (s) => {
    try { const u = new URL(s); return u.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(u.hostname) ? u.href : null; }
    catch (e) { return null; }
  };
  async function fetchOEmbed(p) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(p.url), { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) return null;
      const j = await r.json();
      return { title: typeof j.title === 'string' ? j.title.slice(0, 80) : '', cover: typeof j.thumbnail_url === 'string' ? cdnOk(j.thumbnail_url) : null };
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); };
  const redirectUri = () => location.origin + location.pathname;

  const SIM_TRACKS = [
    { name: 'Combustão Lenta', artist: 'Fundição', color: '#FF5A1F' },
    { name: 'Ritmo Cardíaco', artist: 'Pulso Seco', color: '#22C55E' },
    { name: 'Quarto Round', artist: 'Canto Neutro', color: '#F59E0B' }
  ];
  async function spotifyConnect() {
    if (!SPOTIFY.clientId) { await delay(500); return { mode: 'simulated', tracks: SIM_TRACKS.map((t) => ({ ...t, cover: null, url: null })) }; }
    const verifier = rand(64), state = rand(16);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem('bk_pkce', JSON.stringify({ v: verifier, s: state }));
    const q = new URLSearchParams({ response_type: 'code', client_id: SPOTIFY.clientId, scope: SPOTIFY.scopes, redirect_uri: redirectUri(), code_challenge_method: 'S256', code_challenge: challenge, state });
    location.assign(SPOTIFY.authUrl + '?' + q.toString());
    return { mode: 'redirect' };
  }
  async function spotifyCallback() {
    const q = new URLSearchParams(location.search);
    const code = q.get('code'), state = q.get('state');
    if (!code || !state) return null;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('bk_pkce')); } catch (e) { saved = null; }
    sessionStorage.removeItem('bk_pkce');
    history.replaceState(null, '', location.pathname);
    if (!saved || saved.s !== state || !SPOTIFY.clientId) return { error: 'state' };
    try {
      const r = await fetch(SPOTIFY.tokenUrl, {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: SPOTIFY.clientId, code_verifier: saved.v })
      });
      if (!r.ok) return { error: 'token' };
      accessToken = (await r.json()).access_token || null;
      return accessToken ? { ok: true } : { error: 'token' };
    } catch (e) { return { error: 'network' }; }
  }
  async function spotifyTopTracks() {
    if (!accessToken) return [];
    try {
      const r = await fetch('https://api.spotify.com/v1/me/top/tracks?limit=3&time_range=short_term', { credentials: 'omit', headers: { Authorization: 'Bearer ' + accessToken } });
      if (!r.ok) return [];
      const j = await r.json();
      return (j.items || []).slice(0, 3).map((t) => {
        const p = parseSpotifyUrl(t && t.external_urls && t.external_urls.spotify);
        const img = t && t.album && t.album.images && t.album.images[0] && t.album.images[0].url;
        return { name: String(t.name || '').slice(0, 80), artist: String((t.artists && t.artists[0] && t.artists[0].name) || '').slice(0, 60), cover: img ? cdnOk(img) : null, url: p ? p.url : null };
      });
    } catch (e) { return []; }
  }

  /* ================= Social (bunker_profiles, friendships, bunker_workouts) ================= */
  const needAuth = () => !auth && !demo;
  const TAG_RE = /^[A-Za-z0-9]{1,12}#\d{4}$/;
  const colorFor = (tag) => COLORS[[...tag].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const brief = (row) => {
    const p = cleanProfile(row);
    return p ? { tag: p.tag, name: p.name, focus: p.focus, color: p.color } : null;
  };

  // Tudo que vem do servidor é tratado como não confiável: tipos, tamanhos, enum e URLs são revalidados.
  function cleanPlaylist(pl) {
    if (!pl || typeof pl !== 'object') return null;
    const p = parseSpotifyUrl('https://open.spotify.com/' + pl.kind + '/' + pl.id);
    if (!p) return null;
    return { kind: p.kind, id: p.id, url: p.url, title: str(pl.title, 80) || null, sub: str(pl.sub, 60) || null, cover: typeof pl.cover === 'string' ? cdnOk(pl.cover) : null };
  }
  function cleanTracks(list, color) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 3).filter((t) => t && typeof t === 'object' && str(t.name, 80)).map((t) => {
      const u = parseSpotifyUrl(t.url);
      return { name: str(t.name, 80), artist: str(t.artist, 60), cover: typeof t.cover === 'string' ? cdnOk(t.cover) : null, url: u ? u.url : null, color };
    });
  }
  function cleanProfile(row) {
    const p = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
    if (!p || typeof p.tag !== 'string' || !TAG_RE.test(p.tag)) return null;
    const color = colorFor(p.tag.toLowerCase());
    return {
      tag: p.tag.toLowerCase(), name: str(p.display_name, 24) || 'Atleta', bio: str(p.bio, 140),
      focus: FOCUS.includes(p.focus) ? p.focus : 'Hipertrofia', color, avatar: null,
      playlist: cleanPlaylist(p.playlist), top_tracks: cleanTracks(p.top_tracks, color)
    };
  }
  // Séries válidas dentro dos limites fisiológicos (mesmos de BunkerRank).
  function cleanSets(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 50).filter((s) => s && typeof s === 'object').map((s) => ({ kg: Number(s.kg), reps: Number(s.reps) }))
      .filter((s) => isFinite(s.kg) && isFinite(s.reps) && s.kg > 0 && s.kg <= 1000 && s.reps > 0 && s.reps <= 100);
  }
  const validIso = (d) => { const t = new Date(d); return typeof d === 'string' && !isNaN(t) ? t.toISOString() : null; };
  // lifts[exercício] = [ [ {kg,reps}, … ], … ] em ordem cronológica, formato de BunkerRank.statsFromSessions.
  function buildLifts(rows) {
    const lifts = Object.create(null);
    rows.forEach((r) => {
      const exs = r && r.payload && Array.isArray(r.payload.exercises) ? r.payload.exercises.slice(0, 50) : [];
      exs.forEach((e) => {
        const name = str(e && e.name, 40);
        if (!name || name === '__proto__') return;
        const sets = cleanSets(e.sets);
        if (sets.length) (lifts[name] = lifts[name] || []).push(sets);
      });
    });
    return lifts;
  }

  async function profilesByIds(ids) {
    const map = new Map();
    const safe = ids.filter(isUuid);
    if (!safe.length) return map;
    const r = await rest('GET', 'bunker_profiles', { select: 'id,payload', id: 'in.(' + safe.join(',') + ')' });
    if (r.ok && Array.isArray(r.data)) r.data.forEach((row) => { if (isUuid(row.id)) { map.set(row.id.toLowerCase(), row); const p = cleanProfile(row); if (p) tagCache.set(p.tag, row.id.toLowerCase()); } });
    return map;
  }
  async function resolveTag(tag) {
    const t = String(tag || '').trim().toLowerCase();
    if (!TAG_RE.test(t)) return null;
    if (tagCache.has(t)) return { id: tagCache.get(t) };
    const r = await rest('GET', 'bunker_profiles', { select: 'id,payload', 'payload->>tag': 'eq.' + t, limit: '1' });
    const row = r.ok && Array.isArray(r.data) ? r.data[0] : null;
    if (!row || !isUuid(row.id)) return null;
    tagCache.set(t, row.id.toLowerCase());
    return { id: row.id.toLowerCase(), row };
  }
  async function relations() {
    const me = auth.uid;
    const r = await rest('GET', 'friendships', { select: 'requester,addressee,status', or: '(requester.eq.' + me + ',addressee.eq.' + me + ')', limit: '500' });
    if (!r.ok || !Array.isArray(r.data)) return null;
    const out = { friends: [], incoming: [], outgoing: [] };
    r.data.forEach((f) => {
      if (!isUuid(f.requester) || !isUuid(f.addressee)) return;
      const a = f.requester.toLowerCase(), b = f.addressee.toLowerCase();
      const other = a === me ? b : a;
      if (f.status === 'accepted') out.friends.push(other);
      else if (f.status === 'pending') (a === me ? out.outgoing : out.incoming).push(other);
    });
    return out;
  }
  async function fetchAvatar(uid) {
    if (avatarCache.has(uid)) return avatarCache.get(uid);
    let out = null;
    try {
      const t = await ensureToken(false);
      if (t) {
        const r = await timed(BASE + '/storage/v1/object/authenticated/avatars/' + uid + '/avatar.webp', { headers: { apikey: KEY, Authorization: 'Bearer ' + t } });
        if (r.ok) {
          const b = await r.blob();
          if (/^image\/(webp|jpeg)$/.test(b.type) && b.size <= 150000) {
            out = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b); });
          }
        }
      }
    } catch (e) { out = null; }
    avatarCache.set(uid, out);
    return out;
  }
  async function roundsOf(ids) {
    const safe = ids.filter(isUuid);
    if (!safe.length) return [];
    const r = await rest('GET', 'bunker_rounds', { select: 'user_id,date,payload', user_id: 'in.(' + safe.join(',') + ')', order: 'date.asc', limit: '500' });
    return r.ok && Array.isArray(r.data) ? r.data : [];
  }
  // Minutos ativos de cardio: rounds concluídos x tempo de ação, com tetos de plausibilidade.
  function cleanRound(r) {
    const pl = r && r.payload && typeof r.payload === 'object' ? r.payload : null, date = validIso(r && r.date);
    if (!pl || !date) return null;
    const rounds = Math.min(99, Math.max(0, Number(pl.completed_rounds) || 0)), work = Math.min(3600, Math.max(0, Number(pl.work_s) || 0));
    const minutes = Math.round(Math.min(600, (rounds * work) / 60) * 10) / 10;
    return minutes > 0 ? { date, minutes } : null;
  }
  function buildHistory(rows) {
    const h = Object.create(null);
    rows.forEach((r) => {
      const date = validIso(r && r.date);
      const exs = r && r.payload && Array.isArray(r.payload.exercises) ? r.payload.exercises.slice(0, 50) : [];
      if (!date) return;
      exs.forEach((e) => {
        const name = str(e && e.name, 40), sets = cleanSets(e && e.sets);
        if (name && name !== '__proto__' && sets.length) (h[name] = h[name] || []).push({ date, sets });
      });
    });
    return h;
  }
  async function workoutsOf(ids) {
    const safe = ids.filter(isUuid);
    if (!safe.length) return [];
    const r = await rest('GET', 'bunker_workouts', { select: 'user_id,date,payload', user_id: 'in.(' + safe.join(',') + ')', order: 'date.asc', limit: '2000' });
    return r.ok && Array.isArray(r.data) ? r.data : [];
  }
  async function buildPublic(ids) {
    const [profiles, workouts, rounds] = await Promise.all([profilesByIds(ids), workoutsOf(ids), roundsOf(ids)]);
    const avatars = await Promise.all(ids.map(fetchAvatar));
    const out = [];
    ids.forEach((id, i) => {
      const p = cleanProfile(profiles.get(id));
      if (!p) return;
      p.avatar = avatars[i];
      const mine = workouts.filter((w) => typeof w.user_id === 'string' && w.user_id.toLowerCase() === id);
      p.lifts = buildLifts(mine);
      p.dates = mine.map((w) => validIso(w.date)).filter(Boolean);
      p.history = buildHistory(mine);
      p.cardio = rounds.filter((r) => typeof r.user_id === 'string' && r.user_id.toLowerCase() === id).map(cleanRound).filter(Boolean);
      out.push(p);
    });
    return out;
  }

  /* ================= Demonstração (dados fictícios locais) ================= */
  const rng = (seed) => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  // Seis semanas de treinos (terça e quinta) e cardio (quarta e sábado), com subidas e descidas de carga.
  function demoData(seed, lifts, cardioBase) {
    const r = rng(seed), now = Date.now();
    const mon = new Date(now); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const workouts = [], cardio = [];
    let j = 0;
    for (let w = 5; w >= 0; w--) {
      [1, 3].forEach((d) => {
        const date = new Date(mon.getTime() + (d - w * 7) * 864e5);
        if (date.getTime() > now) return;
        const exercises = Object.entries(lifts).map(([name, [base, step]]) => {
          const load = Math.max(2.5, Math.round((base + step * j * 0.45 + (r() - 0.5) * step * 2.4) / 2.5) * 2.5);
          const r0 = 6 + Math.floor(r() * 6);
          return { name, sets: [{ kg: load, reps: r0 }, { kg: load, reps: Math.max(4, r0 - 1) }, { kg: Math.max(2.5, load - step), reps: r0 + 1 }] };
        });
        workouts.push({ date: date.toISOString(), exercises });
        j++;
      });
      [2, 5].forEach((d) => {
        const date = new Date(mon.getTime() + (d - w * 7) * 864e5);
        if (date.getTime() <= now) cardio.push({ date: date.toISOString(), minutes: Math.max(4, Math.round(cardioBase / 2 + (r() - 0.5) * 9)) });
      });
    }
    return { workouts, cardio };
  }
  function demoIndex(workouts) {
    const history = Object.create(null), lifts = Object.create(null);
    workouts.forEach((w) => w.exercises.forEach((e) => {
      (history[e.name] = history[e.name] || []).push({ date: w.date, sets: e.sets });
      (lifts[e.name] = lifts[e.name] || []).push(e.sets);
    }));
    return { history, lifts };
  }
  const pl = (title, owner) => ({ kind: 'playlist', title, sub: 'Playlist de ' + owner, url: null, id: null, cover: null });
  const DEMO_USERS = [
    { tag: 'marcus#3318', name: 'Marcus Silva', focus: 'Boxe', color: '#38BDF8', seed: 11, cardio: 34,
      bio: 'Boxe três vezes por semana e barra fixa nos outros dias.', playlist: pl('Três minutos', 'Marcus Silva'),
      lifts: { 'Supino reto': [80, 2.5], 'Remada curvada': [70, 2.5], 'Barra fixa': [10, 2.5] },
      tracks: [{ name: 'Sino de Aço', artist: 'Corda Dupla' }, { name: 'Guarda Alta', artist: 'Sombra no Saco' }, { name: 'Round Doze', artist: 'Cotovelo' }] },
    { tag: 'lucas#1042', name: 'Lucas Rocha', focus: 'Força', color: '#8B5CF6', seed: 23, cardio: 14,
      bio: 'Agachamento antes de tudo. Treino às 6h, antes do expediente.', playlist: pl('Ferro às 6h', 'Lucas Rocha'),
      lifts: { 'Supino reto': [85, 2.5], 'Agachamento livre': [110, 5], 'Levantamento terra': [130, 5] },
      tracks: [{ name: 'Peso Morto', artist: 'Aço Líquido' }, { name: 'Última Repetição', artist: 'Vão Livre' }, { name: 'Barra Carregada', artist: 'Oficina 9' }] },
    { tag: 'bia#3306', name: 'Bia Albuquerque', focus: 'Hipertrofia', color: '#A855F7', seed: 37, cardio: 22,
      bio: 'Volume alto, descanso curto. Leg press é o meu esporte.', playlist: pl('Sem pausa', 'Bia Albuquerque'),
      lifts: { 'Supino reto': [47.5, 2.5], 'Leg press': [190, 10], 'Rosca direta': [20, 2.5] },
      tracks: [{ name: 'Série Final', artist: 'Coral de Máquinas' }, { name: 'Descanso 60', artist: 'Meia Carga' }, { name: 'Congestão', artist: 'Veia Larga' }] }
  ];
  let demoCache = null, selfCache = null;
  function demoPublic() {
    if (!demoCache) {
      demoCache = DEMO_USERS.map((u) => {
        const d = demoData(u.seed, u.lifts, u.cardio), ix = demoIndex(d.workouts);
        return { tag: u.tag, name: u.name, bio: u.bio, focus: u.focus, color: u.color, avatar: null, playlist: u.playlist,
          top_tracks: u.tracks.map((t) => ({ ...t, color: u.color, cover: null, url: null })), lifts: ix.lifts, history: ix.history,
          cardio: d.cardio, dates: d.workouts.map((w) => w.date), workouts: d.workouts };
      });
    }
    return demoCache;
  }
  // Histórico de exemplo para "você", usado só no modo demonstração quando não há dados locais.
  function demoSelf() {
    if (!selfCache) {
      const d = demoData(7, { 'Supino reto': [72.5, 2.5], 'Agachamento livre': [95, 5], 'Remada curvada': [62.5, 2.5] }, 24);
      selfCache = { history: demoIndex(d.workouts).history, cardio: d.cardio };
    }
    return selfCache;
  }
  const demoBrief = (p) => ({ tag: p.tag, name: p.name, focus: p.focus, color: p.color });
  const demoListSocial = async () => ({ friends: demoPublic().map(demoBrief), incoming: [], outgoing: [] });
  async function demoSearch(raw) {
    const tag = String(raw || '').trim();
    if (!TAG_RE.test(tag)) return { error: 'format' };
    const p = demoPublic().find((x) => x.tag === tag.toLowerCase());
    return p ? { user: demoBrief(p), status: 'friend' } : { user: null };
  }
  const demoProfile = async (tag) => demoPublic().find((x) => x.tag === String(tag).toLowerCase()) || null;
  async function demoFeed() {
    const items = [];
    demoPublic().forEach((p) => p.workouts.forEach((w) => {
      const exercises = w.exercises.map((e) => ({ name: e.name, sets: e.sets.length, best: e.sets.reduce((a, s) => (s.kg > a.kg ? s : a)), volume: e.sets.reduce((a, s) => a + s.kg * s.reps, 0) }));
      items.push({ tag: p.tag, name: p.name, color: p.color, avatar: null, date: w.date, exercises, volume: Math.round(exercises.reduce((a, e) => a + e.volume, 0)) });
    }));
    return items.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30);
  }
  const enterDemo = () => { demo = true; };
  const exitDemo = () => { demo = false; };
  const isDemo = () => demo;

  async function listSocial() {
    if (demo) return demoListSocial();
    if (needAuth()) return { error: 'auth' };
    const rel = await relations();
    if (!rel) return { error: 'network' };
    const profiles = await profilesByIds([...rel.friends, ...rel.incoming, ...rel.outgoing]);
    const m = (ids) => ids.map((id) => brief(profiles.get(id))).filter(Boolean);
    return { friends: m(rel.friends), incoming: m(rel.incoming), outgoing: m(rel.outgoing) };
  }
  async function searchUser(raw) {
    if (demo) return demoSearch(raw);
    if (needAuth()) return { error: 'auth' };
    const tag = String(raw || '').trim();
    if (!TAG_RE.test(tag)) return { error: 'format' };
    const hit = await resolveTag(tag);
    if (!hit) return { user: null };
    const profiles = await profilesByIds([hit.id]);
    const user = brief(profiles.get(hit.id));
    if (!user) return { user: null };
    const rel = await relations();
    if (!rel) return { error: 'network' };
    const status = rel.friends.includes(hit.id) ? 'friend' : rel.incoming.includes(hit.id) ? 'incoming' : rel.outgoing.includes(hit.id) ? 'outgoing' : 'none';
    return { user, status };
  }
  async function sendRequest(tag) {
    if (demo) return { ok: true };
    if (needAuth()) return { error: 'auth' };
    const hit = await resolveTag(tag);
    if (!hit || hit.id === auth.uid) return { error: 'invalid' };
    const rel = await relations();
    if (!rel || rel.friends.includes(hit.id) || rel.outgoing.includes(hit.id)) return { error: 'invalid' };
    if (rel.incoming.includes(hit.id)) return respond(tag, true);
    const r = await rest('POST', 'friendships', null, { requester: auth.uid, addressee: hit.id, status: 'pending' }, 'return=minimal');
    return r.ok ? { ok: true } : { error: 'invalid' };
  }
  async function respond(tag, accept) {
    if (demo) return { ok: true };
    if (needAuth()) return { error: 'auth' };
    const hit = await resolveTag(tag);
    if (!hit) return { error: 'invalid' };
    const filter = { requester: 'eq.' + hit.id, addressee: 'eq.' + auth.uid, status: 'eq.pending' };
    const r = accept ? await rest('PATCH', 'friendships', filter, { status: 'accepted' }, 'return=minimal') : await rest('DELETE', 'friendships', filter);
    return r.ok ? { ok: true } : { error: 'invalid' };
  }
  async function removeFriend(tag) {
    if (demo) return { ok: true };
    if (needAuth()) return { error: 'auth' };
    const hit = await resolveTag(tag);
    if (!hit) return { error: 'invalid' };
    const a = auth.uid, b = hit.id;
    const r = await rest('DELETE', 'friendships', { or: '(and(requester.eq.' + a + ',addressee.eq.' + b + '),and(requester.eq.' + b + ',addressee.eq.' + a + '))' });
    return r.ok ? { ok: true } : { error: 'invalid' };
  }
  async function getPublicProfile(tag) {
    if (demo) return demoProfile(tag);
    if (needAuth()) return null;
    const hit = await resolveTag(tag);
    if (!hit) return null;
    const rel = await relations();
    if (!rel || !rel.friends.includes(hit.id)) return null;
    return (await buildPublic([hit.id]))[0] || null;
  }
  async function friendProfiles() {
    if (demo) return demoPublic();
    if (needAuth()) return [];
    const rel = await relations();
    if (!rel || !rel.friends.length) return [];
    return buildPublic([...new Set(rel.friends)]);
  }

  // Últimos treinos concluídos pelos amigos aceitos (RLS garante que só amigos são retornados).
  async function friendFeed() {
    if (demo) return demoFeed();
    if (needAuth()) return [];
    const rel = await relations();
    if (!rel || !rel.friends.length) return [];
    const ids = [...new Set(rel.friends)].filter(isUuid);
    const r = await rest('GET', 'bunker_workouts', { select: 'user_id,date,payload', user_id: 'in.(' + ids.join(',') + ')', order: 'date.desc', limit: '30' });
    if (!r.ok || !Array.isArray(r.data)) return [];
    const profiles = await profilesByIds(ids);
    const avatars = new Map(await Promise.all(ids.map(async (id) => [id, await fetchAvatar(id)])));
    return r.data.map((w) => {
      const id = typeof w.user_id === 'string' ? w.user_id.toLowerCase() : '';
      const p = cleanProfile(profiles.get(id)), date = validIso(w.date);
      if (!p || !date) return null;
      const exercises = (w.payload && Array.isArray(w.payload.exercises) ? w.payload.exercises : []).slice(0, 12).map((e) => {
        const sets = cleanSets(e && e.sets), name = str(e && e.name, 40);
        if (!name || name === '__proto__' || !sets.length) return null;
        const best = sets.reduce((a, s) => (s.kg > a.kg || (s.kg === a.kg && s.reps > a.reps) ? s : a));
        return { name, sets: sets.length, best, volume: sets.reduce((a, s) => a + s.kg * s.reps, 0) };
      }).filter(Boolean);
      if (!exercises.length) return null;
      return { tag: p.tag, name: p.name, color: p.color, avatar: avatars.get(id) || null, date, exercises, volume: Math.round(exercises.reduce((a, e) => a + e.volume, 0)) };
    }).filter(Boolean);
  }

  return Object.freeze({
    init, getSession, signInEmail, signInGoogle, signOut,
    parseSpotifyUrl, fetchOEmbed, spotifyConnect, spotifyCallback, spotifyTopTracks,
    listSocial, searchUser, sendRequest, respond, removeFriend, getPublicProfile, friendProfiles, friendFeed, enterDemo, exitDemo, isDemo, demoSelf, getSyncToken
  });
})();
