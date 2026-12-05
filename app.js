(() => {
  'use strict';

  const DB = window.BunkerDB;
  const UI = window.BunkerUI;
  const Timer = window.BunkerTimer;
  const Rank = window.BunkerRank;
  const Progress = window.BunkerProgress;
  const Charts = window.BunkerCharts;
  const API = window.BunkerAPI;
  const Sync = window.BunkerSync;

  const { el, icon, toast, confirmTap } = UI;
  const main = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');

  const TAB_ORDER = ['workout', 'timer', 'social', 'profile'];

  const state = {
    tab: 'workout',
    workoutView: 'session',
    exercises: [],
    workouts: [],
    rounds: [],
    profile: null,
    activeExerciseId: null,
    sessionSets: {},
    restOpen: false,
    restTimer: null,
    restRemaining: 0,
    chartExerciseId: null,
    chartMetric: 'oneRM',
    roundCfg: { rounds: 3, work: 120, rest: 60 },
    roundPreset: '3x2',
    timerEngine: null,
    socialView: 'rank',
    rankExerciseId: null,
    rankCriterion: 'points',
    compareFriendId: null,
    compareExerciseId: null,
    compareMetric: 'oneRM',
    friends: [],
    incoming: [],
    demoFriends: true,
    pendingCount: 0
  };

  /* ------------------------------------------------------------------------
     Liquid Glass Dock: Viscous Stretch + 10-Second Auto-Collapse to Centered Orb
     ------------------------------------------------------------------------ */
  const navCtrl = (() => {
    const nav = document.getElementById('liquid-nav');
    const track = document.getElementById('liquid-nav-track');
    const pill = document.getElementById('liquid-pill');
    const wakeZone = document.getElementById('nav-wake-zone');
    const btns = track ? Array.from(track.querySelectorAll('.nav-btn')) : [];
    let collapseTimer = null;

    function getActiveIndex() {
      const idx = TAB_ORDER.indexOf(state.tab);
      return idx >= 0 ? idx : 0;
    }

    function positionPill(idx, stretch = false) {
      if (!pill || !btns[idx] || (nav && nav.classList.contains('is-collapsed'))) return;
      const target = btns[idx];
      const x = target.offsetLeft;
      const w = target.offsetWidth;
      if (!w) return;

      pill.style.width = `${w}px`;
      pill.style.transform = stretch
        ? `translate3d(${x}px, 0, 0) scaleX(1.18) scaleY(0.90)`
        : `translate3d(${x}px, 0, 0) scaleX(1) scaleY(1)`;

      const isCyan = target.dataset.navAccent === 'cyan';
      if (nav) nav.dataset.accent = isCyan ? 'cyan' : 'purple';
      if (isCyan) {
        pill.style.backgroundColor = 'rgba(56, 189, 248, 0.20)';
        pill.style.borderColor = 'rgba(56, 189, 248, 0.45)';
        pill.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.25), 0 0 16px rgba(56,189,248,0.34)';
      } else {
        pill.style.backgroundColor = 'rgba(139, 92, 246, 0.22)';
        pill.style.borderColor = 'rgba(139, 92, 246, 0.45)';
        pill.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.25), 0 0 16px rgba(168,85,247,0.36)';
      }
    }

    function collapse() {
      if (!nav) return;
      nav.classList.add('is-collapsed');
      if (wakeZone) wakeZone.classList.add('active');
    }

    function resetIdleTimer() {
      clearTimeout(collapseTimer);
      collapseTimer = setTimeout(collapse, 10000);
    }

    function expand() {
      if (!nav) return;
      const wasCollapsed = nav.classList.contains('is-collapsed');
      nav.classList.remove('is-collapsed');
      if (wakeZone) wakeZone.classList.remove('active');
      if (wasCollapsed) {
        requestAnimationFrame(() => {
          positionPill(getActiveIndex(), true);
          setTimeout(() => positionPill(getActiveIndex(), false), 170);
        });
      }
      resetIdleTimer();
    }

    function syncActiveTab(animateStretch = false) {
      const idx = getActiveIndex();
      btns.forEach((b, i) => {
        b.setAttribute('aria-selected', String(i === idx));
      });
      if (nav && nav.classList.contains('is-collapsed')) {
        expand();
        return;
      }
      positionPill(idx, animateStretch);
      if (animateStretch) {
        setTimeout(() => positionPill(idx, false), 150);
      }
      resetIdleTimer();
    }

    if (nav) {
      nav.addEventListener('click', (e) => {
        if (nav.classList.contains('is-collapsed')) {
          e.stopPropagation();
          expand();
        }
      });
    }

    if (wakeZone) {
      wakeZone.addEventListener('click', () => {
        expand();
      });
    }

    window.addEventListener('resize', () => {
      if (nav && !nav.classList.contains('is-collapsed')) {
        positionPill(getActiveIndex(), false);
      }
    });

    return { syncActiveTab, expand, resetIdleTimer };
  })();

  /* ------------------------------------------------------------------------
     Modal Helper
     ------------------------------------------------------------------------ */
  function openModal(titleText, buildBody) {
    modalRoot.replaceChildren();
    const backdrop = el('div', {
      class: 'modal-backdrop',
      onclick: (e) => { if (e.target === backdrop) closeModal(); }
    });
    const sheet = el('div', { class: 'modal-sheet', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'card-header' },
        el('h3', { class: 'card-title', text: titleText }),
        el('button', { type: 'button', class: 'icon-btn-sm', 'aria-label': 'Fechar', onclick: closeModal }, icon('x', 16))
      )
    );
    buildBody(sheet);
    backdrop.appendChild(sheet);
    modalRoot.appendChild(backdrop);
  }

  function closeModal() {
    modalRoot.replaceChildren();
  }

  /* ------------------------------------------------------------------------
     Sync Status Pill
     ------------------------------------------------------------------------ */
  async function updateSyncUI() {
    state.pendingCount = await Sync.pending();
    const pill = document.getElementById('sync-pill');
    const netLabel = document.getElementById('net-label');
    const pendingEl = document.getElementById('pending-count');
    if (!pill || !netLabel || !pendingEl) return;
    if (navigator.onLine) {
      pill.classList.remove('offline');
      netLabel.textContent = 'Offline Ready';
    } else {
      pill.classList.add('offline');
      netLabel.textContent = 'Modo Offline';
    }
    pendingEl.textContent = `${state.pendingCount} pend.`;
  }

  /* ------------------------------------------------------------------------
     Data Loading & Session Helpers
     ------------------------------------------------------------------------ */
  async function reloadData() {
    const [exercises, workouts, rounds, profile] = await Promise.all([
      DB.getAll('exercises'),
      DB.getAll('workouts'),
      DB.getAll('rounds'),
      DB.getProfile()
    ]);
    state.exercises = exercises;
    state.workouts = workouts.sort((a, b) => new Date(b.date) - new Date(a.date));
    state.rounds = rounds.sort((a, b) => new Date(b.date) - new Date(a.date));
    state.profile = profile;

    if (!state.activeExerciseId && exercises.length) state.activeExerciseId = exercises[0].id;
    if (!state.chartExerciseId && exercises.length) state.chartExerciseId = exercises[0].id;
    if (!state.rankExerciseId && exercises.length) state.rankExerciseId = exercises[0].id;
    if (!state.compareExerciseId && exercises.length) state.compareExerciseId = exercises[0].id;
  }

  function ensureExerciseSets(ex) {
    if (!state.sessionSets[ex.id]) {
      const sug = Progress.suggest(ex, state.workouts);
      state.sessionSets[ex.id] = [
        { weight: sug.weight, reps: sug.reps, done: false },
        { weight: sug.weight, reps: sug.reps, done: false },
        { weight: sug.weight, reps: sug.reps, done: false }
      ];
    }
    return state.sessionSets[ex.id];
  }

  function startRestTimer(seconds) {
    clearInterval(state.restTimer);
    state.restRemaining = seconds;
    if (state.tab === 'workout' && state.workoutView === 'session') render();
    state.restTimer = setInterval(() => {
      state.restRemaining = Math.max(0, state.restRemaining - 1);
      const badge = document.getElementById('rest-pill-text');
      if (badge) {
        const m = String(Math.floor(state.restRemaining / 60)).padStart(2, '0');
        const s = String(state.restRemaining % 60).padStart(2, '0');
        badge.textContent = `${m}:${s}`;
      }
      if (state.restRemaining <= 0) {
        clearInterval(state.restTimer);
        state.restTimer = null;
        Timer.Sound.gong(false);
        toast('Descanso finalizado — próxima série!');
        if (state.tab === 'workout' && state.workoutView === 'session') render();
      }
    }, 1000);
  }

  function stopRestTimer() {
    clearInterval(state.restTimer);
    state.restTimer = null;
    state.restRemaining = 0;
  }

  /* ------------------------------------------------------------------------
     VIEW 1: TREINO (Sessão · Evolução · Histórico)
     ------------------------------------------------------------------------ */
  function renderWorkout(root) {
    // Top Segmented Switch
    const tabs = el('div', { class: 'seg-tabs cols-3', role: 'tablist', 'aria-label': 'Seções do treino' },
      el('button', {
        type: 'button', class: 'seg-btn', role: 'tab',
        'aria-selected': String(state.workoutView === 'session'),
        onclick: () => { state.workoutView = 'session'; render(); }
      }, 'Sessão'),
      el('button', {
        type: 'button', class: 'seg-btn', role: 'tab',
        'aria-selected': String(state.workoutView === 'charts'),
        onclick: () => { state.workoutView = 'charts'; render(); }
      }, 'Evolução'),
      el('button', {
        type: 'button', class: 'seg-btn', role: 'tab',
        'aria-selected': String(state.workoutView === 'history'),
        onclick: () => { state.workoutView = 'history'; render(); }
      }, 'Histórico')
    );
    root.appendChild(tabs);

    if (state.workoutView === 'session') renderWorkoutSession(root);
    else if (state.workoutView === 'charts') renderWorkoutCharts(root);
    else renderWorkoutHistory(root);
  }

  function renderWorkoutSession(root) {
    const activeEx = state.exercises.find((e) => e.id === state.activeExerciseId) || state.exercises[0];
    if (!activeEx) return;
    const sets = ensureExerciseSets(activeEx);
    const sug = Progress.suggest(activeEx, state.workouts);

    // Exercise Selector Pill Bar + Add Exercise Button
    const select = el('select', {
      class: 'ex-pill-select',
      'aria-label': 'Selecionar exercício',
      onchange: (e) => { state.activeExerciseId = e.target.value; render(); }
    },
      state.exercises.map((ex) => {
        const opt = el('option', { value: ex.id, text: ex.name });
        if (ex.id === activeEx.id) opt.selected = true;
        return opt;
      })
    );

    const exSection = el('section', { style: 'display:flex;flex-direction:column;gap:10px;' },
      el('div', { class: 'ex-bar-row' },
        el('div', { class: 'ex-pill-select-wrap' },
          icon('dumbbell', 18),
          select,
          el('span', { class: 'ex-pill-chevron' }, icon('chevron', 16))
        ),
        el('button', {
          type: 'button',
          class: 'icon-circle-btn',
          'aria-label': 'Novo exercício',
          onclick: openNewExerciseModal
        }, icon('plus', 20))
      ),
      el('div', { class: 'chip-scroll' },
        state.exercises.slice(0, 5).map((ex) =>
          el('button', {
            type: 'button',
            class: 'ex-chip' + (ex.id === activeEx.id ? ' active' : ''),
            text: ex.name,
            onclick: () => { state.activeExerciseId = ex.id; render(); }
          })
        ),
        el('button', {
          type: 'button',
          class: 'ex-chip build-btn',
          text: '⚡ Montar treino',
          onclick: openGeneratorModal
        })
      )
    );
    root.appendChild(exSection);

    // Set Logger Table Card
    const restText = `${String(Math.floor(state.restRemaining / 60)).padStart(2, '0')}:${String(state.restRemaining % 60).padStart(2, '0')}`;
    const card = el('section', { class: 'table-card' });

    const head = el('div', { class: 'table-card-head' },
      el('div', {},
        el('h2', { class: 'card-title', text: `Registro · ${activeEx.name}` }),
        el('p', { class: 'card-subtitle', text: sug.reason })
      ),
      el('button', {
        type: 'button',
        class: 'rest-badge-btn' + (state.restRemaining > 0 ? ' running' : ''),
        title: 'Cronômetro de descanso',
        onclick: () => { state.restOpen = !state.restOpen; render(); }
      },
        icon('timer', 14),
        el('span', { id: 'rest-pill-text', class: 'mono', text: restText })
      )
    );
    card.appendChild(head);

    if (state.restOpen || state.restRemaining > 0) {
      card.appendChild(
        el('div', { class: 'rest-drawer' },
          el('span', { class: 'muted small', text: 'Descanso:' }),
          el('div', { style: 'display:flex;gap:6px;' },
            [60, 90, 120].map((sec) =>
              el('button', {
                type: 'button',
                class: 'btn sm ghost',
                text: `${sec}s`,
                onclick: () => startRestTimer(sec)
              })
            ),
            state.restRemaining > 0 ? el('button', {
              type: 'button',
              class: 'btn sm danger',
              text: 'Zerar',
              onclick: () => { stopRestTimer(); render(); }
            }) : null
          )
        )
      );
    }

    const stepW = activeEx.increment > 0 ? activeEx.increment : 2.5;
    const tbody = el('tbody', {},
      sets.map((s, idx) => {
        const tr = el('tr', { class: s.done ? 'is-done' : '' },
          el('td', {}, el('span', { class: 'mono muted small', text: String(idx + 1).padStart(2, '0') })),
          el('td', {},
            el('div', { class: 'stepper-group' },
              el('button', {
                type: 'button', class: 'step-btn', text: `-${stepW}`,
                onclick: () => {
                  s.weight = Math.max(0, +(Number(s.weight) - stepW).toFixed(2));
                  render();
                }
              }),
              el('span', { class: 'step-val', text: UI.kg(s.weight) }),
              el('button', {
                type: 'button', class: 'step-btn', text: `+${stepW}`,
                onclick: () => {
                  s.weight = +(Number(s.weight) + stepW).toFixed(2);
                  render();
                }
              })
            )
          ),
          el('td', {},
            el('div', { class: 'stepper-group' },
              el('button', {
                type: 'button', class: 'step-btn', text: '-1',
                onclick: () => {
                  s.reps = Math.max(1, (Number(s.reps) || 1) - 1);
                  render();
                }
              }),
              el('span', { class: 'step-val narrow', text: String(s.reps) }),
              el('button', {
                type: 'button', class: 'step-btn', text: '+1',
                onclick: () => {
                  s.reps = (Number(s.reps) || 0) + 1;
                  render();
                }
              })
            )
          ),
          el('td', {},
            el('button', {
              type: 'button',
              class: 'check-circle-btn' + (s.done ? ' done' : ''),
              'aria-label': `Concluir série ${idx + 1}`,
              onclick: () => {
                s.done = !s.done;
                if (s.done && !state.restRemaining) startRestTimer(60);
                render();
              }
            }, icon('checkCircle', 22, s.done))
          )
        );
        return tr;
      })
    );

    const table = el('table', { class: 'set-table' },
      el('thead', {},
        el('tr', {},
          el('th', { scope: 'col', text: 'Série' }),
          el('th', { scope: 'col', class: 'center', text: 'Carga (kg)' }),
          el('th', { scope: 'col', class: 'center', text: 'Reps' }),
          el('th', { scope: 'col', text: 'OK' })
        )
      ),
      tbody
    );
    card.appendChild(table);

    // Add / Remove Set Row
    card.appendChild(
      el('div', { class: 'table-add-row' },
        el('button', {
          type: 'button',
          class: 'btn sm ghost',
          onclick: () => {
            const last = sets[sets.length - 1] || { weight: sug.weight, reps: sug.reps };
            sets.push({ weight: last.weight, reps: last.reps, done: false });
            render();
          }
        }, icon('plus', 14), 'Adicionar série'),
        sets.length > 1 ? el('button', {
          type: 'button',
          class: 'btn sm ghost',
          text: 'Remover última',
          onclick: () => { sets.pop(); render(); }
        }) : el('span', { class: 'pill purple', text: sug.progress ? 'Subir carga!' : `Meta ${activeEx.minReps}–${activeEx.maxReps} reps` })
      )
    );

    // Total Volume across all exercises in active session
    let totalVolume = 0;
    let totalDoneSets = 0;
    for (const ex of state.exercises) {
      const list = state.sessionSets[ex.id] || [];
      for (const s of list) {
        if (s.done) {
          totalDoneSets++;
          totalVolume += (Number(s.weight) || 0) * (Number(s.reps) || 0);
        }
      }
    }

    const footer = el('div', { class: 'volume-footer' },
      el('div', { class: 'volume-row' },
        el('span', { class: 'field-label', text: `Volume Total (${totalDoneSets} séries OK)` }),
        el('span', { class: 'volume-val', text: `${Math.round(totalVolume).toLocaleString('pt-BR')} kg` })
      ),
      el('div', { class: 'grid-2' },
        el('button', {
          type: 'button',
          class: 'btn',
          text: 'Descartar',
          onclick: (e) => confirmTap(e.currentTarget, 'Confirmar?', () => {
            state.sessionSets = {};
            stopRestTimer();
            toast('Sessão limpa');
            render();
          })
        }),
        el('button', {
          type: 'button',
          class: 'btn primary',
          text: 'Salvar treino',
          onclick: saveCurrentWorkout
        })
      )
    );
    card.appendChild(footer);
    root.appendChild(card);
  }

  async function saveCurrentWorkout() {
    const byId = new Map(state.exercises.map((e) => [e.id, e]));
    const payload = [];
    for (const [exId, list] of Object.entries(state.sessionSets)) {
      const doneSets = list.filter((s) => s.done && Number(s.reps) > 0).map((s) => ({
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0
      }));
      if (doneSets.length) {
        const ex = byId.get(exId);
        payload.push({ exerciseId: exId, name: ex ? ex.name : 'Exercício', sets: doneSets });
      }
    }
    if (!payload.length) {
      toast('Marque ao menos uma série concluída (OK).');
      return;
    }
    await DB.saveWorkout({ exercises: payload });
    state.sessionSets = {};
    stopRestTimer();
    await reloadData();
    await updateSyncUI();
    Sync.pushAll();
    toast('Treino salvo offline e na fila!');
    render();
  }

  function openNewExerciseModal() {
    openModal('Novo exercício', (sheet) => {
      const nameIn = el('input', { class: 'input', placeholder: 'Ex.: Supino inclinado máquina', maxlength: 48 });
      const groupSel = el('select', { class: 'select' },
        ['Peito', 'Costas', 'Pernas', 'Ombros', 'Braços', 'Core'].map((g) => el('option', { value: g, text: g }))
      );
      const eqSel = el('select', { class: 'select' },
        ['barra', 'halter', 'cabo', 'máquina', 'peso corporal'].map((eq) => el('option', { value: eq, text: eq }))
      );
      const minIn = el('input', { class: 'input mono-input', type: 'number', value: '8', min: '1', max: '30' });
      const maxIn = el('input', { class: 'input mono-input', type: 'number', value: '12', min: '1', max: '50' });
      const incIn = el('input', { class: 'input mono-input', type: 'number', value: '2.5', step: '0.5', min: '0', max: '20' });

      sheet.append(
        el('div', { class: 'field' }, el('label', { text: 'Nome' }), nameIn),
        el('div', { class: 'grid-2' },
          el('div', { class: 'field' }, el('label', { text: 'Grupo' }), groupSel),
          el('div', { class: 'field' }, el('label', { text: 'Equipamento' }), eqSel)
        ),
        el('div', { class: 'grid-3' },
          el('div', { class: 'field' }, el('label', { text: 'Min reps' }), minIn),
          el('div', { class: 'field' }, el('label', { text: 'Max reps' }), maxIn),
          el('div', { class: 'field' }, el('label', { text: '+Carga (kg)' }), incIn)
        ),
        el('button', {
          type: 'button',
          class: 'btn primary full',
          text: 'Criar exercício',
          onclick: async () => {
            const name = nameIn.value.trim();
            if (!name) { toast('Digite o nome do exercício'); return; }
            const ex = {
              id: 'ex-' + Date.now(),
              name,
              group: groupSel.value,
              equipment: eqSel.value,
              minReps: Math.max(1, parseInt(minIn.value, 10) || 8),
              maxReps: Math.max(2, parseInt(maxIn.value, 10) || 12),
              increment: Math.max(0, parseFloat(incIn.value) || 0)
            };
            await DB.put('exercises', ex);
            state.activeExerciseId = ex.id;
            await reloadData();
            closeModal();
            toast('Exercício criado');
            render();
          }
        })
      );
    });
  }

  function openGeneratorModal() {
    openModal('Montar treino rápido', (sheet) => {
      Object.entries(Progress.TEMPLATES).forEach(([key, tpl]) => {
        sheet.appendChild(
          el('button', {
            type: 'button',
            class: 'btn full',
            style: 'justify-content:space-between;',
            onclick: () => {
              const gen = Progress.generateWorkout(key, state.exercises, state.workouts);
              gen.exercises.forEach((item) => {
                state.sessionSets[item.exerciseId] = item.sets;
              });
              if (gen.exercises[0]) state.activeExerciseId = gen.exercises[0].exerciseId;
              closeModal();
              toast(`${tpl.label} carregado!`);
              render();
            }
          },
            el('span', { text: tpl.label }),
            el('span', { class: 'pill purple', text: `${tpl.ids.length} ex.` })
          )
        );
      });
    });
  }

  /* ------------------------------------------------------------------------
     Sub-view: Evolução (Performance Semanal + Area Chart + 3 Donut Rings)
     ------------------------------------------------------------------------ */
  function renderWorkoutCharts(root) {
    const weekly = Rank.weeklyMetrics(state.workouts, state.rounds);
    const activeChartEx = state.exercises.find((e) => e.id === state.chartExerciseId) || state.exercises[0];
    const timeline = activeChartEx ? Rank.exerciseTimeline(state.workouts, activeChartEx.id) : [];

    const card = el('section', { class: 'card' });
    card.appendChild(
      el('div', { class: 'card-header' },
        el('div', {},
          el('h2', { class: 'card-title', text: 'Performance Semanal' }),
          el('p', { class: 'card-subtitle', text: 'Carga levantada, séries e rounds' })
        ),
        el('div', { style: 'display:flex;gap:4px;' },
          el('span', { class: 'pill purple', text: 'Carga' }),
          el('span', { class: 'pill cyan', text: 'Rounds' })
        )
      )
    );

    const exSel = el('select', {
      class: 'select',
      'aria-label': 'Exercício do gráfico',
      onchange: (e) => { state.chartExerciseId = e.target.value; render(); }
    },
      state.exercises.map((ex) => {
        const o = el('option', { value: ex.id, text: ex.name });
        if (activeChartEx && ex.id === activeChartEx.id) o.selected = true;
        return o;
      })
    );

    const metricRow = el('div', { class: 'grid-2' },
      exSel,
      el('div', { class: 'seg-tabs cols-2' },
        el('button', {
          type: 'button', class: 'seg-btn',
          'aria-selected': String(state.chartMetric === 'oneRM'),
          text: '1RM (kg)',
          onclick: () => { state.chartMetric = 'oneRM'; render(); }
        }),
        el('button', {
          type: 'button', class: 'seg-btn',
          'aria-selected': String(state.chartMetric === 'volume'),
          text: 'Volume',
          onclick: () => { state.chartMetric = 'volume'; render(); }
        })
      )
    );
    card.appendChild(metricRow);

    const chartBox = el('div', { class: 'chart-box' });
    const latestVal = timeline.length
      ? (state.chartMetric === 'oneRM'
          ? `${UI.kg(timeline[timeline.length - 1].oneRM)} kg`
          : `${timeline[timeline.length - 1].volume.toLocaleString('pt-BR')} kg`)
      : `${weekly.volume.toLocaleString('pt-BR')} kg`;

    chartBox.appendChild(
      el('div', { class: 'chart-head-metric' },
        el('span', { class: 'chart-big-num', text: latestVal }),
        el('span', { class: 'chart-delta', text: `${weekly.workouts} treinos na semana` })
      )
    );

    const svgHolder = el('div');
    const pts = timeline.map((p) => ({
      label: UI.shortDate(p.date),
      value: state.chartMetric === 'oneRM' ? p.oneRM : p.volume
    }));
    const roundPts = state.rounds.slice(0, pts.length || 5).reverse().map((r) => ({
      label: UI.shortDate(r.date),
      value: Math.round((Number(r.totalSeconds) || 0) / 60)
    }));

    Charts.lineChart(svgHolder, {
      series: [
        { name: 'Força', color: '#A855F7', points: pts },
        ...(roundPts.length > 1 && pts.length > 1 ? [{ name: 'Rounds', color: '#38BDF8', points: roundPts }] : [])
      ],
      onPoint: (s, raw) => toast(`${s.name} (${raw.label}): ${raw.value}`)
    });
    chartBox.appendChild(svgHolder);
    card.appendChild(chartBox);

    // 3 Circular Donut Rings (Força %, Séries, Rounds min)
    const donutsGrid = el('div', { class: 'grid-3' });
    const d1 = el('div');
    const d2 = el('div');
    const d3 = el('div');

    const strengthPct = Math.min(1, Math.max(0.12, weekly.workouts / 4));
    const setsPct = Math.min(1, Math.max(0.1, weekly.sets / 24));
    const cardioPct = Math.min(1, Math.max(0.1, weekly.cardioMin / 45));

    Charts.donutRing(d1, {
      pct: strengthPct,
      color: '#A855F7',
      valueText: `${Math.round(strengthPct * 100)}%`,
      label: 'Força'
    });
    Charts.donutRing(d2, {
      pct: setsPct,
      color: '#8B5CF6',
      valueText: `${weekly.sets}/24`,
      label: 'Séries'
    });
    Charts.donutRing(d3, {
      pct: cardioPct,
      color: '#38BDF8',
      valueText: `${weekly.cardioMin}m`,
      label: 'Rounds'
    });

    donutsGrid.append(d1, d2, d3);
    card.appendChild(donutsGrid);
    root.appendChild(card);
  }

  /* ------------------------------------------------------------------------
     Sub-view: Histórico
     ------------------------------------------------------------------------ */
  function renderWorkoutHistory(root) {
    if (!state.workouts.length) {
      root.appendChild(
        el('section', { class: 'card' },
          el('h2', { class: 'card-title', text: 'Histórico de Treinos' }),
          el('p', { class: 'muted small', text: 'Nenhum treino salvo ainda. Conclua séries na aba Sessão para registrar.' })
        )
      );
      return;
    }

    state.workouts.slice(0, 20).forEach((w) => {
      let vol = 0;
      (w.exercises || []).forEach((ex) => {
        (ex.sets || []).forEach((s) => { vol += (Number(s.weight) || 0) * (Number(s.reps) || 0); });
      });

      root.appendChild(
        el('section', { class: 'card' },
          el('div', { class: 'card-header' },
            el('div', {},
              el('h3', { class: 'card-title', text: UI.dateTime(w.date) }),
              el('p', { class: 'card-subtitle', text: `${(w.exercises || []).length} exercícios` })
            ),
            el('span', { class: 'pill purple mono', text: `${Math.round(vol).toLocaleString('pt-BR')} kg` })
          ),
          (w.exercises || []).map((ex) =>
            el('div', { class: 'track-row' },
              el('span', { style: 'font-weight:600;', text: ex.name }),
              el('span', {
                class: 'mono muted small',
                text: (ex.sets || []).map((s) => `${UI.kg(s.weight)}×${s.reps}`).join(' · ')
              })
            )
          )
        )
      );
    });
  }

  /* ------------------------------------------------------------------------
     VIEW 2: ROUNDS (Cronômetro Circular SVG + Segmentos + Presets)
     ------------------------------------------------------------------------ */
  function renderTimer(root) {
    const cfg = state.roundCfg;
    const summaryText = `${cfg.rounds} rounds · ${Timer.fmt(cfg.work * 1000)} / ${Timer.fmt(cfg.rest * 1000)}`;

    // Presets Card
    const presetCard = el('section', { class: 'card' },
      el('div', { class: 'card-header' },
        el('div', {},
          el('h1', { class: 'card-title', text: 'Cronômetro de Rounds' }),
          el('span', { id: 'preset-summary', class: 'mono small', style: 'color:var(--secondary);', text: summaryText })
        )
      ),
      el('div', { class: 'grid-3' },
        [
          { key: '3x2', label: '3×2m Boxe', rounds: 3, work: 120, rest: 60 },
          { key: '3x3', label: '3×3m Pro', rounds: 3, work: 180, rest: 60 },
          { key: '6x30', label: '30s/30s Saco', rounds: 6, work: 30, rest: 30 }
        ].map((p) =>
          el('button', {
            type: 'button',
            class: 'preset-btn' + (state.roundPreset === p.key ? ' active' : ''),
            text: p.label,
            onclick: () => {
              if (state.timerEngine) { state.timerEngine.stop(); state.timerEngine = null; }
              state.roundPreset = p.key;
              state.roundCfg = { rounds: p.rounds, work: p.work, rest: p.rest };
              render();
            }
          })
        )
      )
    );

    const inRounds = el('input', { class: 'input mono-input cyan-focus', type: 'number', min: '1', max: '15', value: String(cfg.rounds) });
    const inWork = el('input', { class: 'input mono-input cyan-focus', type: 'number', min: '10', max: '600', value: String(cfg.work) });
    const inRest = el('input', { class: 'input mono-input cyan-focus', type: 'number', min: '0', max: '300', value: String(cfg.rest) });

    presetCard.append(
      el('div', { class: 'grid-3' },
        el('div', { class: 'field' }, el('label', { text: 'Rounds' }), inRounds),
        el('div', { class: 'field' }, el('label', { text: 'Ação (s)' }), inWork),
        el('div', { class: 'field' }, el('label', { text: 'Descanso (s)' }), inRest)
      ),
      el('button', {
        type: 'button',
        class: 'btn full',
        text: 'Usar personalizado',
        onclick: () => {
          if (state.timerEngine) { state.timerEngine.stop(); state.timerEngine = null; }
          state.roundPreset = 'custom';
          state.roundCfg = {
            rounds: Math.max(1, Math.min(15, parseInt(inRounds.value, 10) || 3)),
            work: Math.max(10, Math.min(600, parseInt(inWork.value, 10) || 120)),
            rest: Math.max(0, Math.min(300, parseInt(inRest.value, 10) || 60))
          };
          toast('Configuração aplicada');
          render();
        }
      })
    );
    root.appendChild(presetCard);

    // Active Circular Radial Timer Card
    const displayCard = el('section', { class: 'card cyan-glow timer-stage' });
    const phaseBadge = el('span', { id: 'timer-phase', class: 'phase-badge' },
      el('span', { class: 'pdot' }),
      el('span', { id: 'timer-phase-text', text: 'Pronto' })
    );
    const roundCounter = el('span', {
      id: 'round-counter',
      class: 'mono muted small',
      text: `Round 1 de ${cfg.rounds}`
    });

    displayCard.appendChild(
      el('div', { class: 'timer-stage-top' }, phaseBadge, roundCounter)
    );

    // SVG Radial Ring (r=88, circumference = 552.9)
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', 'radial-timer-svg');

    const bgCircle = document.createElementNS(SVG_NS, 'circle');
    bgCircle.setAttribute('cx', '100');
    bgCircle.setAttribute('cy', '100');
    bgCircle.setAttribute('r', '88');
    bgCircle.setAttribute('fill', 'none');
    bgCircle.setAttribute('stroke', '#161622');
    bgCircle.setAttribute('stroke-width', '10');

    const progCircle = document.createElementNS(SVG_NS, 'circle');
    progCircle.setAttribute('id', 'timer-ring');
    progCircle.setAttribute('cx', '100');
    progCircle.setAttribute('cy', '100');
    progCircle.setAttribute('r', '88');
    progCircle.setAttribute('fill', 'none');
    progCircle.setAttribute('stroke', '#38BDF8');
    progCircle.setAttribute('stroke-width', '10');
    progCircle.setAttribute('stroke-linecap', 'round');
    progCircle.setAttribute('stroke-dasharray', '553');
    progCircle.setAttribute('stroke-dashoffset', '0');

    svg.append(bgCircle, progCircle);

    const timeDigits = el('span', { id: 'timer-display', class: 'timer-big-digits', text: Timer.fmt(cfg.work * 1000) });
    const subLabel = el('span', { id: 'timer-sub-label', class: 'timer-sub-label', text: 'Ação · Boxe' });

    displayCard.appendChild(
      el('div', { class: 'radial-timer-box' },
        svg,
        el('div', { class: 'radial-timer-center' }, timeDigits, subLabel)
      )
    );

    // Round Segments
    const segBar = el('div', {
      id: 'round-segments',
      class: 'round-segments',
      style: `grid-template-columns: repeat(${cfg.rounds}, 1fr);`
    },
      Array.from({ length: cfg.rounds }, (_, i) =>
        el('div', { class: 'round-seg' + (i === 0 ? ' current' : ''), 'data-seg': String(i + 1) })
      )
    );
    displayCard.appendChild(segBar);

    // Controls
    const engState = state.timerEngine ? state.timerEngine.state : 'idle';
    const startBtnLabel = engState === 'running' ? 'Pausar' : engState === 'paused' ? 'Retomar' : 'Iniciar Round';

    const controls = el('div', { class: 'timer-controls-grid' },
      el('button', {
        type: 'button',
        class: 'btn',
        onclick: () => {
          if (state.timerEngine) {
            state.timerEngine.stop();
            state.timerEngine = null;
          }
          render();
        }
      }, icon('replay', 18), el('span', { text: 'Zerar' })),
      el('button', {
        type: 'button',
        class: 'btn cyan',
        onclick: () => toggleRoundTimer()
      },
        icon(engState === 'running' ? 'pause' : 'play', 18),
        el('span', { text: startBtnLabel })
      )
    );
    displayCard.appendChild(controls);
    root.appendChild(displayCard);
  }

  function toggleRoundTimer() {
    if (state.timerEngine && state.timerEngine.state === 'running') {
      state.timerEngine.pause();
      render();
      return;
    }
    if (state.timerEngine && state.timerEngine.state === 'paused') {
      state.timerEngine.resume();
      render();
      return;
    }

    const phases = Timer.roundPhases(state.roundCfg);
    state.timerEngine = new Timer.Engine({
      phases,
      onPhase: (p) => {
        const badge = document.getElementById('timer-phase');
        const pText = document.getElementById('timer-phase-text');
        const counter = document.getElementById('round-counter');
        const sub = document.getElementById('timer-sub-label');
        const ring = document.getElementById('timer-ring');
        if (badge) badge.className = 'phase-badge' + (p.type === 'rest' ? ' rest' : '');
        if (pText) pText.textContent = p.label;
        if (counter) counter.textContent = `Round ${p.round} de ${p.totalRounds}`;
        if (sub) sub.textContent = p.type === 'work' ? 'Ação · Boxe' : 'Descanso · Recuperação';
        if (ring) ring.setAttribute('stroke', p.type === 'rest' ? '#A855F7' : '#38BDF8');

        document.querySelectorAll('#round-segments .round-seg').forEach((seg, idx) => {
          seg.className = 'round-seg' + (idx + 1 < p.round ? ' done' : idx + 1 === p.round ? ' current' : '');
        });
      },
      onTick: ({ phase, remaining, progress, alert }) => {
        const disp = document.getElementById('timer-display');
        const ring = document.getElementById('timer-ring');
        const badge = document.getElementById('timer-phase');
        if (disp) disp.textContent = Timer.fmt(remaining);
        if (ring) {
          ring.setAttribute('stroke-dashoffset', String((553 * progress).toFixed(1)));
          if (alert) ring.setAttribute('stroke', '#EF4444');
          else ring.setAttribute('stroke', phase.type === 'rest' ? '#A855F7' : '#38BDF8');
        }
        if (badge) {
          badge.className = 'phase-badge' + (alert ? ' alert' : phase.type === 'rest' ? ' rest' : '');
        }
      },
      onDone: async () => {
        const totalSeconds = state.roundCfg.rounds * (state.roundCfg.work + state.roundCfg.rest);
        await DB.saveRound({
          rounds: state.roundCfg.rounds,
          workSeconds: state.roundCfg.work,
          restSeconds: state.roundCfg.rest,
          totalSeconds
        });
        state.timerEngine = null;
        await reloadData();
        await updateSyncUI();
        Sync.pushAll();
        toast('Rounds concluídos e salvos!');
        render();
      }
    });

    state.timerEngine.start();
    render();
  }

  /* ------------------------------------------------------------------------
     VIEW 3: SOCIAL (Ranking & Comparação Direta Head-to-Head)
     ------------------------------------------------------------------------ */
  async function loadSocialData() {
    try {
      const res = await API.listFriends();
      state.friends = res.friends || [];
      state.incoming = res.incoming || [];
      state.demoFriends = Boolean(res.demo);
    } catch {
      state.friends = [];
      state.incoming = [];
    }
    if (!state.compareFriendId && state.friends.length) {
      state.compareFriendId = state.friends[0].id;
    }
  }

  function renderSocial(root) {
    // Segmented Switch
    root.appendChild(
      el('div', { class: 'seg-tabs cols-2', role: 'tablist', 'aria-label': 'Visualização social' },
        el('button', {
          type: 'button', class: 'seg-btn', role: 'tab',
          'aria-selected': String(state.socialView === 'rank'),
          onclick: () => { state.socialView = 'rank'; render(); }
        }, icon('leaderboard', 18), el('span', { text: 'Ranking' })),
        el('button', {
          type: 'button', class: 'seg-btn', role: 'tab',
          'aria-selected': String(state.socialView === 'friends'),
          onclick: () => { state.socialView = 'friends'; render(); }
        }, icon('group', 18), el('span', { text: `Amigos (${state.friends.length})` }))
      )
    );

    if (state.socialView === 'friends') {
      renderSocialFriends(root);
      return;
    }

    const activeEx = state.exercises.find((e) => e.id === state.rankExerciseId) || state.exercises[0];
    if (!activeEx) return;

    const myScore = Rank.scoreExercise(state.workouts, state.rounds, activeEx.id);
    const entries = [
      {
        id: 'me',
        name: 'Você',
        tag: state.profile.tag,
        avatar: state.profile.avatar,
        color: '#A855F7',
        isMe: true,
        ...myScore
      },
      ...state.friends.map((f) => ({
        id: f.id,
        name: f.name,
        tag: f.tag,
        avatar: f.avatar,
        color: f.color || '#38BDF8',
        isMe: false,
        ...Rank.scoreExercise(f.workouts || [], f.rounds || [], activeEx.id)
      }))
    ];

    const ranked = Rank.rank(entries, state.rankCriterion);

    // Leaderboard Card
    const lbCard = el('section', { class: 'card' },
      el('div', { class: 'card-header' },
        el('div', {},
          el('h1', { class: 'card-title', text: `Ranking · ${activeEx.name}` }),
          el('p', { class: 'card-subtitle', text: 'Bunker Points & 1RM estimado' })
        ),
        el('div', { style: 'display:flex;align-items:center;gap:6px;' },
          el('span', { class: 'pill purple mono', text: `Top ${ranked.length}` }),
          el('button', {
            type: 'button', class: 'icon-btn-sm', 'aria-label': 'Como funciona a pontuação',
            onclick: () => openModal('Bunker Points & 1RM', (s) => {
              s.append(
                el('p', { class: 'small', text: '1RM estimado pela fórmula de Epley: Carga × (1 + Reps ÷ 30).' }),
                el('p', { class: 'small muted', text: 'Bunker Points multiplicam seu melhor 1RM por 10 + bônus de consistência semanal (até +35%).' })
              );
            })
          }, icon('info', 16))
        )
      ),
      el('div', { class: 'grid-2' },
        el('select', {
          class: 'select',
          'aria-label': 'Exercício do ranking',
          onchange: (e) => { state.rankExerciseId = e.target.value; state.compareExerciseId = e.target.value; render(); }
        }, state.exercises.map((ex) => {
          const o = el('option', { value: ex.id, text: ex.name });
          if (ex.id === activeEx.id) o.selected = true;
          return o;
        })),
        el('select', {
          class: 'select',
          'aria-label': 'Critério',
          onchange: (e) => { state.rankCriterion = e.target.value; render(); }
        }, [
          { v: 'points', t: 'Pontos' },
          { v: 'oneRM', t: '1RM (kg)' },
          { v: 'streak', t: 'Sequência' }
        ].map((c) => {
          const o = el('option', { value: c.v, text: c.t });
          if (c.v === state.rankCriterion) o.selected = true;
          return o;
        }))
      )
    );

    ranked.forEach((item, idx) => {
      const avSrc = item.avatar || UI.avatarSrc(item.name, item.isMe ? '#A855F7' : '#38BDF8');
      const row = el('div', {
        class: 'rank-row' + (item.isMe ? ' is-me' : (item.id === state.compareFriendId ? ' is-selected' : '')),
        onclick: () => {
          if (!item.isMe) {
            state.compareFriendId = item.id;
            render();
          }
        }
      },
        el('div', { class: 'rank-left' },
          el('span', { class: `rank-pos ${idx === 0 ? 'pos-1' : idx === 1 ? 'pos-2' : ''}`, text: `#${idx + 1}` }),
          UI.img(avSrc, item.name, 'avatar-sm ' + (item.isMe ? 'purple' : idx === 1 ? 'cyan' : '')),
          el('div', { style: 'min-width:0;' },
            el('p', { style: 'margin:0;font-weight:600;', text: item.name }),
            el('p', { class: 'mono muted small', style: 'margin:0;', text: `@${item.tag}` })
          )
        ),
        el('div', { style: 'text-align:right;' },
          el('p', { class: 'mono', style: 'margin:0;font-weight:600;', text: `${item.points.toLocaleString('pt-BR')} pts` }),
          el('p', {
            class: 'mono small',
            style: `margin:0;color:${item.isMe ? 'var(--on-primary-container)' : 'var(--secondary)'};`,
            text: `1RM ${UI.kg(item.oneRM)} kg`
          })
        )
      );
      lbCard.appendChild(row);
    });
    root.appendChild(lbCard);

    // Head-to-Head Comparison Card
    const friend = state.friends.find((f) => f.id === state.compareFriendId) || state.friends[0];
    if (friend) {
      const compEx = state.exercises.find((e) => e.id === state.compareExerciseId) || activeEx;
      const myTl = Rank.exerciseTimeline(state.workouts, compEx.id);
      const frTl = Rank.exerciseTimeline(friend.workouts || [], compEx.id);

      const compCard = el('section', { class: 'card' },
        el('div', { class: 'card-header' },
          el('div', {},
            el('h2', { class: 'card-title', text: 'Comparação Direta' }),
            el('p', { class: 'card-subtitle', text: `Você vs. @${friend.tag}` })
          ),
          el('div', { style: 'display:flex;align-items:center;gap:10px;font-size:11px;font-weight:600;' },
            el('span', { style: 'color:var(--primary-glow);' }, '● Você'),
            el('span', { style: 'color:var(--secondary);' }, `● ${friend.name.split(' ')[0]}`)
          )
        ),
        el('div', { class: 'grid-2' },
          el('select', {
            class: 'select',
            'aria-label': 'Escolher amigo',
            onchange: (e) => { state.compareFriendId = e.target.value; render(); }
          }, state.friends.map((f) => {
            const o = el('option', { value: f.id, text: f.name });
            if (f.id === friend.id) o.selected = true;
            return o;
          })),
          el('button', {
            type: 'button',
            class: 'btn ghost',
            text: 'Ver perfil',
            onclick: () => openFriendProfileModal(friend)
          })
        )
      );

      const box = el('div', { class: 'chart-box' });
      const holder = el('div');
      Charts.lineChart(holder, {
        height: 112,
        series: [
          {
            name: 'Você',
            color: '#A855F7',
            points: myTl.map((p) => ({ label: UI.shortDate(p.date), value: state.compareMetric === 'oneRM' ? p.oneRM : p.volume }))
          },
          {
            name: friend.name,
            color: '#38BDF8',
            points: frTl.map((p) => ({ label: UI.shortDate(p.date), value: state.compareMetric === 'oneRM' ? p.oneRM : p.volume }))
          }
        ]
      });
      box.appendChild(holder);
      compCard.appendChild(box);

      // 3 Dual Concentric Donut Rings (Carga, Séries, Cardio)
      const myWeekly = Rank.weeklyMetrics(state.workouts, state.rounds);
      const frWeekly = Rank.weeklyMetrics(friend.workouts || [], friend.rounds || []);
      const myBest = Rank.bestSetForExercise(state.workouts, compEx.id);
      const frBest = Rank.bestSetForExercise(friend.workouts || [], compEx.id);

      const diffPct = frBest.oneRM > 0
        ? Math.round(((myBest.oneRM - frBest.oneRM) / frBest.oneRM) * 100)
        : (myBest.oneRM > 0 ? 100 : 0);

      const rings = el('div', { class: 'grid-3' });
      const r1 = el('div');
      const r2 = el('div');
      const r3 = el('div');

      Charts.dualDonutRing(r1, {
        outerPct: Math.min(1, (frBest.oneRM || 1) / 150),
        innerPct: Math.min(1, (myBest.oneRM || 1) / 150),
        centerText: `${diffPct >= 0 ? '+' : ''}${diffPct}%`,
        label: 'Carga'
      });
      Charts.dualDonutRing(r2, {
        outerPct: Math.min(1, (frWeekly.sets || 1) / 24),
        innerPct: Math.min(1, (myWeekly.sets || 1) / 24),
        centerText: String(myWeekly.sets),
        label: 'Séries'
      });
      Charts.dualDonutRing(r3, {
        outerPct: Math.min(1, (frWeekly.cardioMin || 1) / 45),
        innerPct: Math.min(1, (myWeekly.cardioMin || 1) / 45),
        centerText: `${myWeekly.cardioMin}m`,
        label: 'Cardio'
      });

      rings.append(r1, r2, r3);
      compCard.appendChild(rings);
      root.appendChild(compCard);
    }
  }

  function renderSocialFriends(root) {
    const tagInput = el('input', { class: 'input', placeholder: 'Ex.: marcus#2108' });
    const addCard = el('section', { class: 'card' },
      el('div', { class: 'card-header' },
        el('div', {},
          el('h2', { class: 'card-title', text: 'Adicionar Amigo' }),
          el('p', { class: 'card-subtitle', text: `Sua tag: @${state.profile.tag}` })
        ),
        el('button', {
          type: 'button', class: 'btn sm ghost',
          onclick: async () => {
            if (await UI.copyText('@' + state.profile.tag)) toast('Tag copiada!');
          }
        }, icon('copy', 14), 'Copiar')
      ),
      el('div', { style: 'display:flex;gap:8px;' },
        tagInput,
        el('button', {
          type: 'button',
          class: 'btn primary',
          onclick: async () => {
            try {
              const res = await API.sendFriendRequest(tagInput.value);
              tagInput.value = '';
              await loadSocialData();
              toast(res.status === 'accepted' ? 'Amigo adicionado!' : 'Solicitação enviada!');
              render();
            } catch (err) {
              toast(err.message || 'Erro ao adicionar');
            }
          }
        }, icon('userplus', 18))
      )
    );
    root.appendChild(addCard);

    if (state.incoming.length) {
      root.appendChild(
        el('section', { class: 'card' },
          el('h3', { class: 'card-title', text: 'Solicitações Pendentes' }),
          state.incoming.map((req) =>
            el('div', { class: 'track-row' },
              el('span', { class: 'mono small', text: req.requester_id.slice(0, 8) }),
              el('div', { style: 'display:flex;gap:6px;' },
                el('button', {
                  type: 'button', class: 'btn sm primary',
                  onclick: async () => { await API.respondFriendRequest(req.id, true); await loadSocialData(); render(); }
                }, icon('check', 14)),
                el('button', {
                  type: 'button', class: 'btn sm danger',
                  onclick: async () => { await API.respondFriendRequest(req.id, false); await loadSocialData(); render(); }
                }, icon('x', 14))
              )
            )
          )
        )
      );
    }

    const listCard = el('section', { class: 'card' },
      el('h3', { class: 'card-title', text: 'Seus Amigos' }),
      !state.friends.length
        ? el('p', { class: 'muted small', text: 'Nenhum amigo conectado ainda.' })
        : state.friends.map((f) =>
            el('div', { class: 'rank-row' },
              el('div', { class: 'rank-left', onclick: () => openFriendProfileModal(f) },
                UI.img(f.avatar || UI.avatarSrc(f.name, f.color || '#38BDF8'), f.name, 'avatar-sm cyan'),
                el('div', {},
                  el('p', { style: 'margin:0;font-weight:600;', text: f.name }),
                  el('p', { class: 'mono muted small', style: 'margin:0;', text: `@${f.tag}` })
                )
              ),
              el('button', {
                type: 'button',
                class: 'btn sm ghost',
                text: 'Remover',
                onclick: (e) => confirmTap(e.currentTarget, 'Confirmar?', async () => {
                  await API.removeFriend(f.id);
                  await loadSocialData();
                  toast('Amigo removido');
                  render();
                })
              })
            )
          )
    );
    root.appendChild(listCard);
  }

  function openFriendProfileModal(friend) {
    openModal(friend.name, (sheet) => {
      sheet.append(
        el('div', { class: 'profile-top' },
          UI.img(friend.avatar || UI.avatarSrc(friend.name, friend.color || '#38BDF8'), friend.name, 'avatar-lg'),
          el('div', {},
            el('p', { class: 'mono small', style: 'margin:0;color:var(--secondary);', text: `@${friend.tag}` }),
            el('span', { class: 'pill purple mt-8', text: friend.goal || 'Boxe' })
          )
        ),
        friend.bio ? el('p', { class: 'muted small', text: friend.bio }) : null,
        friend.spotify && friend.spotify.title ? el('div', { class: 'spotify-hero' },
          UI.img(friend.spotify.cover || UI.coverSrc('#38BDF8', friend.name), friend.spotify.title, 'spotify-cover'),
          el('div', { class: 'grow' },
            el('p', { style: 'margin:0;font-weight:600;', text: friend.spotify.title }),
            el('p', { class: 'muted small', style: 'margin:2px 0 0;', text: friend.spotify.subtitle || 'Spotify' })
          )
        ) : null
      );
    });
  }

  /* ------------------------------------------------------------------------
     VIEW 4: PERFIL (Identidade + Métricas + Spotify + Conta)
     ------------------------------------------------------------------------ */
  function renderProfile(root) {
    const p = state.profile;
    const weekly = Rank.weeklyMetrics(state.workouts, state.rounds);
    const totalVol = state.workouts.reduce((acc, w) => {
      let v = 0;
      (w.exercises || []).forEach((ex) => (ex.sets || []).forEach((s) => { v += (Number(s.weight) || 0) * (Number(s.reps) || 0); }));
      return acc + v;
    }, 0);

    // Identity Card
    const idCard = el('section', { class: 'card' });
    const fileInput = el('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp',
      class: 'hidden',
      onchange: async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const dataUrl = await sanitizeAvatarFile(file);
        if (dataUrl) {
          state.profile = await DB.saveProfile({ avatar: dataUrl });
          await updateSyncUI();
          Sync.pushAll();
          toast('Foto atualizada!');
          render();
        }
      }
    });

    const nameInput = el('input', { class: 'input', value: p.name, maxlength: 32, 'aria-label': 'Nome de exibição' });
    const bioInput = el('textarea', { class: 'textarea', maxlength: 140, placeholder: 'Sua bio curta de treino...' }, p.bio || '');

    idCard.append(
      fileInput,
      el('div', { class: 'profile-top' },
        el('div', { class: 'avatar-wrap' },
          UI.img(p.avatar || UI.avatarSrc(p.name, '#A855F7'), p.name, 'avatar-lg'),
          el('button', {
            type: 'button', class: 'avatar-cam-btn', 'aria-label': 'Alterar foto',
            onclick: () => fileInput.click()
          }, icon('camera', 13))
        ),
        el('div', { class: 'grow' },
          nameInput,
          el('button', {
            type: 'button',
            class: 'pill purple mt-8',
            style: 'cursor:pointer;',
            onclick: async () => {
              if (await UI.copyText('@' + p.tag)) toast('Tag copiada: @' + p.tag);
            }
          }, el('span', { class: 'mono', text: p.tag }), icon('copy', 12))
        )
      ),
      bioInput,
      el('div', { class: 'field' },
        el('span', { class: 'field-label', text: 'Foco Principal' }),
        el('div', { class: 'focus-pills' },
          ['Hipertrofia', 'Força', 'Boxe', 'Condicionamento'].map((goal) =>
            el('button', {
              type: 'button',
              class: 'focus-pill' + (p.goal === goal ? ' active' : ''),
              text: goal,
              onclick: async () => {
                state.profile = await DB.saveProfile({ goal });
                render();
              }
            })
          )
        )
      ),
      el('button', {
        type: 'button',
        class: 'btn primary full',
        text: 'Salvar perfil',
        onclick: async () => {
          const cleanName = nameInput.value.trim() || 'Atleta';
          const cleanBio = bioInput.value.trim().slice(0, 140);
          state.profile = await DB.saveProfile({ name: cleanName, bio: cleanBio });
          await updateSyncUI();
          Sync.pushAll();
          toast('Perfil salvo!');
          render();
        }
      })
    );
    root.appendChild(idCard);

    // 3 Key Stat Cards (Treinos, Volume, Sequência)
    root.appendChild(
      el('section', { class: 'grid-3' },
        el('div', { class: 'stat-tile' },
          el('span', { class: 'field-label', text: 'Treinos' }),
          el('span', { class: 'stat-tile-num', text: String(state.workouts.length) })
        ),
        el('div', { class: 'stat-tile' },
          el('span', { class: 'field-label', text: 'Volume' }),
          el('span', { class: 'stat-tile-num purple', text: UI.tons(totalVol) })
        ),
        el('div', { class: 'stat-tile cyan' },
          el('span', { class: 'field-label', text: 'Sequência' }),
          el('span', { class: 'stat-tile-num cyan', text: `${weekly.streak} sem` })
        )
      )
    );

    // Spotify Integration Widget
    const sp = p.spotify || {};
    const tracks = Array.isArray(sp.tracks) ? sp.tracks : [];
    const spUrlIn = el('input', { class: 'input', placeholder: 'Cole link open.spotify.com/playlist/...', value: sp.url || '' });

    const spCard = el('section', { class: 'card' },
      el('div', { class: 'card-header' },
        el('div', { style: 'display:flex;align-items:center;gap:8px;' },
          el('span', { style: 'width:9px;height:9px;border-radius:50%;background:var(--success);display:inline-block;' }),
          el('span', { class: 'field-label', text: 'Spotify · Playlist Ativa' })
        ),
        el('span', { style: 'color:var(--success);' }, icon('eq', 18))
      ),
      el('div', { class: 'spotify-hero' },
        UI.img(sp.cover || UI.coverSrc('#8B5CF6', sp.title), sp.title || 'Playlist', 'spotify-cover'),
        el('div', { class: 'grow' },
          el('p', { style: 'margin:0;font-weight:600;', text: sp.title || 'Bunker Heavy Bag Mix' }),
          el('p', { class: 'muted small', style: 'margin:2px 0 0;', text: sp.subtitle || '142 BPM · Treino & Boxe' })
        ),
        sp.url ? el('a', {
          href: sp.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: 'icon-circle-btn',
          'aria-label': 'Abrir no Spotify'
        }, icon('play', 18)) : null
      ),
      tracks.length ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;' },
        tracks.slice(0, 3).map((t, idx) =>
          el('div', { class: 'track-row' },
            el('div', { class: 'track-left' },
              el('span', { class: `track-num t${idx + 1}`, text: String(idx + 1).padStart(2, '0') }),
              el('div', {},
                el('p', { style: 'margin:0;font-weight:600;', text: t.name }),
                el('p', { class: 'muted small', style: 'margin:0;', text: t.artist })
              )
            ),
            el('span', { class: 'mono muted small', text: t.duration || '' })
          )
        )
      ) : null,
      el('div', { style: 'display:flex;gap:8px;' },
        spUrlIn,
        el('button', {
          type: 'button',
          class: 'btn',
          text: 'Vincular',
          onclick: async () => {
            const parsed = API.parseSpotifyUrl(spUrlIn.value);
            if (!parsed) { toast('Cole um link válido do open.spotify.com'); return; }
            try {
              const meta = await API.fetchSpotifyOEmbed(parsed);
              state.profile = await DB.saveProfile({ spotify: { ...sp, ...meta } });
              await updateSyncUI();
              Sync.pushAll();
              toast('Playlist vinculada!');
              render();
            } catch (err) {
              toast(err.message);
            }
          }
        })
      ),
      API.getSpotifyToken()
        ? el('div', { class: 'grid-2' },
            el('button', {
              type: 'button', class: 'btn primary', text: 'Atualizar Top 3',
              onclick: async () => {
                try {
                  const top = await API.fetchSpotifyTopTracks();
                  state.profile = await DB.saveProfile({ spotify: top });
                  render();
                  toast('Top 3 atualizado!');
                } catch (err) { toast(err.message); render(); }
              }
            }),
            el('button', {
              type: 'button', class: 'btn ghost', text: 'Desconectar',
              onclick: () => { API.disconnectSpotify(); render(); }
            })
          )
        : el('button', {
            type: 'button', class: 'btn full', text: 'Conectar conta Spotify',
            onclick: () => API.connectSpotify()
          })
    );
    root.appendChild(spCard);

    // Cloud Sync Account Card
    const session = API.getSession();
    const accCard = el('section', { class: 'card' },
      el('h3', { class: 'card-title', text: 'Sincronização na Nuvem' }),
      session && session.user
        ? el('div', { style: 'display:flex;flex-direction:column;gap:8px;' },
            el('p', { class: 'small muted', style: 'margin:0;', text: `Conectado como ${session.user.email || 'Atleta'}` }),
            el('div', { class: 'grid-2' },
              el('button', {
                type: 'button', class: 'btn primary', text: 'Sincronizar agora',
                onclick: async () => { await Sync.pushAll(); toast('Sincronização concluída!'); }
              }),
              el('button', {
                type: 'button', class: 'btn danger',
                onclick: async () => { await API.signOut(); toast('Sessão encerrada'); render(); }
              }, icon('logout', 16), 'Sair')
            )
          )
        : el('div', { style: 'display:flex;flex-direction:column;gap:8px;' },
            el('p', { class: 'small muted', style: 'margin:0;', text: 'Seus treinos já funcionam 100% offline. Entre para sincronizar e competir com amigos.' }),
            el('button', {
              type: 'button', class: 'btn full',
              onclick: () => API.signInWithGoogle()
            }, UI.googleG(), 'Entrar com Google')
          )
    );
    root.appendChild(accCard);
  }

  function sanitizeAvatarFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 256;
          canvas.height = 256;
          const ctx = canvas.getContext('2d');
          const min = Math.min(image.width, image.height);
          const sx = (image.width - min) / 2;
          const sy = (image.height - min) / 2;
          ctx.drawImage(image, sx, sy, min, min, 0, 0, 256, 256);
          resolve(canvas.toDataURL('image/webp', 0.85));
        };
        image.onerror = () => resolve(null);
        image.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------------------
     Main Render Dispatcher & Boot
     ------------------------------------------------------------------------ */
  function render() {
    main.replaceChildren();
    if (state.tab === 'workout') renderWorkout(main);
    else if (state.tab === 'timer') renderTimer(main);
    else if (state.tab === 'social') renderSocial(main);
    else renderProfile(main);
  }

  async function boot() {
    await DB.seedIfEmpty();
    await reloadData();

    Sync.configure({
      url: 'https://tymlptebtyxvesxzmwvc.supabase.co/rest/v1/',
      anonKey: 'sb_publishable__Gt-pkfnCV1G42lf_SHMDA_iqwICYaZ',
      getToken: () => API.getAccessToken()
    });
    Sync.onChange(updateSyncUI);

    await API.consumeAuthCallback();
    if (await API.consumeSpotifyCallback()) {
      try {
        const top = await API.fetchSpotifyTopTracks();
        state.profile = await DB.saveProfile({ spotify: top });
        toast('Spotify conectado!');
      } catch {}
    }

    await loadSocialData();
    await updateSyncUI();
    Sync.pushAll();

    // Wire Liquid Glass Bottom Nav Buttons
    document.querySelectorAll('#liquid-nav-track .nav-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const nav = document.getElementById('liquid-nav');
        if (nav && nav.classList.contains('is-collapsed')) {
          e.stopPropagation();
          navCtrl.expand();
          return;
        }
        const nextTab = btn.dataset.tab;
        if (!nextTab || nextTab === state.tab) {
          navCtrl.resetIdleTimer();
          return;
        }
        state.tab = nextTab;
        navCtrl.syncActiveTab(true);
        render();
        main.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    render();
    requestAnimationFrame(() => navCtrl.syncActiveTab(false));
  }

  boot();
})();
