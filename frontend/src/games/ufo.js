// GAME 1: UFO – Đĩa bay bắt học sinh (60fps Canvas, supports 10 to 250+ roaming students smoothly)
(function () {
  const S = window.Stage2D;
  let stage = null;
  let stageHost = null;
  let playState = null;
  let kids = [];
  let stars = [];
  let particles = null;

  function destroy() {
    playState = null;
    if (stage) {
      stage.destroy();
      stage = null;
    }
    kids = [];
  }

  function buildScene(stageEl, items) {
    destroy();
    stageHost = stageEl;
    particles = S.createParticles();
    const list = (items || []).slice(0, 240);
    const scale = S.crowdScale(list.length);

    stars = Array.from({ length: 42 }, (_, i) => ({
      rx: ((i * 73 + 17) % 98) / 100,
      ry: ((i * 41 + 7) % 46) / 100,
      r: (i % 3) * 0.7 + 1.1,
      ph: i * 0.8,
    }));

    let ufo = { x: 400, y: 92, tilt: 0, beam: 0, beamW: 0 };

    stage = S.mountStage(
      stageEl,
      {
        title: 'UFO – Đĩa bay bắt học sinh',
        status: `${list.length} bạn nhỏ đang chạy chơi dưới sân trường...`,
        lightHud: false,
        onResize(w, h) {
          if (!kids.length) return;
          kids.forEach((k) => {
            k.x = S.clamp(k.x, 36, w - 36);
            k.y = S.clamp(k.y, h * 0.52, h - 18);
          });
        },
      },
      (ctx, W, H, dt, t) => {
        drawBackground(ctx, W, H, t);
        updateUFOAndKids(ctx, W, H, dt, t, ufo, scale, list.length);
        particles.updateAndDraw(ctx, dt);
      }
    );

    const { w: W, h: H } = stage.size;
    ufo.x = W * 0.5;
    ufo.y = Math.max(78, H * 0.19);

    kids = list.map((item, idx) => {
      const x = S.rnd(44, Math.max(60, W - 44));
      const y = S.rnd(H * 0.53, Math.max(H * 0.58, H - 18));
      return {
        item,
        idx,
        x,
        y,
        tx: S.rnd(44, Math.max(60, W - 44)),
        ty: S.rnd(H * 0.53, Math.max(H * 0.58, H - 18)),
        spd: S.rnd(42, 74),
        wait: S.rnd(0, 1.4),
        flip: Math.random() < 0.5 ? -1 : 1,
        walkT: S.rnd(0, 10),
        panic: false,
        abducted: 0,
        rot: 0,
        alpha: 1,
        bubble: '',
        bubbleT: 0,
        fleeBiasY: S.rnd(-0.85, 0.85),
        safeDist: S.rnd(105, 220),
      };
    });
  }

  function drawBackground(ctx, W, H, t) {
    // Twilight sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0B132B');
    sky.addColorStop(0.5, '#1C2541');
    sky.addColorStop(1, '#2D3A6E');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Stars (smooth sine alpha on canvas — zero DOM jitter!)
    for (const st of stars) {
      ctx.globalAlpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.1 + st.ph));
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(st.rx * W, st.ry * H, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Glowing cartoon moon
    const mx = W - 78;
    const my = 76;
    ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.beginPath();
    ctx.arc(mx, my, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(mx, my, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(mx - 8, my - 5, 5, 0, Math.PI * 2);
    ctx.arc(mx + 9, my + 8, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Distant classroom silhouette with warm glowing windows
    const sy = H * 0.48;
    ctx.fillStyle = '#16203D';
    S.roundRectPath(ctx, 44, sy - 46, 132, 54, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(36, sy - 44);
    ctx.lineTo(110, sy - 70);
    ctx.lineTo(184, sy - 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillRect(58 + c * 28, sy - 36 + r * 18, 16, 11);
      }
    }

    // Back rolling hill
    ctx.fillStyle = '#14532D';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.52);
    ctx.quadraticCurveTo(W * 0.28, H * 0.42, W * 0.56, H * 0.5);
    ctx.quadraticCurveTo(W * 0.82, H * 0.57, W, H * 0.47);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Front lush schoolyard meadow
    const grass = ctx.createLinearGradient(0, H * 0.48, 0, H);
    grass.addColorStop(0, '#15803D');
    grass.addColorStop(1, '#166534');
    ctx.fillStyle = grass;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.54);
    ctx.quadraticCurveTo(W * 0.35, H * 0.48, W * 0.7, H * 0.53);
    ctx.quadraticCurveTo(W * 0.88, H * 0.56, W, H * 0.52);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Cute grass tufts
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const gx = ((i * 137 + 40) % (W - 60)) + 30;
      const gy = H * 0.58 + ((i * 89) % Math.max(40, H * 0.36));
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 4, gy - 7);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 4, gy - 6);
      ctx.stroke();
    }
  }

  function drawUFOSaucer(ctx, ufo, H, t, hunting) {
    ctx.save();
    ctx.translate(ufo.x, ufo.y);

    // Tractor beam / searchlight cone
    if (ufo.beam > 0.01) {
      const bh = Math.max(80, (ufo.targetY || H * 0.8) - ufo.y);
      const topW = 26;
      const botW = (hunting ? 62 : 76) * ufo.beam;
      const grad = ctx.createLinearGradient(0, 18, 0, bh);
      grad.addColorStop(0, hunting ? 'rgba(56, 189, 248, 0.45)' : 'rgba(52, 211, 153, 0.85)');
      grad.addColorStop(0.7, hunting ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.38)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-topW, 18);
      ctx.lineTo(topW, 18);
      ctx.lineTo(botW, bh);
      ctx.lineTo(-botW, bh);
      ctx.closePath();
      ctx.fill();

      // Rising tractor rings during abduction
      if (!hunting && ufo.beam > 0.5) {
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.8)';
        ctx.lineWidth = 2.5;
        for (let r = 0; r < 4; r++) {
          const prog = ((r / 4) - (t * 1.6) % 1 + 1) % 1;
          const ry = 24 + prog * (bh - 30);
          const rw = S.lerp(22, botW * 0.85, prog);
          ctx.beginPath();
          ctx.ellipse(0, ry, rw, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    ctx.rotate(ufo.tilt);

    // Glass dome
    ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, -6, 36, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cute green alien pilot inside dome!
    const alienBob = Math.sin(t * 4) * 1.5;
    ctx.fillStyle = '#4ADE80';
    ctx.strokeStyle = '#14532D';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -17 + alienBob, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little antenna
    ctx.beginPath();
    ctx.moveTo(0, -29 + alienBob);
    ctx.lineTo(0, -35 + alienBob);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -36 + alienBob, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    // Big alien eyes
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.ellipse(-4.5, -18 + alienBob, 2.6, 3.5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(4.5, -18 + alienBob, 2.6, 3.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-5, -19.2 + alienBob, 1, 0, Math.PI * 2);
    ctx.arc(4, -19.2 + alienBob, 1, 0, Math.PI * 2);
    ctx.fill();

    // Dome specular shine
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(-14, -22, 9, 4.5, -0.45, 0, Math.PI * 2);
    ctx.fill();

    // Bottom saucer emitter pod
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 14, 34, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Main metallic saucer hull
    const hull = ctx.createLinearGradient(0, -10, 0, 18);
    hull.addColorStop(0, '#F1F5F9');
    hull.addColorStop(0.55, '#94A3B8');
    hull.addColorStop(1, '#475569');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.ellipse(0, 4, 74, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated rotating rim lights
    const lightColors = ['#FACC15', '#34D399', '#38BDF8', '#F472B6'];
    for (let i = 0; i < 7; i++) {
      const lx = -52 + i * 17.3;
      const ly = 5 + Math.sin(((i - 3) / 3) * 1.1) * 4;
      const activeIdx = Math.floor(t * (hunting ? 10 : 4)) % 7;
      ctx.fillStyle = i === activeIdx ? '#FFFFFF' : lightColors[i % lightColors.length];
      ctx.beginPath();
      ctx.arc(lx, ly, i === activeIdx ? 5.2 : 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function updateUFOAndKids(ctx, W, H, dt, t, ufo, scale, totalCount) {
    const baseY = Math.max(76, H * 0.18);
    let hunting = false;

    if (!playState) {
      // Smooth frame-rate-independent hover (zero twitching on 60Hz–144Hz!)
      const targetX = W * 0.5 + Math.sin(t * 0.85) * Math.min(220, W * 0.28);
      const targetY = baseY + Math.sin(t * 2.1) * 6;
      ufo.x = S.damp(ufo.x, targetX, 5, dt);
      ufo.y = S.damp(ufo.y, targetY, 7, dt);
      ufo.tilt = S.damp(ufo.tilt, Math.cos(t * 0.85) * 0.06, 8, dt);
      ufo.beam = S.damp(ufo.beam, 0, 7, dt);
    } else {
      const ps = playState;
      ps.elapsed += dt * 1000;
      const p = S.clamp(ps.elapsed / ps.durationMs, 0, 1);

      if (p < 0.52) {
        hunting = true;
        const hp = p / 0.52;
        const desiredX =
          hp < 0.72
            ? W * 0.5 + Math.sin(hp * Math.PI * 3.2) * (W * 0.36)
            : ps.decoy
            ? ps.decoy.x
            : ps.target.x;
        const prevX = ufo.x;
        ufo.x = S.damp(ufo.x, desiredX, 11, dt);
        ufo.y = S.damp(ufo.y, baseY + Math.sin(t * 6) * 5, 10, dt);
        ufo.tilt = S.damp(ufo.tilt, S.clamp((ufo.x - prevX) * 0.04, -0.24, 0.24), 12, dt);
        ufo.beam = S.damp(ufo.beam, 0.88, 9, dt);
        ufo.targetY = H * 0.88;

        if (hp > 0.72 && ps.decoy && !ps.decoySpoken) {
          ps.decoySpoken = true;
          ps.decoy.bubble = 'Hú hồn!!';
          ps.decoy.bubbleT = 1.1;
          stage.setStatus('Suýt nữa bắt nhầm! UFO đổi hướng...');
        }

        if (ps.elapsed - ps.lastScan > 300) {
          ps.lastScan = ps.elapsed;
          if (ps.audio) ps.audio.scan();
        }
      } else if (p < 0.66) {
        hunting = true;
        const lp = (p - 0.52) / 0.14;
        ufo.x = S.damp(ufo.x, ps.target.x, 16, dt);
        ufo.y = S.damp(ufo.y, baseY + 10, 12, dt);
        ufo.tilt = S.damp(ufo.tilt, 0, 14, dt);
        ufo.beam = 1;
        ufo.targetY = ps.target.y;
        if (!ps.lockedAnnounced && lp > 0.35) {
          ps.lockedAnnounced = true;
          ps.target.bubble = 'Á cứu em!!';
          ps.target.bubbleT = 2.0;
          stage.setStatus('Đã khóa mục tiêu! Tia hút kích hoạt!');
          if (ps.audio) ps.audio.beam();
        }
      } else {
        const ap = S.easeInOutCubic((p - 0.66) / 0.34);
        ufo.x = S.damp(ufo.x, ps.lockX, 16, dt);
        ufo.y = baseY + Math.sin(t * 9) * 3;
        ufo.tilt = S.damp(ufo.tilt, 0, 14, dt);
        ufo.beam = ap < 0.94 ? 1 : 1 - (ap - 0.94) / 0.06;
        ufo.targetY = ps.lockY;

        ps.target.abducted = ap;
        ps.target.x = ps.lockX + Math.sin(ap * Math.PI * 5) * 10 * (1 - ap);
        ps.target.y = S.lerp(ps.lockY, ufo.y + 12, ap);
        ps.target.rot = ap * Math.PI * 3.5;
        ps.target.alpha = ap > 0.88 ? 1 - (ap - 0.88) / 0.12 : 1;

        if (p >= 1 && !ps.done) {
          ps.done = true;
          ufo.beam = 0;
          particles.burst(ufo.x, ufo.y + 10, 32);
          stage.setStatus(`Đã bắt được: ${ps.winner.label}!`);
          ps.resolve();
        }
      }
    }

    // Update all roaming kids
    const minY = H * 0.53;
    const maxY = Math.max(minY + 20, H - 16);
    const minX = 38;
    const maxX = Math.max(minX + 20, W - 38);

    for (const k of kids) {
      if (k.bubbleT > 0) {
        k.bubbleT -= dt;
        if (k.bubbleT <= 0) k.bubble = '';
      }

      if (playState && k === playState.target && playState.elapsed / playState.durationMs >= 0.55) {
        if (!playState.lockX) {
          playState.lockX = k.x;
          playState.lockY = k.y;
        }
        continue;
      }

      // Kids clear out of the UFO spotlight beam while actively hunting so the target stands out clearly.
      // Each kid has its own wide safeDist AND immediately gets a fresh far-away target (k.tx, k.ty)
      // so they NEVER ping-pong or line up into two vertical walls at the edge of the beam!
      const beamActive = Boolean(playState && !playState.done && ufo.beam > 0.2);
      const dx = k.x - ufo.x;
      const absDx = Math.abs(dx);
      const clearRadius = k.safeDist || 130;
      const underBeam = beamActive && absDx < clearRadius;
      k.panic = underBeam;

      if (underBeam) {
        k.wait = 0;
        const dirX = dx === 0 ? (k.idx % 2 === 0 ? -1 : 1) : dx < 0 ? -1 : 1;
        // Ensure destination is pushed well outside the beam on the flee side (prevents bouncing back into a wall!)
        const minSafeLeft = Math.max(minX, Math.min(maxX, ufo.x - clearRadius - 25));
        const maxSafeRight = Math.max(minX, Math.min(maxX, ufo.x + clearRadius + 25));
        if (dirX < 0 && k.tx > minSafeLeft) {
          k.tx = S.rnd(minX, minSafeLeft);
          k.ty = S.rnd(minY, maxY);
        } else if (dirX > 0 && k.tx < maxSafeRight) {
          k.tx = S.rnd(maxSafeRight, maxX);
          k.ty = S.rnd(minY, maxY);
        }

        const fdx = k.tx - k.x;
        const fdy = k.ty - k.y;
        const fdist = Math.hypot(fdx, fdy);
        const fstep = k.spd * 2.15 * dt;
        if (fdist > 1) {
          const moveX = (fdx / fdist) * Math.min(fstep, fdist);
          const moveY = (fdy / fdist) * Math.min(fstep, fdist);
          // Blend gentle outward bias so anyone right under the center escapes quickly
          const boostX = absDx < 75 ? dirX * k.spd * 1.1 * dt : 0;
          k.x = S.clamp(k.x + moveX + boostX, minX, maxX);
          k.y = S.clamp(k.y + moveY, minY, maxY);
          k.flip = moveX + boostX < 0 ? -1 : 1;
        }
        k.walkT += dt * 16;
        if (!k.bubble && Math.random() < 0.018) {
          k.bubble = Math.random() < 0.5 ? 'Chạy đi!' : 'Á UFO!';
          k.bubbleT = 0.8;
        }
      } else if (k.wait > 0) {
        k.wait -= dt;
      } else {
        const wdx = k.tx - k.x;
        const wdy = k.ty - k.y;
        const dist = Math.hypot(wdx, wdy);
        const step = k.spd * dt;
        if (dist <= step) {
          k.x = k.tx;
          k.y = k.ty;
          k.wait = S.rnd(0.25, 1.3);
          k.tx = S.rnd(minX, maxX);
          k.ty = S.rnd(minY, maxY);
        } else {
          k.x += (wdx / dist) * step;
          k.y += (wdy / dist) * step;
          k.flip = wdx < 0 ? -1 : 1;
          k.walkT += dt * 10;
        }
      }
    }

    // Soft crowd separation so kids never stack into one lump anywhere on the meadow
    const minSep = kids.length > 80 ? 22 : kids.length > 40 ? 28 : 34;
    const minSepSq = minSep * minSep;
    const pushStrength = 90 * dt;
    for (let i = 0; i < kids.length; i++) {
      const a = kids[i];
      if (playState && a === playState.target && a.abducted > 0) continue;
      for (let j = i + 1; j < kids.length; j++) {
        const b = kids[j];
        if (playState && b === playState.target && b.abducted > 0) continue;
        let sx = b.x - a.x;
        let sy = b.y - a.y;
        const d2 = sx * sx + sy * sy;
        if (d2 < minSepSq) {
          if (d2 < 0.01) {
            sx = (i % 2 === 0 ? 1 : -1) * 0.5;
            sy = (j % 2 === 0 ? 1 : -1) * 0.5;
          }
          const d = Math.sqrt(sx * sx + sy * sy);
          const overlap = (minSep - d) / minSep;
          const px = (sx / d) * overlap * pushStrength;
          const py = (sy / d) * overlap * pushStrength;
          a.x = S.clamp(a.x - px, minX, maxX);
          a.y = S.clamp(a.y - py, minY, maxY);
          b.x = S.clamp(b.x + px, minX, maxX);
          b.y = S.clamp(b.y + py, minY, maxY);
        }
      }
    }

    // Pre-claim priority label space for target/beam kids first, then depth-sort in-place
    kids.sort((a, b) => a.y - b.y);
    for (const k of kids) {
      if (k.alpha <= 0.01) continue;
      const isTarget = Boolean(playState && k === playState.target);
      const isNearBeam = Boolean(playState && Math.abs(k.x - ufo.x) < 75);
      const moving = k.wait <= 0 || k.panic;
      const pose = k.panic || k.abducted > 0 ? 3 : moving ? (Math.floor(k.walkT) % 2 === 0 ? 1 : 2) : 0;
      const kScale = scale * (1 - k.abducted * 0.55);

      S.drawKid(ctx, k.item, k.x, k.y, {
        scale: kScale,
        flip: k.flip,
        pose,
        rot: k.rot,
        alpha: k.alpha,
        shadow: k.abducted === 0,
        highlight: isTarget && playState.elapsed / playState.durationMs > 0.52,
        priorityTag: isTarget || isNearBeam,
        showTag: true,
        bubble: k.bubble,
      });
    }

    drawUFOSaucer(ctx, ufo, H, t, hunting);
  }

  function init(stageEl, ctx) {
    buildScene(stageEl, ctx.items);
  }

  function play(winner, ctx) {
    if (!stage) {
      buildScene(stageHost, ctx.items);
    } else {
      // Seamless zero-rebuild reset: revive any previously abducted kid smoothly on the field!
      const { w: W, h: H } = stage.size;
      for (const k of kids) {
        if (k.alpha < 1 || k.abducted > 0) {
          k.abducted = 0;
          k.alpha = 1;
          k.rot = 0;
          k.y = S.rnd(H * 0.54, Math.max(H * 0.6, H - 20));
          k.x = S.rnd(44, Math.max(60, W - 44));
        }
        k.bubble = '';
        k.bubbleT = 0;
      }
      if (!kids.some((k) => k.item.id === winner.id) && kids.length > 0) {
        kids[kids.length - 1].item = winner;
      }
    }

    const target = kids.find((k) => k.item.id === winner.id) || kids[0];
    target.item = winner;
    const others = kids.filter((k) => k !== target);
    const decoy = others.length > 0 ? others[Math.floor(Math.random() * others.length)] : null;

    stage.setStatus('UFO bật đèn pha săn tìm học sinh!');

    return new Promise((resolve) => {
      playState = {
        winner,
        target,
        decoy,
        elapsed: 0,
        durationMs: Math.max(2000, ctx.durationMs || 4500),
        audio: ctx.audio,
        lastScan: 0,
        lockX: 0,
        lockY: 0,
        done: false,
        resolve,
      };
    });
  }

  window.GameEngine.register('ufo', { init, play, destroy });
})();
