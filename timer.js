// Relógio baseado em Date.now(), Wake Lock, vibração e sintetizador Web Audio.
(function (g) {
  'use strict';

  const vib = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

  const Wake = {
    sentinel: null,
    holders: new Set(),
    async hold(id) { this.holders.add(id); await this._acquire(); },
    async drop(id) {
      this.holders.delete(id);
      if (this.holders.size === 0 && this.sentinel) {
        try { await this.sentinel.release(); } catch (e) {}
        this.sentinel = null;
      }
    },
    async _acquire() {
      try {
        if ('wakeLock' in navigator && !this.sentinel) {
          this.sentinel = await navigator.wakeLock.request('screen');
          this.sentinel.addEventListener('release', () => { this.sentinel = null; });
        }
      } catch (e) {}
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Wake.holders.size) Wake._acquire();
  });

  const Sound = {
    ctx: null,
    init() {
      if (!this.ctx) {
        const C = g.AudioContext || g.webkitAudioContext;
        if (C) this.ctx = new C();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    // Gongo: parciais inarmônicas com decaimento exponencial.
    gong() {
      const c = this.ctx; if (!c) return;
      const t = c.currentTime;
      const master = c.createGain();
      master.gain.setValueAtTime(0.0001, t);
      master.gain.exponentialRampToValueAtTime(0.8, t + 0.006);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      master.connect(c.destination);
      [[1, 1], [2.76, 0.6], [5.4, 0.35], [8.93, 0.18]].forEach(([m, a], i) => {
        const o = c.createOscillator(), gn = c.createGain();
        o.type = 'sine';
        o.frequency.value = 196 * m;
        gn.gain.setValueAtTime(a, t);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.6 / (1 + i * 0.7));
        o.connect(gn); gn.connect(master);
        o.start(t); o.stop(t + 2.7);
      });
    },
    // Batida seca e curta.
    beat(delay) {
      const c = this.ctx; if (!c) return;
      const t = c.currentTime + (delay || 0);
      const o = c.createOscillator(), gn = c.createGain();
      o.type = 'square';
      o.frequency.value = 880;
      gn.gain.setValueAtTime(0.45, t);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(gn); gn.connect(c.destination);
      o.start(t); o.stop(t + 0.09);
    }
  };

  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  // phases: [{type:'work'|'rest', label, ms, alert}]
  class Engine {
    constructor(o) {
      this.phases = o.phases;
      this.o = o;
      this.id = 'e' + Math.random().toString(36).slice(2);
      this.state = 'idle';
      this.idx = 0;
      this.iv = null;
    }
    start() {
      Sound.init();
      this.state = 'running';
      this.phaseEnd = Date.now() + this.phases[0].ms;
      this._enter(0, this.phases.length > 1 || this.phases[0].cue);
      this._run();
    }
    pause() {
      if (this.state !== 'running') return;
      this.left = this.phaseEnd - Date.now();
      this.state = 'paused';
      clearInterval(this.iv);
      Wake.drop(this.id);
    }
    resume() {
      if (this.state !== 'paused') return;
      Sound.init();
      this.phaseEnd = Date.now() + this.left;
      this.state = 'running';
      this._run();
    }
    stop() {
      clearInterval(this.iv);
      this.state = 'idle';
      Wake.drop(this.id);
    }
    _run() {
      Wake.hold(this.id);
      clearInterval(this.iv);
      this.iv = setInterval(() => this._tick(), 100);
      this._tick();
    }
    _enter(i, cue) {
      this.idx = i;
      this.f10 = false;
      this.lastVib = null;
      if (cue) { Sound.gong(); vib([300, 100, 300]); }
      if (this.o.onPhase) this.o.onPhase(this.phases[i], i);
    }
    _tick() {
      if (this.state !== 'running') return;
      const now = Date.now();
      while (now >= this.phaseEnd) {
        if (this.idx >= this.phases.length - 1) return this._finish();
        const next = this.idx + 1;
        this.phaseEnd += this.phases[next].ms;
        this._enter(next, true);
      }
      const ph = this.phases[this.idx];
      const rem = this.phaseEnd - now;
      const secs = Math.ceil(rem / 1000);
      if (ph.alert && secs <= 10 && !this.f10) {
        this.f10 = true;
        Sound.beat(0); Sound.beat(0.16); Sound.beat(0.32);
      }
      if (secs <= 3 && secs >= 1 && secs !== this.lastVib) {
        this.lastVib = secs;
        vib(80);
      }
      if (this.o.onTick) {
        this.o.onTick({
          remaining: rem, phase: ph, idx: this.idx, total: this.phases.length,
          progress: 1 - rem / ph.ms, alert: !!ph.alert && secs <= 10
        });
      }
    }
    _finish() {
      clearInterval(this.iv);
      this.state = 'done';
      Sound.gong(); vib([300, 100, 300]);
      Wake.drop(this.id);
      if (this.o.onDone) this.o.onDone();
    }
  }

  function roundPhases(cfg) {
    const out = [];
    for (let i = 1; i <= cfg.rounds; i++) {
      out.push({ type: 'work', label: 'Round ' + i + '/' + cfg.rounds, ms: cfg.work * 1000, alert: true, round: i });
      if (cfg.rest > 0 && i < cfg.rounds) out.push({ type: 'rest', label: 'Descanso', ms: cfg.rest * 1000, alert: false });
    }
    return out;
  }

  g.BunkerTimer = Object.freeze({ Engine, roundPhases, fmt, Sound });
})(window);
