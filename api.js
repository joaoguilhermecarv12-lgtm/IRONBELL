(() => {
  'use strict';

  const AUTH_URL = 'https://tymlptebtyxvesxzmwvc.supabase.co/auth/v1';
  const REST_URL = 'https://tymlptebtyxvesxzmwvc.supabase.co/rest/v1';
  const ANON_KEY = 'sb_publishable__Gt-pkfnCV1G42lf_SHMDA_iqwICYaZ';

  const SPOTIFY = {
    clientId: '29981fbeea8c40f986312a478de1fd69',
    redirectUri: window.location.origin + window.location.pathname,
    scope: 'user-top-read user-read-recently-played'
  };

  let session = null;
  let demoFriends = [];

  const SESSION_KEY = 'bunker.session';
  const DEMO_KEY = 'bunker.demoFriends';

  function loadStored() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && s.user) session = s;
    } catch {}
    try {
      const d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
      if (Array.isArray(d)) demoFriends = d;
    } catch {}
  }

  function saveSession(next) {
    session = next;
    try {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  function seedDemoFriends() {
    if (demoFriends.length) return;
    const now = Date.now();
    const day = 86400000;
    demoFriends = [
      {
        id: 'demo-marcus',
        name: 'Marcus Silva',
        tag: 'marcus#2108',
        bio: 'Jab rápido e supino pesado. 4x por semana.',
        goal: 'Força',
        color: '#38BDF8',
        avatar: '',
        spotify: {
          url: '',
          title: 'Heavy Sparring',
          subtitle: '148 BPM · Ritmo de Saco',
          cover: '',
          tracks: [
            { name: 'Guarda Alta', artist: 'Sombra', duration: '3:15' },
            { name: 'Direto de Direita', artist: 'Aço Frio', duration: '2:49' }
          ]
        },
        workouts: [
          { date: new Date(now - 28 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 82.5, reps: 8 }, { weight: 85, reps: 6 }] }, { exerciseId: 'ex-agacho', sets: [{ weight: 105, reps: 6 }] }] },
          { date: new Date(now - 21 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 85, reps: 8 }, { weight: 87.5, reps: 6 }] }, { exerciseId: 'ex-agacho', sets: [{ weight: 110, reps: 6 }] }] },
          { date: new Date(now - 14 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 87.5, reps: 8 }, { weight: 90, reps: 6 }] }, { exerciseId: 'ex-remada', sets: [{ weight: 75, reps: 10 }] }] },
          { date: new Date(now - 4 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 90, reps: 6 }, { weight: 92.5, reps: 5 }] }, { exerciseId: 'ex-agacho', sets: [{ weight: 115, reps: 5 }] }] }
        ],
        rounds: [
          { date: new Date(now - 5 * day).toISOString(), totalSeconds: 1080 },
          { date: new Date(now - 2 * day).toISOString(), totalSeconds: 1200 }
        ]
      },
      {
        id: 'demo-lucas',
        name: 'Lucas Rocha',
        tag: 'lucas#1042',
        bio: 'Hipertrofia e condicionamento funcional.',
        goal: 'Hipertrofia',
        color: '#22C55E',
        avatar: '',
        spotify: {
          url: '',
          title: 'Cardio & Ferro',
          subtitle: '134 BPM · Volume',
          cover: '',
          tracks: [{ name: 'Última Série', artist: 'Norte', duration: '3:30' }]
        },
        workouts: [
          { date: new Date(now - 20 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 75, reps: 8 }] }] },
          { date: new Date(now - 6 * day).toISOString(), exercises: [{ exerciseId: 'ex-supino', sets: [{ weight: 80, reps: 7 }] }] }
        ],
        rounds: [{ date: new Date(now - 3 * day).toISOString(), totalSeconds: 720 }]
      }
    ];
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoFriends)); } catch {}
  }

  loadStored();
  seedDemoFriends();

  function getSession() { return session; }
  function getAccessToken() { return session && session.access_token ? session.access_token : null; }

  async function supaAuth(path, body) {
    const res = await fetch(`${AUTH_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || data.message || 'Falha na autenticação');
    return data;
  }

  async function signUp(email, password) {
    const data = await supaAuth('/signup', { email, password });
    if (data.access_token) saveSession(data);
    return data;
  }

  async function signIn(email, password) {
    const data = await supaAuth('/token?grant_type=password', { email, password });
    saveSession(data);
    return data;
  }

  async function signInWithGoogle() {
    const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname);
    window.location.assign(`${AUTH_URL}/authorize?provider=google&redirect_to=${redirectTo}`);
  }

  async function consumeAuthCallback() {
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.includes('access_token=')) {
      const p = new URLSearchParams(hash);
      const access_token = p.get('access_token');
      const refresh_token = p.get('refresh_token');
      if (access_token) {
        const res = await fetch(`${AUTH_URL}/user`, {
          headers: { apikey: ANON_KEY, Authorization: `Bearer ${access_token}` }
        });
        const user = await res.json();
        saveSession({ access_token, refresh_token, user });
        history.replaceState(null, '', window.location.pathname + window.location.search);
        return true;
      }
    }
    return false;
  }

  async function signOut() {
    saveSession(null);
  }

  async function rest(path, opts = {}) {
    const token = getAccessToken();
    const headers = {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token || ANON_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {})
    };
    const res = await fetch(`${REST_URL}${path}`, { ...opts, headers });
    if (!res.ok) throw new Error('Erro de servidor (' + res.status + ')');
    if (res.status === 204) return null;
    return res.json();
  }

  function hydrateRemoteFriend(row) {
    return {
      id: row.user_id,
      name: row.name || 'Atleta',
      tag: row.tag || 'atleta#0000',
      bio: row.bio || '',
      goal: row.goal || 'Hipertrofia',
      color: row.color || '#38BDF8',
      avatar: '',
      spotify: row.spotify || { url: '', title: '', subtitle: '', cover: '', tracks: [] },
      workouts: row.workouts || [],
      rounds: row.rounds || []
    };
  }

  async function listFriends() {
    if (!session || !session.user) {
      return { friends: demoFriends, incoming: [], demo: true };
    }
    const uid = session.user.id;
    const rows = await rest(`/friendships?or=(requester_id.eq.${uid},addressee_id.eq.${uid})&select=*`);
    const acceptedIds = [];
    const incoming = [];
    for (const r of (rows || [])) {
      if (r.status === 'accepted') {
        acceptedIds.push(r.requester_id === uid ? r.addressee_id : r.requester_id);
      } else if (r.status === 'pending' && r.addressee_id === uid) {
        incoming.push(r);
      }
    }
    let friends = [];
    if (acceptedIds.length) {
      const profiles = await rest(`/bunker_profiles?user_id=in.(${acceptedIds.join(',')})&select=*`);
      friends = (profiles || []).map(hydrateRemoteFriend);
    }
    return { friends, incoming, demo: false };
  }

  async function sendFriendRequest(tagOrName) {
    const clean = String(tagOrName || '').trim().replace(/^@/, '').toLowerCase();
    if (!clean) throw new Error('Informe a @tag do atleta');
    if (!session || !session.user) {
      const found = demoFriends.find((f) => f.tag.toLowerCase() === clean || f.name.toLowerCase().includes(clean));
      if (found) return { status: 'accepted', friend: found };
      const created = {
        id: 'demo-' + Date.now(),
        name: clean.split('#')[0],
        tag: clean.includes('#') ? clean : clean + '#' + Math.floor(1000 + Math.random() * 9000),
        bio: 'Atleta convidado no modo local.',
        goal: 'Boxe',
        color: '#38BDF8',
        avatar: '',
        spotify: { url: '', title: '', subtitle: '', cover: '', tracks: [] },
        workouts: [],
        rounds: []
      };
      demoFriends.push(created);
      try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoFriends)); } catch {}
      return { status: 'accepted', friend: created };
    }
    const matches = await rest(`/bunker_profiles?tag=eq.${encodeURIComponent(clean)}&select=user_id,tag`);
    if (!matches || !matches.length) throw new Error('Atleta não encontrado');
    const target = matches[0];
    if (target.user_id === session.user.id) throw new Error('Você não pode adicionar a si mesmo');
    await rest('/friendships', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ requester_id: session.user.id, addressee_id: target.user_id, status: 'pending' })
    });
    return { status: 'pending' };
  }

  async function respondFriendRequest(id, accept) {
    if (!session) return;
    if (accept) {
      await rest(`/friendships?id=eq.${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'accepted', updated_at: new Date().toISOString() })
      });
    } else {
      await rest(`/friendships?id=eq.${id}`, { method: 'DELETE' });
    }
  }

  async function removeFriend(friendId) {
    if (!session) {
      demoFriends = demoFriends.filter((f) => f.id !== friendId);
      try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoFriends)); } catch {}
      return;
    }
    const uid = session.user.id;
    await rest(`/friendships?or=(and(requester_id.eq.${uid},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${uid}))`, {
      method: 'DELETE'
    });
  }

  function parseSpotifyUrl(url) {
    const m = String(url || '').trim().match(/^https:\/\/open\.spotify\.com\/(track|playlist|album)\/([a-zA-Z0-9]{10,30})/);
    if (!m) return null;
    return { type: m[1], id: m[2], url: `https://open.spotify.com/${m[1]}/${m[2]}` };
  }

  async function fetchSpotifyOEmbed(parsed) {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.url)}`);
    if (!res.ok) throw new Error('Não foi possível ler link do Spotify');
    const data = await res.json();
    return {
      url: parsed.url,
      title: data.title || 'Playlist Spotify',
      subtitle: data.provider_name || 'Spotify',
      cover: data.thumbnail_url || '',
      tracks: []
    };
  }

  const SPOTIFY_TOKEN_KEY = 'bunker.spotifyToken';
  const SPOTIFY_VERIFIER_KEY = 'bunker.spotifyVerifier';

  function getSpotifyToken() {
    try { return localStorage.getItem(SPOTIFY_TOKEN_KEY); } catch { return null; }
  }

  function disconnectSpotify() {
    try { localStorage.removeItem(SPOTIFY_TOKEN_KEY); } catch {}
  }

  async function connectSpotify() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const verifier = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { sessionStorage.setItem(SPOTIFY_VERIFIER_KEY, verifier); } catch {}
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: SPOTIFY.clientId,
      scope: SPOTIFY.scope,
      redirect_uri: SPOTIFY.redirectUri,
      code_challenge_method: 'S256',
      code_challenge: challenge
    });
    window.location.assign('https://accounts.spotify.com/authorize?' + params.toString());
  }

  async function consumeSpotifyCallback() {
    const q = new URLSearchParams(window.location.search);
    const code = q.get('code');
    const verifier = (() => { try { return sessionStorage.getItem(SPOTIFY_VERIFIER_KEY); } catch { return null; } })();
    if (!code || !verifier) return false;
    try { sessionStorage.removeItem(SPOTIFY_VERIFIER_KEY); } catch {}
    const body = new URLSearchParams({
      client_id: SPOTIFY.clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY.redirectUri,
      code_verifier: verifier
    });
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const data = await res.json();
    if (data.access_token) {
      try { localStorage.setItem(SPOTIFY_TOKEN_KEY, data.access_token); } catch {}
      history.replaceState(null, '', window.location.pathname);
      return true;
    }
    return false;
  }

  async function fetchSpotifyTopTracks() {
    const token = getSpotifyToken();
    if (!token) throw new Error('Spotify não conectado');
    const res = await fetch('https://api.spotify.com/v1/me/top/tracks?time_range=short_term&limit=3', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      if (res.status === 401) disconnectSpotify();
      throw new Error('Sessão Spotify expirada');
    }
    const data = await res.json();
    const items = data.items || [];
    const tracks = items.map((t) => {
      const sec = Math.round((t.duration_ms || 0) / 1000);
      const dur = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      return {
        name: t.name,
        artist: (t.artists || []).map((a) => a.name).join(', '),
        duration: dur
      };
    });
    const cover = items[0] && items[0].album && items[0].album.images && items[0].album.images[0]
      ? items[0].album.images[0].url : '';
    return {
      url: items[0] && items[0].external_urls ? items[0].external_urls.spotify : '',
      title: 'Top Faixas · Treino',
      subtitle: 'Spotify · Mais ouvidas',
      cover,
      tracks
    };
  }

  window.BunkerAPI = Object.freeze({
    getSession, getAccessToken, signUp, signIn, signInWithGoogle, consumeAuthCallback, signOut,
    listFriends, sendFriendRequest, respondFriendRequest, removeFriend,
    parseSpotifyUrl, fetchSpotifyOEmbed, connectSpotify, consumeSpotifyCallback,
    getSpotifyToken, disconnectSpotify, fetchSpotifyTopTracks
  });
})();
