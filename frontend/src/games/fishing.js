// GAME 6: CÂU CÁ MAY MẮN – Cross-section cartoon lake (supports 10 to 240+ swimming student fish!)
(function () {
  const S = window.Stage2D;
  const FISH_COLS = ['#FB923C', '#F472B6', '#FACC15', '#34D399', '#60A5FA', '#A78BFA', '#F87171', '#2DD4BF'];
  const fishSpriteCache = new Map();

  let stage = null;
  let stageHost = null;
  let fishes = [];
  let playState = null;
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    fishes = [];
  }

  function getFishSprite(bucket) {
    if (fishSpriteCache.has(bucket)) return fishSpriteCache.get(bucket);
    const c = document.createElement('canvas');
    c.width = 76;
    c.height = 48;
    const g = c.getContext('2d');
    const col = FISH_COLS[bucket % FISH_COLS.length];
    const ink = '#0F172A';
    g.lineJoin = 'round';

    // Tail fin (on right, fish faces LEFT by default)
    g.fillStyle = col;
    g.strokeStyle = ink;
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(52, 24);
    g.lineTo(71, 9);
    g.lineTo(67, 24);
    g.lineTo(71, 39);
    g.closePath();
    g.fill();
    g.stroke();

    // Top dorsal fin
    g.beginPath();
    g.moveTo(26, 11);
    g.quadraticCurveTo(36, 1, 44, 12);
    g.closePath();
    g.fill();
    g.stroke();

    // Chubby fish body
    g.beginPath();
    g.ellipse(32, 25, 24, 15, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Belly highlight
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath();
    g.ellipse(30, 31, 15, 6, 0, 0, Math.PI * 2);
    g.fill();

    // Big cute eye + smile
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(17, 21, 5.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = ink;
    g.beginPath();
    g.arc(15.8, 21, 2.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(14, 28, 3.5, 0.2, Math.PI * 0.85);
    g.stroke();

    fishSpriteCache.set(bucket, c);
    return c;
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const list = (items || []).slice(0, 240);
    const total = list.length;
    const scale = total <= 25 ? 0.96 : total <= 70 ? 0.8 : total <= 140 ? 0.68 : 0.58;

    stage = S.mountStage(
      stageEl,
      {
        title: 'Câu cá may mắn',
        status: `${total} chú cá đang tung tăng dưới mặt hồ trong xanh!`,
        lightHud: true,
        onResize(w, h) {
          fishes.forEach((f) => {
            f.x = S.clamp(f.x, 42, w - 42);
            f.y = S.clamp(f.y, h * 0.38, h - 26);
          });
        },
      },
      (ctx, W, H, dt, t) => {
        drawLakeScene(ctx, W, H, t);
        updateAndDrawFishing(ctx, W, H, dt, t, scale, total);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    fishes = list.map((item, idx) => ({
      item,
      idx,
      bucket: S.hash(item.id) % 16,
      x: S.rnd(48, Math.max(80, W - 48)),
      y: S.rnd(H * 0.4, Math.max(H * 0.5, H - 28)),
      vx: (Math.random() < 0.5 ? -1 : 1) * S.rnd(32, 68),
      vy: S.rnd(-14, 14),
      ph: S.rnd(0, Math.PI * 2),
      rot: 0,
      bubble: '',
      bubbleT: 0,
    }));
  }

  function drawLakeScene(ctx, W, H, t) {
    const waterY = H * 0.31;

    // Sunny sky
    const sky = ctx.createLinearGradient(0, 0, 0, waterY);
    sky.addColorStop(0, '#7DD3FC');
    sky.addColorStop(1, '#E0F2FE');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, waterY);

    // Sun
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(W - 84, 72, 26, 0, Math.PI * 2);
    ctx.fill();

    // Underwater gradient
    const pond = ctx.createLinearGradient(0, waterY, 0, H);
    pond.addColorStop(0, '#38BDF8');
    pond.addColorStop(0.45, '#0284C7');
    pond.addColorStop(1, '#0C4A6E');
    ctx.fillStyle = pond;
    ctx.fillRect(0, waterY, W, H - waterY);

    // Underwater sunbeams
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    for (let i = 0; i < 4; i++) {
      const sx = W * (0.25 + i * 0.2);
      ctx.beginPath();
      ctx.moveTo(sx, waterY);
      ctx.lineTo(sx + 48, waterY);
      ctx.lineTo(sx - 20, H);
      ctx.lineTo(sx - 90, H);
      ctx.closePath();
      ctx.fill();
    }

    // Swaying seaweed at lakebed
    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const kx = 40 + i * (W / 11);
      const sway = Math.sin(t * 2 + i) * 10;
      ctx.beginPath();
      ctx.moveTo(kx, H);
      ctx.quadraticCurveTo(kx + sway, H - 28, kx + sway * 0.6, H - 52);
      ctx.stroke();
    }

    // Water surface wave line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const wy = waterY + Math.sin(x * 0.04 + t * 3) * 3;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    // Wooden pier + cute chibi angler
    ctx.fillStyle = '#78350F';
    ctx.fillRect(18, waterY - 12, 16, 62);
    ctx.fillRect(118, waterY - 12, 16, 62);
    ctx.fillStyle = '#B45309';
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 2.5;
    S.roundRectPath(ctx, 0, waterY - 22, 152, 14, 5);
    ctx.fill();
    ctx.stroke();

    S.drawKid(ctx, { id: 'teacher_angler', label: '' }, 88, waterY - 22, {
      scale: 0.76,
      flip: 1,
      pose: playState && playState.hooked ? 3 : 0,
      showTag: false,
    });
  }

  function updateAndDrawFishing(ctx, W, H, dt, t, scale, total) {
    const waterY = H * 0.31;
    const rodBaseX = 104;
    const rodBaseY = waterY - 52;
    let rodBend = 0;
    let hookX = 225;
    let hookY = waterY + 26 + Math.sin(t * 2.5) * 4;

    if (playState) {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);
      const spotX = W * 0.56;
      const spotY = H * 0.64;

      if (p < 0.2) {
        // Phase 1: Cast golden bait in parabolic arc!
        const cp = p / 0.2;
        hookX = S.lerp(225, spotX, cp);
        hookY = S.lerp(waterY - 20, spotY, cp) - Math.sin(cp * Math.PI) * 75;
        if (cp > 0.9 && !ps.splashed) {
          ps.splashed = true;
          particles.burst(spotX, waterY, 16, { color: '#E0F2FE', circle: true });
        }
      } else if (p < 0.48) {
        // Phase 2: Decoy fish swims up, sniffs & rejects!
        hookX = spotX;
        hookY = spotY + Math.sin(t * 5) * 3;
        if (ps.decoy) {
          const dp = (p - 0.2) / 0.28;
          if (dp < 0.65) {
            ps.decoy.x = S.damp(ps.decoy.x, hookX + 26, 7, dt);
            ps.decoy.y = S.damp(ps.decoy.y, hookY, 7, dt);
            ps.decoy.vx = -20;
          } else {
            if (!ps.decoySpoke) {
              ps.decoySpoke = true;
              ps.decoy.bubble = 'Chê mồi!';
              ps.decoy.bubbleT = 1.0;
              ps.decoy.vx = 140;
              if (ps.audio) ps.audio.tick();
              stage.setStatus('Một chú cá vừa rỉa mồi rồi bơi đi!');
            }
          }
        }
      } else if (p < 0.72) {
        hookX = spotX;
        hookY = spotY;
        ps.target.x = S.damp(ps.target.x, hookX + 14, 12, dt);
        ps.target.y = S.damp(ps.target.y, hookY, 12, dt);
        ps.target.vx = -30;
        if (p > 0.64 && !ps.hooked) {
          ps.hooked = true;
          ps.hookStartX = ps.target.x;
          ps.hookStartY = ps.target.y;
          ps.target.bubble = 'Đớp!!';
          ps.target.bubbleT = 1.5;
          if (ps.audio) ps.audio.splash();
          stage.setStatus('Cắn câu rồi!! Kéo cần lên thôi!');
        }
      } else {
        // Phase 4: Dramatic C-bend rod reeling the winning fish out of the water!
        const rp = S.easeInOutCubic((p - 0.72) / 0.28);
        rodBend = Math.sin((1 - rp) * Math.PI) * 28;
        hookX = S.lerp(ps.hookStartX || spotX, W * 0.42, rp);
        hookY = S.lerp(ps.hookStartY || spotY, waterY - 64, rp);
        ps.target.x = hookX + 8;
        ps.target.y = hookY + 6;
        ps.target.rot = Math.sin(t * 28) * 0.22 * (1 - rp);

        if (!ps.breached && hookY <= waterY) {
          ps.breached = true;
          particles.burst(hookX, waterY, 26, { color: '#BAE6FD', circle: true });
        }
        if (p >= 1 && !ps.done) {
          ps.done = true;
          particles.burst(hookX, hookY, 34);
          stage.setStatus(`Câu trúng cá vàng: ${ps.winner.label}!`);
          ps.resolve();
        }
      }
    }

    // Draw curved wooden fishing rod + taut fishing line + golden star bait
    const tipX = 218;
    const tipY = waterY - 88 + rodBend;
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(rodBaseX, rodBaseY);
    ctx.quadraticCurveTo(156, waterY - 96, tipX, tipY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(hookX, hookY);
    ctx.stroke();

    // Red/white bobber & golden star hook
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hookX, hookY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Swim all other fish smoothly
    for (const f of fishes) {
      if (f.bubbleT > 0) {
        f.bubbleT -= dt;
        if (f.bubbleT <= 0) f.bubble = '';
      }
      if (playState && f === playState.target && playState.elapsed / playState.durationMs >= 0.48) {
        continue;
      }
      f.x += f.vx * dt;
      f.y += (f.vy + Math.sin(t * 2.5 + f.ph) * 10) * dt;
      if (f.x < 42) { f.x = 42; f.vx = Math.abs(f.vx); }
      if (f.x > W - 42) { f.x = W - 42; f.vx = -Math.abs(f.vx); }
      if (f.y < waterY + 26) { f.y = waterY + 26; f.vy = Math.abs(f.vy); }
      if (f.y > H - 24) { f.y = H - 24; f.vy = -Math.abs(f.vy); }
    }

    // Draw fish bodies first, then non-overlapping smart labels (priority for hooked/nearby fish)
    for (const f of fishes) {
      const isWin = Boolean(playState && f === playState.target);
      const sp = getFishSprite(f.bucket);
      const fScale = isWin && playState.hooked ? Math.max(scale, 1.08) : scale;
      ctx.save();
      ctx.translate(f.x, f.y);
      if (f.rot) ctx.rotate(f.rot);
      ctx.scale((f.vx > 0 ? -1 : 1) * fScale, fScale);
      ctx.drawImage(sp, -38, -24);
      ctx.restore();
    }
    const drawFishTag = (f) => {
      const isWin = Boolean(playState && f === playState.target);
      const nearHook = Boolean(playState && Math.hypot(f.x - hookX, f.y - hookY) < 85);
      const fScale = isWin && playState.hooked ? Math.max(scale, 1.08) : scale;
      const hi = Boolean(isWin && playState.hooked);
      const tag = S.getTagSprite(f.item.label, hi ? 1 : 0);
      S.drawSmartTag(ctx, f.item.id, f.item.label, f.x, f.y - 26 * fScale - tag.height, hi ? 1 : 0, isWin || nearHook);
      if (f.bubble) {
        const b = S.getTagSprite(f.bubble, 2);
        ctx.drawImage(b, f.x + 14, f.y - 44);
      }
    };
    if (playState && playState.target) drawFishTag(playState.target);
    for (const f of fishes) {
      if (playState && f === playState.target) continue;
      drawFishTag(f);
    }
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage || fishes.length === 0) {
      let pool = (ctx.items || []).slice(0, 240);
      if (!pool.some((x) => x.id === winner.id)) {
        if (pool.length >= 240) pool[pool.length - 1] = winner;
        else pool.push(winner);
      }
      buildScene(stageHost, pool);
    } else {
      const { w: W, h: H } = stage.size;
      particles.clear();
      fishes.forEach((f) => {
        f.rot = 0;
        f.bubble = '';
        f.bubbleT = 0;
        if (f.y < H * 0.36) {
          f.y = S.rnd(H * 0.44, H - 30);
          f.x = S.rnd(52, W - 52);
        }
      });
      if (!fishes.some((f) => f.item.id === winner.id)) {
        fishes[fishes.length - 1].item = winner;
      }
    }

    const target = fishes.find((f) => f.item.id === winner.id) || fishes[0];
    target.item = winner;
    const others = fishes.filter((f) => f !== target);
    const decoy = others.length > 0 ? others[Math.floor(Math.random() * others.length)] : null;

    if (ctx.audio) ctx.audio.splash();
    stage.setStatus('Thả mồi sao vàng xuống hồ...');

    return new Promise((resolve) => {
      playState = {
        winner,
        target,
        decoy,
        elapsed: 0,
        durationMs: Math.max(2200, ctx.durationMs || 4500),
        hooked: false,
        done: false,
        audio: ctx.audio,
        resolve,
      };
    });
  }

  window.GameEngine.register('fishing', { init, play, destroy });
})();
