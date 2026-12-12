// GAME 9: BONG BÓNG BAY CAO – Students dangle from floating balloons (supports 10 to 240+ students!)
(function () {
  const S = window.Stage2D;
  const BL_COLS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4', '#F97316'];

  let stage = null;
  let stageHost = null;
  let flyers = [];
  let clouds = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    flyers = [];
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const list = (items || []).slice(0, 240);
    const total = list.length;
    const scale = total <= 22 ? 0.9 : total <= 65 ? 0.74 : total <= 130 ? 0.62 : 0.52;

    clouds = Array.from({ length: 7 }, (_, i) => ({
      x: (i * 190) % 900,
      y: 70 + (i % 4) * 90,
      spd: 14 + (i % 3) * 8,
      sc: 0.8 + (i % 3) * 0.25,
    }));

    stage = S.mountStage(
      stageEl,
      {
        title: 'Bong bóng may mắn',
        status: `${total} bạn nhỏ đang đu bóng bay lơ lửng giữa bầu trời!`,
        lightHud: true,
        onResize(w, h) {
          flyers.forEach((f) => {
            f.x = S.clamp(f.x, 48, w - 48);
            f.y = S.clamp(f.y, 92, h - 56);
          });
        },
      },
      (ctx, W, H, dt, t) => {
        drawSkyBackdrop(ctx, W, H, dt);
        updateAndDrawBalloons(ctx, W, H, dt, t, scale, total);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    flyers = list.map((item, idx) => ({
      item,
      idx,
      color: BL_COLS[idx % BL_COLS.length],
      x: S.rnd(54, Math.max(90, W - 54)),
      y: S.rnd(98, Math.max(140, H - 64)),
      vx: S.rnd(-24, 24),
      vy: S.rnd(-16, 16),
      ph: S.rnd(0, Math.PI * 2),
      inflate: 1,
      popped: false,
      dim: false,
    }));
  }

  function drawSkyBackdrop(ctx, W, H, dt) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#38BDF8');
    sky.addColorStop(0.65, '#BAE6FD');
    sky.addColorStop(1, '#ECFDF5');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Fluffy drifting clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    for (const c of clouds) {
      c.x += c.spd * dt;
      if (c.x > W + 90) c.x = -90;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 24 * c.sc, 0, Math.PI * 2);
      ctx.arc(c.x + 22 * c.sc, c.y - 6 * c.sc, 28 * c.sc, 0, Math.PI * 2);
      ctx.arc(c.x + 46 * c.sc, c.y, 22 * c.sc, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBalloonFlyer(ctx, f, scale, t, showTag, highlight) {
    ctx.save();
    ctx.translate(f.x, f.y);
    if (f.dim) ctx.globalAlpha = 0.24;

    const sway = Math.sin(t * 2.4 + f.ph) * 0.06;
    ctx.rotate(sway);

    if (!f.popped) {
      // String down to kid's hands
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 6 * scale);
      ctx.lineTo(0, 34 * scale);
      ctx.stroke();

      // Glossy cartoon balloon
      const br = 30 * scale * f.inflate;
      ctx.fillStyle = f.color;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.6 * scale;
      ctx.beginPath();
      ctx.ellipse(0, -24 * scale * f.inflate, br * 0.9, br * 1.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Specular shine
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.beginPath();
      ctx.ellipse(-br * 0.34, -32 * scale * f.inflate, br * 0.22, br * 0.36, -0.35, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Cute striped safety parachute after balloon pops!
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-28, -28); ctx.lineTo(0, 18);
      ctx.moveTo(28, -28); ctx.lineTo(0, 18);
      ctx.stroke();

      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -28, 32, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Chibi student dangling cheerfully below balloon (label drawn in screen space below for anti-overlap!)
    S.drawKid(ctx, f.item, 0, 68 * scale, {
      scale: scale * 0.78,
      pose: 3,
      shadow: false,
      showTag: false,
      bubble: f.popped ? 'Yeee!!' : '',
    });

    ctx.restore();

    if (showTag && !f.dim) {
      const tag = S.getTagSprite(f.item.label, highlight ? 1 : 0);
      const topY = f.y - (26 * f.inflate + 30) * scale - tag.height * 0.5;
      S.drawSmartTag(ctx, f.item.id, f.item.label, f.x, topY, highlight ? 1 : 0, highlight);
    }
  }

  function drawPaperPlane(ctx, x, y, ang) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-14, -11);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function updateAndDrawBalloons(ctx, W, H, dt, t, scale, total) {
    let dart = null;

    for (const f of flyers) {
      if (playState && f === playState.target && playState.elapsed / playState.durationMs >= 0.5) {
        continue;
      }
      f.x += (f.vx + Math.sin(t * 1.4 + f.ph) * 12) * dt;
      f.y += (f.vy + Math.cos(t * 1.7 + f.ph) * 10) * dt;
      if (f.x < 48) { f.x = 48; f.vx = Math.abs(f.vx); }
      if (f.x > W - 48) { f.x = W - 48; f.vx = -Math.abs(f.vx); }
      if (f.y < 94) { f.y = 94; f.vy = Math.abs(f.vy); }
      if (f.y > H - 64) { f.y = H - 64; f.vy = -Math.abs(f.vy); }
    }

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.55) {
        // Golden paper-airplane zips around sky hunting a balloon!
        const sp = p / 0.55;
        const tx = sp < 0.72 ? W * 0.5 + Math.cos(sp * Math.PI * 4) * (W * 0.34) : ps.target.x;
        const ty = sp < 0.72 ? H * 0.45 + Math.sin(sp * Math.PI * 3) * (H * 0.24) : ps.target.y - 24;
        const prevX = ps.dx == null ? 40 : ps.dx;
        const prevY = ps.dy == null ? H * 0.5 : ps.dy;
        ps.dx = S.damp(prevX, tx, 9, dt);
        ps.dy = S.damp(prevY, ty, 9, dt);
        dart = { x: ps.dx, y: ps.dy, ang: Math.atan2(ps.dy - prevY, ps.dx - prevX) };

        if (ps.elapsed - ps.lastTick > 300) {
          ps.lastTick = ps.elapsed;
          if (ps.audio) ps.audio.tick();
        }
      } else if (p < 0.82) {
        const ip = (p - 0.55) / 0.27;
        flyers.forEach((f) => (f.dim = f !== ps.target));
        ps.target.x = S.damp(ps.target.x, W * 0.5, 11, dt);
        ps.target.y = S.damp(ps.target.y, H * 0.44, 11, dt);
        ps.target.inflate = 1 + S.easeInOutCubic(ip) * 0.65 + Math.sin(t * 40) * 0.04;
        stage.setStatus('Quả bóng đang phồng căng hết cỡ...');
      } else {
        // POP! Confetti explosion + parachute landing!
        if (!ps.target.popped) {
          ps.target.popped = true;
          if (ps.audio) ps.audio.pop();
          particles.burst(ps.target.x, ps.target.y - 30, 46);
          stage.setStatus(`BỤP!! Bóng nổ gọi tên: ${ps.winner.label}!`);
        }
        ps.target.y += dt * 36;
        if (p >= 1 && !ps.done) {
          ps.done = true;
          ps.resolve();
        }
      }
    }

    // Draw target first in priority if active so its label claims center screen space
    if (playState && playState.target) {
      // Reserve label slot after drawing others visually below
    }
    for (const f of flyers) {
      if (playState && f === playState.target) continue;
      const nearDart = Boolean(dart && Math.hypot(f.x - dart.x, f.y - dart.y) < 80);
      drawBalloonFlyer(ctx, f, scale, t, true, nearDart);
    }
    if (playState && playState.target) {
      drawBalloonFlyer(ctx, playState.target, Math.max(scale, 1.05), t, true, true);
    }
    if (dart) drawPaperPlane(ctx, dart.x, dart.y, dart.ang);
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || flyers.length === 0) {
      let pool = (ctx.items || []).slice(0, 240);
      if (!pool.some((x) => x.id === winner.id)) {
        if (pool.length >= 240) pool[pool.length - 1] = winner;
        else pool.push(winner);
      }
      buildScene(stageHost, pool);
    } else {
      particles.clear();
      flyers.forEach((f) => {
        f.inflate = 1;
        f.popped = false;
        f.dim = false;
      });
      if (!flyers.some((f) => f.item.id === winner.id)) {
        flyers[flyers.length - 1].item = winner;
      }
    }

    const target = flyers.find((f) => f.item.id === winner.id) || flyers[0];
    target.item = winner;
    stage.setStatus('Phi tiêu máy bay giấy đang lượn tìm bóng bay!');

    return new Promise((resolve) => {
      playState = {
        winner,
        target,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        lastTick: 0,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('balloons', { init, play, destroy });
})();
