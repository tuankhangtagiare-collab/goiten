// GAME 10: CÁNH CỬA BÍ ẨN – Whimsical Classroom Hallway + Knocking Fake-out + 3D Door Reveal!
(function () {
  const S = window.Stage2D;
  const DOOR_COLS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

  let stage = null;
  let stageHost = null;
  let doors = [];
  let crowd = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    doors = [];
    crowd = [];
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const all = (items || []).slice(0, 200);

    stage = S.mountStage(
      stageEl,
      {
        title: 'Cánh cửa bí ẩn',
        status: 'Cốc cốc! Các bạn nhỏ đang trốn sau 6 cánh cửa lớp học!',
        lightHud: false,
      },
      (ctx, W, H, dt, t) => {
        drawHallwayBackdrop(ctx, W, H);
        updateAndDrawDoors(ctx, W, H, dt, t);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W } = stage.size;
    doors = Array.from({ length: 6 }, (_, i) => ({
      idx: i,
      color: DOOR_COLS[i],
      x: 0,
      y: 0,
      hi: false,
      dim: false,
      shake: 0,
      openProg: 0,
      peek: false,
      bubble: '',
    }));

    crowd = all.slice(0, 32).map((item, i) => ({
      item,
      x: S.rnd(36, Math.max(60, W - 36)),
      vx: (i % 2 === 0 ? 1 : -1) * S.rnd(28, 54),
      ph: i * 0.7,
    }));
  }

  function drawHallwayBackdrop(ctx, W, H) {
    // Cozy warm hallway wall + wooden floorboards
    const wall = ctx.createLinearGradient(0, 0, 0, H * 0.74);
    wall.addColorStop(0, '#1E1B4B');
    wall.addColorStop(1, '#312E81');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H * 0.74);

    // Baseboard trim
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(0, H * 0.73, W, 6);

    // Polished wood floor
    const floor = ctx.createLinearGradient(0, H * 0.74, 0, H);
    floor.addColorStop(0, '#92400E');
    floor.addColorStop(1, '#451A03');
    ctx.fillStyle = floor;
    ctx.fillRect(0, H * 0.74, W, H * 0.26);
  }

  function drawCartoonDoor(ctx, d, W, H, t, winnerItem) {
    const dw = Math.min(104, Math.max(78, W * 0.115));
    const dh = Math.min(182, Math.max(140, H * 0.42));

    ctx.save();
    ctx.translate(d.x, d.y);
    if (d.dim) ctx.globalAlpha = 0.28;
    ctx.rotate(d.shake);

    // Spotlight cone from ceiling when highlighted
    if (d.hi) {
      const sg = ctx.createLinearGradient(0, -dh - 80, 0, 10);
      sg.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
      sg.addColorStop(1, 'rgba(254, 240, 138, 0.05)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(-20, -dh - 80);
      ctx.lineTo(20, -dh - 80);
      ctx.lineTo(dw * 0.85, 12);
      ctx.lineTo(-dw * 0.85, 12);
      ctx.closePath();
      ctx.fill();
    }

    // Warm golden room interior inside doorframe
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 5;
    S.roundRectPath(ctx, -dw / 2, -dh, dw, dh, 14);
    ctx.fill();
    ctx.stroke();

    // Funny peeking eyes on decoy fake-out!
    if (d.peek) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(dw / 2 - 22, -dh, 22, dh);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(dw / 2 - 11, -dh * 0.55, 4.5, 0, Math.PI * 2);
      ctx.arc(dw / 2 - 11, -dh * 0.47, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Winning student stepping out when door swings open!
    if (d.openProg > 0.15 && winnerItem) {
      const stepScale = S.lerp(0.65, 1.02, S.easeOutBack(d.openProg));
      S.drawKid(ctx, winnerItem, 0, 6 + d.openProg * 10, {
        scale: stepScale,
        pose: 3,
        highlight: true,
        bubble: 'Có em ạ!!',
      });
    }

    // Swinging door leaf anchored at left hinge (-dw/2)
    const openW = dw * Math.cos(d.openProg * Math.PI * 0.46) * (d.peek ? 0.8 : 1);
    ctx.fillStyle = d.color;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    S.roundRectPath(ctx, -dw / 2, -dh, Math.max(10, openW), dh, 12);
    ctx.fill();
    ctx.stroke();

    if (openW > 28) {
      // Cute round porthole window & door number plaque
      const cx = -dw / 2 + openW * 0.5;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.arc(cx, -dh * 0.72, Math.min(15, openW * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E293B';
      ctx.font = '800 15px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(d.idx + 1), cx, -dh * 0.72 + 0.5);

      // Brass doorknob
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(-dw / 2 + openW - 12, -dh * 0.46, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (d.bubble) {
      const b = S.getTagSprite(d.bubble, 2);
      ctx.drawImage(b, -b.width / 2, -dh - 32);
    }

    ctx.restore();
  }

  function updateAndDrawDoors(ctx, W, H, dt, t) {
    const gap = Math.min(132, (W - 72) / 6);
    const startX = W * 0.5 - gap * 2.5;
    const baseY = H * 0.74;

    doors.forEach((d, i) => {
      d.x = startX + i * gap;
      d.y = baseY;
      if (!playState) {
        // Occasional playful "Cốc cốc" knock vibration when idle
        d.shake = Math.sin(t * 24 + i * 2) * (Math.sin(t * 1.5 + i) > 0.92 ? 0.03 : 0);
      }
    });

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.68) {
        const sp = p / 0.68;
        const totalSteps = 12 + ps.winDoor.idx;
        const step = Math.min(totalSteps, Math.floor(S.easeOutCubic(sp) * (totalSteps + 0.99)));
        const active = doors[step % doors.length];
        if (active !== ps.lastDoor) {
          ps.lastDoor = active;
          doors.forEach((d) => { d.hi = d === active; d.shake = 0; d.peek = false; d.bubble = ''; });
          if (ps.audio) ps.audio.tick();
          if (step === totalSteps - 2 && active !== ps.winDoor) {
            active.peek = true;
            active.bubble = 'Nhầm cửa!';
            stage.setStatus('Hé cửa xem thử... ơ nhầm phòng rồi!');
          } else {
            active.bubble = 'Cốc cốc!';
          }
        }
        active.shake = Math.sin(t * 36) * 0.035;
      } else {
        const op = S.clamp((p - 0.68) / 0.24, 0, 1);
        doors.forEach((d) => {
          d.hi = d === ps.winDoor;
          d.dim = d !== ps.winDoor;
          d.shake = 0;
          d.peek = false;
          d.bubble = '';
        });
        if (!ps.opened) {
          ps.opened = true;
          if (ps.audio) ps.audio.flip();
          particles.burst(ps.winDoor.x, ps.winDoor.y - 80, 38);
          stage.setStatus(`Cánh cửa số ${ps.winDoor.idx + 1} mở ra: ${ps.winner.label}!`);
        }
        ps.winDoor.openProg = S.easeOutCubic(op);

        if (p >= 1 && !ps.done) {
          ps.done = true;
          ps.resolve();
        }
      }
    }

    for (const d of doors) {
      drawCartoonDoor(ctx, d, W, H, t, playState && d === playState.winDoor ? playState.winner : null);
    }

    // Roaming classmates in foreground hallway when idle
    if (!playState) {
      for (const k of crowd) {
        k.x += k.vx * dt;
        if (k.x < 32 || k.x > W - 32) k.vx *= -1;
        S.drawKid(ctx, k.item, k.x, H - 12, {
          scale: 0.46,
          flip: k.vx < 0 ? -1 : 1,
          pose: Math.floor(t * 6 + k.ph) % 2 + 1,
          showTag: false,
        });
      }
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || doors.length === 0) {
      buildScene(stageHost, ctx.items);
    } else {
      particles.clear();
      doors.forEach((d) => {
        d.hi = false;
        d.dim = false;
        d.shake = 0;
        d.openProg = 0;
        d.peek = false;
        d.bubble = '';
      });
    }
    const winDoor = doors[S.hash(winner.id) % doors.length];
    stage.setStatus('Đèn sân khấu đang gõ cửa từng phòng...');

    return new Promise((resolve) => {
      playState = {
        winner,
        winDoor,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        lastDoor: null,
        opened: false,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('doors', { init, play, destroy });
})();
