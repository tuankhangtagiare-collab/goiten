// GAME 3: VÒNG QUAY MAY MẮN – Carnival Wheel + Spring Clapper + Live Zoom Loupe for 200+ students!
(function () {
  const S = window.Stage2D;
  const COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'];

  let stage = null;
  let slices = [];
  let angle = 0;
  let clapperAngle = 0;
  let clapperVel = 0;
  let playState = null;
  let particles = null;
  let cheerKids = [];

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
  }

  function buildScene(stageEl, items) {
    destroy();
    particles = S.createParticles();
    slices = (items && items.length ? items : [{ id: '1', label: '?' }]).slice(0, 250);
    cheerKids = [0, 1, 2, 3].map((i) => ({
      item: slices[i % slices.length] || { id: 'k' + i, label: '' },
      side: i < 2 ? -1 : 1,
      slot: i % 2,
      ph: i * 1.2,
    }));

    stage = S.mountStage(
      stageEl,
      {
        title: 'Vòng quay lễ hội',
        status: `Vòng quay sẵn sàng (${slices.length} ô)`,
        lightHud: true,
      },
      (ctx, W, H, dt, t) => {
        drawWheelScene(ctx, W, H, dt, t);
        particles.updateAndDraw(ctx, dt);
      }
    );
  }

  function currentSliceIndex(n, ang) {
    const arc = (Math.PI * 2) / n;
    const norm = ((Math.PI * 2 - (ang % (Math.PI * 2))) % (Math.PI * 2));
    return Math.floor(norm / arc) % n;
  }

  function drawWheelScene(ctx, W, H, dt, t) {
    // Festive stage backdrop
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#FFFBEB');
    bg.addColorStop(0.55, '#E0F2FE');
    bg.addColorStop(1, '#BFDBFE');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Stage floor
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, H - 54, W, 54);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(0, H - 54, W, 5);

    const n = Math.max(1, slices.length);
    const arc = (Math.PI * 2) / n;

    if (!playState) {
      angle += dt * 0.18;
    } else {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);
      const eased = 1 - Math.pow(1 - p, 4);
      angle = ps.startAngle + ps.totalDelta * eased;

      const idx = currentSliceIndex(n, angle);
      if (idx !== ps.lastIdx) {
        ps.lastIdx = idx;
        clapperVel = -14; // physical peg kick!
        if (ps.audio) ps.audio.tick();
      }
      if (p >= 1 && !ps.done) {
        ps.done = true;
        particles.burst(W * 0.5, H * 0.52, 42);
        stage.setStatus(`Dừng chính xác tại: ${ps.winner.label}!`);
        ps.resolve();
      }
    }

    // Spring physics for red clapper
    clapperVel += (-clapperAngle * 180 - clapperVel * 14) * dt;
    clapperAngle = S.clamp(clapperAngle + clapperVel * dt, -0.65, 0.25);

    const cx = W * 0.5;
    const cy = H * 0.54;
    const R = Math.max(115, Math.min(W * 0.28, H * 0.37));

    // Cheering chibi classmates left & right
    for (const ck of cheerKids) {
      const kx = cx + ck.side * (R + 74 + ck.slot * 64);
      if (kx > 36 && kx < W - 36) {
        const hop = Math.abs(Math.sin(t * (playState ? 6 : 2.2) + ck.ph)) * (playState ? 8 : 2);
        S.drawKid(ctx, ck.item, kx, H - 24 - hop, {
          scale: 0.78,
          flip: -ck.side,
          pose: playState ? 3 : 0,
          showTag: false,
        });
      }
    }

    // Wheel stand base
    ctx.fillStyle = '#1E3A5F';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 46, H - 30);
    ctx.lineTo(cx + 46, H - 30);
    ctx.lineTo(cx + 22, cy + 20);
    ctx.lineTo(cx - 22, cy + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Outer navy carnival rim
    ctx.beginPath();
    ctx.arc(cx, cy, R + 15, 0, Math.PI * 2);
    ctx.fillStyle = '#1E3A5F';
    ctx.fill();
    ctx.stroke();

    // Chasing LED bulbs around rim
    for (let b = 0; b < 24; b++) {
      const ba = (b / 24) * Math.PI * 2;
      const lit = (b + Math.floor(t * 8)) % 2 === 0;
      ctx.fillStyle = lit ? '#FEF08A' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ba) * (R + 8), cy + Math.sin(ba) * (R + 8), lit ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wheel wedges
    const labelStride = n <= 44 ? 1 : Math.ceil(n / 36);
    for (let i = 0; i < n; i++) {
      const a0 = angle + i * arc;
      const a1 = a0 + arc;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fill();
      if (n <= 90) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = n > 45 ? 0.8 : 1.8;
        ctx.stroke();
      }

      if (i % labelStride === 0) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a0 + arc / 2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        const fs = n > 34 ? 11 : n > 20 ? 12.5 : 14;
        ctx.font = `700 ${fs}px "Segoe UI", sans-serif`;
        const txt = String(slices[i].label || '');
        ctx.fillText(txt.length > 15 ? txt.slice(0, 14) + '…' : txt, R - 14, 0);
        ctx.restore();
      }
    }

    // Center golden star hub
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1E3A5F';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();

    // Spring-loaded red clapper at right (angle 0)
    ctx.save();
    ctx.translate(cx + R + 18, cy);
    ctx.rotate(clapperAngle);
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.lineTo(4, -14);
    ctx.lineTo(4, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(2, 0, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Live Zoom Callout Pill at top-center (makes even 200-slice wheels 100% readable!)
    const activeSlice = slices[currentSliceIndex(n, angle)];
    if (activeSlice) {
      const text = 'Kim chỉ: ' + activeSlice.label;
      ctx.font = '800 15px "Segoe UI", sans-serif';
      const tw = Math.min(320, ctx.measureText(text).width + 32);
      const bx = cx - tw / 2;
      const by = Math.max(50, cy - R - 50);
      S.roundRectPath(ctx, bx, by, tw, 32, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#F59E0B';
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, by + 16.5);
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    let pool = (ctx.items || []).slice(0, 250);
    if (!pool.some((x) => x.id === winner.id)) {
      if (pool.length >= 250) pool[pool.length - 1] = winner;
      else pool.push(winner);
    }
    slices = pool;
    const n = slices.length;
    const arc = (Math.PI * 2) / n;
    const winIdx = Math.max(0, slices.findIndex((s) => s.id === winner.id));

    const startAngle = angle % (Math.PI * 2);
    // Land inside winner slice (slightly randomized within middle 50% of slice for realistic carnival feel!)
    const jitter = (0.3 + Math.random() * 0.4) * arc;
    const desiredMod = (Math.PI * 2 - ((winIdx * arc + jitter) % (Math.PI * 2))) % (Math.PI * 2);
    let delta = desiredMod - startAngle;
    if (delta < 0) delta += Math.PI * 2;
    const totalDelta = 7 * Math.PI * 2 + delta;

    stage.setStatus('Vòng quay đang xoay tít...');

    return new Promise((resolve) => {
      playState = {
        winner,
        startAngle,
        totalDelta,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        audio: ctx.audio,
        lastIdx: -1,
        done: false,
        resolve,
      };
    });
  }

  window.GameEngine.register('wheel', { init, play, destroy });
})();
