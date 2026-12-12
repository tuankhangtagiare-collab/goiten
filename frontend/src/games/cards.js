// GAME 8: THẺ BÀI MA THUẬT – Smooth Vortex Orbit Shuffle + 3D Hero Portrait Flip!
(function () {
  const S = window.Stage2D;
  let stage = null;
  let stageHost = null;
  let cards = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    cards = [];
  }

  function gridXY(slot, W, H) {
    const col = slot % 4;
    const row = Math.floor(slot / 4);
    const gapX = Math.min(144, Math.max(102, W * 0.17));
    const startX = W * 0.5 - gapX * 1.5;
    return { x: startX + col * gapX, y: H * 0.37 + row * 144 };
  }

  function buildScene(stageEl) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();

    stage = S.mountStage(
      stageEl,
      {
        title: 'Thẻ bài bí ẩn',
        status: '8 lá bài ma thuật đang úp trên bàn!',
        lightHud: false,
      },
      (ctx, W, H, dt, t) => {
        drawTableBackdrop(ctx, W, H, t);
        updateAndDrawCards(ctx, W, H, dt, t);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    cards = Array.from({ length: 8 }, (_, i) => {
      const p = gridXY(i, W, H);
      return { idx: i, x: p.x, y: p.y, scale: 1, flipProg: 0, hi: false, dim: false };
    });
  }

  function drawTableBackdrop(ctx, W, H, t) {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#1E3A8A');
    bg.addColorStop(0.6, '#172554');
    bg.addColorStop(1, '#090D1A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle rotating magic circle ring on tabletop
    ctx.save();
    ctx.translate(W * 0.5, H * 0.52);
    ctx.rotate(t * 0.18);
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(W, H) * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCard(ctx, c, t, winnerItem) {
    ctx.save();
    const bob = c.flipProg === 0 ? Math.sin(t * 2.8 + c.idx) * 3 : 0;
    ctx.translate(c.x, c.y + bob);
    if (c.dim) ctx.globalAlpha = 0.25;

    // 3D Y-flip simulated cleanly via cosine X-scale!
    const angle = c.flipProg * Math.PI;
    const cosX = Math.cos(angle);
    const showingFrontFace = angle > Math.PI * 0.5;
    ctx.scale(Math.max(0.04, Math.abs(cosX)) * c.scale, c.scale);

    const w = 96;
    const h = 128;

    // Card drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    S.roundRectPath(ctx, -w / 2 + 4, -h / 2 + 6, w, h, 14);
    ctx.fill();

    if (!showingFrontFace) {
      // Ornate royal blue & gold card back
      const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      g.addColorStop(0, '#2563EB');
      g.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = g;
      S.roundRectPath(ctx, -w / 2, -h / 2, w, h, 14);
      ctx.fill();
      ctx.lineWidth = c.hi ? 4.5 : 3;
      ctx.strokeStyle = c.hi ? '#FACC15' : '#FFFFFF';
      ctx.stroke();

      // Inner gold frame & star emblem
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
      ctx.lineWidth = 1.6;
      S.roundRectPath(ctx, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 9);
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E1B4B';
      ctx.font = '800 18px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 1);
    } else {
      // Hero Portrait Front Face with chibi character!
      ctx.fillStyle = '#FFFBEB';
      S.roundRectPath(ctx, -w / 2, -h / 2, w, h, 14);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#10B981';
      ctx.stroke();

      if (winnerItem) {
        S.drawKid(ctx, winnerItem, 0, 26, {
          scale: 0.78,
          pose: 3,
          shadow: false,
          showTag: false,
        });
        const tag = S.getTagSprite(winnerItem.label, 1);
        ctx.drawImage(tag, -tag.width / 2, 30);
      }
    }

    ctx.restore();
  }

  function updateAndDrawCards(ctx, W, H, dt, t) {
    if (!playState) {
      for (const c of cards) {
        const p = gridXY(c.idx, W, H);
        c.x = S.damp(c.x, p.x, 12, dt);
        c.y = S.damp(c.y, p.y, 12, dt);
      }
    } else {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.42) {
        // Phase 1: Swirling vortex circle shuffle!
        const sp = p / 0.42;
        const rad = Math.min(W, H) * 0.28 * Math.sin(sp * Math.PI);
        cards.forEach((c, i) => {
          const a = (i / cards.length) * Math.PI * 2 + sp * Math.PI * 4;
          const gx = gridXY(i, W, H);
          const ox = W * 0.5 + Math.cos(a) * rad;
          const oy = H * 0.52 + Math.sin(a) * rad * 0.65;
          const mix = Math.sin(sp * Math.PI);
          c.x = S.lerp(gx.x, ox, mix);
          c.y = S.lerp(gx.y, oy, mix);
        });
        if (ps.elapsed - ps.lastFlipSfx > 280) {
          ps.lastFlipSfx = ps.elapsed;
          if (ps.audio) ps.audio.flip();
        }
      } else if (p < 0.72) {
        // Phase 2: Settle back & spotlight scan to winCard
        const sp = (p - 0.42) / 0.3;
        const totalSteps = 12 + ps.winCard.idx;
        const step = Math.min(totalSteps, Math.floor(S.easeOutCubic(sp) * (totalSteps + 0.99)));
        const active = cards[step % cards.length];
        if (active !== ps.lastHi) {
          ps.lastHi = active;
          cards.forEach((c) => (c.hi = c === active));
          if (ps.audio) ps.audio.tick();
          stage.setStatus('Đang chọn lá bài định mệnh...');
        }
        cards.forEach((c) => {
          const gx = gridXY(c.idx, W, H);
          c.x = S.damp(c.x, gx.x, 16, dt);
          c.y = S.damp(c.y, gx.y - (c.hi ? 12 : 0), 16, dt);
        });
      } else {
        const fp = S.clamp((p - 0.72) / 0.22, 0, 1);
        cards.forEach((c) => {
          c.dim = c !== ps.winCard;
          c.hi = c === ps.winCard;
        });
        ps.winCard.x = S.damp(ps.winCard.x, W * 0.5, 14, dt);
        ps.winCard.y = S.damp(ps.winCard.y, H * 0.5, 14, dt);
        ps.winCard.scale = S.lerp(1, 1.48, S.easeOutCubic(fp));
        ps.winCard.flipProg = S.easeInOutCubic(fp);

        if (fp > 0.5 && !ps.flippedSfx) {
          ps.flippedSfx = true;
          if (ps.audio) ps.audio.flip();
          particles.burst(W * 0.5, H * 0.5, 36);
          stage.setStatus(`Lá bài hé lộ: ${ps.winner.label}!`);
        }
        if (p >= 1 && !ps.done) {
          ps.done = true;
          ps.resolve();
        }
      }
    }

    for (const c of cards) {
      if (playState && c === playState.winCard) continue;
      drawCard(ctx, c, t, null);
    }
    if (playState && playState.winCard) {
      drawCard(ctx, playState.winCard, t, playState.winner);
    }
  }

  function init(stageEl) {
    buildScene(stageEl);
  }

  function play(winner, ctx) {
    if (!stage || cards.length === 0) {
      buildScene(stageHost);
    } else {
      particles.clear();
      cards.forEach((c) => {
        c.scale = 1;
        c.flipProg = 0;
        c.hi = false;
        c.dim = false;
      });
    }
    const winCard = cards[S.hash(winner.id) % cards.length];
    stage.setStatus('Vòng xoáy ma thuật đang tráo bài...');

    return new Promise((resolve) => {
      playState = {
        winner,
        winCard,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        lastFlipSfx: 0,
        lastHi: null,
        flippedSfx: false,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('cards', { init, play, destroy });
})();
