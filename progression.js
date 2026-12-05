(() => {
  'use strict';

  function lastExerciseSets(workouts, exerciseId) {
    for (const w of workouts) {
      const found = (w.exercises || []).find((e) => e.exerciseId === exerciseId);
      if (found && found.sets && found.sets.length) return { date: w.date, sets: found.sets };
    }
    return null;
  }

  function suggest(exercise, workouts) {
    const last = lastExerciseSets(workouts, exercise.id);
    if (!last) {
      return {
        weight: exercise.equipment === 'peso corporal' ? 0 : 20,
        reps: exercise.minReps,
        reason: 'Primeira sessão',
        progress: false
      };
    }
    const working = last.sets.filter((s) => Number(s.reps) > 0);
    if (!working.length) return { weight: 20, reps: exercise.minReps, reason: 'Sem dados', progress: false };

    const topWeight = Math.max(...working.map((s) => Number(s.weight) || 0));
    const atTop = working.filter((s) => Number(s.weight) === topWeight);
    const allHitCeiling = atTop.every((s) => Number(s.reps) >= exercise.maxReps);

    if (allHitCeiling && exercise.increment > 0) {
      return {
        weight: +(topWeight + exercise.increment).toFixed(2),
        reps: exercise.minReps,
        reason: `+${exercise.increment} kg (bateu ${exercise.maxReps} reps)`,
        progress: true
      };
    }
    const minHit = Math.min(...atTop.map((s) => Number(s.reps)));
    return {
      weight: topWeight,
      reps: Math.min(exercise.maxReps, minHit + 1),
      reason: `Meta: ${minHit + 1} reps antes de subir carga`,
      progress: false
    };
  }

  const TEMPLATES = {
    casa: {
      label: 'Treino em casa (peso corporal)',
      ids: ['ex-flexao', 'ex-agacho', 'ex-remada'],
      sets: 3
    },
    halter: {
      label: 'Halteres (full body)',
      ids: ['ex-inclinado', 'ex-agacho', 'ex-remada', 'ex-desenv', 'ex-rosca'],
      sets: 3
    },
    academia: {
      label: 'Academia completa (força)',
      ids: ['ex-supino', 'ex-agacho', 'ex-remada', 'ex-desenv', 'ex-triceps'],
      sets: 3
    }
  };

  function generateWorkout(equipmentKey, exercises, workouts) {
    const tpl = TEMPLATES[equipmentKey] || TEMPLATES.academia;
    const byId = new Map(exercises.map((e) => [e.id, e]));
    const items = tpl.ids.map((id) => byId.get(id)).filter(Boolean);
    return {
      label: tpl.label,
      exercises: items.map((ex) => {
        const s = suggest(ex, workouts);
        return {
          exerciseId: ex.id,
          name: ex.name,
          sets: Array.from({ length: tpl.sets }, () => ({ weight: s.weight, reps: s.reps, done: false }))
        };
      })
    };
  }

  window.BunkerProgress = Object.freeze({ suggest, generateWorkout, TEMPLATES });
})();
