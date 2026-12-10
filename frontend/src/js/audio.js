// 100% offline Web Audio API sound effects synthesizer
window.SoundFX = (function () {
  let ctx = null;
  let enabled = true;
  let volume = 0.7;

  function ensureCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function configure(settings) {
    if (!settings) return;
    enabled = Boolean(settings.soundEnabled);
    volume = typeof settings.volume === 'number' ? Math.max(0, Math.min(1, settings.volume)) : 0.7;
  }

  function tone(freq, duration, type = 'sine', gainScale = 0.22, delay = 0) {
    if (!enabled || volume <= 0) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainScale * volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function tick() {
    tone(720, 0.045, 'triangle', 0.14);
  }

  function scan() {
    tone(520, 0.07, 'sine', 0.12);
  }

  function beam() {
    if (!enabled || volume <= 0) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.85);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12 * volume, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.95);
  }

  function splash() {
    tone(320, 0.09, 'sine', 0.18, 0);
    tone(480, 0.11, 'sine', 0.14, 0.05);
  }

  function pop() {
    if (!enabled || volume <= 0) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
    gain.gain.setValueAtTime(0.28 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  function launch() {
    if (!enabled || volume <= 0) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.7);
    gain.gain.setValueAtTime(0.15 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  function flip() {
    tone(440, 0.07, 'triangle', 0.15, 0);
    tone(660, 0.09, 'triangle', 0.15, 0.06);
  }

  function fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      tone(n, i === 3 ? 0.48 : 0.18, 'triangle', 0.22, i * 0.095);
    });
  }

  return { configure, tick, scan, beam, splash, pop, launch, flip, fanfare };
})();
