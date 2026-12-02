// Motor de ranking: 1RM estimado (Epley) e Pontos Bunker. Funções puras, sem estado.
const BunkerRank = (() => {
  'use strict';
  const est1RM = (kg, reps) => kg * (1 + reps / 30);

  // sessions: array cronológico; cada sessão é um array de {kg, reps}.
  function statsFromSessions(sessions) {
    let maxKg = 0, maxReps = 0, loadPR = 0, repPR = 0, started = false, best = null, n = 0;
    const all = [];
    sessions.forEach((sets) => {
      let sKg = 0, sReps = 0;
      sets.forEach((s) => {
        if (!(s.kg > 0) || !(s.reps > 0)) return;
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

  function sessionsFor(workouts, name) {
    return workouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((w) => {
      const ex = (w.exercises || []).find((e) => e.name === name);
      return ex ? ex.sets.map((s) => ({ kg: s.kg, reps: s.reps })) : [];
    }).filter((s) => s.length);
  }
  const exerciseNames = (workouts) => [...new Set(workouts.flatMap((w) => (w.exercises || []).map((e) => e.name)))];
  function statsMap(workouts) {
    const out = {};
    exerciseNames(workouts).forEach((n) => { const s = statsFromSessions(sessionsFor(workouts, n)); if (s) out[n] = s; });
    return out;
  }
  // entries: [{ stats, ... }]. mode: 'points' | 'rm'
  function rank(entries, mode) {
    const key = mode === 'rm' ? 'best1RM' : 'points';
    const alt = mode === 'rm' ? 'points' : 'best1RM';
    return entries.filter((e) => e.stats).sort((a, b) => b.stats[key] - a.stats[key] || b.stats[alt] - a.stats[alt]);
  }
  return Object.freeze({ est1RM, statsFromSessions, sessionsFor, exerciseNames, statsMap, rank });
})();
