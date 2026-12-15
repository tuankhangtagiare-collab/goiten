// TV / Projector support.
//  - Teacher side: opens a dedicated TV window (separate process) and mirrors the stage to it.
//  - Display side (the TV window itself): renders the same games from events sent by the teacher window.
window.Projector = (function () {
  const st = () => window.AppState;

  // ===================== TEACHER SIDE =====================
  async function ensure(silent) {
    const s = st();
    if (s.projectorOn) return true;
    try {
      const ok = await window.API.startProjector();
      s.projectorOn = Boolean(ok);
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
      window.UI.toast('Đã tắt màn hình TV.', 'info');
    } else {
      s.noSecondMonitor = false;
      const ok = await ensure(false);
      if (ok) {
        window.UI.toast('Đã mở màn hình TV. Cửa sổ này vẫn ở máy giáo viên để điều khiển!', 'success');
        if (window.App.republishScene) window.App.republishScene();
      }
    }
    if (window.App.renderIfPicker) window.App.renderIfPicker();
  }

  function pub(kind, obj) {
    if (!st().projectorOn) return Promise.resolve();
    return window.API.projectorPublish(kind, obj).catch(() => {});
  }

  function settingsPayload() {
    const s = st().settings || {};
    return { effectsEnabled: s.effectsEnabled, animationDuration: s.animationDuration };
  }

  const publishScene = (gameId, items) => pub('scene', { gameId, items, settings: settingsPayload() });
  const publishPlay = (gameId, res, isNumber, mode) =>
    pub('play', { gameId, res, isNumber, mode, settings: settingsPayload() });
  const publishHide = () => pub('hide', {});
  const publishTimer = (endAt) => pub('timer', { endAt });

  // ===================== DISPLAY SIDE (TV window) =====================
  function start() {
    document.body.classList.add('is-projector');
    const main = document.getElementById('mainContent');
    main.innerHTML = `
      <div class="pj-root">
        <div class="stage-wrapper">
          <div class="game-stage" id="gameStage"></div>
          <div class="pj-idle" id="pjIdle">
            <h1>Gọi Học Sinh</h1>
            <p>Màn hình TV đã sẵn sàng — thầy cô bấm <strong>Random</strong> để bắt đầu</p>
          </div>
          <div class="stage-timer-pill hidden" id="stageTimerPill">
            <span class="stage-timer-digits tabular-nums" id="stageTimerDigits">00:00</span>
          </div>
          <div class="winner-overlay hidden" id="winnerOverlay">
            <div class="winner-card">
              <div class="winner-eyebrow">Kết quả ngẫu nhiên</div>
              <div class="winner-name" id="winnerName">—</div>
              <div id="winnerQuizBox" class="hidden" style="margin:10px auto 12px;padding:12px 20px;border-radius:14px;background:#EFF6FF;border:2px solid #93C5FD;color:#1E3A8A;font-size:26px;font-weight:700;max-width:900px;"></div>
              <div class="winner-meta" id="winnerMeta"></div>
            </div>
          </div>
          <div class="pj-black hidden" id="pjBlack"></div>
        </div>
      </div>`;

    window.SoundFX.configure({ soundEnabled: false, volume: 0 });
    const stageEl = main.querySelector('#gameStage');
    const idle = main.querySelector('#pjIdle');
    const overlay = main.querySelector('#winnerOverlay');
    const black = main.querySelector('#pjBlack');
    const bridge = window.go.main.ProjectorApp;
    let token = 0;
    let lastOk = Date.now();
    let timerId = 0;

    const applySettings = (s) => {
      window.AppState.settings = Object.assign({}, window.AppState.settings, s || {}, { soundEnabled: false });
    };
    const hideOverlay = () => overlay.classList.add('hidden');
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
          setTimeout(() => pill.classList.add('hidden'), 2500);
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
        hideOverlay();
        idle.classList.add('hidden');
        window.GameEngine.mount(d.gameId, stageEl, d.items || []);
      });

      es.addEventListener('play', async (e) => {
        const d = parse(e);
        const my = ++token;
        applySettings(d.settings);
        hideOverlay();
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
      });

      es.addEventListener('hide', () => {
        parse({ data: '{}' });
        hideOverlay();
      });
      es.addEventListener('timer', (e) => setTimer(parse(e).endAt));
      es.addEventListener('blackout', () => {
        parse({ data: '{}' });
        black.classList.toggle('hidden');
      });
      es.addEventListener('quit', () => bridge.Quit());
    }

    // Close automatically if the teacher app disappears
    setInterval(() => {
      if (Date.now() - lastOk > 9000) bridge.Quit();
    }, 2000);

    bridge.GetLaunchMode().then((info) => connect(info.port));
  }

  return { ensure, toggle, publishScene, publishPlay, publishHide, publishTimer, start };
})();
