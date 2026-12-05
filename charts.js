// Gráficos em SVG nativo (sem bibliotecas). Todo elemento é criado com createElementNS / createElement
// e todo texto entra via textContent. Cores e traços ficam em style.css (classes c-*, cmp-*, ring-*).
const BunkerCharts = (() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  let seq = 0;
  const f = (n) => Math.round(n * 10) / 10;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function S(tag, attrs, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const k in (attrs || {})) n.setAttribute(k, attrs[k]);
    kids.forEach((c) => { if (c) n.append(c); });
    return n;
  }
  function H(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function txt(x, y, t, anchor, cls) {
    const n = S('text', { x: f(x), y: f(y), 'text-anchor': anchor || 'start', class: cls || 'c-lbl' });
    n.textContent = t;
    return n;
  }
  const axis = (v) => String(Math.abs(v) >= 100 ? Math.round(v) : f(v)).replace('.', ',');

  // Curva suave (Catmull-Rom convertida em Bézier) sem ultrapassar os valores vizinhos.
  function smooth(P) {
    if (!P.length) return '';
    let d = 'M' + f(P[0].x) + ' ' + f(P[0].y);
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      const lo = Math.min(p1.y, p2.y), hi = Math.max(p1.y, p2.y);
      const c1y = clamp(p1.y + (p2.y - p0.y) / 6, lo, hi), c2y = clamp(p2.y - (p3.y - p1.y) / 6, lo, hi);
      d += ' C' + f(p1.x + (p2.x - p0.x) / 6) + ' ' + f(c1y) + ' ' + f(p2.x - (p3.x - p1.x) / 6) + ' ' + f(c2y) + ' ' + f(p2.x) + ' ' + f(p2.y);
    }
    return d;
  }

  /* ---------- Linha/área com pontos interativos ----------
     o.points: [{ label, value, tip: [string | {text, tone:'up'|'down'}], aria }] */
  function area(o) {
    const pts = o.points || [], W = 320, Ht = o.height || 170, L = 38, R = 12, T = 14, B = 26;
    const wrap = H('div', 'chart-box');
    const svg = S('svg', { viewBox: '0 0 ' + W + ' ' + Ht, class: 'chart', role: 'group', 'aria-label': o.ariaLabel || 'Gráfico de desempenho' });
    wrap.append(svg);
    if (!pts.length) { svg.append(txt(W / 2, Ht / 2, 'Sem dados ainda', 'middle')); return wrap; }

    const vals = pts.map((p) => p.value);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.25 || hi * 0.15 || 1;
    lo = Math.max(0, lo - pad); hi += pad;
    const span = W - L - R, n = pts.length;
    const X = (i) => L + (n === 1 ? span / 2 : (i * span) / (n - 1));
    const Y = (v) => T + (Ht - T - B) * (1 - (v - lo) / (hi - lo));
    const P = pts.map((p, i) => ({ x: X(i), y: Y(p.value) }));
    const id = 'ga' + (++seq);

    svg.append(S('defs', {}, S('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' },
      S('stop', { offset: '0%', 'stop-color': '#8B5CF6', 'stop-opacity': '0.5' }),
      S('stop', { offset: '100%', 'stop-color': '#38BDF8', 'stop-opacity': '0.02' }))));
    [lo, (lo + hi) / 2, hi].forEach((v) => svg.append(S('line', { x1: L, x2: W - R, y1: f(Y(v)), y2: f(Y(v)), class: 'c-grid' }), txt(L - 6, Y(v) + 3, axis(v), 'end')));
    const line = smooth(P);
    if (n > 1) svg.append(S('path', { d: line + ' L' + f(P[n - 1].x) + ' ' + f(Ht - B) + ' L' + f(P[0].x) + ' ' + f(Ht - B) + ' Z', fill: 'url(#' + id + ')' }));
    svg.append(S('path', { d: line, class: 'c-line', fill: 'none' }));
    const guide = S('line', { x1: 0, x2: 0, y1: T, y2: Ht - B, class: 'c-guide off' });
    svg.append(guide);

    const tip = H('div', 'chart-tip');
    wrap.append(tip);
    const dots = [];
    function select(i) {
      dots.forEach((d, j) => { d.setAttribute('class', j === i ? 'c-dot on' : 'c-dot'); d.setAttribute('r', j === i ? '5.5' : '3.5'); });
      guide.setAttribute('x1', f(P[i].x)); guide.setAttribute('x2', f(P[i].x)); guide.setAttribute('class', 'c-guide');
      const lines = (pts[i].tip || [pts[i].label]).map((t, k) => {
        const item = typeof t === 'string' ? { text: t } : t;
        return H('span', 'tip-l' + (k === 0 ? ' tip-h' : '') + (item.tone ? ' tip-' + item.tone : ''), item.text);
      });
      tip.replaceChildren(...lines);
    }
    pts.forEach((p, i) => {
      const dot = S('circle', { cx: f(P[i].x), cy: f(P[i].y), r: '3.5', class: 'c-dot' });
      const hit = S('circle', { cx: f(P[i].x), cy: f(P[i].y), r: '14', class: 'c-hit', tabindex: '0', role: 'button', 'aria-label': p.aria || p.label + ': ' + axis(p.value) });
      hit.addEventListener('click', () => select(i));
      hit.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); } });
      dots.push(dot); svg.append(dot, hit);
    });
    svg.append(txt(P[0].x, Ht - 7, pts[0].label, n === 1 ? 'middle' : 'start'));
    if (n > 1) svg.append(txt(P[n - 1].x, Ht - 7, pts[n - 1].label, 'end'));
    select(n - 1);
    wrap.select = select;
    return wrap;
  }

  /* ---------- Duas linhas sobrepostas (você x amigo) ----------
     o.labels: rótulos do eixo X; o.a (você, roxo) e o.b (amigo, azul): números ou null por posição. */
  function compare(o) {
    const W = 320, Ht = 150, L = 36, R = 14, T = 12, B = 24, labels = o.labels || [];
    const wrap = H('div', 'chart-box');
    const svg = S('svg', { viewBox: '0 0 ' + W + ' ' + Ht, class: 'chart', role: 'img', 'aria-label': o.ariaLabel || 'Comparação' });
    wrap.append(svg);
    const all = (o.a || []).concat(o.b || []).filter((v) => v != null);
    if (!all.length) { svg.append(txt(W / 2, Ht / 2, 'Sem dados ainda', 'middle')); return wrap; }
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = (hi - lo) * 0.25 || hi * 0.15 || 1;
    lo = Math.max(0, lo - pad); hi += pad;
    const n = labels.length, span = W - L - R;
    const X = (i) => L + (n === 1 ? span / 2 : (i * span) / (n - 1));
    const Y = (v) => T + (Ht - T - B) * (1 - (v - lo) / (hi - lo));
    [lo, (lo + hi) / 2, hi].forEach((v) => svg.append(S('line', { x1: L, x2: W - R, y1: f(Y(v)), y2: f(Y(v)), class: 'c-grid' }), txt(L - 6, Y(v) + 3, axis(v), 'end')));
    [['b', o.b, 'cmp-b'], ['a', o.a, 'cmp-a']].forEach(([, arr, cls]) => {
      const P = (arr || []).map((v, i) => (v == null ? null : { x: X(i), y: Y(v) })).filter(Boolean);
      if (!P.length) return;
      if (P.length > 1) svg.append(S('path', { d: smooth(P), class: 'c-cmp ' + cls, fill: 'none' }));
      P.forEach((p, i) => svg.append(S('circle', { cx: f(p.x), cy: f(p.y), r: i === P.length - 1 ? '4' : '2.5', class: 'c-pt ' + cls })));
    });
    labels.forEach((l, i) => svg.append(txt(X(i), Ht - 7, l, i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle')));
    return wrap;
  }

  /* ---------- Anéis ---------- */
  function ringShell(cls, ariaLabel, center, tone) {
    const wrap = H('div', 'ring ' + (cls || ''));
    const svg = S('svg', { viewBox: '0 0 64 64', class: 'ring-svg', role: 'img', 'aria-label': ariaLabel || '' });
    wrap.append(svg, H('span', 'ring-c num' + (tone ? ' ' + tone : ''), center));
    return { wrap, g: svg.appendChild(S('g', { transform: 'rotate(-90 32 32)' })) };
  }
  const track = (r) => S('circle', { cx: 32, cy: 32, r, fill: 'none', stroke: '#1E1E2E', 'stroke-width': 5 });

  // o.segments: [{ value, color }]; o.center: texto central.
  function donut(o) {
    const { wrap, g } = ringShell(o.size === 'lg' ? 'lg' : '', o.ariaLabel, o.center, o.tone);
    const C = 2 * Math.PI * 24, segs = (o.segments || []).filter((s) => s.value > 0), total = segs.reduce((a, s) => a + s.value, 0);
    g.append(track(24));
    let acc = 0;
    segs.forEach((s) => {
      const len = (C * s.value) / total, gap = segs.length > 1 ? 1.5 : 0;
      g.append(S('circle', { cx: 32, cy: 32, r: 24, fill: 'none', stroke: s.color, 'stroke-width': 5, 'stroke-dasharray': f(Math.max(0, len - gap)) + ' ' + f(C), 'stroke-dashoffset': f(-acc) }));
      acc += len;
    });
    return wrap;
  }
  // Anel duplo: externo = amigo, interno = você. Cada arco = valor / máximo do par.
  function dual(o) {
    const { wrap, g } = ringShell('', o.ariaLabel, o.center, o.tone);
    [[24, o.outer], [18, o.inner]].forEach(([r, s]) => {
      g.append(track(r));
      if (!s || !(s.value > 0)) return;
      const C = 2 * Math.PI * r, frac = clamp(s.value / (s.max || s.value), 0, 1);
      g.append(S('circle', { cx: 32, cy: 32, r, fill: 'none', stroke: s.color, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': f(C * frac) + ' ' + f(C) }));
    });
    return wrap;
  }

  return Object.freeze({ area, compare, donut, dual });
})();
