(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    return n;
  };

  function smoothPath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  }

  function lineChart(container, { series, height = 132, onPoint }) {
    container.replaceChildren();
    const valid = (series || []).filter((s) => s.points && s.points.length);
    if (!valid.length) {
      const empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = 'Registre ao menos uma sessão para ver o gráfico.';
      container.appendChild(empty);
      return;
    }

    const W = 320;
    const H = height;
    const padL = 8;
    const padR = 8;
    const padT = 12;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = valid.flatMap((s) => s.points.map((p) => Number(p.value) || 0));
    let minV = Math.min(...allVals);
    let maxV = Math.max(...allVals);
    if (minV === maxV) {
      minV = Math.max(0, minV - 10);
      maxV = maxV + 10;
    } else {
      const span = maxV - minV;
      minV = Math.max(0, minV - span * 0.14);
      maxV = maxV + span * 0.12;
    }

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', style: 'width:100%;height:auto;overflow:visible;' });
    const defs = el('defs');

    valid.forEach((s, idx) => {
      const grad = el('linearGradient', { id: `bunkerAreaGrad-${idx}`, x1: '0', y1: '0', x2: '0', y2: '1' });
      grad.appendChild(el('stop', { offset: '0%', 'stop-color': s.color || '#A855F7', 'stop-opacity': idx === 0 ? '0.35' : '0.20' }));
      grad.appendChild(el('stop', { offset: '100%', 'stop-color': s.color || '#A855F7', 'stop-opacity': '0' }));
      defs.appendChild(grad);
    });
    svg.appendChild(defs);

    [0.2, 0.55, 0.9].forEach((ratio) => {
      const y = padT + plotH * ratio;
      svg.appendChild(el('line', {
        x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
        stroke: '#262134', 'stroke-dasharray': '3 3', 'stroke-width': '1'
      }));
    });

    valid.forEach((s, idx) => {
      const n = s.points.length;
      const coords = s.points.map((p, i) => {
        const x = n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;
        const norm = (Number(p.value) - minV) / (maxV - minV || 1);
        const y = padT + plotH - norm * plotH;
        return { x, y, raw: p };
      });

      const lineD = smoothPath(coords);
      if (coords.length > 1) {
        const bottomY = (padT + plotH).toFixed(1);
        const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${bottomY} L ${coords[0].x.toFixed(1)} ${bottomY} Z`;
        svg.appendChild(el('path', { d: areaD, fill: `url(#bunkerAreaGrad-${idx})` }));
      }

      svg.appendChild(el('path', {
        d: lineD, fill: 'none', stroke: s.color || '#A855F7',
        'stroke-width': idx === 0 ? '2.5' : '2', 'stroke-linecap': 'round'
      }));

      coords.forEach((pt, pIdx) => {
        const isLast = pIdx === coords.length - 1;
        const dot = el('circle', {
          cx: pt.x.toFixed(1), cy: pt.y.toFixed(1),
          r: isLast ? '4.2' : '3',
          fill: s.color || '#A855F7',
          stroke: '#050508',
          'stroke-width': '1.8',
          style: onPoint ? 'cursor:pointer' : ''
        });
        if (onPoint) {
          dot.addEventListener('click', () => onPoint(s, pt.raw));
        }
        svg.appendChild(dot);
      });

      if (idx === 0) {
        const step = Math.max(1, Math.ceil(coords.length / 5));
        coords.forEach((pt, i) => {
          if (i % step === 0 || i === coords.length - 1) {
            const lbl = el('text', {
              x: pt.x.toFixed(1), y: H - 3,
              'text-anchor': i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle',
              fill: '#958EA0', 'font-family': 'JetBrains Mono, monospace', 'font-size': '10'
            });
            lbl.textContent = pt.raw.label || '';
            svg.appendChild(lbl);
          }
        });
      }
    });

    container.appendChild(svg);
  }

  function donutRing(container, { pct = 0.75, color = '#A855F7', valueText = '', label = '' }) {
    container.replaceChildren();
    container.className = 'donut-card';
    const wrap = document.createElement('div');
    wrap.className = 'donut-wrap';

    const r = 25;
    const c = 2 * Math.PI * r;
    const clamped = Math.max(0, Math.min(1, Number(pct) || 0));
    const offset = c * (1 - clamped);

    const svg = el('svg', { viewBox: '0 0 64 64', style: 'width:64px;height:64px;transform:rotate(-90deg);' });
    svg.appendChild(el('circle', { cx: 32, cy: 32, r, fill: 'none', stroke: '#1E1E2E', 'stroke-width': 6 }));
    svg.appendChild(el('circle', {
      cx: 32, cy: 32, r, fill: 'none', stroke: color, 'stroke-width': 6,
      'stroke-linecap': 'round', 'stroke-dasharray': c.toFixed(1), 'stroke-dashoffset': offset.toFixed(1)
    }));

    const center = document.createElement('span');
    center.className = 'donut-center' + (color === '#38BDF8' ? ' cyan' : '');
    center.textContent = valueText;

    wrap.append(svg, center);

    const lbl = document.createElement('span');
    lbl.className = 'muted small';
    lbl.style.fontWeight = '600';
    lbl.textContent = label;

    container.append(wrap, lbl);
  }

  function dualDonutRing(container, { outerPct = 0.7, innerPct = 0.85, centerText = '', label = '' }) {
    container.replaceChildren();
    container.className = 'donut-card';
    const wrap = document.createElement('div');
    wrap.className = 'donut-wrap';
    wrap.style.width = '58px';
    wrap.style.height = '58px';

    const rOut = 24;
    const cOut = 2 * Math.PI * rOut;
    const offOut = cOut * (1 - Math.max(0, Math.min(1, outerPct)));

    const rIn = 18;
    const cIn = 2 * Math.PI * rIn;
    const offIn = cIn * (1 - Math.max(0, Math.min(1, innerPct)));

    const svg = el('svg', { viewBox: '0 0 64 64', style: 'width:58px;height:58px;transform:rotate(-90deg);' });
    svg.appendChild(el('circle', { cx: 32, cy: 32, r: rOut, fill: 'none', stroke: '#1E1E2E', 'stroke-width': 5 }));
    svg.appendChild(el('circle', {
      cx: 32, cy: 32, r: rOut, fill: 'none', stroke: '#38BDF8', 'stroke-width': 5,
      'stroke-linecap': 'round', 'stroke-dasharray': cOut.toFixed(1), 'stroke-dashoffset': offOut.toFixed(1)
    }));
    svg.appendChild(el('circle', {
      cx: 32, cy: 32, r: rIn, fill: 'none', stroke: '#A855F7', 'stroke-width': 5,
      'stroke-linecap': 'round', 'stroke-dasharray': cIn.toFixed(1), 'stroke-dashoffset': offIn.toFixed(1)
    }));

    const center = document.createElement('span');
    center.className = 'donut-center';
    center.style.fontSize = '11px';
    center.textContent = centerText;

    wrap.append(svg, center);

    const lbl = document.createElement('span');
    lbl.className = 'muted small';
    lbl.style.fontWeight = '600';
    lbl.textContent = label;

    container.append(wrap, lbl);
  }

  window.BunkerCharts = Object.freeze({ lineChart, donutRing, dualDonutRing });
})();
