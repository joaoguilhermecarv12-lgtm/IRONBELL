// Dupla progressão e gerador de sessão por equipamento. Funções puras, sem estado nem acesso a rede.
const BunkerProgress = (() => {
  'use strict';
  const RANGES = Object.freeze([[5, 8], [8, 12], [12, 15]].map((r) => Object.freeze(r)));
  const EQUIP = Object.freeze(['Barra', 'Halteres', 'Polia/Máquina', 'Peso Corporal']);
  const MUSCLES = Object.freeze(['Peito', 'Costas', 'Pernas', 'Ombros', 'Braços', 'Core']);

  // [nome, equipamento, músculo, composto?]
  const CATALOG = Object.freeze([
    ['Supino reto', 'Barra', 'Peito', 1], ['Supino inclinado com halteres', 'Halteres', 'Peito', 1],
    ['Crucifixo com halteres', 'Halteres', 'Peito', 0], ['Flexão de braços', 'Peso Corporal', 'Peito', 1],
    ['Supino na máquina', 'Polia/Máquina', 'Peito', 1], ['Crossover na polia', 'Polia/Máquina', 'Peito', 0],
    ['Remada curvada', 'Barra', 'Costas', 1], ['Barra fixa', 'Peso Corporal', 'Costas', 1],
    ['Remada unilateral', 'Halteres', 'Costas', 1], ['Puxada frontal', 'Polia/Máquina', 'Costas', 1],
    ['Remada baixa', 'Polia/Máquina', 'Costas', 1],
    ['Agachamento livre', 'Barra', 'Pernas', 1], ['Levantamento terra', 'Barra', 'Pernas', 1], ['Stiff', 'Barra', 'Pernas', 1],
    ['Afundo com halteres', 'Halteres', 'Pernas', 1], ['Agachamento búlgaro', 'Halteres', 'Pernas', 1],
    ['Afundo', 'Peso Corporal', 'Pernas', 1], ['Leg press', 'Polia/Máquina', 'Pernas', 1],
    ['Cadeira extensora', 'Polia/Máquina', 'Pernas', 0], ['Mesa flexora', 'Polia/Máquina', 'Pernas', 0],
    ['Desenvolvimento militar', 'Barra', 'Ombros', 1], ['Desenvolvimento com halteres', 'Halteres', 'Ombros', 1],
    ['Elevação lateral', 'Halteres', 'Ombros', 0], ['Flexão pike', 'Peso Corporal', 'Ombros', 1], ['Face pull', 'Polia/Máquina', 'Ombros', 0],
    ['Rosca direta', 'Barra', 'Braços', 0], ['Tríceps testa', 'Barra', 'Braços', 0], ['Rosca martelo', 'Halteres', 'Braços', 0],
    ['Mergulho no banco', 'Peso Corporal', 'Braços', 0], ['Tríceps corda', 'Polia/Máquina', 'Braços', 0],
    ['Abdominal infra', 'Peso Corporal', 'Core', 0], ['Abdominal na polia', 'Polia/Máquina', 'Core', 0], ['Abdominal com halter', 'Halteres', 'Core', 0]
  ].map(([name, equip, muscle, compound]) => Object.freeze({ name, equip, muscle, compound })));

  const LOWER = /(agacha|terra|leg press|stiff|afundo|extensora|flexora)/i;
  const stepFor = (name) => (LOWER.test(String(name)) ? 5 : 2.5);
  const num = (n) => String(n).replace('.', ',');

  // sessions: cronológico, cada sessão = [{kg, reps}] de séries concluídas.
  // range: [mín, máx] de repetições. Regra: +1 rep até o teto; no teto sobe a carga e volta ao mínimo;
  // abaixo do mínimo (falha) mantém a carga, nunca pula.
  function suggest(sessions, range, name) {
    const last = sessions[sessions.length - 1];
    if (!last || !last.length) return null;
    const lo = range[0], hi = range[1], step = stepFor(name);
    const top = Math.max(...last.map((s) => s.kg));
    const minReps = Math.min(...last.filter((s) => s.kg === top).map((s) => s.reps));
    if (minReps >= hi) return { kg: Math.round((top + step) * 10) / 10, reps: lo, kind: 'load', tag: '+' + num(step) + ' kg' };
    if (minReps < lo) return { kg: top, reps: lo, kind: 'hold', tag: 'Manter carga' };
    return { kg: top, reps: minReps + 1, kind: 'rep', tag: '+1 rep' };
  }

  // equip: equipamentos marcados; muscles: foco (vazio = corpo inteiro equilibrado);
  // lastDone: { nome: timestamp } para priorizar o que foi treinado há mais tempo.
  function generate(equip, muscles, lastDone) {
    const pool = CATALOG.filter((e) => equip.includes(e.equip) && (!muscles.length || muscles.includes(e.muscle)));
    const groups = muscles.length ? muscles : MUSCLES;
    const total = muscles.length === 1 ? 4 : muscles.length ? Math.min(6, muscles.length * 2) : 6;
    const byGroup = {};
    groups.forEach((g) => {
      byGroup[g] = pool.filter((e) => e.muscle === g).sort((a, b) => ((lastDone[a.name] || 0) - (lastDone[b.name] || 0)) || (b.compound - a.compound));
    });
    const out = [];
    for (let round = 0, grew = true; out.length < total && grew; round++) {
      grew = false;
      groups.forEach((g) => { if (out.length < total && byGroup[g][round]) { out.push(byGroup[g][round]); grew = true; } });
    }
    return out.sort((a, b) => b.compound - a.compound).map((e) => e.name);
  }

  return Object.freeze({ RANGES, EQUIP, MUSCLES, CATALOG, stepFor, suggest, generate });
})();
