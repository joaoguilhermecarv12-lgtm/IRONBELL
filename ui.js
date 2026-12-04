// Helpers de DOM seguros. Todo texto dinâmico entra via textContent / nós de texto.
const BunkerUI = (() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const k in (attrs || {})) {
      const v = attrs[k];
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) n.append(c); });
    return n;
  }
  function svgEl(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  const ICONS = {
    copy: ['M8 8h11v11H8z', 'M5 16V5h11'],
    camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'],
    music: ['M9 18V6l10-2v12', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 'M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
    play: ['M8 5v14l11-7z'],
    external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v6H4V6h6'],
    userplus: ['M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M19 8v6', 'M16 11h6'],
    check: ['M5 12.5l4.5 4.5L19 7.5'],
    x: ['M6 6l12 12', 'M18 6L6 18'],
    trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
    info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5', 'M12 8h.01'],
    lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
    search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
    logout: ['M10 4H5v16h5', 'M15 8l4 4-4 4', 'M19 12H9'],
    chevron: ['M6 15l6-6 6 6'],
    wand: ['M4 20L15 9', 'M15 9l2-4 2 4 4 2-4 2-2 4-2-4z']
  };
  function icon(name, size) {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: size || 20, height: size || 20, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    (ICONS[name] || []).forEach((d) => s.append(svgEl('path', { d })));
    return s;
  }
  function googleG() {
    const s = svgEl('svg', { viewBox: '0 0 48 48', width: 20, height: 20, 'aria-hidden': 'true' });
    [['#EA4335', 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'],
      ['#4285F4', 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'],
      ['#FBBC05', 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'],
      ['#34A853', 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z']
    ].forEach(([fill, d]) => s.append(svgEl('path', { fill, d })));
    return s;
  }

  // Imagens geradas localmente (conteúdo confiável; o texto do usuário é reduzido a 1 caractere [A-Z0-9?]).
  const okColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#FF5A1F');
  function avatarSrc(name, color) {
    const m = /[\p{L}\p{N}]/u.exec(String(name || ''));
    const ch = m && /[A-Za-z0-9]/.test(m[0]) ? m[0].toUpperCase() : '?';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#181B22"/><rect width="96" height="4" fill="' + okColor(color) + '"/><text x="48" y="63" text-anchor="middle" font-family="monospace" font-size="44" font-weight="700" fill="#F3F4F6">' + ch + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function coverSrc(color, seed) {
    const c = okColor(color);
    let r = (Number(seed) || 1) * 9301 + 49297, bars = '';
    for (let i = 0; i < 8; i++) {
      r = (r * 9301 + 49297) % 233280;
      const h = 20 + Math.floor((r / 233280) * 56);
      bars += '<rect x="' + (10 + i * 10) + '" y="' + (86 - h) + '" width="6" height="' + h + '" fill="' + c + '"/>';
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#181B22"/>' + bars + '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  // Só aceita data: de imagem (geradas/processadas aqui) ou https dos CDNs oficiais do Spotify.
  function safeSrc(src) {
    if (typeof src !== 'string') return null;
    if (/^data:image\/(webp|jpeg|png|svg\+xml)[;,]/.test(src)) return src;
    try {
      const u = new URL(src);
      if (u.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(u.hostname)) return u.href;
    } catch (e) { /* inválida */ }
    return null;
  }
  function img(src, alt, cls) {
    const i = el('img', { class: cls || '', alt: alt || '', decoding: 'async', referrerpolicy: 'no-referrer' });
    const s = safeSrc(src);
    if (s) i.src = s;
    return i;
  }


  // Gráficos SVG puros. pts: [{label, value}]. kind: 'line' | 'bar'.
  function chart(kind, pts, label) {
    const W = 320, H = 150, L = 38, R = 8, T = 10, B = 22;
    const s = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': label });
    const txt = (x, y, t, anchor) => { const n = svgEl('text', { x, y, 'text-anchor': anchor, class: 'c-lbl' }); n.textContent = t; return n; };
    if (!pts.length) { s.append(txt(W / 2, H / 2, 'Sem dados ainda', 'middle')); return s; }
    const vals = pts.map((p) => p.value);
    let lo = kind === 'bar' ? 0 : Math.min(...vals), hi = Math.max(...vals);
    if (kind !== 'bar') { const pad = (hi - lo) * 0.15 || hi * 0.1 || 1; lo = Math.max(0, lo - pad); hi += pad; }
    if (hi === lo) hi = lo + 1;
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const span = W - L - R, n = pts.length;
    const px = pts.map((p, i) => (kind === 'bar' ? L + ((i + 0.5) * span) / n : L + (n === 1 ? span / 2 : (i * span) / (n - 1))));
    [lo, (lo + hi) / 2, hi].forEach((v) => {
      s.append(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'c-grid' }), txt(L - 5, y(v) + 3, String(Math.round(v)), 'end'));
    });
    if (kind === 'bar') {
      const bw = Math.min(22, (span / n) * 0.6);
      pts.forEach((p, i) => s.append(svgEl('rect', { x: px[i] - bw / 2, y: y(p.value), width: bw, height: Math.max(1, y(lo) - y(p.value)), class: 'c-bar' })));
    } else {
      s.append(svgEl('polyline', { points: pts.map((p, i) => px[i].toFixed(1) + ',' + y(p.value).toFixed(1)).join(' '), class: 'c-line' }));
      pts.forEach((p, i) => s.append(svgEl('circle', { cx: px[i], cy: y(p.value), r: i === n - 1 ? 4 : 2.5, class: i === n - 1 ? 'c-dot last' : 'c-dot' })));
    }
    s.append(txt(px[0], H - 6, pts[0].label, n === 1 ? 'middle' : 'start'));
    if (n > 1) s.append(txt(px[n - 1], H - 6, pts[n - 1].label, 'end'));
    return s;
  }

  let toastT;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2400);
  }
  function confirmTap(btn, armedLabel, fn) {
    const orig = btn.textContent;
    let armed = false, t;
    btn.addEventListener('click', () => {
      if (!armed) {
        armed = true; btn.textContent = armedLabel;
        t = setTimeout(() => { armed = false; btn.textContent = orig; }, 3000);
      } else { clearTimeout(t); armed = false; btn.textContent = orig; fn(); }
    });
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* tenta fallback */ }
    try {
      const ta = el('textarea', { class: 'sr-only', 'aria-hidden': 'true' });
      ta.value = text; document.body.append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  const kg = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const shortDate = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  const dateTime = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  return Object.freeze({ el, icon, googleG, avatarSrc, coverSrc, img, chart, toast, confirmTap, copyText, kg, shortDate, dateTime });
})();
