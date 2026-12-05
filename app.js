(() => {
  'use strict';
  const { el, icon, googleG, avatarSrc, coverSrc, img, toast, confirmTap, copyText, kg: kgFmt, tons, shortDate, dateTime } = BunkerUI;
  const DB = BunkerDB, API = BunkerAPI, Rank = BunkerRank, P = BunkerProgress, Charts = BunkerCharts, Sync = BunkerSync;
  const { Engine, roundPhases, fmt, Sound } = BunkerTimer;
  const $ = (s, r) => (r || document).querySelector(s);

  const FOCUS = ['Hipertrofia', 'Força', 'Boxe', 'Condicionamento'];
  const KINDS = { playlist: 'Playlist', track: 'Faixa', album: 'Álbum' };
  const PURPLE = '#8B5CF6', BLUE = '#38BDF8';
  const RING_COLORS = ['#8B5CF6', '#38BDF8', '#A855F7', '#2563EB', '#958EA0'];
  const decimal = (n) => String(n).replace('.', ',');

  let profile = null, workouts = [], rounds = [], session = null, curTab = 'treino';
  let rkFriends = [], rkMode = 'points', cmpTag = null, cmpMetric = 'load', pfMetric = 'load';

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } }
  };
  const hasAccess = () => !!session || API.isDemo();
  const updateBadge = () => Sync.pending().then((n) => { $('#pending').textContent = n ? n + ' pend.' : ''; }).catch(() => {});
  Sync.onChange(updateBadge);
  async function loadData() { [workouts, rounds] = await Promise.all([DB.getAll('workouts'), DB.getAll('rounds')]); }
  const activeSub = (g) => { const b = document.querySelector('.seg[data-group="' + g + '"] button[aria-pressed="true"]'); return b ? b.dataset.sub : null; };
  const pressSeg = (seg, btn) => seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));

  document.addEventListener('click', (e) => { const b = e.target.closest('[data-close]'); if (b) b.closest('dialog').close(); });

  /* ================= Navegação ================= */
  function showTab(name) {
    curTab = name;
    document.querySelectorAll('.nav button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    document.querySelectorAll('.tab').forEach((s) => { s.hidden = s.id !== 'tab-' + name; });
    window.scrollTo(0, 0);
    updateDock();
    if (name === 'perfil') renderProfile();
    if (name === 'social') renderSocial();
    if (name === 'treino' && activeSub('treino') === 'desempenho') renderPerformance();
  }
  document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  document.querySelectorAll('.seg[data-group]').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const g = seg.dataset.group;
      pressSeg(seg, b);
      document.querySelectorAll('[data-group="' + g + '"]:not(.seg)').forEach((p) => { p.hidden = p.id !== 'sub-' + b.dataset.sub; });
      updateDock();
      if (g === 'treino') { if (b.dataset.sub === 'desempenho') renderPerformance(); if (b.dataset.sub === 'historico') renderHistory(); }
      if (g === 'social') renderSocial();
    }));
  });
  $('[data-group="social"] [data-sub="rank"]').prepend(icon('leaderboard', 18));
  $('[data-group="social"] [data-sub="amigos"]').prepend(icon('group', 18));

  /* ================= Conta ================= */
  let authMode = 'login', authBusy = false;
  function setAuthMode(m) {
    authMode = m;
    $('#au-submit').textContent = m === 'login' ? 'Entrar' : 'Criar conta';
    $('#au-toggle').textContent = m === 'login' ? 'Criar conta' : 'Já tenho conta';
    $('#au-pass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    $('#auth-err').textContent = '';
  }
  function openAuth() { setAuthMode('login'); const d = $('#auth-dlg'); if (!d.open) d.showModal(); }
  $('#au-g-icon').append(googleG());
  $('#au-toggle').addEventListener('click', () => setAuthMode(authMode === 'login' ? 'signup' : 'login'));
  $('#sc-login').addEventListener('click', openAuth);
  $('#sc-demo-start').addEventListener('click', () => { API.enterDemo(); renderSocial(); toast('Modo demonstração ativado'); });
  $('#sc-demo-exit').addEventListener('click', () => { API.exitDemo(); cmpTag = null; renderSocial(); toast('Modo demonstração encerrado'); });
  const setAuthBusy = (on) => { authBusy = on; ['#au-submit', '#au-google', '#au-toggle'].forEach((s) => { $(s).disabled = on; }); };
  const AUTH_MSG = { invalid: 'E-mail ou senha inválidos. A senha precisa de ao menos 8 caracteres.', locked: 'Muitas tentativas. Aguarde 30 segundos.', busy: 'Aguarde a resposta anterior.', confirm: 'Enviamos um link de confirmação ao seu e-mail. Confirme e depois entre.', network: 'Sem conexão com o servidor. Tente de novo.' };
  async function afterLogin(r) {
    session = API.getSession();
    if (profile.display_name === 'Atleta' && !profile.tag_locked && r.suggestedName && r.suggestedName !== 'Atleta') await saveProfile({ display_name: r.suggestedName });
    $('#auth-dlg').close();
    toast('Conta conectada');
    renderProfile(); if (curTab === 'social') renderSocial();
    Sync.pushAll();
  }
  async function doAuth(fn) {
    if (authBusy) return;
    setAuthBusy(true);
    $('#auth-err').textContent = '';
    try {
      const r = await fn();
      if (r.error) $('#auth-err').textContent = AUTH_MSG[r.error] || AUTH_MSG.invalid; else await afterLogin(r);
    } catch (e) { $('#auth-err').textContent = 'Não foi possível entrar agora. Tente de novo.'; }
    finally { $('#au-pass').value = ''; setAuthBusy(false); }
  }
  $('#auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    doAuth(() => API.signInEmail({ email: $('#au-email').value.trim(), password: $('#au-pass').value, mode: authMode, hp: $('#au-hp').value }));
  });
  $('#au-google').addEventListener('click', () => doAuth(() => API.signInGoogle()));

  /* ================= Perfil: dados ================= */
  function makeTag(name) {
    const slug = String(name || 'atleta').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'atleta';
    const n = new Uint16Array(1); crypto.getRandomValues(n);
    return slug + '#' + String(1000 + (n[0] % 9000));
  }
  async function loadProfile() {
    let p = await DB.get('profile', 'me');
    if (!p) {
      p = { id: 'me', display_name: 'Atleta', tag: makeTag('atleta'), tag_locked: false, bio: '', focus: 'Hipertrofia', avatar: null, playlist: null, top_tracks: [], spotify: { linked: false, simulated: false }, updated_at: new Date().toISOString(), sync_status: 'pending' };
      await DB.put('profile', p);
    }
    profile = p;
  }
  async function saveProfile(patch) {
    Object.assign(profile, patch, { updated_at: new Date().toISOString(), sync_status: 'pending' });
    await DB.put('profile', profile);
    updateBadge();
  }
  // Valida tipo/MIME real, tamanho, recorta 256×256 e reexporta (remove EXIF/GPS).
  async function processAvatar(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error('Formato não suportado. Use JPEG, PNG ou WebP.');
    if (file.size > 5 * 1024 * 1024) throw new Error('A imagem passa de 5 MB.');
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const is = (a, o) => a.every((b, i) => head[(o || 0) + i] === b);
    if (!(is([0xFF, 0xD8, 0xFF]) || is([0x89, 0x50, 0x4E, 0x47]) || (is([0x52, 0x49, 0x46, 0x46]) && is([0x57, 0x45, 0x42, 0x50], 8)))) throw new Error('O conteúdo do arquivo não é uma imagem válida.');
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { try { bmp = await createImageBitmap(file); } catch (e2) { throw new Error('Não foi possível ler a imagem.'); } }
    if (bmp.width * bmp.height > 50e6) { bmp.close && bmp.close(); throw new Error('Imagem grande demais.'); }
    const S = 256, side = Math.min(bmp.width, bmp.height);
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#15151F'; ctx.fillRect(0, 0, S, S);
    ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, S, S);
    bmp.close && bmp.close();
    let blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (!blob) throw new Error('Falha ao processar a imagem.');
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('Falha ao processar a imagem.')); fr.readAsDataURL(blob); });
  }

  /* ================= Perfil: blocos ================= */
  const myStats = () => Rank.statsMap(workouts);
  function statsBlock() {
    const vol = workouts.reduce((a, w) => a + (w.volume || 0), 0);
    const st = Rank.streakInfo(workouts.map((w) => w.date));
    const s = (l, v, cls, b) => el('div', { class: 'stat' + (b ? ' b' : '') }, el('span', { class: 'label', text: l }), el('span', { class: 'v ' + (cls || ''), text: v }));
    return el('section', { class: 'stats3' }, s('Treinos', String(workouts.length)), s('Volume', tons(vol), 'p'), s('Sequência', st.streak + ' sem', 's', true));
  }
  function recordsBlock(statsByEx) {
    const top = Object.entries(statsByEx).sort((a, b) => b[1].best1RM - a[1].best1RM).slice(0, 5);
    return el('div', { class: 'card' }, top.length
      ? top.map(([n, s]) => el('div', { class: 'rec' }, el('span', { class: 'n', text: n }), el('span', { class: 'num', text: kgFmt(s.bestSet.kg) + ' kg × ' + s.bestSet.reps + '  |  1RM ' + kgFmt(s.best1RM) })))
      : el('p', { class: 'muted', text: 'Nenhum recorde ainda. Salve um treino para ver seus melhores levantamentos.' }));
  }
  const validPl = (pl) => pl && KINDS[pl.kind] && typeof pl.id === 'string' && /^[a-zA-Z0-9]{22}$/.test(pl.id);

  function spotifyBlock(p, editable) {
    const box = el('section', { class: 'card' });
    box.append(el('header', { class: 'sp-head' }, el('div', { class: 'l' }, el('span', { class: 'dot' }), el('span', { class: 'label', text: 'Spotify · Playlist ativa' })), icon('eq', 20)));
    const pl = p.playlist;
    if (pl) {
      const holder = el('div', {});
      const row = el('div', { class: 'sp-card' },
        img(pl.cover || coverSrc(p.color || PURPLE, 3), 'Capa de ' + (pl.title || 'playlist'), 'cover'),
        el('div', { class: 'sp-meta' }, el('div', { class: 't', text: pl.title || KINDS[pl.kind] || 'Spotify' }), el('div', { class: 'muted', text: pl.sub || KINDS[pl.kind] || '' })));
      if (validPl(pl)) {
        row.append(
          el('button', { class: 'sp-open', type: 'button', 'aria-label': 'Abrir no Spotify', onclick: () => { const q = API.parseSpotifyUrl('https://open.spotify.com/' + pl.kind + '/' + pl.id); if (q) window.open(q.url, '_blank', 'noopener,noreferrer'); } }, icon('external', 18)),
          el('button', { class: 'sp-play', type: 'button', 'aria-label': 'Prévia da playlist', onclick: () => {
            if (holder.firstChild) { holder.replaceChildren(); return; }
            holder.append(el('iframe', { class: 'sp-frame', src: 'https://open.spotify.com/embed/' + pl.kind + '/' + pl.id, height: pl.kind === 'track' ? '152' : '352', allow: 'encrypted-media', sandbox: 'allow-scripts allow-same-origin allow-popups', title: 'Prévia do Spotify' }));
          } }, icon('play', 18, true)));
      }
      box.append(row, holder);
      if (!validPl(pl)) box.append(el('p', { class: 'muted', text: 'Dados de teste: sem link para abrir.' }));
    } else box.append(el('p', { class: 'muted', text: editable ? 'Nenhuma playlist vinculada. Cole um link abaixo.' : 'Nenhuma playlist vinculada.' }));

    const tracks = p.top_tracks || [];
    if (tracks.length) {
      box.append(el('ol', { class: 'tracks' }, tracks.slice(0, 3).map((t, i) => el('li', { class: 'track' },
        el('span', { class: 'idx', text: String(i + 1).padStart(2, '0') }),
        img(t.cover || coverSrc(t.color || PURPLE, i + 5), 'Capa de ' + t.name, 'cover'),
        el('div', { class: 'sp-meta' }, el('div', { class: 'nm', text: t.name }), el('div', { class: 'muted', text: t.artist }))))));
      if (editable && profile.spotify && profile.spotify.simulated) box.append(el('p', { class: 'muted', text: 'Simulação local: faixas de teste.' }));
    } else box.append(el('p', { class: 'muted', text: editable ? 'Conecte sua conta para listar as 3 músicas mais ouvidas nos treinos.' : 'Sem faixas para mostrar.' }));

    if (editable) {
      const err = el('p', { class: 'err', role: 'alert' });
      const input = el('input', { class: 'field', type: 'url', maxlength: '200', placeholder: 'https://open.spotify.com/playlist/...', 'aria-label': 'Link do Spotify', autocomplete: 'off', spellcheck: 'false' });
      const link = el('button', { class: 'btn btn-primary', type: 'button', text: 'Vincular' });
      link.addEventListener('click', async () => {
        err.textContent = '';
        const parsed = API.parseSpotifyUrl(input.value);
        if (!parsed) { err.textContent = 'Link inválido. Use um link de playlist, faixa ou álbum em open.spotify.com.'; return; }
        link.disabled = true;
        const meta = await API.fetchOEmbed(parsed);
        link.disabled = false;
        await saveProfile({ playlist: { kind: parsed.kind, id: parsed.id, url: parsed.url, title: (meta && meta.title) || KINDS[parsed.kind] + ' do Spotify', sub: KINDS[parsed.kind], cover: meta ? meta.cover : null } });
        toast(meta ? 'Link vinculado' : 'Vinculado, mas a capa não pôde ser carregada');
        renderProfile();
      });
      const conn = el('button', { class: 'btn wide', type: 'button' }, icon('eq', 18), 'Conectar conta Spotify');
      conn.addEventListener('click', async () => {
        conn.disabled = true;
        try {
          const r = await API.spotifyConnect();
          if (r.mode === 'simulated') { await saveProfile({ top_tracks: r.tracks, spotify: { linked: true, simulated: true } }); toast('Faixas de teste sincronizadas'); renderProfile(); }
        } catch (e) { toast('Não foi possível conectar ao Spotify'); }
        conn.disabled = false;
      });
      box.append(el('p', { class: 'label', text: 'Vincular por link' }), el('div', { class: 'row' }, input, link), err, conn);
      if (pl) {
        const rm = el('button', { class: 'btn-ghost danger', type: 'button', text: 'Remover playlist' });
        confirmTap(rm, 'Confirmar remoção', async () => { await saveProfile({ playlist: null }); renderProfile(); });
        box.append(rm);
      }
    }
    return box;
  }

  function renderProfile() {
    const root = $('#perfil-root');
    const fileIn = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0]; fileIn.value = '';
      if (!f) return;
      try { const data = await processAvatar(f); await saveProfile({ avatar: data }); renderProfile(); toast('Foto atualizada'); }
      catch (e) { toast(e.message || 'Imagem inválida'); }
    });
    const avatar = el('div', { class: 'avatar-wrap' },
      el('button', { class: 'avatar-btn', type: 'button', 'aria-label': 'Alterar foto de perfil', onclick: () => fileIn.click() }, img(profile.avatar || avatarSrc(profile.display_name, PURPLE), 'Foto de perfil', 'avatar')),
      el('span', { class: 'cam' }, icon('camera', 14)));
    const name = el('input', { class: 'pf-name', type: 'text', maxlength: '24', value: profile.display_name, autocomplete: 'off', 'aria-label': 'Nome de exibição' });
    const tagPill = el('button', { class: 'tag-pill', type: 'button', 'aria-label': 'Copiar tag ' + profile.tag, onclick: async () => toast((await copyText(profile.tag)) ? 'Tag copiada' : 'Não foi possível copiar') }, el('span', { text: profile.tag }), icon('copy', 14));
    const bio = el('textarea', { class: 'field', maxlength: '140', rows: '3', 'aria-label': 'Bio', placeholder: 'Bio (até 140 caracteres)' });
    bio.value = profile.bio;
    const cnt = el('span', { class: 'counter num', text: bio.value.length + '/140' });
    bio.addEventListener('input', () => { cnt.textContent = bio.value.length + '/140'; });
    let focus = profile.focus;
    const chips = FOCUS.map((f) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(f === focus), text: f, onclick: () => { focus = f; chips.forEach((c) => c.setAttribute('aria-pressed', String(c.textContent === f))); } }));
    const save = el('button', { class: 'btn btn-primary wide', type: 'button', text: 'Salvar perfil' });
    save.addEventListener('click', async () => {
      const n = name.value.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Atleta';
      const patch = { display_name: n, bio: bio.value.trim().slice(0, 140), focus };
      if (!profile.tag_locked) { patch.tag = makeTag(n); patch.tag_locked = true; }
      await saveProfile(patch);
      renderProfile(); toast('Perfil salvo');
    });
    const account = el('div', { class: 'card' });
    if (session) {
      const out = el('button', { class: 'btn wide', type: 'button' }, icon('logout', 18), 'Sair da conta');
      out.addEventListener('click', async () => { await API.signOut(); session = null; renderProfile(); if (curTab === 'social') renderSocial(); toast('Você saiu da conta'); });
      account.append(el('p', { class: 'muted', text: 'Conta ativa (' + (session.provider === 'google' ? 'Google' : 'e-mail') + '). Dados prontos para sincronizar.' }), out);
    } else {
      account.append(el('p', { class: 'muted', text: 'Modo visitante. Entre para usar ranking, amigos e sincronização.' }), el('button', { class: 'btn btn-primary wide', type: 'button', text: 'Entrar', onclick: openAuth }));
    }
    root.replaceChildren(fileIn,
      el('section', { class: 'card' }, el('div', { class: 'pf-top' }, avatar, el('div', { class: 'pf-id' }, name, tagPill)), bio, cnt,
        el('p', { class: 'label', text: 'Foco principal' }), el('div', { class: 'chips' }, chips), el('div', { class: 'row' }, save)),
      statsBlock(),
      spotifyBlock(profile, true),
      el('h2', { text: 'Recordes' }), recordsBlock(myStats()),
      el('h2', { text: 'Conta' }), account);
  }

  async function openFriend(tag) {
    const p = await API.getPublicProfile(tag);
    if (!p) return toast('Perfil indisponível');
    const stats = {};
    Object.entries(p.lifts).forEach(([n, sessions]) => { const s = Rank.statsFromSessions(sessions); if (s) stats[n] = s; });
    const st = Rank.streakInfo(p.dates || []);
    $('#friend-root').replaceChildren(
      el('div', { class: 'pf-friend' }, img(p.avatar || avatarSrc(p.name, p.color), 'Foto de ' + p.name, 'avatar-lg'),
        el('div', {}, el('h3', { text: p.name }), el('div', { class: 'tagrow' }, el('span', { class: 'tag-pill', text: p.tag }), el('span', { class: 'muted', text: p.focus })),
          el('div', { class: 'muted num', text: 'Sequência: ' + st.streak + ' sem' }))),
      el('p', { class: 'bio', text: p.bio }),
      el('h2', { text: 'Recordes' }), recordsBlock(stats),
      spotifyBlock(p, false));
    const d = $('#friend-dlg'); if (!d.open) d.showModal();
  }

  /* ================= Social: ranking, comparação direta, amigos, feed ================= */
  async function renderSocial() {
    const access = hasAccess();
    $('#sc-gate').hidden = access; $('#sc-body').hidden = !access; $('#sc-demo').hidden = !API.isDemo();
    if (!access) return;
    if (activeSub('social') === 'rank') await renderRankingTab(); else await renderFriends();
  }

  // Séries do usuário por exercício (store `sets`). No modo demonstração, sem dados locais, usa histórico de exemplo.
  async function mySeries(ex) {
    const rec = catalog.find((e) => e.name === ex);
    const rows = rec ? await DB.setsFor(rec.id) : [];
    const by = new Map();
    rows.forEach((r) => { if (!by.has(r.workout_id)) by.set(r.workout_id, { date: r.date, sets: [] }); by.get(r.workout_id).sets.push({ kg: r.kg, reps: r.reps }); });
    let sessions = [...by.values()], cardio = rounds.map((r) => ({ date: r.date, minutes: Rank.cardioMinutes(r) })).filter((c) => c.minutes > 0), example = false;
    if (API.isDemo()) {
      const d = API.demoSelf();
      if (!sessions.length && d.history[ex]) { sessions = d.history[ex]; example = true; }
      if (!cardio.length) { cardio = d.cardio; example = true; }
    }
    return { sessions, cardio, example };
  }
  function myLifts(ex) {
    const real = Rank.sessionsFor(workouts, ex);
    if (real.length || !API.isDemo()) return { lifts: real, example: false };
    const h = API.demoSelf().history[ex];
    return { lifts: h ? h.map((x) => x.sets) : [], example: !!h };
  }
  function myDates() {
    const real = workouts.map((w) => w.date);
    if (real.length || !API.isDemo()) return real;
    return [...new Set(Object.values(API.demoSelf().history).flat().map((s) => s.date))];
  }

  $('#rk-info').append(icon('info', 20));
  $('#rk-info').addEventListener('click', () => $('#rules-dlg').showModal());
  document.querySelectorAll('#rk-mode button').forEach((b) => b.addEventListener('click', () => { rkMode = b.dataset.mode; pressSeg($('#rk-mode'), b); drawRanking(); }));
  $('#rk-ex').addEventListener('change', () => { $('#cmp-ex').value = $('#rk-ex').value; drawRanking(); renderCompare(); });
  $('#cmp-ex').addEventListener('change', () => { $('#rk-ex').value = $('#cmp-ex').value; drawRanking(); renderCompare(); });
  $('#cmp-friend').addEventListener('change', () => { cmpTag = $('#cmp-friend').value; drawRanking(); renderCompare(); });
  document.querySelectorAll('#cmp-metric button').forEach((b) => b.addEventListener('click', () => { cmpMetric = b.dataset.metric; pressSeg($('#cmp-metric'), b); renderCompare(); }));
  $('#cmp-profile').addEventListener('click', () => { if (cmpTag) openFriend(cmpTag); });

  async function renderRankingTab() {
    rkFriends = await API.friendProfiles();
    const names = new Set(Rank.exerciseNames(workouts));
    rkFriends.forEach((f) => Object.keys(f.lifts).forEach((n) => names.add(n)));
    if (API.isDemo()) Object.keys(API.demoSelf().history).forEach((n) => names.add(n));
    const list = [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const prev = $('#rk-ex').value;
    const opts = () => list.map((n) => el('option', { value: n, text: n }));
    $('#rk-ex').replaceChildren(...opts()); $('#cmp-ex').replaceChildren(...opts());
    const mine = Rank.exerciseNames(workouts)[0];
    const pick = list.includes(prev) ? prev : list.includes('Supino reto') ? 'Supino reto' : list.includes(mine) ? mine : list[0];
    if (pick) { $('#rk-ex').value = pick; $('#cmp-ex').value = pick; }
    $('#cmp-friend').replaceChildren(...rkFriends.map((f) => el('option', { value: f.tag, text: f.name })));
    if (!rkFriends.some((f) => f.tag === cmpTag)) cmpTag = rkFriends[0] ? rkFriends[0].tag : null;
    if (cmpTag) $('#cmp-friend').value = cmpTag;
    drawRanking();
    renderCompare();
  }
  function rkRow(e, i, a, b) {
    const left = el('div', { class: 'rk-left' }, el('span', { class: 'rk-pos' + (i === 0 ? ' p1' : i === 1 ? ' p2' : ''), text: '#' + (i + 1) }),
      img(e.avatar, e.name, 'avatar-sm'),
      el('div', { class: 'rk-who' }, el('div', { class: 'n', text: e.me ? 'Você' + (e.example ? ' (exemplo)' : '') : e.name }), el('div', { class: 's', text: '@' + e.tag })));
    const right = el('div', { class: 'rk-val' }, el('div', { class: 'a', text: a }), el('div', { class: 'b', text: b }));
    return e.me ? el('div', { class: 'rk-row me' }, left, right)
      : el('button', { class: 'rk-row' + (e.tag === cmpTag ? ' sel' : ''), type: 'button', 'aria-label': 'Comparar com ' + e.name, onclick: () => selectFriend(e.tag) }, left, right);
  }
  function drawRanking() {
    const box = $('#rk-list');
    $('#rk-pick').hidden = false; $('#rk-ex').hidden = rkMode === 'streak';
    const meAvatar = profile.avatar || avatarSrc(profile.display_name, PURPLE);
    if (rkMode === 'streak') {
      const entries = [{ me: true, name: profile.display_name, tag: profile.tag, avatar: meAvatar, info: Rank.streakInfo(myDates()) }]
        .concat(rkFriends.map((f) => ({ me: false, name: f.name, tag: f.tag, avatar: f.avatar || avatarSrc(f.name, f.color), info: Rank.streakInfo(f.dates || []) })))
        .sort((a, b) => b.info.streak - a.info.streak || b.info.thisWeek - a.info.thisWeek);
      $('#rk-title').textContent = 'Ranking · Sequência';
      $('#rk-chip').textContent = entries.length + ' atletas';
      box.replaceChildren(...entries.map((e, i) => rkRow(e, i, e.info.streak + ' sem', 'Semana ' + e.info.thisWeek + '/' + Rank.STREAK_MIN)));
      return;
    }
    const ex = $('#rk-ex').value;
    $('#rk-title').textContent = 'Ranking' + (ex ? ' · ' + ex : '');
    if (!ex) { $('#rk-chip').textContent = ''; box.replaceChildren(el('p', { class: 'empty', text: 'Sem exercícios para comparar. Salve um treino ou adicione amigos.' })); return; }
    const mine = myLifts(ex);
    const entries = [{ me: true, example: mine.example, name: profile.display_name, tag: profile.tag, avatar: meAvatar, stats: Rank.statsFromSessions(mine.lifts) }]
      .concat(rkFriends.map((f) => ({ me: false, name: f.name, tag: f.tag, avatar: f.avatar || avatarSrc(f.name, f.color), stats: Rank.statsFromSessions(f.lifts[ex] || []) })));
    const ranked = Rank.rank(entries, rkMode);
    $('#rk-chip').textContent = ranked.length + ' atletas';
    if (!ranked.length) { box.replaceChildren(el('p', { class: 'empty', text: 'Ninguém tem registro neste exercício ainda.' })); return; }
    const rows = ranked.map((e, i) => {
      const pts = Number(e.stats.points).toLocaleString('pt-BR') + ' pts', rm = '1RM ' + decimal(kgFmt(e.stats.best1RM)) + ' kg';
      return rkRow(e, i, rkMode === 'points' ? pts : rm, rkMode === 'points' ? rm : pts);
    });
    if (!entries[0].stats) rows.push(el('p', { class: 'empty', text: 'Você ainda não tem registro neste exercício.' }));
    box.replaceChildren(...rows);
  }
  function selectFriend(tag) {
    cmpTag = tag;
    $('#cmp-friend').value = tag;
    drawRanking();
    renderCompare().then(() => { const c = $('#cmp-card'); if (!c.hidden) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  function cmpRing(label, me, fr, fmtv) {
    const d = Rank.delta(me, fr), n = d == null ? null : Math.round(d);
    const text = n == null ? '-' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + '%';
    const max = Math.max(me, fr) || 1;
    return el('div', { class: 'ring-card' },
      Charts.dual({ outer: { value: fr, max, color: BLUE }, inner: { value: me, max, color: '#A855F7' }, center: text, tone: n == null || n === 0 ? '' : n > 0 ? 'up' : 'down', ariaLabel: label + ': você ' + fmtv(me) + ', amigo ' + fmtv(fr) }),
      el('span', { class: 'label', text: label }), el('span', { class: 'sub', text: fmtv(me) + ' vs ' + fmtv(fr) }));
  }
  async function renderCompare() {
    const card = $('#cmp-card'), fr = rkFriends.find((f) => f.tag === cmpTag), ex = $('#cmp-ex').value;
    if (!fr || !ex) { card.hidden = true; return; }
    card.hidden = false;
    const mine = await mySeries(ex);
    if (fr.tag !== cmpTag || ex !== $('#cmp-ex').value) return;
    const starts = Rank.weekStarts(5);
    const wMe = Rank.weekly(mine.sessions, starts), wFr = Rank.weekly((fr.history && fr.history[ex]) || [], starts);
    const pick = cmpMetric === 'volume' ? (w) => w.volume : (w) => w.maxKg;
    const first = fr.name.split(' ')[0];
    $('#cmp-sub').textContent = 'Você vs. @' + fr.tag + ' · ' + ex;
    $('#cmp-bname').textContent = first;
    $('#cmp-card .lg.a').replaceChildren(el('i'), 'Você' + (mine.example ? ' (exemplo)' : ''));
    $('#cmp-chart').replaceChildren(Charts.compare({ labels: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Atual'], a: wMe.map(pick), b: wFr.map(pick),
      ariaLabel: 'Evolução semanal de ' + (cmpMetric === 'volume' ? 'volume' : 'carga máxima') + ' em ' + ex + ': você contra ' + first }));
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const loadMe = Math.max(0, ...wMe.map((w) => w.maxKg || 0)), loadFr = Math.max(0, ...wFr.map((w) => w.maxKg || 0));
    const setsMe = sum(wMe.map((w) => w.sets)), setsFr = sum(wFr.map((w) => w.sets));
    const cMe = Math.round(sum(Rank.cardioWeekly(mine.cardio, starts))), cFr = Math.round(sum(Rank.cardioWeekly(fr.cardio || [], starts)));
    $('#cmp-rings').replaceChildren(
      cmpRing('Carga máx.', loadMe, loadFr, (v) => decimal(kgFmt(v)) + ' kg'),
      cmpRing('Séries', setsMe, setsFr, (v) => String(v)),
      cmpRing('Cardio', cMe, cFr, (v) => v + ' min'));
  }

  async function renderFriends() {
    const s = await API.listSocial();
    const lists = $('#fr-lists');
    if (s.error) { lists.replaceChildren(); $('#feed-list').replaceChildren(); return; }
    const person = (u, acts) => el('div', { class: 'rk-row' },
      el('div', { class: 'rk-left' }, img(avatarSrc(u.name, u.color), u.name, 'avatar-sm'), el('div', { class: 'rk-who' }, el('div', { class: 'n', text: u.name }), el('div', { class: 's', text: '@' + u.tag }))), acts || null);
    const out = [];
    if (s.incoming.length) {
      out.push(el('h2', { text: 'Solicitações recebidas' }), ...s.incoming.map((u) => person(u, el('div', { class: 'acts' },
        el('button', { class: 'btn btn-primary', type: 'button', 'aria-label': 'Aceitar ' + u.name, onclick: async () => { await API.respond(u.tag, true); toast('Amigo adicionado'); renderFriends(); } }, icon('check', 18)),
        el('button', { class: 'btn', type: 'button', 'aria-label': 'Recusar ' + u.name, onclick: async () => { await API.respond(u.tag, false); renderFriends(); } }, icon('x', 18))))));
    }
    if (s.outgoing.length) out.push(el('h2', { text: 'Aguardando resposta' }), ...s.outgoing.map((u) => person(u, el('span', { class: 'muted', text: 'Pendente' }))));
    out.push(el('h2', { text: 'Amigos' }));
    if (!s.friends.length) out.push(el('p', { class: 'empty', text: 'Você ainda não tem amigos. Busque pela tag, como nome#1234.' }));
    s.friends.forEach((u) => {
      const rm = el('button', { class: 'btn-ghost danger', type: 'button', text: 'Remover', 'aria-label': 'Remover ' + u.name });
      confirmTap(rm, 'Confirmar', async () => { await API.removeFriend(u.tag); renderFriends(); });
      out.push(person(u, el('div', { class: 'acts' },
        el('button', { class: 'btn btn-primary', type: 'button', text: 'Comparar', 'aria-label': 'Comparar com ' + u.name, onclick: () => { cmpTag = u.tag; $('[data-group="social"] [data-sub="rank"]').click(); setTimeout(() => { const c = $('#cmp-card'); if (!c.hidden) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 400); } }),
        el('button', { class: 'btn', type: 'button', text: 'Perfil', onclick: () => openFriend(u.tag) }), rm)));
    });
    lists.replaceChildren(...out);
    renderFeed();
  }
  async function renderFeed() {
    const box = $('#feed-list');
    const items = await API.friendFeed();
    if (!items.length) { box.replaceChildren(el('p', { class: 'empty', text: 'Nenhum treino de amigos por enquanto.' })); return; }
    box.replaceChildren(...items.slice(0, 15).map((it) => el('button', { class: 'feed', type: 'button', 'aria-label': 'Abrir perfil de ' + it.name, onclick: () => openFriend(it.tag) },
      el('div', { class: 'feed-head' }, img(it.avatar || avatarSrc(it.name, it.color), it.name, 'avatar-sm'), el('div', {}, el('div', { class: 'n', text: it.name }), el('div', { class: 'd', text: dateTime(it.date) }))),
      el('div', { class: 'sum', text: it.exercises.length + ' exercícios | ' + kgFmt(it.volume) + ' kg' }),
      it.exercises.slice(0, 3).map((e) => el('div', { class: 'ln' }, el('span', { text: e.name }), el('span', { class: 'num', text: kgFmt(e.best.kg) + ' kg × ' + e.best.reps }))))));
  }
  $('#fr-search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('#fr-result');
    const r = await API.searchUser($('#fr-tag').value);
    if (r.error === 'format') { out.replaceChildren(el('p', { class: 'err', text: 'Use o formato nome#1234.' })); return; }
    if (r.error) { out.replaceChildren(); return; }
    if (!r.user) { out.replaceChildren(el('p', { class: 'muted', text: 'Nenhum usuário com essa tag.' })); return; }
    if (r.user.tag.toLowerCase() === profile.tag.toLowerCase()) { out.replaceChildren(el('p', { class: 'muted', text: 'Essa é a sua própria tag.' })); return; }
    const u = r.user;
    const label = { friend: 'Já é amigo', outgoing: 'Solicitação enviada', incoming: 'Quer ser seu amigo', none: null }[r.status];
    const act = label ? el('span', { class: 'muted', text: label }) : el('button', { class: 'btn btn-primary', type: 'button', 'aria-label': 'Enviar solicitação para ' + u.name, onclick: async () => { await API.sendRequest(u.tag); toast('Solicitação enviada'); out.replaceChildren(); $('#fr-tag').value = ''; renderFriends(); } }, icon('userplus', 18), 'Adicionar');
    out.replaceChildren(el('div', { class: 'rk-row' }, el('div', { class: 'rk-left' }, img(avatarSrc(u.name, u.color), u.name, 'avatar-sm'), el('div', { class: 'rk-who' }, el('div', { class: 'n', text: u.name }), el('div', { class: 's', text: '@' + u.tag }))), act));
  });

  /* ================= Treino: catálogo e rascunho ================= */
  let W = loadDraft(), catalog = [];
  function loadDraft() {
    const d = store.get('bunker_draft', null);
    return d && Array.isArray(d.exercises) ? d : { startedAt: null, exercises: [] };
  }
  const saveDraft = () => store.set('bunker_draft', W);
  async function refreshCatalog() {
    catalog = (await DB.getAll('exercises')).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    $('#ex-select').replaceChildren(...catalog.map((e) => el('option', { value: e.id, text: e.name })));
  }
  async function ensureExercise(name) {
    if (!catalog.some((e) => e.name.toLowerCase() === name.toLowerCase())) await DB.put('exercises', { name, base: true });
  }
  const exerciseId = (name) => { const r = catalog.find((e) => e.name.toLowerCase() === String(name).toLowerCase()); return r ? r.id : 'x-' + String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-'); };

  function addToWorkout(name) {
    if (W.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) return false;
    const rec = catalog.find((e) => e.name.toLowerCase() === name.toLowerCase());
    const range = rec && Array.isArray(rec.range) ? rec.range : [8, 12];
    const sessions = Rank.sessionsFor(workouts, name);
    const prev = sessions.length ? sessions[sessions.length - 1] : [];
    const target = P.suggest(sessions, range, name);
    const stats = Rank.statsFromSessions(sessions);
    const n = Math.min(6, Math.max(1, prev.length || 3));
    W.startedAt = W.startedAt || new Date().toISOString();
    W.exercises.push({ name, range, target, prev, best1RM: stats ? stats.best1RM : 0,
      sets: Array.from({ length: n }, () => ({ kg: target ? target.kg : 20, reps: target ? target.reps : range[0], done: false, pr: false })) });
    return true;
  }
  function cycleRange(ex) {
    const i = P.RANGES.findIndex((r) => r[0] === ex.range[0] && r[1] === ex.range[1]);
    ex.range = P.RANGES[(i + 1) % P.RANGES.length].slice();
    ex.target = P.suggest(Rank.sessionsFor(workouts, ex.name), ex.range, ex.name);
    const rec = catalog.find((e) => e.name.toLowerCase() === ex.name.toLowerCase());
    if (rec) { rec.range = ex.range; DB.put('exercises', rec); }
    saveDraft(); renderWorkout();
  }
  function applyTarget(ex) {
    if (!ex.target) return;
    ex.sets.forEach((s) => { if (!s.done) { s.kg = ex.target.kg; s.reps = ex.target.reps; } });
    saveDraft(); renderWorkout(); toast('Meta aplicada às séries pendentes');
  }
  function toggleDone(ex, s) {
    s.done = !s.done;
    if (s.done) {
      s.pr = ex.best1RM > 0 && Rank.est1RM(s.kg, s.reps) > ex.best1RM;
      if (s.pr) toast('Novo recorde de 1RM estimado');
      if (autoRest) startRest(restSec);
    } else s.pr = false;
    saveDraft(); renderWorkout();
  }

  function stepper(unit, value, step, min, max, onSet) {
    const input = el('input', { type: 'number', inputmode: 'decimal', step: String(step), min: String(min), max: String(max), value: String(value), 'aria-label': unit === 'kg' ? 'Carga em kg' : 'Repetições' });
    const clamp = (v) => Math.min(max, Math.max(min, v));
    input.addEventListener('change', () => { const v = parseFloat(input.value.replace(',', '.')); onSet(isNaN(v) ? min : clamp(v)); });
    const sign = (n) => (n > 0 ? '+' : '−') + kgFmt(Math.abs(n));
    return el('div', { class: 'step' },
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Diminuir ' + unit, onclick: () => onSet(clamp(value - step)), text: sign(-step) }),
      el('div', { class: 'val' }, input, el('span', { text: unit })),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Aumentar ' + unit, onclick: () => onSet(clamp(value + step)), text: sign(step) }));
  }
  function renderWorkout() {
    $('#workout-list').replaceChildren(...W.exercises.map((ex, ei) => {
      const range = ex.range || [8, 12], prev = ex.prev || [], t = ex.target;
      const meta = el('div', { class: 'ex-meta' },
        t ? el('button', { class: 'target', type: 'button', 'aria-label': 'Aplicar meta às séries pendentes', onclick: () => applyTarget(ex) },
              el('span', { class: 'num', text: 'Meta ' + kgFmt(t.kg) + ' kg × ' + t.reps }), el('span', { class: 'tag' + (t.kind === 'hold' ? ' tag-hold' : ''), text: t.tag }))
          : el('span', { class: 'nohist', text: 'Sem histórico: defina a primeira marca' }),
        el('button', { class: 'chip sm', type: 'button', 'aria-label': 'Faixa de repetições ' + range[0] + ' a ' + range[1] + '. Toque para alternar', text: range[0] + '–' + range[1], onclick: () => { ex.range = range; cycleRange(ex); } }));
      const sets = ex.sets.map((s, si) => el('div', { class: 'set' + (s.done ? ' done' : '') },
        el('div', { class: 'set-top' },
          el('span', { class: 'set-n num', text: String(si + 1).padStart(2, '0') }),
          el('span', { class: 'prev num', text: 'Ant. ' + (prev[si] ? kgFmt(prev[si].kg) + '×' + prev[si].reps : '—') }),
          s.pr ? el('span', { class: 'pr', text: 'Recorde' }) : null,
          el('button', { class: 'done-btn', type: 'button', 'aria-pressed': String(s.done), 'aria-label': 'Série ' + (si + 1) + ' concluída', onclick: () => toggleDone(ex, s) }, icon('check', 22))),
        el('div', { class: 'steppers' },
          stepper('kg', s.kg, 2.5, 0, Rank.MAX_KG, (v) => { s.kg = v; saveDraft(); renderWorkout(); }),
          stepper('reps', s.reps, 1, 0, Rank.MAX_REPS, (v) => { s.reps = Math.round(v); saveDraft(); renderWorkout(); }))));
      return el('div', { class: 'ex' },
        el('div', { class: 'ex-head' }, el('h3', { text: ex.name }),
          el('button', { class: 'btn-ghost', type: 'button', text: 'Remover', 'aria-label': 'Remover ' + ex.name, onclick: () => { W.exercises.splice(ei, 1); saveDraft(); renderWorkout(); } })),
        meta, sets,
        el('button', { class: 'btn add-set', type: 'button', text: 'Adicionar série', onclick: () => { const p = ex.sets[ex.sets.length - 1] || { kg: 20, reps: range[0] }; ex.sets.push({ kg: p.kg, reps: p.reps, done: false, pr: false }); saveDraft(); renderWorkout(); } }));
    }));
    let vol = 0, done = 0;
    W.exercises.forEach((e) => e.sets.forEach((s) => { if (s.done) { vol += s.kg * s.reps; done++; } }));
    $('#volume').textContent = kgFmt(vol) + ' kg';
    $('#w-save').disabled = done === 0;
  }
  $('#ex-add').addEventListener('click', () => {
    const ex = catalog.find((e) => e.id === $('#ex-select').value);
    if (!ex) return;
    if (!addToWorkout(ex.name)) return toast('Exercício já está no treino');
    saveDraft(); renderWorkout();
  });
  $('#ex-create').addEventListener('click', async () => {
    const inp = $('#ex-new'), name = inp.value.trim().replace(/\s+/g, ' ');
    if (!name) return toast('Digite o nome do exercício');
    let ex = catalog.find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (!ex) { ex = await DB.put('exercises', { name, base: false }); await refreshCatalog(); }
    inp.value = ''; $('#ex-select').value = ex.id;
    if (!addToWorkout(ex.name)) return toast('Exercício já está no treino');
    saveDraft(); renderWorkout();
  });
  // Cada série concluída é gravada na store `sets`, ligada a exercise_id e data.
  $('#w-save').addEventListener('click', async () => {
    const exs = W.exercises.map((e) => ({ name: e.name, sets: e.sets.filter((s) => s.done && s.kg >= 0 && s.kg <= Rank.MAX_KG && s.reps > 0 && s.reps <= Rank.MAX_REPS).map((s) => ({ kg: s.kg, reps: s.reps })) })).filter((e) => e.sets.length);
    if (!exs.length) return;
    const volume = exs.reduce((a, e) => a + e.sets.reduce((b, s) => b + s.kg * s.reps, 0), 0);
    const date = new Date().toISOString();
    const w = await DB.put('workouts', { type: 'workout', date, started_at: W.startedAt, duration_s: Math.round((Date.now() - new Date(W.startedAt).getTime()) / 1000), exercises: exs, volume, sync_status: 'pending' });
    const list = [];
    exs.forEach((e) => { const id = exerciseId(e.name); e.sets.forEach((s, i) => list.push({ id: w.id + ':' + id + ':' + i, exercise_id: id, exercise_name: e.name, workout_id: w.id, date, set_index: i, kg: s.kg, reps: s.reps })); });
    await DB.addSets(list);
    W = { startedAt: null, exercises: [] };
    saveDraft(); renderWorkout(); await loadData(); updateBadge();
    toast('Treino salvo');
    if (session) Sync.pushAll();
  });
  confirmTap($('#w-discard'), 'Confirmar descarte', () => { W = { startedAt: null, exercises: [] }; saveDraft(); renderWorkout(); });

  /* ================= Treino: montar sessão por equipamento ================= */
  const genEquip = new Set(P.EQUIP), genMuscle = new Set();
  $('#gen-open').append(icon('bolt', 18), 'Montar treino');
  function genChips(host, list, selected) {
    host.replaceChildren(...list.map((n) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(selected.has(n)), text: n, onclick: (ev) => {
      if (selected.has(n)) selected.delete(n); else selected.add(n);
      ev.currentTarget.setAttribute('aria-pressed', String(selected.has(n)));
    } })));
  }
  $('#gen-open').addEventListener('click', () => {
    genChips($('#gen-equip'), P.EQUIP, genEquip);
    genChips($('#gen-muscle'), P.MUSCLES, genMuscle);
    $('#gen-hint').textContent = 'Sem foco marcado, a sessão cobre o corpo todo. Exercícios treinados há mais tempo entram primeiro.';
    $('#gen-dlg').showModal();
  });
  $('#gen-go').addEventListener('click', async () => {
    if (!genEquip.size) { $('#gen-hint').textContent = 'Marque ao menos um equipamento.'; return; }
    const last = {};
    workouts.forEach((w) => { const t = new Date(w.date).getTime(); w.exercises.forEach((e) => { last[e.name] = Math.max(last[e.name] || 0, t); }); });
    const names = P.generate([...genEquip], [...genMuscle], last);
    if (!names.length) { $('#gen-hint').textContent = 'Nenhum exercício para essa combinação. Marque mais equipamentos.'; return; }
    for (const n of names) await ensureExercise(n);
    await refreshCatalog();
    const added = names.filter((n) => addToWorkout(n)).length;
    saveDraft(); renderWorkout();
    $('#gen-dlg').close();
    toast(added ? added + ' exercícios adicionados' : 'Esses exercícios já estão no treino');
  });

  /* ================= Descanso (dock recolhível) ================= */
  const dock = $('#dock');
  let rest = null, restSec = Number(store.get('bunker_rest', 90)) || 90, autoRest = store.get('bunker_auto', true) !== false, dockOpen = false;
  $('#dock-chev').append(icon('chevron', 20));
  function updateDock() {
    const on = curTab === 'treino' && !$('#sub-sessao').hidden;
    dock.hidden = !on;
    document.body.classList.toggle('has-dock', on);
    document.body.classList.toggle('dock-open', on && dockOpen);
  }
  function setDockOpen(o) {
    dockOpen = o; dock.dataset.open = String(o);
    $('#dock-bar').setAttribute('aria-expanded', String(o)); $('#dock-panel').hidden = !o;
    updateDock();
  }
  $('#dock-bar').addEventListener('click', () => setDockOpen(!dockOpen));
  function dockUI(phase, alert, text) {
    dock.dataset.phase = phase; dock.dataset.alert = String(alert);
    $('#dock-time').textContent = text; $('#dock-stop').disabled = phase === 'idle';
  }
  function startRest(sec) {
    if (rest) rest.stop();
    restSec = sec; store.set('bunker_rest', sec);
    rest = new Engine({
      phases: [{ type: 'rest', label: 'Descanso', ms: sec * 1000, alert: true }],
      onTick: (t) => dockUI('rest', t.alert, fmt(t.remaining)),
      onDone: () => { dockUI('idle', false, '00:00'); rest = null; toast('Descanso concluído'); }
    });
    rest.start();
  }
  const stopRest = () => { if (rest) rest.stop(); rest = null; dockUI('idle', false, '00:00'); };
  document.querySelectorAll('[data-rest]').forEach((b) => b.addEventListener('click', () => startRest(parseInt(b.dataset.rest, 10))));
  $('#dock-stop').addEventListener('click', stopRest);
  const autoBtn = $('#dock-auto');
  autoBtn.setAttribute('aria-pressed', String(autoRest));
  autoBtn.addEventListener('click', () => { autoRest = !autoRest; store.set('bunker_auto', autoRest); autoBtn.setAttribute('aria-pressed', String(autoRest)); });

  /* ================= Treino: desempenho (gráficos) ================= */
  $('#pf-ex').addEventListener('change', drawPerformance);
  document.querySelectorAll('#pf-metric button').forEach((b) => b.addEventListener('click', () => { pfMetric = b.dataset.metric; pressSeg($('#pf-metric'), b); drawPerformance(); }));

  function renderPerformance() {
    const names = Rank.exerciseNames(workouts).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const sel = $('#pf-ex'), prev = sel.value;
    sel.replaceChildren(...names.map((n) => el('option', { value: n, text: n })));
    if (names.includes(prev)) sel.value = prev;
    drawPerformance();
    drawWeekRings();
  }
  async function sessionsOf(name) {
    const rec = catalog.find((e) => e.name === name);
    const rows = rec ? await DB.setsFor(rec.id) : [];
    const by = new Map();
    rows.forEach((r) => { if (!by.has(r.workout_id)) by.set(r.workout_id, { date: r.date, sets: [] }); by.get(r.workout_id).sets.push({ kg: r.kg, reps: r.reps }); });
    return [...by.values()];
  }
  const deltaTip = (cur, prev) => {
    const d = Rank.delta(cur, prev);
    if (d == null) return { text: 'Primeira sessão' };
    return { text: (d > 0 ? '+' : d < 0 ? '−' : '') + decimal(Math.abs(d)) + '% vs sessão anterior', tone: d > 0 ? 'up' : d < 0 ? 'down' : '' };
  };
  async function drawPerformance() {
    const box = $('#pf-chart'), name = $('#pf-ex').value;
    $('#pf-ex').hidden = pfMetric === 'cardio' || !name;
    let points = [], title = '', sub = '', value = '';
    if (pfMetric === 'cardio') {
      const rs = rounds.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => ({ r, m: Rank.cardioMinutes(r) })).filter((x) => x.m > 0).slice(-20);
      title = 'Cardio / Rounds'; sub = 'Minutos de ação por sessão';
      points = rs.map((x, i) => ({ label: shortDate(x.r.date), value: x.m, aria: shortDate(x.r.date) + ': ' + x.m + ' minutos',
        tip: [dateTime(x.r.date), decimal(x.m) + ' min | ' + x.r.completed_rounds + '/' + x.r.rounds + ' rounds', deltaTip(x.m, i ? rs[i - 1].m : 0)] }));
      if (points.length) value = decimal(points[points.length - 1].value) + ' min';
    } else if (!name) {
      box.replaceChildren(el('p', { class: 'empty', text: 'Salve treinos para ver a evolução por exercício.' }));
      $('#pf-title').textContent = 'Desempenho'; $('#pf-sub').textContent = ''; $('#pf-value').textContent = '';
      return;
    } else {
      const ms = Rank.sessionMetrics(await sessionsOf(name)).slice(-20);
      if (name !== $('#pf-ex').value) return;
      if (pfMetric === 'load') {
        title = 'Carga máxima'; sub = name;
        points = ms.map((m, i) => ({ label: shortDate(m.date), value: m.maxKg, aria: shortDate(m.date) + ': ' + m.maxKg + ' kg',
          tip: [dateTime(m.date), 'Carga ' + decimal(m.maxKg) + ' kg × ' + m.repsAtMax + ' reps', deltaTip(m.maxKg, i ? ms[i - 1].maxKg : 0)] }));
        if (points.length) value = decimal(points[points.length - 1].value) + ' kg';
      } else {
        title = 'Séries / Volume total'; sub = name;
        points = ms.map((m, i) => ({ label: shortDate(m.date), value: m.volume, aria: shortDate(m.date) + ': ' + m.volume + ' kg de volume',
          tip: [dateTime(m.date), m.sets + ' séries | ' + Number(m.volume).toLocaleString('pt-BR') + ' kg', deltaTip(m.volume, i ? ms[i - 1].volume : 0)] }));
        if (points.length) value = Number(points[points.length - 1].value).toLocaleString('pt-BR') + ' kg';
      }
    }
    $('#pf-title').textContent = title; $('#pf-sub').textContent = sub; $('#pf-value').textContent = value;
    box.replaceChildren(Charts.area({ points, ariaLabel: title + (sub ? ' de ' + sub : '') + '. Toque em um ponto para ver os detalhes.' }));
  }

  function drawWeekRings() {
    const ws = Rank.weekSummary(workouts, rounds), goal = store.get('bunker_goal', 40);
    const dot = (color, name, v) => { const i = el('i'); i.style.background = color; return el('span', {}, i, el('em', { text: name }), el('b', { text: v })); };
    const total = ws.strength + ws.cardio;
    const card1 = el('div', { class: 'ring-card' }, el('span', { class: 'label', text: 'Força vs Cardio' }),
      Charts.donut({ size: 'lg', segments: [{ value: ws.strength, color: PURPLE }, { value: ws.cardio, color: BLUE }], center: total ? Math.round((ws.strength / total) * 100) + '%' : '0%', ariaLabel: 'Esta semana: ' + ws.strength + ' minutos de força e ' + ws.cardio + ' de cardio' }),
      el('div', { class: 'ring-legend' }, dot(PURPLE, 'Força', ws.strength + ' min'), dot(BLUE, 'Cardio', ws.cardio + ' min')));
    const entries = Object.entries(ws.by).sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 4), others = entries.slice(4).reduce((a, [, n]) => a + n, 0);
    const segs = top.map(([n, v], i) => ({ name: n, value: v, color: RING_COLORS[i] }));
    if (others) segs.push({ name: 'Outros', value: others, color: RING_COLORS[4] });
    const pct = Math.round((ws.sets / goal) * 100);
    const goalBtn = el('button', { class: 'chip sm', type: 'button', 'aria-label': 'Meta semanal de ' + goal + ' séries. Toque para alterar', text: 'Meta ' + goal, onclick: () => { const g = [20, 30, 40, 50, 60]; store.set('bunker_goal', g[(g.indexOf(goal) + 1) % g.length] || 40); drawWeekRings(); } });
    const card2 = el('div', { class: 'ring-card' }, el('span', { class: 'label', text: 'Séries da semana' }),
      Charts.donut({ size: 'lg', segments: segs, center: pct + '%', tone: pct >= 100 ? 'up' : '', ariaLabel: ws.sets + ' séries concluídas, ' + pct + '% da meta semanal' }),
      el('div', { class: 'ring-legend' }, segs.length ? segs.map((s) => dot(s.color, s.name, String(s.value))) : [el('span', {}, el('em', { text: 'Nenhuma série esta semana' }))]),
      goalBtn);
    $('#pf-rings').replaceChildren(card1, card2);
  }

  /* ================= Rounds / Cardio ================= */
  const PRESETS = [
    { name: '3×2m Boxe', rounds: 3, work: 120, rest: 60 },
    { name: '3×3m Pro', rounds: 3, work: 180, rest: 60 },
    { name: '30s/30s Saco', rounds: 10, work: 30, rest: 30 }
  ];
  let cfg = PRESETS[0], eng = null, sess = null;
  const rc = $('#r-card');
  function rUI(phase, alert, label, time, prog, round) {
    rc.dataset.phase = phase; rc.dataset.alert = String(alert);
    $('#r-label').textContent = label; $('#r-time').textContent = time;
    $('#r-bar').style.width = (prog * 100).toFixed(1) + '%';
    $('#r-round').textContent = round;
  }
  function setCfg(c) {
    cfg = c;
    $('#c-rounds').value = c.rounds; $('#c-work').value = c.work; $('#c-rest').value = c.rest;
    document.querySelectorAll('#presets .btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.name === c.name)));
    $('#r-summary').textContent = c.rounds + ' rounds de ' + fmt(c.work * 1000) + ', descanso ' + fmt(c.rest * 1000);
    rUI('idle', false, 'Pronto', fmt(c.work * 1000), 0, '');
  }
  $('#presets').replaceChildren(...PRESETS.map((p) => el('button', { class: 'btn', type: 'button', 'data-name': p.name, 'aria-pressed': 'false', text: p.name, onclick: () => setCfg(p) })));
  $('#c-apply').addEventListener('click', () => {
    const num = (id, d, lo, hi) => Math.min(hi, Math.max(lo, parseInt($(id).value, 10) || d));
    setCfg({ name: 'Personalizado', rounds: num('#c-rounds', 3, 1, 99), work: num('#c-work', 120, 5, 3600), rest: num('#c-rest', 60, 0, 3600) });
  });
  function lock(on) { $('#r-config').disabled = on; $('#r-stop').disabled = !on; }
  async function endSession(finished) {
    if (eng) eng.stop();
    const s = sess; eng = null; sess = null;
    $('#r-main').textContent = 'Iniciar';
    lock(false); setCfg(cfg);
    if (!s) return;
    if (finished) s.completed = cfg.rounds;
    if (s.completed > 0) {
      const rec = { type: 'rounds', exercise_id: DB.CARDIO_ID, date: s.start, preset: cfg.name, rounds: cfg.rounds, work_s: cfg.work, rest_s: cfg.rest, completed_rounds: s.completed, finished: !!finished, duration_s: Math.round((Date.now() - new Date(s.start).getTime()) / 1000), sync_status: 'pending' };
      rec.minutes = Rank.cardioMinutes(rec);
      await DB.put('rounds', rec);
      await loadData(); updateBadge();
      toast(finished ? 'Sessão concluída e salva' : 'Sessão salva');
    } else toast('Sessão descartada (nenhum round concluído)');
  }
  $('#r-main').addEventListener('click', () => {
    Sound.init();
    const btn = $('#r-main');
    if (!eng) {
      sess = { start: new Date().toISOString(), completed: 0, lastType: null };
      eng = new Engine({
        phases: roundPhases(cfg),
        onPhase: (p) => {
          if (sess.lastType === 'work') sess.completed++;
          sess.lastType = p.type;
          $('#r-label').textContent = p.label;
          $('#r-round').textContent = (p.type === 'work' ? 'Ação ' : 'Descanso ') + fmt(p.ms);
        },
        onTick: (t) => rUI(t.phase.type, t.alert, t.phase.label, fmt(t.remaining), t.progress, $('#r-round').textContent),
        onDone: () => { rUI('idle', false, 'Concluído', '00:00', 1, ''); endSession(true); }
      });
      lock(true); btn.textContent = 'Pausar'; eng.start();
    } else if (eng.state === 'running') { eng.pause(); btn.textContent = 'Continuar'; }
    else if (eng.state === 'paused') { eng.resume(); btn.textContent = 'Pausar'; }
  });
  $('#r-stop').addEventListener('click', () => endSession(false));

  /* ================= Histórico ================= */
  async function renderHistory() {
    const [ws, rs] = await Promise.all([DB.getAll('workouts'), DB.getAll('rounds')]);
    const all = ws.concat(rs).sort((a, b) => (a.date < b.date ? 1 : -1));
    const list = $('#hist-list');
    if (!all.length) { list.replaceChildren(el('p', { class: 'empty', text: 'Nenhum registro ainda. Salve um treino ou conclua uma sessão de rounds para vê-lo aqui.' })); return; }
    list.replaceChildren(...all.map((r) => {
      const isW = r.type === 'workout';
      const sum = isW ? r.exercises.length + ' exercícios, ' + kgFmt(r.volume) + ' kg de volume' : r.completed_rounds + '/' + r.rounds + ' rounds de ' + fmt(r.work_s * 1000) + ', descanso ' + fmt(r.rest_s * 1000);
      const body = el('div', { class: 'body', hidden: true });
      if (isW) r.exercises.forEach((e) => { body.append(el('h4', { text: e.name })); e.sets.forEach((s, i) => body.append(el('p', { text: (i + 1) + '. ' + kgFmt(s.kg) + ' kg × ' + s.reps }))); });
      else body.append(el('p', { text: r.finished ? 'Sessão completa' : 'Encerrada antes do fim' }));
      body.append(el('p', { text: 'Duração ' + fmt((r.duration_s || 0) * 1000) + '  |  Sync: ' + r.sync_status }));
      const del = el('button', { class: 'btn-ghost danger', type: 'button', text: 'Excluir' });
      confirmTap(del, 'Confirmar exclusão', async () => { await DB.remove(isW ? 'workouts' : 'rounds', r.id); if (isW) await DB.removeSetsOfWorkout(r.id); await loadData(); renderHistory(); updateBadge(); });
      body.append(del);
      const head = el('button', { type: 'button', 'aria-expanded': 'false' }, el('div', { class: 't', text: isW ? 'Treino de musculação' : 'Rounds: ' + r.preset }), el('div', { class: 'd', text: dateTime(r.date) }), el('div', { class: 'd', text: sum }));
      head.addEventListener('click', () => { body.hidden = !body.hidden; head.setAttribute('aria-expanded', String(!body.hidden)); });
      return el('article', { class: 'hist' }, head, body);
    }));
  }

  /* ================= Boot ================= */
  (async function init() {
    try {
      await DB.seed(); await refreshCatalog();
      for (const e of P.CATALOG) await ensureExercise(e.name);
      await refreshCatalog(); await DB.backfillSets(); await loadProfile(); await loadData();
      await API.init(); session = API.getSession();
      Sync.configure({ url: 'https://tymlptebtyxvesxzmwvc.supabase.co/rest/v1/', anonKey: 'sb_publishable__Gt-pkfnCV1G42lf_SHMDA_iqwICYaZ', getToken: API.getSyncToken });
      const cb = await API.spotifyCallback();
      if (cb && cb.ok) { const tracks = await API.spotifyTopTracks(); if (tracks.length) await saveProfile({ top_tracks: tracks, spotify: { linked: true, simulated: false } }); showTab('perfil'); toast('Spotify conectado'); }
      else if (cb && cb.error) toast('Não foi possível conectar ao Spotify');
    } catch (e) { toast('Armazenamento local indisponível neste navegador'); }
    renderWorkout(); setCfg(PRESETS[0]); updateBadge(); updateDock();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* sem SW: segue online */ });
  })();
})();
