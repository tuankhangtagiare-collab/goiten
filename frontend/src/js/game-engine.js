// Unified Game Renderer Engine — decouples all 10 games from the Go Selection Engine
window.GameRegistry = window.GameRegistry || {};

window.GameEngine = (function () {
  let activeGame = null;
  let activeStageEl = null;
  let confettiRAF = null;

  function register(id, impl) {
    window.GameRegistry[id] = impl;
  }

  function destroy() {
    if (confettiRAF) {
      cancelAnimationFrame(confettiRAF);
      confettiRAF = null;
    }
    if (activeGame && typeof activeGame.destroy === 'function') {
      try {
        activeGame.destroy();
      } catch (_) {}
    }
    activeGame = null;
    if (activeStageEl) {
      activeStageEl.innerHTML = '';
    }
  }

  function mount(gameId, stageEl, items) {
    destroy();
    activeStageEl = stageEl;
    const game = window.GameRegistry[gameId] || window.GameRegistry.ufo;
    activeGame = game;
    if (game && typeof game.init === 'function') {
      game.init(stageEl, {
        items: items || [],
        effectsEnabled: window.AppState.settings.effectsEnabled,
        durationMs: Math.round((window.AppState.settings.animationDuration || 4.5) * 1000),
        audio: window.SoundFX,
      });
    }
  }

  async function play(gameId, stageEl, pickResult) {
    const game = window.GameRegistry[gameId] || window.GameRegistry.ufo;
    if (activeGame !== game || activeStageEl !== stageEl) {
      mount(gameId, stageEl, pickResult.candidates);
    }
    const effectsEnabled = window.AppState.settings.effectsEnabled;
    const durationMs = effectsEnabled
      ? Math.round((window.AppState.settings.animationDuration || 4.5) * 1000)
      : 650;

    if (activeGame && typeof activeGame.play === 'function') {
      await activeGame.play(pickResult.winner, {
        items: pickResult.candidates || [],
        effectsEnabled,
        durationMs,
        audio: window.SoundFX,
      });
    }
    window.SoundFX.fanfare();
    if (effectsEnabled && stageEl) {
      launchConfetti(stageEl);
    }
  }

  function launchConfetti(container) {
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti-canvas';
    container.appendChild(canvas);
    const rect = container.getBoundingClientRect();
    canvas.width = Math.max(rect.width, 300);
    canvas.height = Math.max(rect.height, 200);
    const ctx = canvas.getContext('2d');
    const colors = ['#2563EB', '#059669', '#F59E0B', '#EC4899', '#38BDF8', '#10B981'];
    const particles = Array.from({ length: 70 }, () => ({
      x: canvas.width * 0.5 + (Math.random() - 0.5) * 120,
      y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 11,
      vy: -Math.random() * 10 - 3,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
    }));

    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.rot += p.vrot;
        p.life -= 0.014;
        if (p.life > 0) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
          ctx.restore();
        }
      }
      if (alive > 0) {
        confettiRAF = requestAnimationFrame(frame);
      } else {
        canvas.remove();
        confettiRAF = null;
      }
    }
    confettiRAF = requestAnimationFrame(frame);
  }

  // Helper: pick a visually manageable subset that ALWAYS includes the winner
  function sampleWithWinner(items, winner, maxCount) {
    const list = (items || []).slice();
    if (list.length <= maxCount) {
      if (winner && !list.some((x) => x.id === winner.id)) list.push(winner);
      return list;
    }
    const others = list.filter((x) => !winner || x.id !== winner.id);
    // Deterministic spread for visual variety (never decides winner!)
    const picked = [];
    const step = Math.max(1, Math.floor(others.length / (maxCount - (winner ? 1 : 0))));
    for (let i = 0; i < others.length && picked.length < maxCount - (winner ? 1 : 0); i += step) {
      picked.push(others[i]);
    }
    if (winner) {
      const insertAt = Math.floor(picked.length / 2);
      picked.splice(insertAt, 0, winner);
    }
    return picked;
  }

  return { register, mount, play, destroy, sampleWithWinner };
})();
