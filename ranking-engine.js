(() => {
  'use strict';

  function epley1RM(weight, reps) {
    const w = Number(weight) || 0;
    const r = Number(reps) || 0;
    if (w <= 0 || r <= 0) return 0;
    if (r === 1) return w;
    return w * (1 + Math.min(r, 30) / 30);
  }

  function isoWeek(dateStr) {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  }

  function weekStreak(workouts, rounds) {
    const weeks = new Set();
    workouts.forEach((w) => { const k = isoWeek(w.date); if (k) weeks.add(k); });
    rounds.forEach((r) => { const k = isoWeek(r.date); if (k) weeks.add(k); });
    if (!weeks.size) return 0;

    let streak = 0;
    const cursor = new Date();
    for (let i = 0; i < 104; i++) {
      const k = isoWeek(cursor.toISOString());
      if (weeks.has(k)) {
        streak++;
      } else if (i > 0) {
        break;
      }
      cursor.setDate(cursor.getDate() - 7);
    }
    return streak;
  }

  function bestSetForExercise(workouts, exerciseId) {
    let best1RM = 0;
    let bestWeight = 0;
    let bestReps = 0;
    let sessions = 0;

    for (const w of workouts) {
      const ex = (w.exercises || []).find((e) => e.exerciseId === exerciseId);
      if (!ex || !ex.sets || !ex.sets.length) continue;
      sessions++;
      for (const s of ex.sets) {
        const rm = epley1RM(s.weight, s.reps);
        if (rm > best1RM) {
          best1RM = rm;
          bestWeight = Number(s.weight) || 0;
          bestReps = Number(s.reps) || 0;
        }
      }
    }
    return { oneRM: +best1RM.toFixed(1), weight: bestWeight, reps: bestReps, sessions };
  }

  function scoreExercise(workouts, rounds, exerciseId) {
    const best = bestSetForExercise(workouts, exerciseId);
    const streak = weekStreak(workouts, rounds);
    const consistencyBonus = 1 + Math.min(streak * 0.03 + best.sessions * 0.015, 0.35);
    const points = Math.round(best.oneRM * 10 * consistencyBonus);
    return { points, oneRM: best.oneRM, weight: best.weight, reps: best.reps, sessions: best.sessions, streak };
  }

  function exerciseTimeline(workouts, exerciseId) {
    const sorted = [...workouts].sort((a, b) => new Date(a.date) - new Date(b.date));
    const points = [];
    for (const w of sorted) {
      const ex = (w.exercises || []).find((e) => e.exerciseId === exerciseId);
      if (!ex || !ex.sets || !ex.sets.length) continue;
      let top1RM = 0;
      let vol = 0;
      for (const s of ex.sets) {
        top1RM = Math.max(top1RM, epley1RM(s.weight, s.reps));
        vol += (Number(s.weight) || 0) * (Number(s.reps) || 0);
      }
      points.push({ date: w.date, oneRM: +top1RM.toFixed(1), volume: Math.round(vol) });
    }
    return points;
  }

  function rank(entries, criterion = 'points') {
    const key = criterion === 'oneRM' ? 'oneRM' : criterion === 'streak' ? 'streak' : 'points';
    return [...entries].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  }

  function weeklyMetrics(workouts, rounds) {
    const cutoff = Date.now() - 7 * 86400000;
    const recentW = workouts.filter((w) => new Date(w.date).getTime() >= cutoff);
    const recentR = rounds.filter((r) => new Date(r.date).getTime() >= cutoff);

    let volume = 0;
    let sets = 0;
    for (const w of recentW) {
      for (const ex of (w.exercises || [])) {
        for (const s of (ex.sets || [])) {
          sets++;
          volume += (Number(s.weight) || 0) * (Number(s.reps) || 0);
        }
      }
    }
    const cardioMin = Math.round(recentR.reduce((acc, r) => acc + (Number(r.totalSeconds) || 0), 0) / 60);
    return {
      workouts: recentW.length,
      sets,
      volume: Math.round(volume),
      cardioMin,
      streak: weekStreak(workouts, rounds)
    };
  }

  window.BunkerRank = Object.freeze({
    epley1RM, weekStreak, bestSetForExercise, scoreExercise, exerciseTimeline, rank, weeklyMetrics
  });
})();
