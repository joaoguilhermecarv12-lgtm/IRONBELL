// Motor de ranking: 1RM estimado (Epley), Pontos Bunker e sequência semanal. Funções puras.
const BunkerRank = (() => {
  'use strict';
  // Limites fisiológicos: séries fora deles são ignoradas em qualquer cálculo.
  const MAX_KG = 1000, MAX_REPS = 100, STREAK_MIN = 2;
  const valid = (s) => s && isFinite(s.kg) && isFinite(s.reps) && s.kg > 0 && s.kg <= MAX_KG && s.reps > 0 && s.reps <= MAX_REPS;
  const est1RM = (kg, reps) => kg * (1 + reps / 30);

  function statsFromSessions(sessions) {
    let maxKg = 0, maxReps = 0, loadPR = 0, repPR = 0, started = false, best = null, n = 0;
    const all = [];
    sessions.forEach((sets) => {
      let sKg = 0, sReps = 0;
      sets.forEach((s) => {
        if (!valid(s)) return;
        const e = est1RM(s.kg, s.reps);
        all.push(e);
        if (!best || e > best.e) best = { e, kg: s.kg, reps: s.reps };
        sKg = Math.max(sKg, s.kg);
        sReps = Math.max(sReps, s.reps);
      });
      if (!sKg) return;
      n++;
      if (started) { if (sKg > maxKg) loadPR++; if (sReps > maxReps) repPR++; }
      maxKg = Math.max(maxKg, sKg); maxReps = Math.max(maxReps, sReps);
      started = true;
    });
    if (!best) return null;
    const top3Sum = all.sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
    const points = Math.round(best.e * 10) + 50 * loadPR + 20 * repPR + Math.round(top3Sum * 0.15);
    return Object.freeze({
      best1RM: Math.round(best.e * 10) / 10, bestSet: { kg: best.kg, reps: best.reps },
      bestKg: maxKg, bestReps: maxReps, loadPR, repPR, top3Sum: Math.round(top3Sum * 10) / 10, points, sessions: n
    });
  }

  const byDate = (workouts) => workouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  function sessionsFor(workouts, name) {
    return byDate(workouts).map((w) => {
      const ex = (w.exercises || []).find((e) => e.name === name);
      return ex ? ex.sets.map((s) => ({ kg: s.kg, reps: s.reps })).filter(valid) : [];
    }).filter((s) => s.length);
  }
  // Série temporal por treino para os gráficos: 1RM estimado máximo e volume.
  function series(workouts, name) {
    return byDate(workouts).map((w) => {
      const ex = (w.exercises || []).find((e) => e.name === name);
      const sets = ex ? ex.sets.filter(valid) : [];
      if (!sets.length) return null;
      return { date: w.date, e1rm: Math.round(Math.max(...sets.map((s) => est1RM(s.kg, s.reps))) * 10) / 10, volume: Math.round(sets.reduce((a, s) => a + s.kg * s.reps, 0)) };
    }).filter(Boolean);
  }
  const exerciseNames = (workouts) => [...new Set(workouts.flatMap((w) => (w.exercises || []).map((e) => e.name)))];
  function statsMap(workouts) {
    const out = {};
    exerciseNames(workouts).forEach((n) => { const s = statsFromSessions(sessionsFor(workouts, n)); if (s) out[n] = s; });
    return out;
  }
  function rank(entries, mode) {
    const key = mode === 'rm' ? 'best1RM' : 'points';
    const alt = mode === 'rm' ? 'points' : 'best1RM';
    return entries.filter((e) => e.stats).sort((a, b) => b.stats[key] - a.stats[key] || b.stats[alt] - a.stats[alt]);
  }

  // Sequência semanal: semanas consecutivas (segunda a domingo, horário local) com ao menos STREAK_MIN treinos.
  // A semana atual só entra na conta quando a meta já foi atingida; não quebra a sequência antes de acabar.
  function weekStart(d) {
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x.getTime();
  }
  const prevWeek = (k) => { const x = new Date(k); x.setDate(x.getDate() - 7); return x.getTime(); };
  function streakInfo(dates, now) {
    const counts = new Map();
    dates.forEach((d) => { const t = new Date(d); if (!isNaN(t)) { const k = weekStart(t); counts.set(k, (counts.get(k) || 0) + 1); } });
    let k = weekStart(now || Date.now()), streak = 0;
    const thisWeek = counts.get(k) || 0;
    if (thisWeek >= STREAK_MIN) streak++;
    k = prevWeek(k);
    while ((counts.get(k) || 0) >= STREAK_MIN) { streak++; k = prevWeek(k); }
    return Object.freeze({ streak, thisWeek });
  }


  /* ---- Análise de desempenho (gráficos) ---- */
  // Uma sessão = { date, sets: [{kg, reps}] }.
  function sessionMetrics(sessions) {
    return sessions.map((s) => {
      const sets = (s.sets || []).filter(valid);
      if (!sets.length) return null;
      const top = sets.reduce((a, x) => (x.kg > a.kg || (x.kg === a.kg && x.reps > a.reps) ? x : a));
      return { date: s.date, maxKg: top.kg, repsAtMax: top.reps, volume: Math.round(sets.reduce((a, x) => a + x.kg * x.reps, 0)), sets: sets.length, e1rm: Math.round(Math.max(...sets.map((x) => est1RM(x.kg, x.reps))) * 10) / 10 };
    }).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const delta = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
  function cardioMinutes(r) {
    const m = (Number(r.completed_rounds) || 0) * (Number(r.work_s) || 0) / 60;
    return Math.round(Math.min(600, Math.max(0, m)) * 10) / 10;
  }
  // Semanas (segunda a domingo), da mais antiga à atual.
  function weekStarts(weeks, now) {
    const out = [];
    let k = weekStart(now || Date.now());
    for (let i = 0; i < weeks; i++) { out.unshift(k); k = prevWeek(k); }
    return out;
  }
  function weekly(sessions, starts) {
    const out = starts.map(() => ({ maxKg: null, volume: null, sets: 0 }));
    sessionMetrics(sessions).forEach((m) => {
      const i = starts.indexOf(weekStart(new Date(m.date)));
      if (i < 0) return;
      const w = out[i];
      w.maxKg = Math.max(w.maxKg || 0, m.maxKg);
      w.volume = (w.volume || 0) + m.volume;
      w.sets += m.sets;
    });
    return out;
  }
  // cardio: [{ date, minutes }]
  function cardioWeekly(cardio, starts) {
    const out = starts.map(() => 0);
    cardio.forEach((c) => { const i = starts.indexOf(weekStart(new Date(c.date))); if (i >= 0) out[i] += Number(c.minutes) || 0; });
    return out.map((v) => Math.round(v * 10) / 10);
  }
  // Resumo da semana atual: minutos de força (duração dos treinos) x cardio e séries por exercício.
  function weekSummary(workouts, rounds, now) {
    const k = weekStart(now || Date.now());
    const inWeek = (d) => weekStart(new Date(d)) === k;
    let strength = 0, sets = 0;
    const by = {};
    workouts.filter((w) => inWeek(w.date)).forEach((w) => {
      strength += Math.min(300, (w.duration_s || 0) / 60);
      (w.exercises || []).forEach((e) => { const n = e.sets.filter(valid).length; sets += n; by[e.name] = (by[e.name] || 0) + n; });
    });
    const cardio = rounds.filter((r) => inWeek(r.date)).reduce((a, r) => a + cardioMinutes(r), 0);
    return Object.freeze({ strength: Math.round(strength), cardio: Math.round(cardio), sets, by });
  }

  return Object.freeze({ MAX_KG, MAX_REPS, STREAK_MIN, est1RM, statsFromSessions, sessionsFor, series, exerciseNames, statsMap, rank, streakInfo, sessionMetrics, delta, cardioMinutes, weekStarts, weekly, cardioWeekly, weekSummary });
})();
