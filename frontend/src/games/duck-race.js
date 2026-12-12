// GAME 2: ĐUA VỊT SÔNG XANH – Smooth 60fps Canvas River Peloton (supports 10 to 250+ ducks!)
(function () {
  const S = window.Stage2D;
  const DUCK_BODY = ['#FACC15', '#FDE047', '#FB923C', '#34D399', '#F472B6', '#60A5FA', '#A78BFA', '#FBBF24'];
  const duckSpriteCache = new Map();

  let stage = null;
  let stageHost = null;
  let ducks = [];
  let fans = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    ducks = [];
    fans = [];
  }

  function getDuckSprite(bucket, coolGlasses) {
    const key = bucket + ':' + (coolGlasses ? 1 : 0);
    if (duckSpriteCache.has(key)) return duckSpriteCache.get(key);

    const c = document.createElement('canvas');
    c.width = 76;
    c.height = 64;
    const g = c.getContext('2d');
    const col = DUCK_BODY[bucket % DUCK_BODY.length];
    const ink = '#1E293B';
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // Tail & body
    g.fillStyle = col;
    g.strokeStyle = ink;
    g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(11, 36);
    g.lineTo(4, 25);
    g.lineTo(17, 29);
    g.closePath();
    g.fill();
    g.stroke();

    g.beginPath();
    g.ellipse(32, 40, 21, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Cute wing
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(29, 40, 11, 6.5, -0.15, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Head
    g.fillStyle = col;
    g.beginPath();
    g.arc(48, 23, 12.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Orange beak
    g.fillStyle = '#F97316';
    g.beginPath();
    g.moveTo(58, 20);
    g.lineTo(70, 24);
    g.lineTo(58, 28);
    g.closePath();
    g.fill();
    g.stroke();

    if (coolGlasses) {
      // Winner sunglasses!
      g.fillStyle = '#0F172A';
      g.fillRect(44, 17, 15, 6);
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 1.5;
      g.strokeRect(44, 17, 15, 6);
    } else {
      g.fillStyle = '#0F172A';
      g.beginPath();
      g.arc(51, 21, 2.7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.arc(52, 20, 1, 0, Math.PI * 2);
      g.fill();
    }

    // Little sailor/party hat on some ducks
    if (bucket % 3 === 0) {
      g.fillStyle = '#EF4444';
      g.strokeStyle = ink;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(41, 12);
      g.lineTo(48, 2);
      g.lineTo(55, 12);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (bucket % 3 === 1) {
      g.fillStyle = '#FFFFFF';
      g.strokeStyle = ink;
      g.lineWidth = 2.2;
      S.roundRectPath(g, 40, 7, 15, 6, 3);
      g.fill();
      g.stroke();
    }

    duckSpriteCache.set(key, c);
    return c;
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const list = (items || []).slice(0, 240);
    const total = list.length;
    const scale = total <= 14 ? 1 : total <= 45 ? 0.85 : total <= 110 ? 0.72 : 0.62;

    fans = Array.from({ length: 12 }, (_, i) => ({
      item: { id: 'fan_' + i, label: '' },
      rx: (i + 0.6) / 12,
      ph: i * 0.7,
    }));

    let scrollX = 0;

    stage = S.mountStage(
      stageEl,
      {
        title: 'Đua vịt sông xanh',
        status: `${total} chú vịt đã xuống nước chờ hiệu lệnh!`,
        lightHud: true,
      },
      (ctx, W, H, dt, t) => {
        if (playState) scrollX += dt * 210;
        else scrollX += dt * 28;
        drawRiverScene(ctx, W, H, t, scrollX);
        updateAndDrawDucks(ctx, W, H, dt, t, scale, total);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { h: H } = stage.size;
    const riverTop = 104;
    const riverBot = Math.max(riverTop + 80, H - 24);

    ducks = list.map((item, idx) => {
      const laneFrac = total <= 1 ? 0.5 : idx / (total - 1);
      const yBase = S.lerp(riverTop + 26, riverBot - 16, laneFrac);
      return {
        item,
        idx,
        bucket: S.hash(item.id) % 24,
        x: 42 + (idx % 5) * 14,
        y: yBase,
        yBase,
        ph: S.rnd(0, Math.PI * 2),
        freq: S.rnd(1.8, 3.6),
        finalRatio: 0.55 + ((idx * 37) % 36) * 0.01,
        isWinner: false,
        turbo: false,
      };
    });
  }

  function drawRiverScene(ctx, W, H, t, scrollX) {
    // Sunny sky & lush green spectator bank
    ctx.fillStyle = '#BAE6FD';
    ctx.fillRect(0, 0, W, 92);

    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(0, 52, W, 42);
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(0, 88, W, 8);

    // Smooth sub-pixel cheering spectators on bank (ZERO DOM jitter!)
    for (const f of fans) {
      const hop = Math.abs(Math.sin(t * (playState ? 6.5 : 2.4) + f.ph)) * (playState ? 7 : 2.5);
      S.drawKid(ctx, f.item, f.rx * W, 88 - hop, {
        scale: 0.52,
        pose: playState ? 3 : 0,
        showTag: false,
      });
    }

    // Sparkling river water
    const water = ctx.createLinearGradient(0, 96, 0, H);
    water.addColorStop(0, '#38BDF8');
    water.addColorStop(0.5, '#0284C7');
    water.addColorStop(1, '#0369A1');
    ctx.fillStyle = water;
    ctx.fillRect(0, 96, W, H - 96);

    // Scrolling water ripples & lily pads
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 18; i++) {
      const wx = (((i * 130 - scrollX) % (W + 140)) + (W + 140)) % (W + 140) - 70;
      const wy = 118 + ((i * 53) % Math.max(60, H - 140));
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 18, wy - 4, wx + 36, wy);
      ctx.stroke();
    }

    // Finish line checkered ribbon (slides in smoothly or stays on right)
    const finishX = W - 76;
    const sq = 14;
    for (let y = 96, row = 0; y < H; y += sq, row++) {
      ctx.fillStyle = row % 2 === 0 ? '#0F172A' : '#FFFFFF';
      ctx.fillRect(finishX, y, sq, sq);
      ctx.fillStyle = row % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(finishX + sq, y, sq, sq);
    }
  }

  function updateAndDrawDucks(ctx, W, H, dt, t, scale, total) {
    const riverTop = 108;
    const riverBot = Math.max(riverTop + 60, H - 22);
    const startX = 48;
    const finishX = W - 118;
    const span = Math.max(180, finishX - startX);

    let leader = null;
    let maxX = -1;

    for (const d of ducks) {
      const laneFrac = total <= 1 ? 0.5 : d.idx / (total - 1);
      d.yBase = S.lerp(riverTop + 18, riverBot - 12, laneFrac);

      if (!playState) {
        // Gentle idle bobbing at starting gate
        d.x = startX + (d.idx % 4) * 16 + Math.sin(t * 1.6 + d.ph) * 5;
        d.y = d.yBase + Math.cos(t * 2.3 + d.ph) * 3;
      } else {
        const ps = playState;
        const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);
        const surge = Math.sin(p * Math.PI * d.freq + d.ph) * 0.08 * (1 - p);
        let prog;
        if (d.isWinner) {
          // Exciting mid-pack start, turbo sprint in final 32%!
          if (p < 0.68) {
            prog = p * 0.92 + surge;
          } else {
            d.turbo = true;
            const fp = (p - 0.68) / 0.32;
            prog = S.lerp(0.68 * 0.92, 1.0, S.easeInOutCubic(fp));
          }
        } else {
          prog = S.clamp(p * d.finalRatio + surge, 0, d.finalRatio);
        }
        d.x = startX + S.clamp(prog, 0, 1.02) * span;
        d.y = d.yBase + Math.sin(t * 7 + d.ph) * 3.2;

        if (d.turbo && Math.random() < 0.45) {
          particles.puff(d.x - 18 * scale, d.y + 8 * scale, 'rgba(186, 230, 253, 0.9)');
        }
      }

      if (d.x > maxX) {
        maxX = d.x;
        leader = d;
      }
    }

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      if (ps.elapsed - ps.lastTick > 520 && ps.elapsed < ps.durationMs * 0.92) {
        ps.lastTick = ps.elapsed;
        if (ps.audio) ps.audio.tick();
        if (leader) stage.setStatus(`Đang dẫn đầu: ${leader.item.label}!`);
      }
      if (ps.elapsed >= ps.durationMs && !ps.done) {
        ps.done = true;
        particles.burst(finishX + 20, H * 0.5, 36);
        stage.setStatus(`Vịt về đích số 1: ${ps.winner.label}!`);
        ps.resolve();
      }
    }

    // Draw ducks sorted in-place by Y; non-overlapping smart labels with priority for winner & leader!
    ducks.sort((a, b) => a.y - b.y);
    // Reserve label slots for winner & leader first so they NEVER get occluded
    const drawOneDuck = (d, drawTagPass) => {
      const isLeader = leader === d && Boolean(playState);
      const isPri = d.isWinner || isLeader;
      if (!drawTagPass) {
        ctx.strokeStyle = d.turbo ? '#FEF08A' : 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = d.turbo ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(d.x - 24 * scale, d.y + 10 * scale);
        ctx.lineTo(d.x - 4 * scale, d.y + 13 * scale);
        ctx.stroke();

        const sp = getDuckSprite(d.bucket, d.turbo);
        ctx.drawImage(sp, d.x - 34 * scale, d.y - 34 * scale, 76 * scale, 64 * scale);
      } else {
        const hi = (d.isWinner && d.turbo) || isLeader;
        const tag = S.getTagSprite(d.item.label, hi ? 1 : 0);
        S.drawSmartTag(ctx, d.item.id, d.item.label, d.x, d.y - 36 * scale - tag.height, hi ? 1 : 0, isPri);
      }
    };
    for (const d of ducks) drawOneDuck(d, false);
    for (const d of ducks) if (d.isWinner || d === leader) drawOneDuck(d, true);
    for (const d of ducks) if (!d.isWinner && d !== leader) drawOneDuck(d, true);
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || ducks.length === 0) {
      let pool = (ctx.items || []).slice(0, 240);
      if (!pool.some((x) => x.id === winner.id)) {
        if (pool.length >= 240) pool[pool.length - 1] = winner;
        else pool.push(winner);
      }
      buildScene(stageHost, pool);
    } else {
      // Seamless zero-rebuild race restart on existing canvas!
      particles.clear();
      ducks.forEach((d, i) => {
        d.isWinner = false;
        d.turbo = false;
        d.finalRatio = 0.55 + (((i + Math.floor(Math.random() * 17)) * 37) % 36) * 0.01;
      });
      if (!ducks.some((d) => d.item.id === winner.id)) {
        ducks[ducks.length - 1].item = winner;
      }
    }

    const winDuck = ducks.find((d) => d.item.id === winner.id) || ducks[0];
    winDuck.item = winner;
    winDuck.isWinner = true;

    if (ctx.audio) ctx.audio.splash();
    stage.setStatus('Xuất phát! Cả đàn vịt đang rẽ sóng lao về đích!');

    return new Promise((resolve) => {
      playState = {
        winner,
        elapsed: 0,
        durationMs: Math.max(2000, ctx.durationMs || 4500),
        audio: ctx.audio,
        lastTick: 0,
        done: false,
        resolve,
      };
    });
  }

  window.GameEngine.register('duck-race', { init, play, destroy });
})();
