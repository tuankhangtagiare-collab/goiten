// TV / Projector Live Studio Controller (v1.5.0)
//  - Teacher side: opens a dedicated frameless TV window (separate process) and mirrors live game scenes,
//    single picks, multi-student board picks, random discussion groups, timers, blackout curtain, and auto-hide.
//  - Display side (the TV window itself): renders 10 games + crisp distance-readable overlays silently (zero audio echo).
window.Projector = (function () {
  const st = () => window.AppState;

  // ===================== TEACHER SIDE =====================
  async function ensure(silent) {
    const s = st();
    if (s.projectorOn) return true;
    try {
      const ok = await window.API.startProjector();
      s.projectorOn = Boolean(ok);
      s.projectorBlackout = false;
      return s.projectorOn;
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      if (msg.indexOf('màn hình thứ 2') >= 0) s.noSecondMonitor = true;
      if (!silent) window.UI.toast(msg, 'warning');
      return false;
    }
  }

  async function toggle() {
    const s = st();
    if (s.projectorOn) {
      await window.API.stopProjector();
      s.projectorOn = false;
      s.projectorBlackout = false;
      window.UI.toast('Đã tắt màn hình TV.', 'info');
    } else {
      s.noSecondMonitor = false;
      const ok = await ensure(false);
      if (ok) {
        window.UI.toast('Đã mở màn hình TV độc lập — cửa sổ điều khiển vẫn ở máy giáo viên!', 'success');
        if (window.App.republishScene) window.App.republishScene();
      }
    }
    if (window.App.renderIfPicker) window.App.renderIfPicker();
  }

  async function toggleBlackout() {
    const s = st();
    if (!s.projectorOn) {
      const ok = await ensure(false);
      if (!ok) return false;
    }
    try {
      const b = await window.API.toggleProjectorBlackout();
      s.projectorBlackout = Boolean(b);
      window.UI.toast(
        s.projectorBlackout ? 'Đã che đen tạm thời màn hình TV (Ctrl+Alt+B để mở lại).' : 'Đã hiển thị lại màn hình TV.',
        'info'
      );
      if (window.App.renderIfPicker) window.App.renderIfPicker();
      return s.projectorBlackout;
    } catch (_) {
      return false;
    }
  }

  function pub(kind, obj) {
    if (!st().projectorOn) return Promise.resolve();
    return window.API.projectorPublish(kind, obj).catch(() => {});
  }

  function settingsPayload() {
    const s = st().settings || {};
    return {
      effectsEnabled: s.effectsEnabled,
      animationDuration: s.animationDuration,
      autoHideTvSec: s.autoHideTvSec || 0,
      tvScale: s.tvScale || 100,
    };
  }

  const publishScene = (gameId, items, className) =>
    pub('scene', { gameId, items, className: className || '', settings: settingsPayload() });

  const publishPlay = (gameId, res, isNumber, mode) =>
    pub('play', { gameId, res, isNumber, mode, settings: settingsPayload() });

  const publishMulti = (res, isNumber, className) =>
    pub('multi', { res, isNumber, className: className || '', settings: settingsPayload() });

  const publishGroups = (groups, className) =>
    pub('groups', { groups, className: className || '', settings: settingsPayload() });

  const publishHide = () => pub('hide', {});
  const publishTimer = (endAt) => pub('timer', { endAt });

  // ===================== DISPLAY SIDE (TV window) =====================
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function start() {
    document.body.classList.add('is-projector');
    const main = document.getElementById('mainContent');
    main.innerHTML = `
      <div class="pj-root" id="pjRoot">
        <div class="stage-wrapper">
          <div class="game-stage" id="gameStage"></div>

          <!-- Standby Welcome Screen -->
          <div class="pj-idle" id="pjIdle">
            <div class="pj-idle-badge">MÀN HÌNH LỚP HỌC</div>
            <h1>Gọi Học Sinh</h1>
            <p>Sẵn sàng trình chiếu — Thầy cô nhấn <strong>Bắt đầu gọi</strong> hoặc <strong>Ctrl + Alt + R</strong></p>
          </div>

          <!-- Top-left subtle class badge -->
          <div class="pj-class-pill hidden" id="pjClassPill"></div>

          <!-- Countdown Timer -->
          <div class="stage-timer-pill hidden" id="stageTimerPill">
            <span class="stage-timer-digits tabular-nums" id="stageTimerDigits">00:00</span>
          </div>

          <!-- Single Winner Spotlight Overlay -->
          <div class="winner-overlay hidden" id="winnerOverlay">
            <div class="winner-card">
              <div class="winner-eyebrow">Kết quả ngẫu nhiên</div>
              <div class="winner-name" id="winnerName">—</div>
              <div id="winnerQuizBox" class="pj-quiz-box hidden"></div>
              <div class="winner-meta" id="winnerMeta"></div>
            </div>
          </div>

          <!-- Multi-Pick & Group Discussion Board Overlay -->
          <div class="winner-overlay hidden" id="boardOverlay">
            <div class="pj-board-card" id="boardCard"></div>
          </div>

          <!-- Blackout Curtain -->
          <div class="pj-black hidden" id="pjBlack"></div>
        </div>
      </div>`;

    window.SoundFX.configure({ soundEnabled: false, volume: 0 });
    const rootEl = main.querySelector('#pjRoot');
    const stageEl = main.querySelector('#gameStage');
    const idle = main.querySelector('#pjIdle');
    const classPill = main.querySelector('#pjClassPill');
    const overlay = main.querySelector('#winnerOverlay');
    const boardOverlay = main.querySelector('#boardOverlay');
    const boardCard = main.querySelector('#boardCard');
    const black = main.querySelector('#pjBlack');
    const bridge = window.go.main.ProjectorApp;
    let token = 0;
    let lastOk = Date.now();
    let timerId = 0;
    let autoHideTimer = 0;

    const clearAutoHide = () => {
      if (autoHideTimer) {
        clearTimeout(autoHideTimer);
        autoHideTimer = 0;
      }
    };

    const scheduleAutoHide = (sec) => {
      clearAutoHide();
      const s = Number(sec) || 0;
      if (s > 0) {
        autoHideTimer = setTimeout(() => {
          overlay.classList.add('hidden');
          boardOverlay.classList.add('hidden');
        }, s * 1000);
      }
    };

    const applySettings = (s) => {
      const merged = Object.assign({}, window.AppState.settings, s || {}, { soundEnabled: false });
      window.AppState.settings = merged;
      const scale = Math.max(75, Math.min(150, Number(merged.tvScale) || 100)) / 100;
      rootEl.style.setProperty('--pj-scale', String(scale));
    };

    const hideAllOverlays = () => {
      clearAutoHide();
      overlay.classList.add('hidden');
      boardOverlay.classList.add('hidden');
    };

    const parse = (e) => {
      lastOk = Date.now();
      try {
        return JSON.parse(e.data);
      } catch (_) {
        return {};
      }
    };

    function setTimer(endAt) {
      const pill = document.getElementById('stageTimerPill');
      const digits = document.getElementById('stageTimerDigits');
      if (timerId) clearInterval(timerId);
      timerId = 0;
      if (!endAt || endAt < Date.now()) {
        pill.classList.add('hidden');
        return;
      }
      const tick = () => {
        const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
        digits.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
        pill.classList.toggle('is-urgent', left <= 10);
        if (left <= 0) {
          clearInterval(timerId);
          timerId = 0;
          setTimeout(() => pill.classList.add('hidden'), 2800);
        }
      };
      pill.classList.remove('hidden');
      tick();
      timerId = setInterval(tick, 250);
    }

    function connect(port) {
      const es = new EventSource('http://127.0.0.1:' + port + '/events');
      es.addEventListener('open', () => (lastOk = Date.now()));
      es.addEventListener('ping', () => (lastOk = Date.now()));

      es.addEventListener('scene', (e) => {
        const d = parse(e);
        token++;
        applySettings(d.settings);
        hideAllOverlays();
        idle.classList.add('hidden');
        if (d.className) {
          classPill.textContent = d.className;
          classPill.classList.remove('hidden');
        } else {
          classPill.classList.add('hidden');
        }
        window.GameEngine.mount(d.gameId, stageEl, d.items || []);
      });

      es.addEventListener('play', async (e) => {
        const d = parse(e);
        const my = ++token;
        applySettings(d.settings);
        hideAllOverlays();
        idle.classList.add('hidden');
        try {
          await window.GameEngine.play(d.gameId, stageEl, d.res);
        } catch (_) {}
        if (my !== token) return;
        const res = d.res || {};
        const label = res.winner ? res.winner.label : '';
        document.getElementById('winnerName').textContent = d.isNumber ? 'Số ' + label : label;
        const quiz = document.getElementById('winnerQuizBox');
        if (res.quizQuestion) {
          quiz.textContent = 'Câu hỏi: ' + res.quizQuestion;
          quiz.classList.remove('hidden');
        } else {
          quiz.classList.add('hidden');
        }
        document.getElementById('winnerMeta').textContent =
          d.mode === 'no_repeat' ? 'Đã gọi ' + res.usedCount + '/' + res.totalCount + ' · Còn lại ' + res.remaining : '';
        overlay.classList.remove('hidden');
        scheduleAutoHide(d.settings && d.settings.autoHideTvSec);
      });

      es.addEventListener('multi', (e) => {
        const d = parse(e);
        token++;
        applySettings(d.settings);
        hideAllOverlays();
        idle.classList.add('hidden');
        const res = d.res || {};
        const winners = res.winners || [];
        const questions = res.questions || [];
        boardCard.innerHTML = `
          <div class="winner-eyebrow">Mời ${winners.length} học sinh lên bảng${d.className ? ' · ' + escHtml(d.className) : ''}</div>
          <div class="pj-multi-grid count-${Math.min(6, winners.length)}">
            ${winners
              .map(
                (w, idx) => `
              <div class="pj-multi-item">
                <div class="pj-multi-idx">BẠN THỨ ${idx + 1}</div>
                <div class="pj-multi-name">${escHtml(d.isNumber ? 'Số ' + w.label : w.label)}</div>
                ${questions[idx] ? `<div class="pj-multi-q">${escHtml(questions[idx])}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>
        `;
        boardOverlay.classList.remove('hidden');
        if (window.GameEngine && stageEl) {
          // Celebratory visual feedback on TV
        }
        scheduleAutoHide(d.settings && d.settings.autoHideTvSec);
      });

      es.addEventListener('groups', (e) => {
        const d = parse(e);
        token++;
        applySettings(d.settings);
        hideAllOverlays();
        idle.classList.add('hidden');
        const groups = d.groups || [];
        boardCard.innerHTML = `
          <div class="winner-eyebrow">Chia ${groups.length} nhóm thảo luận${d.className ? ' · ' + escHtml(d.className) : ''}</div>
          <div class="pj-groups-grid">
            ${groups
              .map(
                (grp, idx) => `
              <div class="pj-group-card">
                <div class="pj-group-title">Nhóm ${idx + 1} <span>(${grp.length})</span></div>
                <div class="pj-group-members">
                  ${grp.map((m, j) => `<div><span class="pj-num">${j + 1}.</span> ${escHtml(m.label)}</div>`).join('')}
                </div>
              </div>`
              )
              .join('')}
          </div>
        `;
        boardOverlay.classList.remove('hidden');
      });

      es.addEventListener('hide', () => {
        parse({ data: '{}' });
        hideAllOverlays();
      });

      es.addEventListener('timer', (e) => setTimer(parse(e).endAt));

      es.addEventListener('blackout', (e) => {
        const d = parse(e);
        if (typeof d.black === 'boolean') {
          black.classList.toggle('hidden', !d.black);
        } else if (d.force) {
          black.classList.remove('hidden');
        } else {
          black.classList.toggle('hidden');
        }
      });

      es.addEventListener('quit', () => bridge.Quit());
    }

    // Close automatically if the teacher app exits
    setInterval(() => {
      if (Date.now() - lastOk > 9000) bridge.Quit();
    }, 2000);

    bridge.GetLaunchMode().then((info) => connect(info.port));
  }

  return {
    ensure,
    toggle,
    toggleBlackout,
    publishScene,
    publishPlay,
    publishMulti,
    publishGroups,
    publishHide,
    publishTimer,
    start,
  };
})();
