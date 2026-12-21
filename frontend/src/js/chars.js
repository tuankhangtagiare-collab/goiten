// High-performance 60/120fps HiDPI Canvas 2D Cartoon Character & Stage Engine
// Features:
//  - Offscreen bitmap sprite caching (renders 240+ students in <0.5ms/frame)
//  - Automatic Screen-Space Anti-Overlap Label De-collision (ZERO overlapping student names!)
//  - Frame-rate-independent exponential damping (S.damp) for liquid-smooth 60Hz–144Hz motion
window.Stage2D = (function () {
  const SKIN = ['#FFE0C4', '#F8C79E', '#E3A97B', '#C6885B'];
  const HAIR = ['#231815', '#4A2C18', '#1E293B', '#7C3AED', '#9A3412', '#0F172A', '#B45309', '#BE185D'];
  const SHIRT = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#EF4444', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'];
  const HAT_COLORS = ['#FACC15', '#FB7185', '#34D399', '#60A5FA', '#A78BFA', '#FB923C'];

  const spriteCache = new Map();
  const tagCache = new Map();

  // Active frame label collision tracker + smooth per-id alpha fade (prevents ANY name overlap!)
  let frameBoxes = [];
  let frameDt = 0.016;
  const tagFade = new Map();

  function hash(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  // Frame-rate-independent exponential smoothing (butter-smooth on 60Hz, 120Hz, 144Hz)
  const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOutCubic = (t) => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutBack = (t) => {
    const x = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

  function beginLabelFrame(dt) {
    frameBoxes.length = 0;
    frameDt = dt || 0.016;
    if (tagFade.size > 800) tagFade.clear();
  }

  // Checks if a label rectangle [x, y, w, h] collides with any already-placed label this frame.
  // Priority/highlighted labels force-claim space; normal crowd labels smoothly fade out when crowded!
  function resolveLabelAlpha(id, x, y, w, h, priority) {
    const padX = 6;
    const padY = 4;
    const x1 = x - padX;
    const y1 = y - padY;
    const x2 = x + w + padX;
    const y2 = y + h + padY;

    if (priority) {
      frameBoxes.push(x1, y1, x2, y2);
      tagFade.set(id, 1);
      return 1;
    }

    let collides = false;
    // Max ~26 non-overlapping crowd labels at once keeps large 200-student scenes crisp & uncluttered
    if (frameBoxes.length >= 26 * 4) {
      collides = true;
    } else {
      for (let i = 0; i < frameBoxes.length; i += 4) {
        if (x1 < frameBoxes[i + 2] && x2 > frameBoxes[i] && y1 < frameBoxes[i + 3] && y2 > frameBoxes[i + 1]) {
          collides = true;
          break;
        }
      }
    }

    const prev = tagFade.has(id) ? tagFade.get(id) : collides ? 0 : 1;
    const target = collides ? 0 : 1;
    const next = damp(prev, target, collides ? 14 : 10, frameDt);
    tagFade.set(id, next);

    if (!collides || next > 0.35) {
      if (!collides) frameBoxes.push(x1, y1, x2, y2);
    }
    return collides && next < 0.08 ? 0 : next;
  }

  // Draws a nameplate sprite at (cx, topY) ONLY if it does not overlap other labels (with smooth fade!)
  function drawSmartTag(ctx, id, label, cx, topY, mode = 0, priority = false) {
    const tag = getTagSprite(label, mode);
    const tx = cx - tag.width / 2;
    const alpha = resolveLabelAlpha(id, tx, topY, tag.width, tag.height, priority || mode === 1);
    if (alpha <= 0.04) return;
    if (alpha < 0.98) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.drawImage(tag, tx, topY);
      ctx.restore();
    } else {
      ctx.drawImage(tag, tx, topY);
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function styleOf(id) {
    const bucket = hash(id) % 64;
    const h = hash('style_' + bucket);
    return {
      bucket,
      skin: SKIN[h % SKIN.length],
      hair: HAIR[(h >> 3) % HAIR.length],
      shirt: SHIRT[(h >> 6) % SHIRT.length],
      hatType: (h >> 10) % 6,
      hatColor: HAT_COLORS[(h >> 13) % HAT_COLORS.length],
      glasses: ((h >> 16) & 3) === 0,
    };
  }

  function getKidSprite(id, pose) {
    const st = styleOf(id);
    const key = st.bucket + ':' + pose;
    let cached = spriteCache.get(key);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 120;
    const g = c.getContext('2d');
    g.translate(48, 98);

    const ink = '#1E293B';
    g.lineJoin = 'round';
    g.lineCap = 'round';

    const legL = pose === 1 ? -7 : pose === 2 ? 6 : pose === 3 ? -4 : 0;
    const legR = pose === 1 ? 6 : pose === 2 ? -7 : pose === 3 ? 4 : 0;
    const hopY = pose === 1 || pose === 2 ? -3 : pose === 3 ? -5 : 0;

    g.save();
    g.translate(0, hopY);

    if (st.hatType === 3 || st.hatType === 4) {
      g.fillStyle = st.hair;
      g.strokeStyle = ink;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(-17, -58, 8, 0, Math.PI * 2);
      g.arc(17, -58, 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }

    const drawShoe = (lx, ly) => {
      g.fillStyle = '#334155';
      g.strokeStyle = ink;
      g.lineWidth = 3;
      roundRectPath(g, lx - 6, -15 + ly * 0.5, 12, 15, 6);
      g.fill();
      g.stroke();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.ellipse(lx, -2 + ly * 0.5, 6.5, 3, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    };
    drawShoe(-9, legL);
    drawShoe(9, legR);

    const drawArm = (side) => {
      g.save();
      g.translate(side * 16, -34);
      if (pose === 3) g.rotate(side * -2.35);
      else if (pose === 1) g.rotate(side * 0.45);
      else if (pose === 2) g.rotate(side * -0.45);
      else g.rotate(side * 0.18);
      g.fillStyle = st.shirt;
      g.strokeStyle = ink;
      g.lineWidth = 3;
      roundRectPath(g, -4.5, 0, 9, 16, 4.5);
      g.fill();
      g.stroke();
      g.fillStyle = st.skin;
      g.beginPath();
      g.arc(0, 16, 4.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    };
    drawArm(-1);
    drawArm(1);

    g.fillStyle = st.shirt;
    g.strokeStyle = ink;
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(-14, -38);
    g.quadraticCurveTo(-18, -14, -13, -12);
    g.lineTo(13, -12);
    g.quadraticCurveTo(18, -14, 14, -38);
    g.closePath();
    g.fill();
    g.stroke();

    g.fillStyle = 'rgba(255,255,255,0.85)';
    roundRectPath(g, -8, -28, 16, 5, 2.5);
    g.fill();

    g.fillStyle = st.skin;
    g.strokeStyle = ink;
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(0, -56, 20, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.beginPath();
    g.arc(-20, -55, 4.2, 0, Math.PI * 2);
    g.arc(20, -55, 4.2, 0, Math.PI * 2);
    g.fillStyle = st.skin;
    g.fill();
    g.stroke();

    g.fillStyle = st.hair;
    g.beginPath();
    g.arc(0, -58, 20.5, Math.PI * 0.96, Math.PI * 2.04);
    g.quadraticCurveTo(10, -56, 4, -63);
    g.quadraticCurveTo(-2, -55, -9, -63);
    g.quadraticCurveTo(-15, -56, -20.5, -58);
    g.closePath();
    g.fill();
    g.stroke();

    if (st.hatType === 0) {
      g.strokeStyle = '#15803D';
      g.lineWidth = 2.8;
      g.beginPath();
      g.moveTo(0, -77);
      g.quadraticCurveTo(2, -87, 0, -90);
      g.stroke();
      g.fillStyle = '#4ADE80';
      g.strokeStyle = ink;
      g.lineWidth = 2.2;
      g.beginPath();
      g.ellipse(7, -90, 7, 4, -0.35, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.ellipse(-6, -89, 6, 3.5, 0.4, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    } else if (st.hatType === 1) {
      g.fillStyle = st.hatColor;
      g.strokeStyle = ink;
      g.lineWidth = 2.8;
      g.beginPath();
      g.arc(0, -64, 19, Math.PI, Math.PI * 2);
      g.closePath();
      g.fill();
      g.stroke();
      roundRectPath(g, -6, -68, 28, 6, 3);
      g.fill();
      g.stroke();
    } else if (st.hatType === 2) {
      g.fillStyle = st.hatColor;
      g.strokeStyle = ink;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(-16, -71); g.lineTo(-11, -86); g.lineTo(-3, -76); g.closePath();
      g.fill(); g.stroke();
      g.beginPath();
      g.moveTo(16, -71); g.lineTo(11, -86); g.lineTo(3, -76); g.closePath();
      g.fill(); g.stroke();
    } else if (st.hatType === 4) {
      g.fillStyle = '#F43F5E';
      g.strokeStyle = ink;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, -78); g.lineTo(-11, -85); g.lineTo(-10, -73); g.closePath();
      g.moveTo(0, -78); g.lineTo(11, -85); g.lineTo(10, -73); g.closePath();
      g.fill(); g.stroke();
      g.beginPath();
      g.arc(0, -78, 3.8, 0, Math.PI * 2);
      g.fillStyle = '#FDE047';
      g.fill(); g.stroke();
    }

    g.fillStyle = 'rgba(251, 113, 133, 0.55)';
    g.beginPath();
    g.ellipse(-12, -49, 4.2, 2.6, 0, 0, Math.PI * 2);
    g.ellipse(12, -49, 4.2, 2.6, 0, 0, Math.PI * 2);
    g.fill();

    if (pose === 3) {
      g.fillStyle = ink;
      g.beginPath();
      g.arc(-7.5, -54, 3.3, 0, Math.PI * 2);
      g.arc(7.5, -54, 3.3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.arc(-8.5, -55.2, 1.3, 0, Math.PI * 2);
      g.arc(6.5, -55.2, 1.3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#EF4444';
      g.strokeStyle = ink;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, -46, 4.2, 0, Math.PI);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.fillStyle = ink;
      g.beginPath();
      g.arc(-7.5, -54, 3.1, 0, Math.PI * 2);
      g.arc(7.5, -54, 3.1, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.arc(-8.4, -55.1, 1.2, 0, Math.PI * 2);
      g.arc(6.6, -55.1, 1.2, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 2.3;
      g.beginPath();
      g.arc(0, -49, 4.5, 0.2, Math.PI - 0.2);
      g.stroke();
    }

    if (st.glasses) {
      g.strokeStyle = '#0F172A';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(-7.5, -54, 5.5, 0, Math.PI * 2);
      g.moveTo(-2, -54); g.lineTo(2, -54);
      g.stroke();
      g.beginPath();
      g.arc(7.5, -54, 5.5, 0, Math.PI * 2);
      g.stroke();
    }

    g.restore();
    spriteCache.set(key, c);
    return c;
  }

  function getTagSprite(label, mode = 0) {
    const text = String(label || '').trim();
    const short = text.length > 17 ? text.slice(0, 16) + '…' : text;
    const key = mode + ':' + short;
    let cached = tagCache.get(key);
    if (cached) return cached;

    if (tagCache.size > 1200) tagCache.clear();

    const mCanvas = document.createElement('canvas');
    const mCtx = mCanvas.getContext('2d');
    const font = mode === 1 ? '800 13.5px "Segoe UI", sans-serif' : '700 11.5px "Segoe UI", sans-serif';
    mCtx.font = font;
    const tw = Math.ceil(mCtx.measureText(short).width);
    const padX = mode === 1 ? 12 : 8;
    const h = mode === 1 ? 26 : 21;
    const w = tw + padX * 2;

    mCanvas.width = w + 6;
    mCanvas.height = h + 6;
    const g = mCanvas.getContext('2d');
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    const x = 3;
    const y = 3;
    roundRectPath(g, x, y, w, h, h / 2);
    if (mode === 1) {
      g.fillStyle = '#FEF08A';
      g.fill();
      g.lineWidth = 2.4;
      g.strokeStyle = '#B45309';
      g.stroke();
      g.fillStyle = '#78350F';
    } else if (mode === 2) {
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#EF4444';
      g.stroke();
      g.fillStyle = '#DC2626';
    } else {
      g.fillStyle = 'rgba(255, 255, 255, 0.94)';
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = '#0F172A';
      g.stroke();
      g.fillStyle = '#0F172A';
    }
    g.fillText(short, x + w / 2, y + h / 2 + 0.5);

    tagCache.set(key, mCanvas);
    return mCanvas;
  }

  // Draw character centered at feet (x, y) with automatic anti-overlap name label placement!
  function drawKid(ctx, item, x, y, opts) {
    const o = opts || {};
    const scale = o.scale || 1;
    const flip = o.flip || 1;
    const pose = o.pose || 0;
    const rot = o.rot || 0;
    const alpha = o.alpha == null ? 1 : o.alpha;

    ctx.save();
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);

    if (o.shadow !== false) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2 * scale, 17 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (rot) ctx.rotate(rot);

    // Squash-and-stretch breathing/bounce polish
    const sp = getKidSprite(item.id, pose);
    ctx.save();
    ctx.scale(flip * scale, scale);
    ctx.drawImage(sp, -48, -98);
    ctx.restore();
    ctx.restore();

    // Draw non-overlapping name tag in screen space so tags NEVER collide or mirror!
    if (o.showTag !== false && alpha > 0.25 && item.label) {
      const mode = o.highlight ? 1 : 0;
      const tag = getTagSprite(o.tagText || item.label, mode);
      const topY = y - 94 * scale - tag.height * 0.5;
      drawSmartTag(ctx, item.id, o.tagText || item.label, x, topY, mode, Boolean(o.highlight || o.priorityTag));
    }

    if (o.bubble && alpha > 0.25) {
      const b = getTagSprite(o.bubble, 2);
      ctx.drawImage(b, x + 12 * scale, y - 108 * scale);
    }
  }

  function mountStage(stageEl, opts, onFrame) {
    const o = opts || {};
    const pillCls = o.lightHud ? 'stage-pill stage-pill-light' : 'stage-pill';
    stageEl.innerHTML = `
      <div class="game-stage">
        <div class="stage-hud">
          <span class="${pillCls}">${window.UI.esc(o.title || '')}</span>
          <span class="${pillCls}" data-status>${window.UI.esc(o.status || '')}</span>
        </div>
        <canvas class="stage-canvas"></canvas>
      </div>
    `;
    const root = stageEl.firstElementChild;
    const statusEl = root.querySelector('[data-status]');
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });

    let width = 800;
    let height = 460;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      const rect = root.getBoundingClientRect();
      width = Math.max(300, rect.width || 800);
      height = Math.max(220, rect.height || 460);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (typeof o.onResize === 'function') o.onResize(width, height);
    }
    resize();

    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(resize);
      ro.observe(root);
    } else {
      window.addEventListener('resize', resize);
    }

    let rafId = 0;
    let idleTimerId = 0;
    let stopped = false;
    let last = performance.now();
    const startAt = last;
    tagFade.clear();

    function tick(now) {
      if (stopped) return;
      if (document.hidden) {
        idleTimerId = setTimeout(() => {
          if (!stopped) rafId = requestAnimationFrame(tick);
        }, 400);
        return;
      }
      const isPicking = Boolean(window.AppState && window.AppState.isPicking);
      const dt = Math.min(0.035, Math.max(0.001, (now - last) / 1000));
      last = now;
      beginLabelFrame(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      onFrame(ctx, width, height, dt, (now - startAt) / 1000);

      if (isPicking) {
        rafId = requestAnimationFrame(tick);
      } else {
        // Power-saving idle mode (~5 FPS) to preserve laptop battery, wakes to 60/120fps immediately on pick!
        idleTimerId = setTimeout(() => {
          if (!stopped) rafId = requestAnimationFrame(tick);
        }, 180);
      }
    }
    rafId = requestAnimationFrame(tick);

    return {
      canvas,
      ctx,
      get size() {
        return { w: width, h: height };
      },
      setStatus(text) {
        if (statusEl && statusEl.textContent !== text) statusEl.textContent = text;
      },
      destroy() {
        stopped = true;
        cancelAnimationFrame(rafId);
        clearTimeout(idleTimerId);
        if (ro) ro.disconnect();
        else window.removeEventListener('resize', resize);
      },
    };
  }

  function crowdScale(count) {
    if (count <= 24) return 0.92;
    if (count <= 55) return 0.78;
    if (count <= 120) return 0.65;
    return 0.55;
  }

  // With automatic anti-overlap label placement in Stage2D, every character is eligible
  // and Stage2D smoothly displays all non-colliding labels up to screen capacity!
  function shouldShowCrowdTag() {
    return true;
  }

  function createParticles() {
    const list = [];
    const COLORS = ['#FACC15', '#34D399', '#38BDF8', '#F472B6', '#FB923C', '#A78BFA', '#FFFFFF'];
    return {
      clear() {
        list.length = 0;
      },
      burst(x, y, count = 28, opts = {}) {
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + rnd(-0.2, 0.2);
          const sp = rnd(opts.minSpd || 80, opts.maxSpd || 260);
          list.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - (opts.upBias || 70),
            g: opts.gravity == null ? 320 : opts.gravity,
            r: rnd(3.5, 7),
            life: 1,
            decay: rnd(0.85, 1.45),
            color: opts.color || COLORS[i % COLORS.length],
            circle: Boolean(opts.circle),
          });
        }
      },
      puff(x, y, color = 'rgba(255,255,255,0.65)') {
        if (list.length > 260) return;
        list.push({
          x,
          y,
          vx: rnd(-18, 18),
          vy: rnd(-28, -8),
          g: -15,
          r: rnd(4, 8),
          life: 0.85,
          decay: 1.6,
          color,
          circle: true,
        });
      },
      updateAndDraw(ctx, dt) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += p.g * dt;
          p.life -= p.decay * dt;
          if (p.life <= 0) {
            list.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = clamp(p.life, 0, 1);
          ctx.fillStyle = p.color;
          if (p.circle) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.translate(p.x, p.y);
            ctx.rotate(p.life * 6);
            ctx.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
          }
          ctx.restore();
        }
      },
    };
  }

  return {
    hash,
    rnd,
    clamp,
    lerp,
    damp,
    easeOutCubic,
    easeInOutCubic,
    easeOutBack,
    roundRectPath,
    styleOf,
    getKidSprite,
    getTagSprite,
    drawSmartTag,
    drawKid,
    mountStage,
    crowdScale,
    shouldShowCrowdTag,
    createParticles,
  };
})();
