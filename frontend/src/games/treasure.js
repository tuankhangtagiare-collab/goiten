// GAME 7: RƯƠNG KHO BÁU HẢI TẶC – Tropical Pirate Beach + Flying Golden Key + Roaming Pirates!
(function () {
  const S = window.Stage2D;
  let stage = null;
  let stageHost = null;
  let chests = [];
  let crowd = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    chests = [];
    crowd = [];
  }

  function chestXY(idx, W, H) {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const gapX = Math.min(150, Math.max(106, W * 0.18));
    const startX = W * 0.5 - gapX * 1.5;
    return { x: startX + col * gapX, y: H * 0.46 + row * 124 };
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const all = (items || []).slice(0, 200);

    stage = S.mountStage(
      stageEl,
      {
        title: 'Rương kho báu hải tặc',
        status: '8 rương báu cổ trên đảo vàng đang chờ chìa khóa mở!',
        lightHud: true,
      },
      (ctx, W, H, dt, t) => {
        drawIslandBackdrop(ctx, W, H, t);
        updateAndDrawTreasure(ctx, W, H, dt, t);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    chests = Array.from({ length: 8 }, (_, i) => {
      const p = chestXY(i, W, H);
      return { idx: i, x: p.x, y: p.y, hi: false, dim: false, shake: 0, openProg: 0, bubble: '' };
    });

    crowd = all.slice(0, 36).map((item, i) => ({
      item,
      x: S.rnd(36, Math.max(60, W - 36)),
      vx: (i % 2 === 0 ? 1 : -1) * S.rnd(24, 48),
      ph: i * 0.8,
    }));
  }

  function drawIslandBackdrop(ctx, W, H, t) {
    // Tropical sky & turquoise sea
    ctx.fillStyle = '#7DD3FC';
    ctx.fillRect(0, 0, W, H * 0.34);
    ctx.fillStyle = '#06B6D4';
    ctx.fillRect(0, H * 0.24, W, H * 0.15);

    // Lapping white foam wave
    const foamY = H * 0.37 + Math.sin(t * 2.2) * 4;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(0, foamY, W, 7);

    // Golden sandy beach
    const sand = ctx.createLinearGradient(0, H * 0.38, 0, H);
    sand.addColorStop(0, '#FDE68A');
    sand.addColorStop(1, '#F59E0B');
    ctx.fillStyle = sand;
    ctx.fillRect(0, H * 0.38, W, H * 0.62);

    // Cute scuttling red beach crab!
    const crabX = W * 0.5 + Math.sin(t * 1.4) * (W * 0.32);
    const crabY = H - 24;
    ctx.fillStyle = '#EF4444';
    ctx.strokeStyle = '#7F1D1D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(crabX, crabY, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(crabX - 4, crabY - 7, 2.5, 0, Math.PI * 2);
    ctx.arc(crabX + 4, crabY - 7, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPirateChest(ctx, c, t, winnerItem) {
    ctx.save();
    ctx.translate(c.x, c.y);
    if (c.dim) ctx.globalAlpha = 0.3;

    // Sand shadow
    ctx.fillStyle = 'rgba(120, 53, 15, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 48, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (c.hi) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
      ctx.beginPath();
      ctx.arc(0, -24, 58, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(c.shake);
    const ink = '#3B1D08';

    // Golden god-rays & winning student when opened!
    if (c.openProg > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.65)';
      ctx.beginPath();
      ctx.arc(0, -34, 68 * c.openProg, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (winnerItem) {
        const popY = -28 - S.easeOutBack(c.openProg) * 52;
        S.drawKid(ctx, winnerItem, 0, popY + 34, {
          scale: 0.96,
          pose: 3,
          shadow: false,
          highlight: true,
          bubble: 'Kho báu!!',
        });
      }
    }

    // curved domed lid (tilts back when opened)
    ctx.save();
    ctx.translate(0, -40);
    ctx.scale(1, 1 - c.openProg * 0.55);
    ctx.translate(0, -c.openProg * 22);
    ctx.fillStyle = '#B45309';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    S.roundRectPath(ctx, -42, -26, 84, 28, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(-26, -26, 9, 28);
    ctx.fillRect(17, -26, 9, 28);
    ctx.restore();

    // Gold pile inside open chest
    if (c.openProg > 0.2) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.ellipse(0, -40, 34, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden chest base + brass bands + golden lock
    ctx.fillStyle = '#92400E';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    S.roundRectPath(ctx, -42, -42, 84, 46, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(-26, -42, 9, 46);
    ctx.strokeRect(-26, -42, 9, 46);
    ctx.fillRect(17, -42, 9, 46);
    ctx.strokeRect(17, -42, 9, 46);

    if (c.openProg < 0.3) {
      S.roundRectPath(ctx, -8, -48, 16, 18, 4);
      ctx.fillStyle = '#FDE047';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(0, -39, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (c.bubble) {
      const b = S.getTagSprite(c.bubble, 2);
      ctx.drawImage(b, -b.width / 2, -92);
    }

    ctx.restore();
  }

  function drawGoldenKey(ctx, x, y, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-12, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-4, -3, 22, 6);
    ctx.strokeRect(-4, -3, 22, 6);
    ctx.fillRect(10, 3, 4, 6);
    ctx.fillRect(15, 3, 4, 8);
    ctx.restore();
  }

  function updateAndDrawTreasure(ctx, W, H, dt, t) {
    for (const c of chests) {
      const p = chestXY(c.idx, W, H);
      c.x = p.x;
      c.y = p.y;
    }

    let keyPos = null;

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.72) {
        // Flying Golden Key hops across chests, fakes out once, lands on winChest!
        const sp = p / 0.72;
        const totalSteps = 15 + ps.winChest.idx;
        const exact = S.easeOutCubic(sp) * totalSteps;
        const step = Math.floor(exact);
        const frac = exact - step;
        const curr = chests[step % chests.length];
        const next = chests[Math.min(totalSteps, step + 1) % chests.length];

        if (curr !== ps.lastChest) {
          ps.lastChest = curr;
          chests.forEach((c) => { c.hi = c === curr; c.shake = 0; c.bubble = ''; });
          if (ps.audio) ps.audio.tick();
          if (step === totalSteps - 2) {
            curr.bubble = 'Kẹt khóa!';
            stage.setStatus('Chìa khóa thử mở... chưa đúng rương này!');
          }
        }
        curr.shake = Math.sin(t * 34) * 0.06;
        keyPos = {
          x: S.lerp(curr.x, next.x, frac),
          y: S.lerp(curr.y - 68, next.y - 68, frac) - Math.sin(frac * Math.PI) * 34,
          rot: Math.sin(t * 10) * 0.3,
        };
      } else {
        // Unlock winning chest!
        const op = S.clamp((p - 0.72) / 0.2, 0, 1);
        chests.forEach((c) => {
          c.hi = c === ps.winChest;
          c.dim = c !== ps.winChest;
          c.shake = 0;
          c.bubble = '';
        });
        if (!ps.opened) {
          ps.opened = true;
          if (ps.audio) ps.audio.pop();
          particles.burst(ps.winChest.x, ps.winChest.y - 45, 42, { color: '#FACC15', circle: true });
          stage.setStatus(`Mở trúng kho báu: ${ps.winner.label}!`);
        }
        ps.winChest.openProg = op;

        if (p >= 1 && !ps.done) {
          ps.done = true;
          ps.resolve();
        }
      }
    }

    for (const c of chests) {
      drawPirateChest(ctx, c, t, playState ? playState.winner : null);
    }
    if (keyPos) drawGoldenKey(ctx, keyPos.x, keyPos.y, keyPos.rot);

    // Roaming beach classmates
    for (const k of crowd) {
      k.x += k.vx * dt;
      if (k.x < 30 || k.x > W - 30) k.vx *= -1;
      S.drawKid(ctx, k.item, k.x, H - 10, {
        scale: 0.48,
        flip: k.vx < 0 ? -1 : 1,
        pose: playState && playState.opened ? 3 : Math.floor(t * 6 + k.ph) % 2 + 1,
        showTag: false,
      });
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || chests.length === 0) {
      buildScene(stageHost, ctx.items);
    } else {
      particles.clear();
      chests.forEach((c) => {
        c.hi = false;
        c.dim = false;
        c.shake = 0;
        c.openProg = 0;
        c.bubble = '';
      });
    }
    const winChest = chests[S.hash(winner.id) % chests.length];
    stage.setStatus('Chìa khóa vàng đang bay đi tìm ổ khóa khớp...');

    return new Promise((resolve) => {
      playState = {
        winner,
        winChest,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        lastChest: null,
        opened: false,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('treasure', { init, play, destroy });
})();
