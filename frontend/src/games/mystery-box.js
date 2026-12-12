// GAME 4: HỘP QUÀ BÍ ẨN – Roaming crowd + 8 bouncy gift boxes with real parabolic arc swaps!
(function () {
  const S = window.Stage2D;
  const BOX_PAL = [
    ['#3B82F6', '#1D4ED8', '#FACC15'],
    ['#10B981', '#047857', '#FEF08A'],
    ['#F43F5E', '#BE123C', '#FFFFFF'],
    ['#F59E0B', '#B45309', '#FEF9C3'],
    ['#8B5CF6', '#6D28D9', '#FDE047'],
    ['#06B6D4', '#0E7490', '#FFFFFF'],
    ['#EC4899', '#BE185D', '#FEF08A'],
    ['#14B8A6', '#0F766E', '#FDE047'],
  ];

  let stage = null;
  let stageHost = null;
  let boxes = [];
  let crowd = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    boxes = [];
    crowd = [];
  }

  function slotXY(slot, W, H) {
    const col = slot % 4;
    const row = Math.floor(slot / 4);
    const gapX = Math.min(148, Math.max(105, W * 0.18));
    const startX = W * 0.5 - gapX * 1.5;
    const baseY = H * 0.44 + row * 126;
    return { x: startX + col * gapX, y: baseY };
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const all = (items || []).slice(0, 220);

    stage = S.mountStage(
      stageEl,
      {
        title: 'Hộp quà bí ẩn',
        status: '8 hộp quà bí ẩn đang rung rinh trên sân khấu!',
        lightHud: true,
      },
      (ctx, W, H, dt, t) => {
        drawPartyBackdrop(ctx, W, H, t);
        updateAndDrawScene(ctx, W, H, dt, t);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    boxes = Array.from({ length: 8 }, (_, i) => {
      const p = slotXY(i, W, H);
      return {
        idx: i,
        slot: i,
        x: p.x,
        y: p.y,
        fromX: p.x,
        fromY: p.y,
        toX: p.x,
        toY: p.y,
        arc: 0,
        shake: 0,
        hi: false,
        dim: false,
        openProg: 0,
        pal: BOX_PAL[i],
      };
    });

    // Background cheering/roaming classmates along bottom & sides
    crowd = all.slice(0, 40).map((item, i) => ({
      item,
      x: S.rnd(36, Math.max(60, W - 36)),
      vx: (i % 2 === 0 ? 1 : -1) * S.rnd(28, 52),
      ph: i * 0.9,
    }));
  }

  function drawPartyBackdrop(ctx, W, H, t) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#FFFBEB');
    bg.addColorStop(0.65, '#FEF3C7');
    bg.addColorStop(1, '#FDE68A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Colorful party bunting flags at top
    const flagCols = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#EC4899'];
    const count = 16;
    const fw = W / count;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = flagCols[i % flagCols.length];
      ctx.beginPath();
      ctx.moveTo(i * fw, 46);
      ctx.lineTo((i + 1) * fw, 46);
      ctx.lineTo((i + 0.5) * fw, 68 + Math.sin(t * 2 + i) * 2);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden stage floor
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, H - 46, W, 46);
    ctx.fillStyle = '#B45309';
    ctx.fillRect(0, H - 46, W, 5);
  }

  function drawGiftBox(ctx, b, t, winnerItem) {
    ctx.save();
    const wob = b.openProg === 0 ? Math.sin(t * 4 + b.idx) * 0.03 + b.shake : 0;
    ctx.translate(b.x, b.y);
    if (b.dim) ctx.globalAlpha = 0.28;

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 46, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Spotlight ring if highlighted
    if (b.hi) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 6, 56, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(wob);
    const [cMain, cDark, cRibbon] = b.pal;
    const ink = '#1E293B';

    // Winner character springing out when opened!
    if (b.openProg > 0 && winnerItem) {
      const popY = -36 - S.easeOutBack(b.openProg) * 56;
      S.drawKid(ctx, winnerItem, 0, popY + 42, {
        scale: 0.95,
        pose: 3,
        shadow: false,
        highlight: true,
        bubble: 'Tadaa!!',
      });
    }

    // Box base
    ctx.fillStyle = cMain;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    S.roundRectPath(ctx, -40, -54, 80, 58, 10);
    ctx.fill();
    ctx.stroke();

    // Vertical ribbon
    ctx.fillStyle = cRibbon;
    ctx.fillRect(-9, -54, 18, 58);
    ctx.strokeRect(-9, -54, 18, 58);

    // Cute peeking eyes when closed
    if (b.openProg === 0) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 22px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', 0, -18);
    }

    // Box lid (flies off when openProg > 0!)
    ctx.save();
    if (b.openProg > 0) {
      ctx.translate(b.openProg * 46, -b.openProg * 95);
      ctx.rotate(b.openProg * 0.9);
      ctx.globalAlpha *= Math.max(0, 1 - b.openProg * 0.9);
    }
    ctx.fillStyle = cDark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    S.roundRectPath(ctx, -46, -70, 92, 20, 8);
    ctx.fill();
    ctx.stroke();

    // Lid ribbon + floppy cartoon bow
    ctx.fillStyle = cRibbon;
    ctx.fillRect(-10, -70, 20, 20);
    ctx.beginPath();
    ctx.ellipse(-13, -76, 12, 7, -0.35, 0, Math.PI * 2);
    ctx.ellipse(13, -76, 12, 7, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -73, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function updateAndDrawScene(ctx, W, H, dt, t) {
    // Keep slot anchors responsive
    for (const b of boxes) {
      if (!playState || playState.phase !== 'swap') {
        const p = slotXY(b.slot, W, H);
        b.x = S.damp(b.x, p.x, 16, dt);
        b.y = S.damp(b.y, p.y, 16, dt);
      }
    }

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.44) {
        // Phase 1: Cup-and-ball parabolic arc swaps!
        ps.phase = 'swap';
        ps.swapT += dt;
        if (ps.swapT >= ps.swapDur) {
          ps.swapT = 0;
          // Finish previous swap cleanly
          for (const b of boxes) {
            const sp = slotXY(b.slot, W, H);
            b.x = sp.x;
            b.y = sp.y;
            b.arc = 0;
          }
          // Pick 2 distinct boxes to jump-swap
          const a = boxes[Math.floor(Math.random() * boxes.length)];
          let c = boxes[Math.floor(Math.random() * boxes.length)];
          if (c === a) c = boxes[(boxes.indexOf(a) + 3) % boxes.length];
          const tmp = a.slot;
          a.slot = c.slot;
          c.slot = tmp;
          a.fromX = a.x; a.fromY = a.y;
          c.fromX = c.x; c.fromY = c.y;
          const pa = slotXY(a.slot, W, H);
          const pc = slotXY(c.slot, W, H);
          a.toX = pa.x; a.toY = pa.y; a.arc = -42;
          c.toX = pc.x; c.toY = pc.y; c.arc = 42;
          ps.swapping = [a, c];
          if (ps.audio) ps.audio.flip();
        }
        if (ps.swapping) {
          const sp = S.clamp(ps.swapT / ps.swapDur, 0, 1);
          const ez = S.easeInOutCubic(sp);
          for (const b of ps.swapping) {
            b.x = S.lerp(b.fromX, b.toX, ez);
            b.y = S.lerp(b.fromY, b.toY, ez) + Math.sin(sp * Math.PI) * b.arc;
          }
        }
      } else if (p < 0.8) {
        // Phase 2: Drumroll spotlight hopping across slots ending on winBox
        ps.phase = 'scan';
        const sp = (p - 0.44) / 0.36;
        const ordered = boxes.slice().sort((a, b) => a.slot - b.slot);
        const winPos = ordered.indexOf(ps.winBox);
        const totalSteps = 16 + winPos;
        const step = Math.min(totalSteps, Math.floor(S.easeOutCubic(sp) * (totalSteps + 0.99)));
        const active = ordered[step % ordered.length];
        if (active !== ps.lastHi) {
          ps.lastHi = active;
          boxes.forEach((b) => { b.hi = b === active; b.shake = 0; });
          if (ps.audio) ps.audio.tick();
          stage.setStatus('Hộp nào đang giấu học sinh may mắn đây...');
        }
        active.shake = Math.sin(t * 36) * 0.08;
      } else {
        // Phase 3: Open winning box & spring out chibi character!
        ps.phase = 'open';
        const op = S.clamp((p - 0.8) / 0.16, 0, 1);
        boxes.forEach((b) => {
          b.hi = b === ps.winBox;
          b.dim = b !== ps.winBox;
          b.shake = 0;
        });
        if (!ps.popped) {
          ps.popped = true;
          if (ps.audio) ps.audio.pop();
          particles.burst(ps.winBox.x, ps.winBox.y - 50, 38);
          stage.setStatus(`Bất ngờ chưa: ${ps.winner.label}!`);
        }
        ps.winBox.openProg = op;

        if (p >= 1 && !ps.done) {
          ps.done = true;
          ps.resolve();
        }
      }
    }

    // Draw boxes sorted by Y
    const sorted = boxes.slice().sort((a, b) => a.y - b.y);
    for (const b of sorted) {
      drawGiftBox(ctx, b, t, playState ? playState.winner : null);
    }

    // Roaming cute mini classmates along stage front
    for (const k of crowd) {
      k.x += k.vx * dt;
      if (k.x < 30 || k.x > W - 30) k.vx *= -1;
      const hop = Math.abs(Math.sin(t * (playState ? 6 : 3) + k.ph)) * 4;
      S.drawKid(ctx, k.item, k.x, H - 10 - hop, {
        scale: 0.48,
        flip: k.vx < 0 ? -1 : 1,
        pose: playState && playState.phase === 'open' ? 3 : Math.floor(t * 6 + k.ph) % 2 + 1,
        showTag: false,
      });
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || boxes.length === 0) {
      buildScene(stageHost, ctx.items);
    } else {
      // Seamless zero-rebuild reset!
      particles.clear();
      boxes.forEach((b, i) => {
        b.slot = i;
        b.arc = 0;
        b.shake = 0;
        b.hi = false;
        b.dim = false;
        b.openProg = 0;
      });
    }
    const winBox = boxes[S.hash(winner.id) % boxes.length];
    stage.setStatus('Các hộp quà bắt đầu nhảy múa xáo trộn!');

    return new Promise((resolve) => {
      playState = {
        winner,
        winBox,
        phase: 'swap',
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        swapT: 999,
        swapDur: 0.3,
        swapping: null,
        lastHi: null,
        popped: false,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('mystery-box', { init, play, destroy });
})();
