(() => {
  'use strict';

  function fmt(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function roundPhases(cfg) {
    const rounds = Math.max(1, Math.min(20, Number(cfg.rounds) || 3));
    const work = Math.max(5, Number(cfg.work) || 120);
    const rest = Math.max(0, Number(cfg.rest) || 0);
    const phases = [];
    for (let r = 1; r <= rounds; r++) {
      phases.push({
        type: 'work',
        label: 'Ação',
        round: r,
        totalRounds: rounds,
        ms: work * 1000,
        alert: true
      });
      if (r < rounds && rest > 0) {
        phases.push({
          type: 'rest',
          label: 'Descanso',
          round: r,
          totalRounds: rounds,
          ms: rest * 1000,
          alert: true
        });
      }
    }
    return phases;
  }

  const Sound = (() => {
    let ctx = null;

    function init() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch {
        return null;
      }
    }

    function gong(doubleStrike = false) {
      const c = init();
      if (!c) return;
      const strike = (offset) => {
        const now = c.currentTime + offset;
        const freqs = [330, 659, 987, 1318];
        freqs.forEach((f, i) => {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.24 / (i + 1), now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 1.4);
        });
      };
      strike(0);
      if (doubleStrike) strike(0.24);
    }

    function tick() {
      const c = init();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    return { init, gong, tick };
  })();

  class Engine {
    constructor({ phases, onPhase, onTick, onDone }) {
      this.phases = phases || [];
      this.onPhase = onPhase || (() => {});
      this.onTick = onTick || (() => {});
      this.onDone = onDone || (() => {});
      this.state = 'idle';
      this.phaseIndex = 0;
      this.phaseEnd = 0;
      this.pausedRemaining = 0;
      this.rafId = null;
      this.lastTickSec = -1;
      this.wakeLock = null;
    }

    async acquireWakeLock() {
      try {
        if ('wakeLock' in navigator && !this.wakeLock) {
          this.wakeLock = await navigator.wakeLock.request('screen');
          this.wakeLock.addEventListener('release', () => { this.wakeLock = null; });
        }
      } catch {}
    }

    releaseWakeLock() {
      try {
        if (this.wakeLock) {
          this.wakeLock.release();
          this.wakeLock = null;
        }
      } catch {}
    }

    vibrate(pattern) {
      try {
        if (navigator.vibrate) navigator.vibrate(pattern);
      } catch {}
    }

    start() {
      if (!this.phases.length) return;
      Sound.init();
      this.state = 'running';
      this.phaseIndex = 0;
      this.acquireWakeLock();
      this.enterPhase(0);
      this.loop();
    }

    enterPhase(idx) {
      const p = this.phases[idx];
      this.phaseIndex = idx;
      this.phaseEnd = performance.now() + p.ms;
      this.lastTickSec = Math.ceil(p.ms / 1000);
      Sound.gong(idx > 0);
      this.vibrate(p.type === 'work' ? [120, 60, 120] : [180]);
      this.onPhase(p, idx);
    }

    pause() {
      if (this.state !== 'running') return;
      this.state = 'paused';
      this.pausedRemaining = Math.max(0, this.phaseEnd - performance.now());
      cancelAnimationFrame(this.rafId);
      this.releaseWakeLock();
    }

    resume() {
      if (this.state !== 'paused') return;
      Sound.init();
      this.state = 'running';
      this.phaseEnd = performance.now() + this.pausedRemaining;
      this.acquireWakeLock();
      this.loop();
    }

    stop() {
      this.state = 'idle';
      cancelAnimationFrame(this.rafId);
      this.releaseWakeLock();
    }

    loop() {
      if (this.state !== 'running') return;
      const now = performance.now();
      const p = this.phases[this.phaseIndex];
      const remaining = Math.max(0, this.phaseEnd - now);
      const secLeft = Math.ceil(remaining / 1000);

      if (secLeft !== this.lastTickSec) {
        this.lastTickSec = secLeft;
        if (p.alert && secLeft <= 3 && secLeft > 0) {
          Sound.tick();
          this.vibrate(45);
        }
      }

      const progress = p.ms > 0 ? Math.min(1, Math.max(0, 1 - remaining / p.ms)) : 1;
      const alert = Boolean(p.alert && remaining <= 10000 && remaining > 0);
      this.onTick({ phase: p, index: this.phaseIndex, remaining, progress, alert });

      if (remaining <= 0) {
        if (this.phaseIndex + 1 < this.phases.length) {
          this.enterPhase(this.phaseIndex + 1);
          this.rafId = requestAnimationFrame(() => this.loop());
        } else {
          this.state = 'idle';
          Sound.gong(true);
          this.vibrate([150, 80, 150, 80, 260]);
          this.releaseWakeLock();
          this.onDone();
        }
        return;
      }

      this.rafId = requestAnimationFrame(() => this.loop());
    }
  }

  window.BunkerTimer = Object.freeze({ Engine, roundPhases, fmt, Sound });
})();
