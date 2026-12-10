// High-performance 60fps HiDPI Canvas 2D Cartoon Character & Stage Engine
// Supports 10 to 250+ students smoothly on low-end teacher laptops using offscreen bitmap sprite caching.
// NOTE: Math.random is used strictly for visual motion/particles. Winner selection is 100% Go crypto/rand.
window.Stage2D = (function () {
  const SKIN = ['#FFE0C4', '#F8C79E', '#E3A97B', '#C6885B'];
  const HAIR = ['#231815', '#4A2C18', '#1E293B', '#7C3AED', '#9A3412', '#0F172A', '#B45309', '#BE185D'];
  const SHIRT = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#EF4444', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'];
  const HAT_COLORS = ['#FACC15', '#FB7185', '#34D399', '#60A5FA', '#A78BFA', '#FB923C'];

  const spriteCache = new Map();
  const tagCache = new Map();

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

  // Deterministic character appearance (64 style buckets for ultra-fast sprite cache reuse)
  function styleOf(id) {
    const bucket = hash(id) % 64;
    const h = hash('style_' + bucket);
    return {
      bucket,
      skin: SKIN[h % SKIN.length],
      hair: HAIR[(h >> 3) % HAIR.length],
      shirt: SHIRT[(h >> 6) % SHIRT.length],
      hatType: (h >> 10) % 6, // 0: sprout, 1: cap, 2: cat-ears, 3: twin-buns, 4: bow, 5: spiky
      hatColor: HAT_COLORS[(h >> 13) % HAT_COLORS.length],
      glasses: ((h >> 16) & 3) === 0,
    };
  }

  // Pre-renders a crisp chibi cartoon character frame onto a small offscreen canvas
  // pose: 0=idle, 1=stepLeft, 2=stepRight, 3=handsUp(cheer/panic)
  function getKidSprite(id, pose) {
    const st = styleOf(id);
    const key = st.bucket + ':' + pose;
    let cached = spriteCache.get(key);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 120;
    const g = c.getContext('2d');
    g.translate(48, 98); // anchor at feet center (48, 98)

    const ink = '#1E293B';
    g.lineJoin = 'round';
    g.lineCap = 'round';

    const legL = pose === 1 ? -7 : pose === 2 ? 6 : pose === 3 ? -4 : 0;
    const legR = pose === 1 ? 6 : pose === 2 ? -7 : pose === 3 ? 4 : 0;
    const hopY = pose === 1 || pose === 2 ? -3 : pose === 3 ? -5 : 0;

    g.save();
    g.translate(0, hopY);

    // Back hair for twin-buns / bow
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

    // Legs / cute shoes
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

    // Arms
    const drawArm = (side) => {
      g.save();
      g.translate(side * 16, -34);
      if (pose === 3) {
        g.rotate(side * -2.35);
      } else if (pose === 1) {
        g.rotate(side * 0.45);
      } else if (pose === 2) {
        g.rotate(side * -0.45);
      } else {
        g.rotate(side * 0.18);
      }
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

    // Chubby hoodie/shirt torso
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

    // Collar / star stripe detail
    g.fillStyle = 'rgba(255,255,255,0.85)';
    roundRectPath(g, -8, -28, 16, 5, 2.5);
    g.fill();

    // Big cute chibi head
    g.fillStyle = st.skin;
    g.strokeStyle = ink;
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(0, -56, 20, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Ears
    g.beginPath();
    g.arc(-20, -55, 4.2, 0, Math.PI * 2);
    g.arc(20, -55, 4.2, 0, Math.PI * 2);
    g.fillStyle = st.skin;
    g.fill();
    g.stroke();

    // Hair bangs
    g.fillStyle = st.hair;
    g.beginPath();
    g.arc(0, -58, 20.5, Math.PI * 0.96, Math.PI * 2.04);
    g.quadraticCurveTo(10, -56, 4, -63);
    g.quadraticCurveTo(-2, -55, -9, -63);
    g.quadraticCurveTo(-15, -56, -20.5, -58);
    g.closePath();
    g.fill();
    g.stroke();

    // Cute accessories / hats
    if (st.hatType === 0) {
      // Cute green leaf sprout!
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
      // Baseball cap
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
      // Cat ears headband
      g.fillStyle = st.hatColor;
      g.strokeStyle = ink;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(-16, -71);
      g.lineTo(-11, -86);
      g.lineTo(-3, -76);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(16, -71);
      g.lineTo(11, -86);
      g.lineTo(3, -76);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (st.hatType === 4) {
      // Ribbon bow
      g.fillStyle = '#F43F5E';
      g.strokeStyle = ink;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, -78);
      g.lineTo(-11, -85);
      g.lineTo(-10, -73);
      g.closePath();
      g.moveTo(0, -78);
      g.lineTo(11, -85);
      g.lineTo(10, -73);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(0, -78, 3.8, 0, Math.PI * 2);
      g.fillStyle = '#FDE047';
      g.fill();
      g.stroke();
    }

    // Rosy cheeks
    g.fillStyle = 'rgba(251, 113, 133, 0.55)';
    g.beginPath();
    g.ellipse(-12, -49, 4.2, 2.6, 0, 0, Math.PI * 2);
    g.ellipse(12, -49, 4.2, 2.6, 0, 0, Math.PI * 2);
    g.fill();

    // Shiny eyes + expression
    if (pose === 3) {
      // Excited/surprised >< or O eyes + open mouth!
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
      // Open happy/panic mouth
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
      // Cute smile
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
      g.moveTo(-2, -54);
      g.lineTo(2, -54);
      g.stroke();
      g.beginPath();
      g.arc(7.5, -54, 5.5, 0, Math.PI * 2);
      g.stroke();
    }

    g.restore();
    spriteCache.set(key, c);
    return c;
  }

  // Pre-renders a crisp name pill badge onto an offscreen bitmap
  // mode: 0 = normal white pill, 1 = highlighted gold pill, 2 = speech bubble
  function getTagSprite(label, mode = 0) {
    const text = String(label || '').trim();
    const short = text.length > 18 ? text.slice(0, 17) + '…' : text;
    const key = mode + ':' + short;
    let cached = tagCache.get(key);
    if (cached) return cached;

    if (tagCache.size > 1200) tagCache.clear();

    const mCanvas = document.createElement('canvas');
    const mCtx = mCanvas.getContext('2d');
    const font = mode === 1 ? '800 13.5px "Segoe UI", sans-serif' : '700 12px "Segoe UI", sans-serif';
    mCtx.font = font;
    const tw = Math.ceil(mCtx.measureText(short).width);
    const padX = mode === 1 ? 12 : 9;
    const h = mode === 1 ? 26 : 22;
    const w = tw + padX * 2;

    mCanvas.width = w + 6;
    mCanvas.height = h + (mode === 2 ? 10 : 6);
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
      g.lineWidth = 2.5;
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
      g.lineWidth = 1.8;
      g.strokeStyle = '#0F172A';
      g.stroke();
      g.fillStyle = '#0F172A';
    }
    g.fillText(short, x + w / 2, y + h / 2 + 0.5);

    tagCache.set(key, mCanvas);
    return mCanvas;
  }

  // Draw character centered at feet (x, y) with smooth float coordinates (zero pixel-snap jitter!)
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

    // Ground shadow
    if (o.shadow !== false) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2 * scale, 17 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (rot) ctx.rotate(rot);

    // Sprite body
    const sp = getKidSprite(item.id, pose);
    ctx.save();
    ctx.scale(flip * scale, scale);
    ctx.drawImage(sp, -48, -98);
    ctx.restore();

    // Name tag above head (not flipped!)
    if (o.showTag !== false) {
      const tag = getTagSprite(o.tagText || item.label, o.highlight ? 1 : 0);
      const ty = -94 * scale - tag.height * 0.5;
      ctx.drawImage(tag, -tag.width / 2, ty);
    }

    // Optional comic speech bubble ("Á á!", "Hú hồn!", "!")
    if (o.bubble) {
      const b = getTagSprite(o.bubble, 2);
      ctx.drawImage(b, 12 * scale, -108 * scale);
    }

    ctx.restore();
  }

  // Creates a managed HiDPI 2D canvas stage with automatic ResizeObserver & clean 60fps rAF loop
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
      width = Math.max(320, rect.width || 800);
      height = Math.max(240, rect.height || 460);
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
    let stopped = false;
    let last = performance.now();
    const startAt = last;

    function tick(now) {
      if (stopped) return;
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000));
      last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      onFrame(ctx, width, height, dt, (now - startAt) / 1000);
      rafId = requestAnimationFrame(tick);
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
        if (ro) ro.disconnect();
        else window.removeEventListener('resize', resize);
      },
    };
  }

  // Adaptive crowd scale & smart label visibility so 10, 100, or 250 students all look great & run 60fps
  function crowdScale(count) {
    if (count <= 28) return 0.92;
    if (count <= 60) return 0.78;
    if (count <= 120) return 0.66;
    return 0.56;
  }

  function shouldShowCrowdTag(index, total, isSpecial) {
    if (isSpecial) return true;
    if (total <= 42) return true;
    const stride = Math.ceil(total / 32);
    return index % stride === 0;
  }

  // Lightweight particle burst system (stars, confetti, dust, water drops)
  function createParticles() {
    const list = [];
    const COLORS = ['#FACC15', '#34D399', '#38BDF8', '#F472B6', '#FB923C', '#A78BFA', '#FFFFFF'];
    return {
      burst(x, y, count = 24, opts = {}) {
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + rnd(-0.2, 0.2);
          const sp = rnd(opts.minSpd || 70, opts.maxSpd || 240);
          list.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - (opts.upBias || 60),
            g: opts.gravity == null ? 320 : opts.gravity,
            r: rnd(3.5, 7),
            life: 1,
            decay: rnd(0.9, 1.5),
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
    easeOutCubic,
    easeInOutCubic,
    easeOutBack,
    roundRectPath,
    styleOf,
    getKidSprite,
    getTagSprite,
    drawKid,
    mountStage,
    crowdScale,
    shouldShowCrowdTag,
    createParticles,
  };
})();
