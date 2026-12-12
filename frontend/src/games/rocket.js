// GAME 5: TÊN LỬA VŨ TRỤ – Vertical Space Race to the Moon (supports 10 to 250+ student rockets!)
(function () {
  const S = window.Stage2D;
  const RK_COLORS = ['#EF4444', '#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#EC4899', '#FB923C', '#14B8A6'];

  let stage = null;
  let stageHost = null;
  let rockets = [];
  let stars = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    rockets = [];
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const list = (items || []).slice(0, 240);
    const total = list.length;
    const scale = total <= 10 ? 1 : total <= 30 ? 0.8 : total <= 90 ? 0.64 : 0.52;

    stars = Array.from({ length: 48 }, (_, i) => ({
      rx: ((i * 61 + 11) % 98) / 100,
      ry: ((i * 37 + 19) % 98) / 100,
      r: (i % 3) * 0.7 + 1,
    }));

    let camAlt = 0; // 0 (ground) -> 1 (deep space & Moon)

    stage = S.mountStage(
      stageEl,
      {
        title: 'Tên lửa vũ trụ',
        status: `${total} phi thuyền học sinh đã nạp đầy nhiên liệu!`,
        lightHud: false,
      },
      (ctx, W, H, dt, t) => {
        if (playState) {
          camAlt = S.clamp(playState.elapsed / (playState.durationMs * 0.85), 0, 1);
        } else {
          camAlt = 0;
        }
        drawSpaceClimbBackdrop(ctx, W, H, t, camAlt);
        updateAndDrawRockets(ctx, W, H, dt, t, scale, total, camAlt);
        particles.updateAndDraw(ctx, dt);
      }
    );

    rockets = list.map((item, idx) => ({
      item,
      idx,
      color: RK_COLORS[idx % RK_COLORS.length],
      x: 0,
      y: 0,
      ph: S.rnd(0, Math.PI * 2),
      finalRatio: 0.42 + ((idx * 29) % 44) * 0.01,
      isWinner: false,
      firing: false,
      turbo: false,
    }));
  }

  function drawSpaceClimbBackdrop(ctx, W, H, t, alt) {
    // Sky transitions smoothly from launchpad dusk -> stratosphere -> deep cosmos!
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (alt < 0.35) {
      g.addColorStop(0, '#0F172A');
      g.addColorStop(0.6, '#1E3A8A');
      g.addColorStop(1, '#38BDF8');
    } else {
      g.addColorStop(0, '#030712');
      g.addColorStop(0.6, '#0F172A');
      g.addColorStop(1, '#1E1B4B');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Scrolling starfield
    const starScroll = alt * 520;
    ctx.fillStyle = '#FFFFFF';
    for (const st of stars) {
      const sy = ((st.ry * H + starScroll) % H);
      ctx.globalAlpha = 0.35 + alt * 0.55;
      ctx.beginPath();
      ctx.arc(st.rx * W, sy, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Ringed planet scrolling past mid-flight
    const planetY = -120 + alt * (H + 220);
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.arc(W * 0.14, planetY, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FED7AA';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(W * 0.14, planetY, 56, 12, -0.25, 0, Math.PI * 2);
    ctx.stroke();

    // Moon finish line descending into top of screen near finish!
    if (alt > 0.55) {
      const moonProg = S.clamp((alt - 0.55) / 0.45, 0, 1);
      const my = S.lerp(-60, 74, S.easeOutCubic(moonProg));
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#CA8A04';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W * 0.5, my, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(W * 0.5 - 14, my - 8, 8, 0, Math.PI * 2);
      ctx.arc(W * 0.5 + 15, my + 10, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Launchpad ground (scrolls downward away after liftoff!)
    if (alt < 0.35) {
      const gy = H - 36 + alt * 320;
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, gy, W, 60);
      ctx.fillStyle = '#FACC15';
      for (let x = 0; x < W; x += 48) {
        ctx.fillRect(x, gy, 24, 6);
      }
    }
  }

  function drawCartoonRocket(ctx, r, scale, t, showTag, highlight) {
    ctx.save();
    ctx.translate(r.x, r.y);

    // Exhaust flame
    if (r.firing) {
      const fl = (r.turbo ? 42 : 26) * scale * (0.85 + 0.3 * Math.sin(t * 45 + r.ph));
      ctx.fillStyle = r.turbo ? '#38BDF8' : '#F97316';
      ctx.beginPath();
      ctx.moveTo(-9 * scale, 22 * scale);
      ctx.lineTo(9 * scale, 22 * scale);
      ctx.lineTo(0, 22 * scale + fl);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(-5 * scale, 22 * scale);
      ctx.lineTo(5 * scale, 22 * scale);
      ctx.lineTo(0, 22 * scale + fl * 0.6);
      ctx.closePath();
      ctx.fill();
    }

    const ink = '#0F172A';
    ctx.lineWidth = 2.6 * scale;
    ctx.strokeStyle = ink;

    // Side fins
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.moveTo(-13 * scale, 6 * scale);
    ctx.lineTo(-24 * scale, 24 * scale);
    ctx.lineTo(-11 * scale, 20 * scale);
    ctx.closePath();
    ctx.moveTo(13 * scale, 6 * scale);
    ctx.lineTo(24 * scale, 24 * scale);
    ctx.lineTo(11 * scale, 20 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Chubby fuselage
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(0, -34 * scale);
    ctx.quadraticCurveTo(18 * scale, -14 * scale, 14 * scale, 21 * scale);
    ctx.lineTo(-14 * scale, 21 * scale);
    ctx.quadraticCurveTo(-18 * scale, -14 * scale, 0, -34 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Colored nose cone
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.moveTo(0, -34 * scale);
    ctx.quadraticCurveTo(11 * scale, -22 * scale, 12 * scale, -14 * scale);
    ctx.lineTo(-12 * scale, -14 * scale);
    ctx.quadraticCurveTo(-11 * scale, -22 * scale, 0, -34 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Round astronaut porthole with cute face!
    ctx.fillStyle = '#BAE6FD';
    ctx.beginPath();
    ctx.arc(0, 1 * scale, 8.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFE0C4';
    ctx.beginPath();
    ctx.arc(0, 2 * scale, 5.8 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(-2.2 * scale, 1.5 * scale, 1.1 * scale, 0, Math.PI * 2);
    ctx.arc(2.2 * scale, 1.5 * scale, 1.1 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (showTag) {
      const tag = S.getTagSprite(r.item.label, highlight ? 1 : 0);
      S.drawSmartTag(ctx, r.item.id, r.item.label, r.x, r.y - 36 * scale - tag.height, highlight ? 1 : 0, highlight);
    }
  }

  function updateAndDrawRockets(ctx, W, H, dt, t, scale, total) {
    const padX = 52;
    const usableW = Math.max(200, W - padX * 2);
    const groundY = H - 56;
    const finishY = 112;

    let leader = null;
    let minY = 1e9;

    for (const r of rockets) {
      const frac = total <= 1 ? 0.5 : r.idx / (total - 1);
      const baseX = padX + frac * usableW;

      if (!playState) {
        r.firing = false;
        r.turbo = false;
        r.x = baseX;
        r.y = groundY - (r.idx % 3) * 16;
      } else {
        const ps = playState;
        const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);
        r.firing = true;
        const wobble = Math.sin(t * 14 + r.ph) * 2.2;
        let prog;
        if (r.isWinner) {
          if (p < 0.65) {
            prog = p * 0.88;
          } else {
            r.turbo = true;
            prog = S.lerp(0.65 * 0.88, 1.0, S.easeInOutCubic((p - 0.65) / 0.35));
          }
          // Smoothly steer winner toward Moon center X in final stretch!
          const moonMix = p > 0.65 ? S.easeInOutCubic((p - 0.65) / 0.35) : 0;
          r.x = S.lerp(baseX, W * 0.5, moonMix) + wobble;
        } else {
          prog = Math.pow(p, 1.1) * r.finalRatio;
          r.x = baseX + wobble;
        }
        r.y = S.lerp(groundY, finishY, S.clamp(prog, 0, 1));

        if (r.turbo && Math.random() < 0.5) {
          particles.puff(r.x, r.y + 28 * scale, 'rgba(253, 224, 71, 0.85)');
        } else if (p < 0.25 && Math.random() < 0.08) {
          particles.puff(r.x, r.y + 24 * scale, 'rgba(226, 232, 240, 0.7)');
        }
      }

      if (r.y < minY) {
        minY = r.y;
        leader = r;
      }
    }

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      if (ps.elapsed - ps.lastTick > 550 && ps.elapsed < ps.durationMs * 0.9) {
        ps.lastTick = ps.elapsed;
        if (leader) stage.setStatus(`Đang dẫn đầu độ cao: ${leader.item.label}!`);
      }
      if (ps.elapsed >= ps.durationMs && !ps.done) {
        ps.done = true;
        particles.burst(W * 0.5, finishY - 24, 40);
        stage.setStatus(`Đặt chân lên Mặt Trăng đầu tiên: ${ps.winner.label}!`);
        ps.resolve();
      }
    }

    // Draw winner & leader first in label collision priority, while keeping winner rocket visually on top
    const winRk = rockets.find((r) => r.isWinner);
    for (const r of rockets) {
      if (r.isWinner) continue;
      drawCartoonRocket(ctx, r, scale, t, false, false);
    }
    if (winRk) {
      drawCartoonRocket(ctx, winRk, Math.max(scale, 0.88), t, true, Boolean(playState));
    }
    for (const r of rockets) {
      if (r.isWinner) continue;
      const isLead = leader === r && Boolean(playState);
      const tag = S.getTagSprite(r.item.label, isLead ? 1 : 0);
      S.drawSmartTag(ctx, r.item.id, r.item.label, r.x, r.y - 36 * scale - tag.height, isLead ? 1 : 0, isLead);
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || rockets.length === 0) {
      let pool = (ctx.items || []).slice(0, 240);
      if (!pool.some((x) => x.id === winner.id)) {
        if (pool.length >= 240) pool[pool.length - 1] = winner;
        else pool.push(winner);
      }
      buildScene(stageHost, pool);
    } else {
      particles.clear();
      rockets.forEach((r, i) => {
        r.isWinner = false;
        r.firing = false;
        r.turbo = false;
        r.finalRatio = 0.42 + (((i + Math.floor(Math.random() * 13)) * 29) % 44) * 0.01;
      });
      if (!rockets.some((r) => r.item.id === winner.id)) {
        rockets[rockets.length - 1].item = winner;
      }
    }

    const winRk = rockets.find((r) => r.item.id === winner.id) || rockets[0];
    winRk.item = winner;
    winRk.isWinner = true;

    if (ctx.audio) ctx.audio.launch();
    stage.setStatus('3... 2... 1... Khai hỏa phóng lên Mặt Trăng!');

    return new Promise((resolve) => {
      playState = {
        winner,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        lastTick: 0,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('rocket', { init, play, destroy });
})();
