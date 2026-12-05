(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') node.className = String(v);
        else if (k === 'text') node.textContent = String(v);
        else if (k === 'hidden') node.hidden = Boolean(v);
        else if (k === 'disabled') node.disabled = Boolean(v);
        else if (k === 'value') node.value = String(v);
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, v === true ? '' : String(v));
        }
      }
    }
    const append = (item) => {
      if (item === undefined || item === null || item === false) return;
      if (Array.isArray(item)) {
        item.forEach(append);
      } else if (item instanceof Node) {
        node.appendChild(item);
      } else {
        node.appendChild(document.createTextNode(String(item)));
      }
    };
    children.forEach(append);
    return node;
  }

  function svgEl(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    children.forEach((c) => { if (c instanceof Node) node.appendChild(c); });
    return node;
  }

  const ICONS = {
    leaderboard: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('rect', { x: 3, y: 11, width: 4, height: 9, rx: 1 }),
      svgEl('rect', { x: 10, y: 5, width: 4, height: 15, rx: 1 }),
      svgEl('rect', { x: 17, y: 8, width: 4, height: 12, rx: 1 })),
    group: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' },
      svgEl('circle', { cx: 9, cy: 8, r: 3.2 }),
      svgEl('path', { d: 'M3 19c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5' }),
      svgEl('circle', { cx: 17, cy: 9, r: 2.4 }),
      svgEl('path', { d: 'M16.5 13.8c2.2.3 4 1.8 4.5 4.2' })),
    eq: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      svgEl('path', { d: 'M4 15V9M8 19V5M12 17V7M16 20V4M20 14v-4' })),
    external: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M14 4h6v6M10 14L20 4M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5' })),
    play: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'currentColor' },
      svgEl('path', { d: 'M8 5.5v13l11-6.5z' })),
    pause: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'currentColor' },
      svgEl('rect', { x: 6, y: 5, width: 4, height: 14, rx: 1 }),
      svgEl('rect', { x: 14, y: 5, width: 4, height: 14, rx: 1 })),
    replay: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
      svgEl('path', { d: 'M3 3v5h5' })),
    camera: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z' }),
      svgEl('circle', { cx: 12, cy: 13, r: 4 })),
    copy: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }),
      svgEl('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })),
    logout: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9' })),
    info: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' },
      svgEl('circle', { cx: 12, cy: 12, r: 9 }),
      svgEl('path', { d: 'M12 16v-4M12 8h.01' })),
    check: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M5 12l5 5L20 7' })),
    checkCircle: (s, filled) => filled
      ? svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'currentColor' },
          svgEl('path', { d: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z' }))
      : svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 },
          svgEl('circle', { cx: 12, cy: 12, r: 9 })),
    x: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      svgEl('path', { d: 'M18 6L6 18M6 6l12 12' })),
    userplus: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('circle', { cx: 9, cy: 8, r: 3.5 }),
      svgEl('path', { d: 'M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6M19 8v6M16 11h6' })),
    plus: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round' },
      svgEl('path', { d: 'M12 5v14M5 12h14' })),
    dumbbell: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' },
      svgEl('path', { d: 'M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11' })),
    chevron: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      svgEl('path', { d: 'M6 9l6 6 6-6' })),
    timer: (s) => svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' },
      svgEl('circle', { cx: 12, cy: 13, r: 8 }),
      svgEl('path', { d: 'M12 9v4l2.5 2M9.5 2h5M12 2v3' }))
  };

  function icon(name, size = 20, filled = false) {
    const fn = ICONS[name];
    return fn ? fn(size, filled) : svgEl('svg', { width: size, height: size });
  }

  function googleG() {
    return svgEl('svg', { viewBox: '0 0 24 24', width: 18, height: 18 },
      svgEl('path', { fill: '#4285F4', d: 'M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z' }),
      svgEl('path', { fill: '#34A853', d: 'M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z' }),
      svgEl('path', { fill: '#FBBC05', d: 'M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z' }),
      svgEl('path', { fill: '#EA4335', d: 'M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z' }));
  }

  function avatarSrc(name, color) {
    const letters = String(name || 'A').trim().slice(0, 2).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'AT';
    const c = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#8B5CF6';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#161622"/><circle cx="40" cy="40" r="37" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-width="2"/><text x="40" y="47" text-anchor="middle" fill="#F3EFF6" font-family="sans-serif" font-weight="700" font-size="26">${letters}</text></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function coverSrc(color, seed) {
    const c = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#8B5CF6';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="12" fill="#161622"/><circle cx="40" cy="40" r="24" fill="${c}" fill-opacity="0.24"/><path d="M34 29v22l18-11z" fill="${c}"/></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function img(src, alt, cls) {
    const fallback = avatarSrc(alt, '#8B5CF6');
    const safe = /^(https:\/\/|data:image\/(png|jpeg|webp|svg\+xml)|blob:)/i.test(src || '') ? src : fallback;
    const node = el('img', { src: safe, alt: alt || '', class: cls || '', loading: 'lazy' });
    node.addEventListener('error', () => {
      if (node.src !== fallback) node.src = fallback;
    });
    return node;
  }

  let toastTimer = null;
  function toast(msg) {
    const box = document.getElementById('toast');
    if (!box) return;
    box.textContent = String(msg || '');
    box.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove('show'), 2600);
  }

  function confirmTap(btn, confirmLabel, onConfirm) {
    if (!btn) return;
    if (btn.dataset.confirming === '1') {
      btn.dataset.confirming = '0';
      btn.classList.remove('confirming');
      onConfirm();
      return;
    }
    const prev = btn.textContent;
    btn.dataset.confirming = '1';
    btn.textContent = confirmLabel;
    btn.classList.add('confirming');
    setTimeout(() => {
      if (btn.dataset.confirming === '1') {
        btn.dataset.confirming = '0';
        btn.textContent = prev;
        btn.classList.remove('confirming');
      }
    }, 3000);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function kg(n) {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
  }

  function tons(kgVal) {
    const v = Number(kgVal) || 0;
    if (v >= 1000) return (v / 1000).toFixed(1).replace('.', ',') + 't';
    return kg(v) + ' kg';
  }

  function shortDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  function dateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' · ' +
      d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  window.BunkerUI = Object.freeze({
    el, icon, googleG, avatarSrc, coverSrc, img,
    toast, confirmTap, copyText, kg, tons, shortDate, dateTime
  });
})();
