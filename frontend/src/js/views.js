window.Views = (function () {
  const { esc, toast, openModal, closeModal } = window.UI;
  const { svg } = window.Icons;

  function modeLabel(mode) {
    return mode === 'allow_repeat' ? 'Cho phép trùng' : 'Không trùng';
  }

  function getSelectedClass() {
    const st = window.AppState;
    return st.classes.find((c) => c.id === st.selectedClassId) || st.classes[0] || null;
  }

  let classroomTimerId = null;
  let autoCloseTvTimer = null;

  function cancelAutoCloseTV() {
    if (autoCloseTvTimer) {
      clearTimeout(autoCloseTvTimer);
      autoCloseTvTimer = null;
    }
  }

  function formatTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function startClassroomTimer(seconds) {
    if (classroomTimerId) clearInterval(classroomTimerId);
    const st = window.AppState;
    st.timerSeconds = seconds;
    st.timerRunning = seconds > 0;
    updateTimerPillDOM();
    if (window.Projector) {
      window.Projector.publishTimer(seconds > 0 ? Date.now() + seconds * 1000 : 0);
    }
    if (seconds <= 0) return;

    classroomTimerId = setInterval(() => {
      st.timerSeconds = Math.max(0, st.timerSeconds - 1);
      updateTimerPillDOM();
      if (st.timerSeconds <= 5 && st.timerSeconds > 0) {
        window.SoundFX.tick();
      }
      if (st.timerSeconds === 0) {
        clearInterval(classroomTimerId);
        classroomTimerId = null;
        st.timerRunning = false;
        window.SoundFX.fanfare();
        toast('Hết thời gian đếm ngược!', 'warning');
      }
    }, 1000);
  }

  function updateTimerPillDOM() {
    const pill = document.getElementById('stageTimerPill');
    const digits = document.getElementById('stageTimerDigits');
    const st = window.AppState;
    if (!pill || !digits) return;
    if (!st.timerRunning && st.timerSeconds <= 0) {
      pill.classList.add('hidden');
      return;
    }
    pill.classList.remove('hidden');
    pill.classList.toggle('is-urgent', st.timerSeconds <= 10);
    digits.textContent = formatTimer(st.timerSeconds);
  }

  function getManagedClass() {
    const st = window.AppState;
    return st.classes.find((c) => c.id === st.manageClassId) || st.classes[0] || null;
  }

  // Instantly sync an updated ClassList into AppState without waiting for a full reload
  function syncClassInState(updatedClass) {
    if (!updatedClass || !updatedClass.id) return;
    const st = window.AppState;
    const idx = st.classes.findIndex((c) => c.id === updatedClass.id);
    if (idx >= 0) {
      st.classes[idx] = updatedClass;
    } else {
      st.classes.push(updatedClass);
    }
    st.manageClassId = updatedClass.id;
    if (!st.selectedClassId) st.selectedClassId = updatedClass.id;
  }

  // ==================== 1. OVERVIEW ====================
  function renderOverview(container) {
    const st = window.AppState;
    const totalStudents = st.classes.reduce((sum, c) => sum + (c.students ? c.students.length : 0), 0);
    const recent = st.history.slice(0, 8);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-group">
          <h1>Tổng quan lớp học</h1>
          <p>Chọn nhanh lớp học hoặc chế độ gọi số để bắt đầu tiết học ngay lập tức.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" id="ovImportExcel" type="button">${svg('upload', 16)} Nhập Excel</button>
          <button class="btn btn-primary" id="ovCreateClass" type="button">${svg('plus', 16)} Tạo lớp mới</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon blue">${svg('book', 22)}</div>
          <div>
            <div class="stat-value tabular-nums">${st.classes.length}</div>
            <div class="stat-label">Danh sách lớp đã lưu</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon mint">${svg('users', 22)}</div>
          <div>
            <div class="stat-value tabular-nums">${totalStudents}</div>
            <div class="stat-label">Tổng số học sinh</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon navy">${svg('clock', 22)}</div>
          <div>
            <div class="stat-value tabular-nums">${typeof st.historyCount === 'number' ? st.historyCount : st.history.length}</div>
            <div class="stat-label">Lượt gọi đã ghi nhận</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon amber">${svg('gamepad', 22)}</div>
          <div>
            <div class="stat-value tabular-nums">${st.games.length}</div>
            <div class="stat-label">Trò chơi tương tác</div>
          </div>
        </div>
      </div>

      <div class="overview-grid">
        <section class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
            <h2 style="font-size:17px;">Lớp học của bạn</h2>
            <button class="btn btn-ghost btn-sm" data-goto="classes" type="button">Quản lý tất cả</button>
          </div>
          ${
            st.classes.length === 0
              ? `<div class="empty-state" style="padding:32px 16px;">
                  <div class="empty-state-icon">${svg('book', 26)}</div>
                  <h3>Chưa có danh sách lớp nào</h3>
                  <p>Tạo lớp thủ công hoặc nhập nhanh từ tệp Excel (.xlsx, .csv) để bắt đầu gọi theo tên.</p>
                  <div style="display:flex;gap:10px;margin-top:6px;">
                    <button class="btn btn-primary" id="ovEmptyCreate" type="button">${svg('plus', 16)} Tạo lớp mới</button>
                    <button class="btn btn-secondary" id="ovEmptyImport" type="button">${svg('upload', 16)} Nhập Excel</button>
                  </div>
                </div>`
              : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;">
                  ${st.classes
                    .map(
                      (c) => `
                    <div class="class-card-item" data-quick-class="${esc(c.id)}">
                      <div class="class-item-meta">
                        <h4>${esc(c.name)}</h4>
                        <span>${(c.students || []).length} học sinh</span>
                      </div>
                      <span class="badge badge-blue">Gọi ngay</span>
                    </div>`
                    )
                    .join('')}
                </div>`
          }

          <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--color-border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <strong style="font-size:14.5px;">Gọi nhanh theo số thứ tự</strong>
              <div style="font-size:13px;color:var(--color-fg-muted);">Không cần danh sách tên — chỉ cần nhập sĩ số lớp.</div>
            </div>
            <button class="btn btn-mint" data-goto="pick-number" type="button">${svg('hash', 16)} Mở Gọi theo số</button>
          </div>
        </section>

        <section class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
            <h2 style="font-size:17px;">Gọi gần đây</h2>
            <button class="btn btn-ghost btn-sm" data-goto="history" type="button">Xem lịch sử</button>
          </div>
          ${
            recent.length === 0
              ? `<div class="empty-state" style="padding:36px 16px;">
                  <div class="empty-state-icon">${svg('clock', 24)}</div>
                  <h3>Chưa có lượt gọi nào</h3>
                  <p>Kết quả gọi học sinh sẽ được lưu tự động tại đây.</p>
                </div>`
              : `<div style="display:flex;flex-direction:column;gap:8px;">
                  ${recent
                    .map(
                      (h) => `
                    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:10px;background:var(--color-surface-subtle);">
                      <div>
                        <div style="font-weight:700;color:var(--color-primary);">${esc(h.targetLabel)}</div>
                        <div style="font-size:12.5px;color:var(--color-fg-muted);">${esc(h.className)} · ${esc(h.gameName)}</div>
                      </div>
                      <span class="badge badge-neutral tabular-nums">${esc(h.timestamp.slice(11, 16))}</span>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </section>
      </div>
    `;

    container.querySelectorAll('[data-goto]').forEach((b) => {
      b.addEventListener('click', () => window.App.navigate(b.getAttribute('data-goto')));
    });
    container.querySelectorAll('[data-quick-class]').forEach((el) => {
      el.addEventListener('click', () => {
        window.AppState.selectedClassId = el.getAttribute('data-quick-class');
        window.App.navigate('pick-name');
      });
    });
    const bindCreate = (id) => {
      const btn = container.querySelector(id);
      if (btn) btn.addEventListener('click', () => openCreateClassModal());
    };
    const bindImport = (id) => {
      const btn = container.querySelector(id);
      if (btn) btn.addEventListener('click', () => startExcelImportFlow());
    };
    bindCreate('#ovCreateClass');
    bindCreate('#ovEmptyCreate');
    bindImport('#ovImportExcel');
    bindImport('#ovEmptyImport');
  }

  // ==================== 2 & 3. PICKER VIEW (NAME & NUMBER) ====================
  async function renderPicker(container, targetType) {
    const st = window.AppState;
    const isNumber = targetType === 'number';
    let selectedClass = null;

    if (!isNumber) {
      selectedClass = getSelectedClass();
      if (selectedClass) st.selectedClassId = selectedClass.id;
    }

    // Fetch live session status from Go backend
    let status = { total: 0, usedCount: 0, remaining: 0, exhausted: false, usedIds: [], sessionKey: '' };
    if (isNumber || selectedClass) {
      try {
        status = await window.API.getSessionStatus(
          targetType,
          isNumber ? '' : selectedClass.id,
          st.rangeMin,
          st.rangeMax
        );
        st.sessionStatus = status;
      } catch (_) {}
    }

    const absentCount = !isNumber && selectedClass
      ? (selectedClass.students || []).filter((s) => s.absent).length
      : 0;

    const candidates = isNumber
      ? Array.from({ length: Math.max(0, st.rangeMax - st.rangeMin + 1) }, (_, i) => {
          const n = String(st.rangeMin + i);
          return { id: n, label: n };
        })
      : (selectedClass ? selectedClass.students : [])
          .filter((s) => !s.absent)
          .map((s) => ({ id: s.id, label: s.name }));

    const usedSet = new Set(status.usedIds || []);
    const availableCandidates =
      st.mode === 'no_repeat' ? candidates.filter((c) => !usedSet.has(c.id)) : candidates;

    // Compact Floating PowerPoint Overlay Mode (420x236 Always-On-Top over PowerPoint Slideshow!)
    if (st.isMiniMode) {
      const titleText = isNumber
        ? `Số ${st.rangeMin}–${st.rangeMax}`
        : selectedClass
        ? selectedClass.name
        : 'Chưa chọn lớp';
      const curWinnerText = st.lastPick
        ? isNumber
          ? `Số ${st.lastPick.winner.label}`
          : st.lastPick.winner.label
        : 'Sẵn sàng gọi!';

      container.innerHTML = `
        <div class="mini-widget">
          <div class="mini-top">
            <span style="font-weight:700;color:#BAE6FD;">${esc(titleText)} · Còn ${status.remaining}/${status.total}</span>
            <div style="display:flex;gap:5px;">
              <button class="btn btn-secondary btn-sm ${st.projectorOn ? 'btn-tv-active' : ''}" id="miniSwitchTV" style="min-height:26px;padding:0 8px;font-size:11.5px;" type="button" title="Bật / Tắt màn hình TV độc lập (Ctrl+Alt+T)">
                ${svg('tv', 13)} ${st.projectorOn ? 'TV: Bật' : 'Mở TV'}
              </button>
              <button class="btn btn-secondary btn-sm" id="miniExpandFull" style="min-height:26px;padding:0 8px;font-size:11.5px;" type="button" title="Mở rộng lại sân khấu 10 trò chơi">
                ${svg('maximize', 13)} Mở rộng
              </button>
            </div>
          </div>

          <div class="mini-result-box">
            <div class="mini-result-name" id="miniResultName">${esc(curWinnerText)}</div>
            <div class="mini-result-sub" id="miniResultSub">Đang nổi trên PowerPoint — học sinh xem trực tiếp</div>
          </div>

          <div class="mini-bottom">
            <button class="btn btn-mint" id="miniBtnPick" style="flex:1;min-height:36px;font-size:14px;font-weight:800;" type="button" ${candidates.length === 0 ? 'disabled' : ''}>
              ${svg('play', 15)} Gọi Ngay (Space)
            </button>
            <button class="btn btn-secondary btn-sm" id="miniBtnSkip" style="min-height:36px;" type="button" ${!st.lastPick ? 'disabled' : ''} title="Bỏ qua kết quả này">Bỏ qua</button>
            <button class="btn btn-secondary btn-sm" id="miniBtnReset" style="min-height:36px;" type="button" title="Đặt lại lượt">${svg('refresh', 14)}</button>
          </div>
        </div>
      `;

      const doMiniPick = async () => {
        if (st.isPicking || candidates.length === 0) return;
        st.isPicking = true;
        const nameEl = container.querySelector('#miniResultName');
        const subEl = container.querySelector('#miniResultSub');
        const btn = container.querySelector('#miniBtnPick');
        if (btn) btn.disabled = true;

        try {
          if (st.settings.autoProject !== false && !st.projectorOn && !st.noSecondMonitor && window.Projector) {
            const opened = await window.Projector.ensure(true);
            if (opened) {
              window.Projector.publishScene(
                st.selectedGameId,
                availableCandidates.length > 0 ? availableCandidates : candidates
              );
            }
          }

          const res = await window.API.pick({
            targetType,
            classId: isNumber ? '' : st.selectedClassId,
            rangeMin: st.rangeMin,
            rangeMax: st.rangeMax,
            mode: st.mode,
            gameId: st.selectedGameId,
          });
          st.lastPick = res;

          if (window.Projector) {
            window.Projector.publishPlay(st.selectedGameId, res, isNumber, st.mode);
          }

          // Smooth 950ms slot-roll suspense before revealing exact backend winner
          const pool = res.candidates && res.candidates.length ? res.candidates : candidates;
          for (let i = 0; i < 12; i++) {
            const fake = pool[(i * 7 + Date.now()) % pool.length];
            if (nameEl) nameEl.textContent = isNumber ? `Số ${fake.label}` : fake.label;
            window.SoundFX.tick();
            await new Promise((r) => setTimeout(r, 55 + i * 10));
          }

          if (nameEl) nameEl.textContent = isNumber ? `Số ${res.winner.label}` : res.winner.label;
          if (subEl) subEl.textContent = `Đã gọi ${res.usedCount}/${res.totalCount} · Còn lại ${res.remaining}`;
          window.SoundFX.fanfare();

          if (res.historyEntry) {
            st.history = [res.historyEntry, ...(st.history || [])].slice(0, 50);
            st.historyCount = (st.historyCount || 0) + 1;
          }
          renderPicker(container, targetType);
        } catch (err) {
          const msg = String(err && err.message ? err.message : err);
          if (subEl) subEl.textContent = msg;
        } finally {
          st.isPicking = false;
          if (btn) btn.disabled = false;
        }
      };

      container.querySelector('#miniBtnPick').addEventListener('click', doMiniPick);
      window.App.triggerCurrentPick = doMiniPick;

      container.querySelector('#miniSwitchTV').addEventListener('click', async () => {
        if (window.Projector) await window.Projector.toggle();
      });

      container.querySelector('#miniExpandFull').addEventListener('click', async () => {
        st.isMiniMode = false;
        document.getElementById('app').classList.remove('is-mini');
        await window.API.setMiniOverlayMode(false, false);
        renderPicker(container, targetType);
      });

      container.querySelector('#miniBtnSkip').addEventListener('click', async () => {
        if (!st.lastPick) return;
        const hid = st.lastPick.historyEntry ? st.lastPick.historyEntry.id : '';
        await window.API.skipLastPick(st.lastPick.sessionKey, st.lastPick.winner.id, hid);
        st.lastPick = null;
        if (window.Projector) window.Projector.publishHide();
        renderPicker(container, targetType);
      });

      container.querySelector('#miniBtnReset').addEventListener('click', async () => {
        const key = status.sessionKey || (isNumber ? `number:${st.rangeMin}-${st.rangeMax}` : `class:${st.selectedClassId}`);
        await window.API.resetSession(key);
        st.lastPick = null;
        if (window.Projector) window.Projector.publishHide();
        renderPicker(container, targetType);
      });
      return;
    }

    const currentClassLabel = isNumber
      ? `Số ${st.rangeMin}–${st.rangeMax}`
      : selectedClass
      ? selectedClass.name
      : '';

    container.innerHTML = `
      <div class="picker-layout">
        <!-- Compact Single-Row Studio Header Toolbar -->
        <div class="picker-toolbar">
          <div class="toolbar-group">
            ${
              isNumber
                ? `
                  <label style="font-size:12.5px;font-weight:700;color:var(--color-fg-secondary);">Số:</label>
                  <input type="number" class="input tabular-nums" id="numMin" value="${st.rangeMin}" min="1" max="2000" style="width:62px;min-height:30px;padding:3px 7px;font-size:13px;" aria-label="Số bắt đầu" />
                  <span style="color:var(--color-fg-muted);font-weight:600;">–</span>
                  <input type="number" class="input tabular-nums" id="numMax" value="${st.rangeMax}" min="1" max="2000" style="width:68px;min-height:30px;padding:3px 7px;font-size:13px;" aria-label="Số kết thúc" />
                  <div class="toolbar-group" style="gap:3px;">
                    ${[35, 45, 60, 100, 200]
                      .map(
                        (n) =>
                          `<button class="btn btn-secondary btn-sm tabular-nums ${st.rangeMin === 1 && st.rangeMax === n ? 'btn-primary' : ''}" style="min-height:28px;padding:0 8px;font-size:12px;" data-preset-num="${n}" type="button">1–${n}</button>`
                      )
                      .join('')}
                  </div>
                `
                : `
                  <select id="pickerClassSelect" class="select" style="width:186px;min-height:31px;padding:3px 9px;font-size:13.5px;font-weight:600;">
                    ${
                      st.classes.length === 0
                        ? '<option value="">-- Chưa có lớp nào --</option>'
                        : st.classes
                            .map(
                              (c) =>
                                `<option value="${esc(c.id)}" ${selectedClass && c.id === selectedClass.id ? 'selected' : ''}>${esc(c.name)} (${(c.students || []).length} HS)</option>`
                            )
                            .join('')
                    }
                  </select>
                  ${
                    selectedClass
                      ? `<button class="btn btn-secondary btn-sm ${absentCount > 0 ? 'btn-tv-active' : ''}" id="btnAttendanceQuick" style="min-height:30px;padding:0 9px;font-size:12.5px;" type="button" title="Đánh dấu học sinh nghỉ học hôm nay để không bị gọi trúng">
                          ${svg('userCheck', 14)}
                          <span>${absentCount > 0 ? `Vắng ${absentCount}` : 'Điểm danh'}</span>
                        </button>`
                      : ''
                  }
                `
            }
            <div class="segmented" role="group" aria-label="Chế độ gọi">
              <button class="segmented-btn ${st.mode === 'no_repeat' ? 'is-active' : ''}" style="min-height:26px;padding:0 9px;font-size:12px;" data-set-mode="no_repeat" type="button">Không trùng</button>
              <button class="segmented-btn ${st.mode === 'allow_repeat' ? 'is-active' : ''}" style="min-height:26px;padding:0 9px;font-size:12px;" data-set-mode="allow_repeat" type="button">Trùng</button>
            </div>
            <span class="badge ${status.exhausted && st.mode === 'no_repeat' ? 'badge-warning' : 'badge-mint'} tabular-nums" id="sessionBadge" style="cursor:pointer;" title="Nhấp để xem những bạn đã được gọi trong phiên này">
              ${
                st.mode === 'no_repeat'
                  ? `Còn ${status.remaining}/${status.total}`
                  : `Tổng ${status.total}`
              }
            </span>
          </div>

          <!-- Right-side Live TV Studio Controls & PowerPoint Helper -->
          <div class="toolbar-group">
            <div class="tv-studio-group" role="group" aria-label="Điều khiển màn hình TV">
              <button class="tv-live-btn ${st.projectorOn ? 'is-on' : ''}" id="btnSendToTV" type="button" title="Bật / Tắt màn hình TV độc lập (Tự động bật khi bấm Random · Ctrl+Alt+T)">
                <span class="tv-live-dot"></span>
                ${svg('tv', 14)}
                <span>${st.projectorOn ? 'TV LIVE' : 'Chiếu TV'}</span>
              </button>
              ${
                st.projectorOn
                  ? `
                    <button class="tv-sub-btn ${st.projectorBlackout ? 'is-blackout' : ''}" id="btnTVBlackout" type="button" title="Che đen / Hiện lại màn hình TV để quay về giảng bài (Ctrl+Alt+B)">
                      ${svg(st.projectorBlackout ? 'eye' : 'eyeOff', 13)}
                      <span>${st.projectorBlackout ? 'Mở sáng' : 'Che đen'}</span>
                    </button>
                    <button class="tv-sub-btn" id="btnTVHideOverlay" type="button" title="Thu gọn bảng tên kết quả trên TV (Ctrl+Alt+X)">
                      ${svg('close', 13)}
                      <span>Ẩn KQ</span>
                    </button>
                  `
                  : ''
              }
            </div>

            <button class="btn btn-secondary btn-sm" id="btnMiniPPT" style="min-height:30px;padding:0 9px;font-size:12.5px;" type="button" title="Thu thành thanh nổi nhỏ đè lên slide PowerPoint (dùng khi chỉ có 1 màn hình)">
              ${svg('pip', 14)}
              <span>Nổi PPT</span>
            </button>
            <button class="btn btn-secondary btn-sm" id="btnTeacherTools" style="min-height:30px;padding:0 9px;font-size:12.5px;" type="button" title="Ngân hàng câu hỏi bài cũ, Chia nhóm thảo luận & Cài đặt TV">
              ${svg('sliders', 14)}
              <span>Công cụ GV</span>
            </button>
            <button class="btn btn-secondary btn-sm" id="btnPresentationToggle" style="min-height:30px;padding:0 8px;" type="button" title="Toàn màn hình (F11)">
              ${svg(st.isPresentation ? 'minimize' : 'maximize', 14)}
            </button>
          </div>
        </div>

        <!-- 10 Games Compact Single-Row Selector -->
        <div class="game-strip" id="gameStrip" role="tablist" aria-label="Chọn trò chơi">
          ${st.games
            .map(
              (g) => `
            <button class="game-chip ${g.id === st.selectedGameId ? 'is-active' : ''}" data-game-id="${esc(g.id)}" role="tab" aria-selected="${g.id === st.selectedGameId}" type="button" title="${esc(g.description)}">
              <span class="game-chip-dot" style="background:${esc(g.accent)};"></span>
              <span>${esc(g.shortName)}</span>
            </button>`
            )
            .join('')}
        </div>

        <!-- Stage Wrapper -->
        <div class="stage-wrapper" id="stageWrapper">
          <div class="game-stage" id="gameStage"></div>

          <!-- Classroom Countdown Timer Floating Pill -->
          <div class="stage-timer-pill ${st.timerRunning || st.timerSeconds > 0 ? '' : 'hidden'}" id="stageTimerPill">
            ${svg('timer', 18)}
            <span class="stage-timer-digits tabular-nums" id="stageTimerDigits">${formatTimer(st.timerSeconds)}</span>
            <button class="btn btn-ghost btn-icon" id="btnStopStageTimer" style="color:#FFFFFF;width:26px;height:26px;min-height:26px;" type="button" title="Tắt đồng hồ">${svg('close', 14)}</button>
          </div>

          <!-- Winner Spotlight Overlay (Hidden until pick completes) -->
          <div class="winner-overlay hidden" id="winnerOverlay">
            <div class="winner-card">
              <div class="winner-eyebrow">${svg('award', 15)} Kết quả ngẫu nhiên</div>
              <div class="winner-name" id="winnerName">—</div>
              <div id="winnerQuizBox" class="hidden" style="margin:10px auto 12px;padding:10px 16px;border-radius:12px;background:#EFF6FF;border:1.5px solid #93C5FD;color:#1E3A8A;font-size:16px;font-weight:700;max-width:560px;"></div>
              <div class="winner-meta" id="winnerMeta" style="margin-bottom:14px;"></div>
              ${
                !isNumber && selectedClass
                  ? `<div id="winnerStarRow" style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:18px;flex-wrap:wrap;">
                      <button class="btn btn-secondary btn-sm" id="btnAwardStar1" style="background:#FFFBEB;border-color:#F59E0B;color:#B45309;font-weight:700;" type="button">${svg('star', 14)} +1 Điểm cộng phát biểu</button>
                      <button class="btn btn-secondary btn-sm" id="btnAwardStar2" style="background:#FEF3C7;border-color:#D97706;color:#92400E;font-weight:700;" type="button">${svg('star', 14)} +2 Xuất sắc</button>
                      <span id="winnerStarBadge" class="badge badge-warning hidden"></span>
                    </div>`
                  : ''
              }
              <div class="winner-actions">
                <button class="btn btn-mint btn-lg" id="btnOverlayNext" type="button">${svg('play', 18)} Gọi lượt tiếp theo</button>
                <button class="btn btn-secondary btn-lg" id="btnOverlaySkip" type="button">${svg('skip', 17)} Bỏ qua kết quả này</button>
                <button class="btn btn-ghost btn-lg" id="btnOverlayClose" type="button">Đóng</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom Sleek Control Dock (Zero clutter, 1-click Multi-pick & Quick Timer!) -->
        <div class="picker-controls">
          <div class="toolbar-group">
            <button class="btn btn-start-pick" id="btnStartPick" type="button" ${
              candidates.length === 0 ? 'disabled' : ''
            } title="Phím tắt: Space (trong ứng dụng) hoặc Ctrl+Alt+R (ngay trong slide PowerPoint)">
              ${svg('play', 17)}
              <span id="btnStartLabel">${status.exhausted && st.mode === 'no_repeat' ? 'Đã gọi hết — Đặt lại' : 'Bắt đầu gọi'}</span>
            </button>

            <div class="quick-chip-bar" title="Gọi nhanh nhiều học sinh lên bảng cùng lúc (tự động chiếu cả danh sách lên TV)">
              <span class="quick-chip-lbl">Nhóm:</span>
              ${[2, 3, 4]
                .map(
                  (n) =>
                    `<button class="quick-chip" data-quick-multi="${n}" type="button" ${candidates.length < 2 ? 'disabled' : ''}>${n} HS</button>`
                )
                .join('')}
            </div>

            <button class="btn btn-secondary btn-sm" id="btnSkipLast" style="min-height:32px;" type="button" ${!st.lastPick ? 'disabled' : ''} title="Hoàn tác lượt vừa gọi để bạn này có thể được gọi lại">
              ${svg('skip', 14)} Bỏ qua
            </button>
            <button class="btn btn-secondary btn-sm" id="btnResetSession" style="min-height:32px;" type="button" title="Đặt lại lượt gọi cho lớp này">
              ${svg('refresh', 14)} Đặt lại
            </button>
          </div>

          <div class="toolbar-group">
            <div class="quick-chip-bar" title="Bấm giờ đếm ngược trả bài (đồng bộ trực tiếp lên góc màn hình TV)">
              <span class="quick-chip-lbl">${svg('timer', 13)}</span>
              <button class="quick-chip" data-quick-timer="30" type="button">30s</button>
              <button class="quick-chip" data-quick-timer="60" type="button">1p</button>
              <button class="quick-chip" data-quick-timer="120" type="button">2p</button>
            </div>
            <button class="btn btn-ghost btn-sm tabular-nums" id="btnShowCalled" style="min-height:30px;padding:0 8px;font-size:12.5px;" type="button" title="Xem danh sách đã gọi trong phiên">
              Đã gọi (${status.usedCount})
            </button>
            <button class="btn btn-ghost btn-icon" id="btnHotkeyHelp" style="width:30px;height:30px;min-height:30px;" type="button" title="Bảng phím tắt nhanh cho PowerPoint & TV">
              ${svg('keyboard', 15)}
            </button>
          </div>
        </div>
      </div>
    `;

    // Mount active game preview on stage
    const stageEl = container.querySelector('#gameStage');
    if (candidates.length === 0) {
      stageEl.innerHTML = `
        <div class="empty-state" style="height:100%;">
          <div class="empty-state-icon">${svg('users', 28)}</div>
          <h3>${isNumber ? 'Khoảng số chưa hợp lệ' : 'Chưa có học sinh trong lớp'}</h3>
          <p>${
            isNumber
              ? 'Vui lòng nhập khoảng số hợp lệ (ví dụ từ 1 đến 34).'
              : 'Hãy tạo lớp mới hoặc nhập danh sách học sinh từ Excel để bắt đầu.'
          }</p>
          ${
            !isNumber
              ? `<button class="btn btn-primary" id="stageGotoClasses" type="button">${svg('plus', 16)} Quản lý danh sách lớp</button>`
              : ''
          }
        </div>
      `;
      const gotoBtn = stageEl.querySelector('#stageGotoClasses');
      if (gotoBtn) gotoBtn.addEventListener('click', () => window.App.navigate('classes'));
    } else {
      const stageItems = availableCandidates.length > 0 ? availableCandidates : candidates;
      window.GameEngine.mount(st.selectedGameId, stageEl, stageItems);
      if (window.Projector) {
        window.Projector.publishScene(st.selectedGameId, stageItems, currentClassLabel);
      }
    }
    window.App.republishScene = () => {
      if (candidates.length > 0 && window.Projector) {
        window.Projector.publishScene(
          st.selectedGameId,
          availableCandidates.length > 0 ? availableCandidates : candidates,
          currentClassLabel
        );
      }
    };

    // Bind class selector
    const classSel = container.querySelector('#pickerClassSelect');
    if (classSel) {
      classSel.addEventListener('change', () => {
        st.selectedClassId = classSel.value;
        st.lastPick = null;
        renderPicker(container, 'name');
      });
    }

    // Bind number range inputs & presets
    const numMin = container.querySelector('#numMin');
    const numMax = container.querySelector('#numMax');
    const applyNumRange = () => {
      const a = Math.max(1, parseInt(numMin.value, 10) || 1);
      const b = Math.max(a, Math.min(2000, parseInt(numMax.value, 10) || a));
      st.rangeMin = a;
      st.rangeMax = b;
      st.lastPick = null;
      renderPicker(container, 'number');
    };
    if (numMin && numMax) {
      numMin.addEventListener('change', applyNumRange);
      numMax.addEventListener('change', applyNumRange);
    }
    container.querySelectorAll('[data-preset-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        st.rangeMin = 1;
        st.rangeMax = Number(btn.getAttribute('data-preset-num'));
        st.lastPick = null;
        renderPicker(container, 'number');
      });
    });

    // Bind mode switch
    container.querySelectorAll('[data-set-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (st.isPicking) return;
        st.mode = btn.getAttribute('data-set-mode');
        renderPicker(container, targetType);
      });
    });

    // Bind game chips
    container.querySelectorAll('[data-game-id]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (st.isPicking) return;
        st.selectedGameId = chip.getAttribute('data-game-id');
        container.querySelectorAll('[data-game-id]').forEach((c) => {
          const active = c.getAttribute('data-game-id') === st.selectedGameId;
          c.classList.toggle('is-active', active);
          c.setAttribute('aria-selected', String(active));
        });
        if (candidates.length > 0) {
          const stageItems = availableCandidates.length > 0 ? availableCandidates : candidates;
          window.GameEngine.mount(st.selectedGameId, stageEl, stageItems);
          if (window.Projector) {
            window.Projector.publishScene(st.selectedGameId, stageItems, currentClassLabel);
          }
        }
      });
    });

    // Bind presentation mode
    container.querySelector('#btnPresentationToggle').addEventListener('click', () => {
      window.App.togglePresentation();
    });

    // Bind Stop Timer button on floating stage timer pill
    const stopTimerBtn = container.querySelector('#btnStopStageTimer');
    if (stopTimerBtn) {
      stopTimerBtn.addEventListener('click', () => startClassroomTimer(0));
    }

    // Bind "TV LIVE" Studio Toolbar Controls
    container.querySelector('#btnSendToTV').addEventListener('click', async () => {
      if (window.Projector) {
        await window.Projector.toggle();
      }
    });
    const blackoutBtn = container.querySelector('#btnTVBlackout');
    if (blackoutBtn) {
      blackoutBtn.addEventListener('click', async () => {
        if (window.Projector) await window.Projector.toggleBlackout();
      });
    }
    const hideOvBtn = container.querySelector('#btnTVHideOverlay');
    if (hideOvBtn) {
      hideOvBtn.addEventListener('click', () => {
        const ov = container.querySelector('#winnerOverlay');
        if (ov) ov.classList.add('hidden');
        if (window.Projector) window.Projector.publishHide();
      });
    }

    // Bind Quick Timer Chips (30s, 1m, 2m) directly on Bottom Dock
    container.querySelectorAll('[data-quick-timer]').forEach((b) => {
      b.addEventListener('click', () => {
        const sec = Number(b.getAttribute('data-quick-timer')) || 60;
        startClassroomTimer(sec);
        toast(`Đã bật đồng hồ ${formatTimer(sec)} (đồng bộ lên TV)!`, 'info');
      });
    });

    // Helper: Run Multi-Student Pick & Mirror simultaneously to Teacher Modal + Classroom TV!
    const executeMultiPickAndBroadcast = async (cnt) => {
      if (st.isPicking || candidates.length === 0) return null;
      if (st.settings.autoProject !== false && !st.projectorOn && !st.noSecondMonitor && window.Projector) {
        await window.Projector.ensure(true);
      }
      const res = await window.API.pickMultiple(
        {
          targetType,
          classId: isNumber ? '' : st.selectedClassId,
          rangeMin: st.rangeMin,
          rangeMax: st.rangeMax,
          mode: st.mode,
          gameId: st.selectedGameId,
        },
        cnt
      );
      window.SoundFX.fanfare();
      if (window.Projector) {
        window.Projector.publishMulti(res, isNumber, currentClassLabel);
      }
      return res;
    };

    // Bind Quick Multi-Pick Chips (2 HS, 3 HS, 4 HS) directly on Bottom Dock
    container.querySelectorAll('[data-quick-multi]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cnt = Number(b.getAttribute('data-quick-multi')) || 2;
        try {
          const res = await executeMultiPickAndBroadcast(cnt);
          if (!res) return;
          openModal({
            title: `Kết quả gọi ${res.winners.length} học sinh lên bảng`,
            wide: true,
            bodyHTML: `
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
                ${res.winners
                  .map(
                    (w, idx) => `
                  <div style="background:var(--color-surface-subtle);border:2px solid var(--color-mint);border-radius:14px;padding:14px 12px;text-align:center;">
                    <div style="font-size:11.5px;font-weight:800;color:var(--color-mint);">BẠN THỨ ${idx + 1}</div>
                    <div style="font-size:21px;font-weight:800;color:var(--color-primary);margin-top:4px;">${esc(isNumber ? 'Số ' + w.label : w.label)}</div>
                    ${
                      res.questions && res.questions[idx]
                        ? `<div style="font-size:12.5px;color:#1D4ED8;margin-top:6px;font-weight:600;background:#EFF6FF;padding:5px 8px;border-radius:8px;">${esc(res.questions[idx])}</div>`
                        : ''
                    }
                  </div>`
                  )
                  .join('')}
              </div>
              <div style="font-size:12.5px;color:var(--color-fg-muted);text-align:center;">
                ${st.projectorOn ? 'Đang trình chiếu trực tiếp danh sách này trên màn hình TV lớp học.' : 'Còn lại ' + res.remaining + '/' + res.totalCount + ' lượt trong phiên.'}
              </div>
            `,
            footerHTML: `
              <button class="btn btn-secondary" id="btnCloseMultiAndHideTV" type="button">Đóng & Ẩn trên TV</button>
              <button class="btn btn-mint" id="btnMultiAgain" type="button">${svg('play', 15)} Gọi nhóm ${cnt} bạn tiếp</button>
            `,
            onMount: (root) => {
              root.querySelector('#btnCloseMultiAndHideTV').addEventListener('click', () => {
                closeModal();
                if (window.Projector) window.Projector.publishHide();
                renderPicker(container, targetType);
              });
              root.querySelector('#btnMultiAgain').addEventListener('click', () => {
                closeModal();
                b.click();
              });
            },
          });
        } catch (err) {
          toast(String(err && err.message ? err.message : err), 'warning');
        }
      });
    });

    // Bind Keyboard Shortcuts Cheat-Sheet Modal
    container.querySelector('#btnHotkeyHelp').addEventListener('click', () => {
      openModal({
        title: 'Phím tắt điều khiển nhanh (Dùng ngay trong PowerPoint)',
        bodyHTML: `
          <p style="font-size:13.5px;color:var(--color-fg-secondary);">
            Các phím tắt dưới đây hoạt động <strong>toàn hệ thống Windows</strong> — thầy cô đang mở slide PowerPoint toàn màn hình (F5) vẫn bấm gọi tên được ngay mà không cần thoát slide:
          </p>
          <div style="display:flex;flex-direction:column;gap:9px;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Gọi ngẫu nhiên ngay & tự chiếu lên TV</span>
              <span><kbd class="kbd-tag">Ctrl</kbd> + <kbd class="kbd-tag">Alt</kbd> + <kbd class="kbd-tag">R</kbd></span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Bật / Tắt cửa sổ màn hình TV độc lập</span>
              <span><kbd class="kbd-tag">Ctrl</kbd> + <kbd class="kbd-tag">Alt</kbd> + <kbd class="kbd-tag">T</kbd></span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Che đen / Mở sáng lại màn hình TV</span>
              <span><kbd class="kbd-tag">Ctrl</kbd> + <kbd class="kbd-tag">Alt</kbd> + <kbd class="kbd-tag">B</kbd></span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Thu gọn bảng tên kết quả trên TV</span>
              <span><kbd class="kbd-tag">Ctrl</kbd> + <kbd class="kbd-tag">Alt</kbd> + <kbd class="kbd-tag">X</kbd></span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Đưa cửa sổ điều khiển của Giáo viên lên trước</span>
              <span><kbd class="kbd-tag">Ctrl</kbd> + <kbd class="kbd-tag">Alt</kbd> + <kbd class="kbd-tag">H</kbd></span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:var(--color-surface-subtle);">
              <span style="font-weight:600;">Gọi nhanh khi đang ở cửa sổ ứng dụng</span>
              <span><kbd class="kbd-tag">Phím cách (Space)</kbd></span>
            </div>
          </div>
        `,
        footerHTML: `<button class="btn btn-primary" data-close-modal type="button">Đã hiểu</button>`,
      });
    });

    // Bind "Nổi trên PPT" (Compact Floating PowerPoint Bar on Teacher's Current Screen)
    container.querySelector('#btnMiniPPT').addEventListener('click', async () => {
      try {
        st.isMiniMode = true;
        document.getElementById('app').classList.add('is-mini');
        await window.API.setMiniOverlayMode(true, false);
        renderPicker(container, targetType);
      } catch (err) {
        st.isMiniMode = false;
        document.getElementById('app').classList.remove('is-mini');
        toast('Lỗi bật chế độ nổi: ' + err, 'error');
      }
    });

    // Bind Quick Attendance modal (Điểm danh vắng mặt trong tiết học)
    const attBtn = container.querySelector('#btnAttendanceQuick');
    if (attBtn && selectedClass) {
      attBtn.addEventListener('click', () => {
        const renderAttList = (cls) => {
          if (!cls.students || cls.students.length === 0) {
            return '<p style="color:var(--color-fg-muted);">Lớp chưa có học sinh nào.</p>';
          }
          return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;max-height:340px;overflow-y:auto;">
            ${cls.students
              .map(
                (stu, idx) => `
              <button type="button" data-att-stu="${esc(stu.id)}" style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-radius:10px;border:1.5px solid ${
                stu.absent ? '#EF4444' : 'var(--color-border)'
              };background:${stu.absent ? '#FEF2F2' : '#FFFFFF'};text-align:left;">
                <span style="font-weight:600;font-size:13.5px;${stu.absent ? 'text-decoration:line-through;color:#DC2626;' : ''}">${idx + 1}. ${esc(stu.name)}</span>
                <span class="badge ${stu.absent ? 'badge-warning' : 'badge-mint'}" style="font-size:11px;">${stu.absent ? 'Vắng' : 'Có mặt'}</span>
              </button>`
              )
              .join('')}
          </div>`;
        };

        openModal({
          title: `Điểm danh hôm nay – ${selectedClass.name}`,
          wide: true,
          bodyHTML: `
            <p style="font-size:13.5px;color:var(--color-fg-secondary);">Nhấp vào tên học sinh nghỉ học hôm nay để tạm thời <strong>không gọi trúng</strong> trong tiết dạy (không xóa tên khỏi lớp):</p>
            <div id="attModalGrid">${renderAttList(selectedClass)}</div>
          `,
          footerHTML: `
            <button class="btn btn-secondary" id="btnAttClearAll" type="button">Đặt lại: Có mặt cả lớp</button>
            <button class="btn btn-primary" id="btnAttDone" type="button">Xong</button>
          `,
          onMount: (root) => {
            const grid = root.querySelector('#attModalGrid');
            grid.addEventListener('click', async (ev) => {
              const b = ev.target.closest('[data-att-stu]');
              if (!b) return;
              const sid = b.getAttribute('data-att-stu');
              const updated = await window.API.toggleStudentAbsent(selectedClass.id, sid);
              syncClassInState(updated);
              selectedClass = updated;
              grid.innerHTML = renderAttList(updated);
            });
            root.querySelector('#btnAttClearAll').addEventListener('click', async () => {
              const updated = await window.API.clearClassAbsences(selectedClass.id);
              syncClassInState(updated);
              selectedClass = updated;
              grid.innerHTML = renderAttList(updated);
              toast('Đã đặt lại có mặt đầy đủ cả lớp.', 'success');
            });
            root.querySelector('#btnAttDone').addEventListener('click', () => {
              closeModal();
              renderPicker(container, targetType);
            });
          },
        });
      });
    }

    // Refresh picker when closing attendance modal if absences changed
    const origClose = window.UI.closeModal;
    // Bind "Hỗ trợ GV" (Teacher Classroom Toolkit: PowerPoint TV + Multi-Pick + Oral Quiz Bank + Timer + Group Maker)
    container.querySelector('#btnTeacherTools').addEventListener('click', () => {
      const curQuestions = (st.settings.quizQuestions || []).join('\n');
      openModal({
        title: 'Bộ công cụ hỗ trợ Giáo viên trên lớp',
        wide: true,
        bodyHTML: `
          <div style="display:flex;flex-direction:column;gap:14px;">
            <!-- Section 1: PowerPoint & Dual-Screen TV Helper -->
            <div style="padding:12px 15px;border-radius:12px;background:var(--color-accent-soft);border:1px solid rgba(37,99,235,0.2);">
              <div style="font-weight:700;color:var(--color-primary);margin-bottom:4px;">1. Trình chiếu tự động 2 màn hình (Laptop Giáo viên + TV Lớp học) & Phím tắt PowerPoint</div>
              <p style="font-size:12.5px;color:var(--color-fg-secondary);margin-bottom:8px;">
                Khi cắm TV / Máy chiếu (chế độ Extend), chỉ cần bấm <strong>Bắt đầu gọi</strong> là trò chơi <strong>tự động hiện lên TV</strong> cho học sinh xem, còn cửa sổ điều khiển vẫn giữ nguyên trên màn hình Laptop của thầy cô!
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <button class="btn btn-primary btn-sm" id="toolPushTV" type="button">${svg('tv', 14)} ${st.projectorOn ? 'Tắt màn hình TV độc lập' : 'Mở màn hình TV ngay'}</button>
                <button class="btn btn-mint btn-sm" id="toolMiniBar" type="button">${svg('pip', 14)} Thanh gọi nhỏ nổi trên slide PowerPoint (1 màn hình)</button>
              </div>
              <div style="font-size:12px;color:var(--color-primary);background:rgba(255,255,255,0.75);padding:7px 10px;border-radius:8px;display:flex;flex-wrap:wrap;gap:12px;">
                <span><strong>Ctrl + Alt + R</strong>: Gọi ngay khi đang chiếu PowerPoint</span>
                <span><strong>Ctrl + Alt + T</strong>: Bật/Tắt màn TV</span>
                <span><strong>Ctrl + Alt + B</strong>: Tạm che đen màn TV</span>
                <span><strong>Ctrl + Alt + H</strong>: Hiện bảng điều khiển GV</span>
              </div>
            </div>

            <!-- Section 2: Multi-Student Board Pick -->
            <div style="padding:12px 15px;border-radius:12px;background:var(--color-mint-soft);border:1px solid rgba(5,150,105,0.22);">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                <div style="font-weight:700;color:#065F46;">2. Gọi nhiều học sinh lên bảng cùng lúc</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${[2, 3, 4, 5, 6]
                    .map((n) => `<button class="btn btn-mint btn-sm" data-multi-pick="${n}" type="button">${svg('users', 13)} Gọi ${n} bạn</button>`)
                    .join('')}
                </div>
              </div>
              <div id="toolMultiOutput"></div>
            </div>

            <!-- Section 3: Oral Quiz Question Bank -->
            <div style="padding:12px 15px;border-radius:12px;background:var(--color-surface-subtle);border:1px solid var(--color-border);">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                <div style="font-weight:700;">3. Câu hỏi kiểm tra bài cũ đính kèm khi gọi tên (${(st.settings.quizQuestions || []).length} câu)</div>
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-primary btn-sm" id="toolSaveQuiz" type="button">Lưu câu hỏi</button>
                  <button class="btn btn-ghost btn-sm" id="toolClearQuiz" type="button">Xóa hết</button>
                </div>
              </div>
              <textarea id="toolQuizInput" class="textarea" rows="3" style="min-height:74px;font-size:13px;" placeholder="Mỗi dòng 1 câu hỏi (nếu có nhập, mỗi khi gọi trúng học sinh sẽ tự bốc ngẫu nhiên 1 câu hỏi hiện lên màn hình)...">${esc(curQuestions)}</textarea>
            </div>

            <!-- Section 4: Classroom Countdown Timer -->
            <div style="padding:12px 15px;border-radius:12px;background:var(--color-surface-subtle);border:1px solid var(--color-border);">
              <div style="font-weight:700;margin-bottom:8px;">4. Đồng hồ đếm ngược trả bài / thảo luận (hiện góc sân khấu + chuông báo)</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                ${[
                  [30, '30 giây'],
                  [60, '1 phút'],
                  [120, '2 phút'],
                  [180, '3 phút'],
                  [300, '5 phút'],
                ]
                  .map(([sec, lbl]) => `<button class="btn btn-secondary btn-sm" data-start-timer="${sec}" type="button">${svg('timer', 14)} ${lbl}</button>`)
                  .join('')}
                <button class="btn btn-danger btn-sm" data-start-timer="0" type="button">Tắt đồng hồ</button>
              </div>
            </div>

            <!-- Section 5: Random Group Generator -->
            <div style="padding:12px 15px;border-radius:12px;background:var(--color-surface-subtle);border:1px solid var(--color-border);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                <div style="font-weight:700;">5. Chia nhóm thảo luận ngẫu nhiên công bằng</div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <select id="toolGroupCount" class="select" style="width:96px;min-height:33px;">
                    ${[2, 3, 4, 5, 6, 8, 10].map((n) => `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n} nhóm</option>`).join('')}
                  </select>
                  <button class="btn btn-primary btn-sm" id="toolRunGroups" type="button">${svg('sparkles', 14)} Chia nhóm ngay</button>
                </div>
              </div>
              <div id="toolGroupsOutput" style="max-height:220px;overflow-y:auto;"></div>
            </div>
          </div>
        `,
        footerHTML: `<button class="btn btn-secondary" data-close-modal type="button">Đóng</button>`,
        onMount: (root) => {
          root.querySelector('#toolPushTV').addEventListener('click', () => {
            origClose();
            container.querySelector('#btnSendToTV').click();
          });
          root.querySelector('#toolMiniBar').addEventListener('click', () => {
            origClose();
            container.querySelector('#btnMiniPPT').click();
          });
          root.querySelectorAll('[data-multi-pick]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const cnt = Number(btn.getAttribute('data-multi-pick')) || 2;
              const out = root.querySelector('#toolMultiOutput');
              try {
                const res = await executeMultiPickAndBroadcast(cnt);
                if (!res) return;
                out.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-top:6px;">
                  ${res.winners
                    .map(
                      (w, idx) => `
                    <div style="background:#FFFFFF;border:2px solid var(--color-mint);border-radius:12px;padding:10px 12px;text-align:center;">
                      <div style="font-size:11.5px;font-weight:700;color:var(--color-mint);">BẠN THỨ ${idx + 1}</div>
                      <div style="font-size:18px;font-weight:800;color:var(--color-primary);margin-top:2px;">${esc(isNumber ? 'Số ' + w.label : w.label)}</div>
                      ${
                        res.questions && res.questions[idx]
                          ? `<div style="font-size:12px;color:#1D4ED8;margin-top:4px;font-weight:600;">${esc(res.questions[idx])}</div>`
                          : ''
                      }
                    </div>`
                    )
                    .join('')}
                </div>`;
              } catch (err) {
                toast(String(err && err.message ? err.message : err), 'warning');
              }
            });
          });
          root.querySelector('#toolSaveQuiz').addEventListener('click', async () => {
            const lines = root
              .querySelector('#toolQuizInput')
              .value.split(/\r?\n/)
              .map((x) => x.trim())
              .filter(Boolean);
            const saved = await window.API.saveQuizQuestions(lines);
            st.settings.quizQuestions = saved;
            toast(`Đã lưu ${saved.length} câu hỏi kiểm tra bài cũ!`, 'success');
          });
          root.querySelector('#toolClearQuiz').addEventListener('click', async () => {
            root.querySelector('#toolQuizInput').value = '';
            const saved = await window.API.saveQuizQuestions([]);
            st.settings.quizQuestions = saved;
            toast('Đã xóa danh sách câu hỏi đính kèm.', 'info');
          });
          root.querySelectorAll('[data-start-timer]').forEach((b) => {
            b.addEventListener('click', () => {
              const sec = Number(b.getAttribute('data-start-timer'));
              startClassroomTimer(sec);
              origClose();
              if (sec > 0) toast(`Đã bật đồng hồ đếm ngược ${formatTimer(sec)}!`, 'success');
            });
          });
          root.querySelector('#toolRunGroups').addEventListener('click', async () => {
            const k = Number(root.querySelector('#toolGroupCount').value) || 4;
            const out = root.querySelector('#toolGroupsOutput');
            try {
              const groups = await window.API.makeRandomGroups(
                {
                  targetType,
                  classId: isNumber ? '' : st.selectedClassId,
                  rangeMin: st.rangeMin,
                  rangeMax: st.rangeMax,
                  mode: 'no_repeat',
                  gameId: st.selectedGameId,
                },
                k
              );
              out.innerHTML = `
                <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
                  <button class="btn btn-mint btn-sm" id="btnBroadcastGroupsTV" type="button">${svg('tv', 14)} Chiếu bảng chia nhóm này lên TV</button>
                </div>
                <div class="groups-grid">${groups
                  .map(
                    (grp, idx) => `
                    <div class="group-box">
                      <h4>Nhóm ${idx + 1} (${grp.length})</h4>
                      <div style="font-size:13px;display:flex;flex-direction:column;gap:3px;">
                        ${grp.map((item, j) => `<div>${j + 1}. <strong>${esc(item.label)}</strong></div>`).join('')}
                      </div>
                    </div>`
                  )
                  .join('')}</div>`;
              window.SoundFX.fanfare();
              const castBtn = out.querySelector('#btnBroadcastGroupsTV');
              if (castBtn) {
                castBtn.addEventListener('click', async () => {
                  if (window.Projector) {
                    const ok = await window.Projector.ensure(false);
                    if (ok) {
                      await window.Projector.publishGroups(groups, currentClassLabel);
                      toast('Đã chiếu bảng chia nhóm lên màn hình TV lớp học!', 'success');
                    }
                  }
                });
              }
            } catch (err) {
              toast('Không thể chia nhóm: ' + err, 'error');
            }
          });
        },
      });
    });

    // Helper to execute pick
    const runPick = async () => {
      if (st.isPicking) return;
      cancelAutoCloseTV();
      const overlay = container.querySelector('#winnerOverlay');
      if (overlay) overlay.classList.add('hidden');
      if (window.Projector) window.Projector.publishHide();

      st.isPicking = true;
      const startBtn = container.querySelector('#btnStartPick');
      const startLabel = container.querySelector('#btnStartLabel');
      if (startBtn) startBtn.disabled = true;
      if (startLabel) startLabel.textContent = 'Đang chọn ngẫu nhiên...';

      try {
        // Automatic dual-screen TV projection on Random (never moves teacher's laptop window!)
        if (st.settings.autoProject !== false && !st.projectorOn && !st.noSecondMonitor && window.Projector) {
          const opened = await window.Projector.ensure(true);
          if (opened) {
            window.Projector.publishScene(
              st.selectedGameId,
              availableCandidates.length > 0 ? availableCandidates : candidates,
              currentClassLabel
            );
            const tvBtn = container.querySelector('#btnSendToTV');
            if (tvBtn) {
              tvBtn.classList.add('is-on');
              const sp = tvBtn.querySelector('span:last-child');
              if (sp) sp.textContent = 'TV LIVE';
            }
          }
        }

        const res = await window.API.pick({
          targetType,
          classId: isNumber ? '' : st.selectedClassId,
          rangeMin: st.rangeMin,
          rangeMax: st.rangeMax,
          mode: st.mode,
          gameId: st.selectedGameId,
        });

        st.lastPick = res;

        // Mirror exact backend winner animation simultaneously to Classroom TV & Teacher Preview!
        if (window.Projector) {
          window.Projector.publishPlay(st.selectedGameId, res, isNumber, st.mode);
        }
        await window.GameEngine.play(st.selectedGameId, stageEl, res);

        // Update history in memory without slow full-history IPC roundtrip
        if (res.historyEntry) {
          st.history = [res.historyEntry, ...(st.history || [])].slice(0, 50);
          st.historyCount = (typeof st.historyCount === 'number' ? st.historyCount : 0) + 1;
        }

        // Show big winner overlay (+ optional attached Quiz Question & Bonus Star buttons!)
        const nameEl = container.querySelector('#winnerName');
        const metaEl = container.querySelector('#winnerMeta');
        const quizEl = container.querySelector('#winnerQuizBox');
        const starBadge = container.querySelector('#winnerStarBadge');
        if (nameEl) nameEl.textContent = isNumber ? `Số ${res.winner.label}` : res.winner.label;
        if (quizEl) {
          if (res.quizQuestion) {
            quizEl.textContent = 'Câu hỏi: ' + res.quizQuestion;
            quizEl.classList.remove('hidden');
          } else {
            quizEl.classList.add('hidden');
          }
        }
        if (starBadge && !isNumber && selectedClass) {
          const stuObj = (selectedClass.students || []).find((x) => x.id === res.winner.id);
          const curStars = stuObj ? stuObj.stars || 0 : 0;
          starBadge.textContent = `Tổng sao hiện tại: ★ ${curStars}`;
          starBadge.classList.toggle('hidden', curStars === 0);
        }
        if (metaEl) {
          metaEl.textContent =
            st.mode === 'no_repeat'
              ? `Đã gọi ${res.usedCount}/${res.totalCount} · Còn lại ${res.remaining} lượt`
              : `Chế độ cho phép trùng · Tổng ${res.totalCount}`;
        }
        if (overlay) overlay.classList.remove('hidden');

        // Update badge & called count
        const badge = container.querySelector('#sessionBadge');
        if (badge) {
          badge.textContent =
            st.mode === 'no_repeat'
              ? `Còn ${res.remaining} / ${res.totalCount}`
              : `Tổng ${res.totalCount} (Trùng lặp)`;
          badge.className = `badge ${res.exhausted ? 'badge-warning' : 'badge-mint'} tabular-nums`;
        }
        const skipBtn = container.querySelector('#btnSkipLast');
        if (skipBtn) skipBtn.disabled = false;
        const calledBtn = container.querySelector('#btnShowCalled');
        if (calledBtn) calledBtn.textContent = `Đã gọi (${res.usedCount})`;
        if (startLabel) {
          startLabel.textContent = res.exhausted && st.mode === 'no_repeat' ? 'Đã gọi hết — Đặt lại' : 'Bắt đầu gọi';
        }

        // Auto-close TV window after N seconds (default 3s) so PowerPoint slideshow reappears automatically!
        const closeSec = typeof st.settings.autoHideTvSec === 'number' ? st.settings.autoHideTvSec : 3;
        if (st.projectorOn && closeSec > 0) {
          cancelAutoCloseTV();
          autoCloseTvTimer = setTimeout(async () => {
            autoCloseTvTimer = null;
            if (st.isPicking || !st.projectorOn) return;
            try {
              await window.API.stopProjector();
            } catch (_) {}
            st.projectorOn = false;
            st.projectorBlackout = false;
            const tvBtn = container.querySelector('#btnSendToTV');
            if (tvBtn) {
              tvBtn.classList.remove('is-on');
              const sp = tvBtn.querySelector('span:last-child');
              if (sp) sp.textContent = 'Chiếu TV';
            }
          }, closeSec * 1000);
        }
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        if (msg.includes('gọi hết')) {
          toast('Đã gọi hết toàn bộ danh sách trong phiên này! Nhấn "Đặt lại lượt" để bắt đầu vòng mới.', 'warning');
        } else {
          toast(msg || 'Không thể chọn học sinh.', 'error');
        }
        if (startLabel) startLabel.textContent = 'Bắt đầu gọi';
      } finally {
        st.isPicking = false;
        if (startBtn) startBtn.disabled = false;
      }
    };

    // Helper to skip last result
    const skipLast = async () => {
      if (!st.lastPick || st.isPicking) return;
      try {
        const skippedHistId = st.lastPick.historyEntry ? st.lastPick.historyEntry.id : '';
        await window.API.skipLastPick(
          st.lastPick.sessionKey,
          st.lastPick.winner.id,
          skippedHistId
        );
        if (skippedHistId) {
          st.history = (st.history || []).filter((h) => h.id !== skippedHistId);
          st.historyCount = Math.max(0, (st.historyCount || 1) - 1);
        }
        st.lastPick = null;
        if (window.Projector) window.Projector.publishHide();
        toast('Đã bỏ qua kết quả vừa chọn. Học sinh này có thể được gọi lại.', 'info');
        renderPicker(container, targetType);
      } catch (err) {
        toast('Lỗi khi bỏ qua kết quả: ' + err, 'error');
      }
    };

    container.querySelector('#btnStartPick').addEventListener('click', () => {
      if (st.sessionStatus && st.sessionStatus.exhausted && st.mode === 'no_repeat') {
        container.querySelector('#btnResetSession').click();
        return;
      }
      runPick();
    });
    container.querySelector('#btnOverlayNext').addEventListener('click', runPick);
    container.querySelector('#btnOverlaySkip').addEventListener('click', skipLast);
    container.querySelector('#btnOverlayClose').addEventListener('click', () => {
      container.querySelector('#winnerOverlay').classList.add('hidden');
      if (window.Projector) window.Projector.publishHide();
    });
    container.querySelector('#btnSkipLast').addEventListener('click', skipLast);

    // Bind +1 / +2 Bonus Star award buttons on Winner Card
    const bindStarReward = (btnId, delta) => {
      const b = container.querySelector(btnId);
      if (!b || isNumber || !selectedClass) return;
      b.addEventListener('click', async () => {
        if (!st.lastPick) return;
        try {
          const updated = await window.API.addStudentStars(selectedClass.id, st.lastPick.winner.id, delta);
          syncClassInState(updated);
          selectedClass = updated;
          const stuObj = (updated.students || []).find((x) => x.id === st.lastPick.winner.id);
          const total = stuObj ? stuObj.stars || 0 : delta;
          const badgeEl = container.querySelector('#winnerStarBadge');
          if (badgeEl) {
            badgeEl.textContent = `Tổng sao hiện tại: ★ ${total}`;
            badgeEl.classList.remove('hidden');
          }
          window.SoundFX.fanfare();
          toast(`Đã tặng +${delta} sao cho ${st.lastPick.winner.label} (Tổng: ${total} sao)!`, 'success');
        } catch (err) {
          toast('Không thể cộng điểm: ' + err, 'error');
        }
      });
    };
    bindStarReward('#btnAwardStar1', 1);
    bindStarReward('#btnAwardStar2', 2);

    container.querySelector('#btnResetSession').addEventListener('click', async () => {
      if (st.isPicking) return;
      const key = status.sessionKey || (isNumber ? `number:${st.rangeMin}-${st.rangeMax}` : `class:${st.selectedClassId}`);
      await window.API.resetSession(key);
      st.lastPick = null;
      if (window.Projector) window.Projector.publishHide();
      toast('Đã đặt lại lượt gọi cho phiên hiện tại.', 'success');
      renderPicker(container, targetType);
    });

    const showCalledModal = async () => {
      const fresh = await window.API.getSessionStatus(
        targetType,
        isNumber ? '' : st.selectedClassId,
        st.rangeMin,
        st.rangeMax
      );
      const idToLabel = new Map(candidates.map((c) => [c.id, c.label]));
      const calledLabels = (fresh.usedIds || []).map((id) => idToLabel.get(id) || id);
      openModal({
        title: `Danh sách đã gọi trong phiên (${calledLabels.length}/${fresh.total})`,
        bodyHTML:
          calledLabels.length === 0
            ? '<p style="color:var(--color-fg-muted);">Chưa có ai được gọi trong phiên hiện tại.</p>'
            : `<div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${calledLabels
                  .map((lbl, idx) => `<span class="badge badge-blue">${idx + 1}. ${esc(lbl)}</span>`)
                  .join('')}
              </div>`,
        footerHTML: `<button class="btn btn-secondary" data-close-modal type="button">Đóng</button>`,
      });
    };
    container.querySelector('#btnShowCalled').addEventListener('click', showCalledModal);
    const sessBadgeEl = container.querySelector('#sessionBadge');
    if (sessBadgeEl) sessBadgeEl.addEventListener('click', showCalledModal);

    // Expose Spacebar shortcut trigger
    window.App.triggerCurrentPick = runPick;
  }

  // ==================== 4. CLASS MANAGER ====================
  function renderClasses(container) {
    const st = window.AppState;
    const activeClass = getManagedClass();
    if (activeClass) st.manageClassId = activeClass.id;

    const query = (st.studentSearchQuery || '').trim().toLowerCase();
    const filteredStudents = activeClass
      ? (activeClass.students || []).filter((s) => s.name.toLowerCase().includes(query))
      : [];

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-group">
          <h1>Danh sách lớp học</h1>
          <p>Tạo, chỉnh sửa và nhập danh sách học sinh từ Excel. Dữ liệu được lưu tự động trên máy.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" id="clsDownloadSample" type="button">${svg('download', 16)} Excel mẫu</button>
          <button class="btn btn-secondary" id="clsImportExcel" type="button">${svg('upload', 16)} Nhập Excel / CSV</button>
          <button class="btn btn-primary" id="clsCreateNew" type="button">${svg('plus', 16)} Tạo lớp mới</button>
        </div>
      </div>

      <div class="classes-layout">
        <!-- Left Class List -->
        <aside class="card card-compact class-list-panel">
          <div style="font-size:13px;font-weight:700;color:var(--color-fg-muted);text-transform:uppercase;letter-spacing:0.04em;padding:4px 6px;">
            Các lớp đã lưu (${st.classes.length})
          </div>
          ${
            st.classes.length === 0
              ? `<div class="empty-state" style="padding:28px 12px;">
                  <p>Chưa có lớp học nào. Nhấn "Tạo lớp mới" hoặc "Nhập Excel".</p>
                </div>`
              : st.classes
                  .map(
                    (c) => `
                  <div class="class-card-item ${activeClass && c.id === activeClass.id ? 'is-selected' : ''}" data-select-class="${esc(c.id)}">
                    <div class="class-item-meta">
                      <h4>${esc(c.name)}</h4>
                      <span>${(c.students || []).length} học sinh</span>
                    </div>
                    <span class="badge badge-neutral tabular-nums">${(c.students || []).length}</span>
                  </div>`
                  )
                  .join('')
          }
        </aside>

        <!-- Right Class Details -->
        <section class="card" style="display:flex;flex-direction:column;gap:16px;">
          ${
            !activeClass
              ? `<div class="empty-state" style="flex:1;">
                  <div class="empty-state-icon">${svg('book', 28)}</div>
                  <h3>Chọn hoặc tạo một danh sách lớp</h3>
                  <p>Bạn có thể tạo nhiều lớp như Lớp 8C, Lớp 7C, Lớp 9A và chuyển đổi nhanh khi lên lớp.</p>
                </div>`
              : `
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid var(--color-border);">
                  <div>
                    <h2 style="font-size:21px;">${esc(activeClass.name)}</h2>
                    <div style="font-size:13px;color:var(--color-fg-muted);margin-top:3px;">
                      ${(activeClass.students || []).length} học sinh · Cập nhật: ${esc(activeClass.updatedAt)}
                    </div>
                  </div>
                  <div class="page-actions">
                    <button class="btn btn-mint btn-sm" id="clsPickNow" type="button">${svg('play', 14)} Gọi lớp này</button>
                    <button class="btn btn-secondary btn-sm" id="clsRename" type="button">${svg('edit', 14)} Đổi tên</button>
                    <button class="btn btn-secondary btn-sm" id="clsDuplicate" type="button">${svg('copy', 14)} Sao chép</button>
                    <button class="btn btn-secondary btn-sm" id="clsExport" type="button">${svg('download', 14)} Xuất file</button>
                    <button class="btn btn-danger btn-sm" id="clsDelete" type="button">${svg('trash', 14)} Xóa</button>
                  </div>
                </div>

                <!-- Inline Quick-Add Student Bar (Type + Enter for instant add!) -->
                <div class="quick-add-bar">
                  <input type="text" class="input" id="quickAddStuInput" placeholder="Nhập họ tên học sinh mới rồi nhấn Enter để thêm ngay..." autocomplete="off" />
                  <button class="btn btn-primary" id="quickAddStuBtn" type="button">${svg('plus', 16)} Thêm ngay</button>
                  <button class="btn btn-secondary" id="stuAddBtn" type="button" title="Dán nhiều tên cùng lúc">${svg('copy', 15)} Dán nhiều tên</button>
                </div>

                <!-- Student Search & Sort Toolbar -->
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div style="position:relative;flex:1;min-width:200px;max-width:340px;">
                    <input type="search" class="input" id="stuSearch" placeholder="Tìm kiếm học sinh trong lớp..." value="${esc(st.studentSearchQuery)}" />
                  </div>
                  <div class="toolbar-group">
                    <button class="btn btn-secondary btn-sm" id="stuClearAbsent" type="button" title="Đặt lại cả lớp có mặt">Bỏ đánh dấu vắng</button>
                    <button class="btn btn-secondary btn-sm" id="stuResetStars" type="button" title="Đặt lại điểm cộng về 0">Đặt lại Sao</button>
                    <button class="btn btn-secondary btn-sm" id="stuSortAsc" type="button">${svg('sort', 14)} A–Z</button>
                    <button class="btn btn-secondary btn-sm" id="stuSortDesc" type="button">${svg('sort', 14)} Z–A</button>
                  </div>
                </div>

                <!-- Student Table -->
                <div id="stuTableSection">
                ${
                  filteredStudents.length === 0
                    ? `<div class="empty-state" style="padding:36px 16px;">
                        <p>${query ? 'Không tìm thấy học sinh nào khớp từ khóa.' : 'Lớp này chưa có học sinh nào. Hãy gõ tên vào ô phía trên rồi nhấn Enter.'}</p>
                      </div>`
                    : `<div class="table-wrap" style="max-height:calc(100vh - 330px);overflow-y:auto;">
                        <table class="data-table">
                          <thead>
                            <tr>
                              <th style="width:60px;">STT</th>
                              <th>Họ và tên học sinh</th>
                              <th style="width:150px;text-align:center;">Điểm cộng (Sao)</th>
                              <th style="width:110px;text-align:center;">Điểm danh</th>
                              <th style="width:110px;text-align:right;">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${filteredStudents
                              .map(
                                (s, idx) => `
                              <tr style="${s.absent ? 'opacity:0.58;background:#FEF2F2;' : ''}">
                                <td class="tabular-nums" style="color:var(--color-fg-muted);font-weight:600;">${idx + 1}</td>
                                <td style="font-weight:600;color:var(--color-fg);${s.absent ? 'text-decoration:line-through;' : ''}">${esc(s.name)}</td>
                                <td style="text-align:center;">
                                  <div style="display:inline-flex;align-items:center;gap:6px;">
                                    <button class="btn btn-secondary btn-icon" style="width:26px;height:26px;min-height:26px;" data-star-stu="${esc(s.id)}" data-star-delta="-1" type="button">−</button>
                                    <span class="badge badge-warning tabular-nums" style="min-width:48px;justify-content:center;">★ ${s.stars || 0}</span>
                                    <button class="btn btn-secondary btn-icon" style="width:26px;height:26px;min-height:26px;" data-star-stu="${esc(s.id)}" data-star-delta="1" type="button">+</button>
                                  </div>
                                </td>
                                <td style="text-align:center;">
                                  <button class="badge ${s.absent ? 'badge-warning' : 'badge-mint'}" style="cursor:pointer;border:none;" data-absent-stu="${esc(s.id)}" type="button">${s.absent ? 'Vắng mặt' : 'Có mặt'}</button>
                                </td>
                                <td style="text-align:right;">
                                  <button class="btn btn-ghost btn-icon" data-edit-stu="${esc(s.id)}" data-stu-name="${esc(s.name)}" title="Sửa tên" type="button">${svg('edit', 15)}</button>
                                  <button class="btn btn-ghost btn-icon" style="color:var(--color-danger);" data-del-stu="${esc(s.id)}" title="Xóa học sinh" type="button">${svg('trash', 15)}</button>
                                </td>
                              </tr>`
                              )
                              .join('')}
                          </tbody>
                        </table>
                      </div>`
                }
                </div>
              `
          }
        </section>
      </div>
    `;

    // Bind header actions
    container.querySelector('#clsCreateNew').addEventListener('click', () => openCreateClassModal());
    container.querySelector('#clsImportExcel').addEventListener('click', () => startExcelImportFlow());
    container.querySelector('#clsDownloadSample').addEventListener('click', async () => {
      try {
        const saved = await window.API.exportSampleExcel();
        if (saved) toast('Đã lưu tệp Excel mẫu tại: ' + saved, 'success');
      } catch (err) {
        toast('Không thể tạo tệp mẫu: ' + err, 'error');
      }
    });

    // Bind class selection
    container.querySelectorAll('[data-select-class]').forEach((item) => {
      item.addEventListener('click', () => {
        st.manageClassId = item.getAttribute('data-select-class');
        st.studentSearchQuery = '';
        renderClasses(container);
      });
    });

    if (!activeClass) return;

    container.querySelector('#clsPickNow').addEventListener('click', () => {
      st.selectedClassId = activeClass.id;
      window.App.navigate('pick-name');
    });

    container.querySelector('#clsRename').addEventListener('click', () => {
      openModal({
        title: 'Đổi tên danh sách lớp',
        bodyHTML: `
          <div>
            <label class="field-label" for="renameClassInput">Tên lớp mới</label>
            <input id="renameClassInput" class="input" value="${esc(activeClass.name)}" />
          </div>
        `,
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-primary" id="confirmRenameClass" type="button">Lưu tên mới</button>
        `,
        onMount: (root) => {
          const inp = root.querySelector('#renameClassInput');
          inp.focus();
          inp.select();
          root.querySelector('#confirmRenameClass').addEventListener('click', async () => {
            try {
              await window.API.renameClass(activeClass.id, inp.value);
              closeModal();
              await window.App.reloadData();
              toast('Đã cập nhật tên lớp.', 'success');
              renderClasses(container);
            } catch (err) {
              toast(String(err), 'error');
            }
          });
        },
      });
    });

    container.querySelector('#clsDuplicate').addEventListener('click', async () => {
      try {
        const dup = await window.API.duplicateClass(activeClass.id, activeClass.name + ' (Bản sao)');
        await window.App.reloadData();
        st.manageClassId = dup.id;
        toast('Đã sao chép danh sách lớp.', 'success');
        renderClasses(container);
      } catch (err) {
        toast(String(err), 'error');
      }
    });

    container.querySelector('#clsExport').addEventListener('click', async () => {
      try {
        const path = await window.API.exportClassExcel(activeClass.id);
        if (path) toast('Đã xuất danh sách thành công: ' + path, 'success');
      } catch (err) {
        toast('Lỗi xuất file: ' + err, 'error');
      }
    });

    container.querySelector('#clsDelete').addEventListener('click', () => {
      openModal({
        title: 'Xác nhận xóa danh sách lớp',
        bodyHTML: `<p>Bạn có chắc muốn xóa lớp <strong>${esc(activeClass.name)}</strong> (${(activeClass.students || []).length} học sinh)? Hành động này không thể hoàn tác.</p>`,
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-danger" id="confirmDeleteClass" type="button">Xóa vĩnh viễn</button>
        `,
        onMount: (root) => {
          root.querySelector('#confirmDeleteClass').addEventListener('click', async () => {
            try {
              await window.API.deleteClass(activeClass.id);
              closeModal();
              st.manageClassId = '';
              await window.App.reloadData();
              toast('Đã xóa danh sách lớp.', 'info');
              renderClasses(container);
            } catch (err) {
              toast(String(err), 'error');
            }
          });
        },
      });
    });

    // Inline Quick-Add Student (instant update + refocus!)
    const quickInp = container.querySelector('#quickAddStuInput');
    const quickBtn = container.querySelector('#quickAddStuBtn');
    const doQuickAdd = async () => {
      const val = quickInp.value.trim();
      if (!val) {
        quickInp.focus();
        return;
      }
      quickBtn.disabled = true;
      try {
        const updated = await window.API.addStudents(activeClass.id, [val]);
        syncClassInState(updated);
        st.studentSearchQuery = '';
        renderClasses(container);
        const nextQuick = container.querySelector('#quickAddStuInput');
        if (nextQuick) nextQuick.focus();
        toast(`Đã thêm "${val}" vào ${activeClass.name}.`, 'success');
      } catch (err) {
        toast(String(err), 'error');
        quickBtn.disabled = false;
      }
    };
    quickBtn.addEventListener('click', doQuickAdd);
    quickInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doQuickAdd();
      }
    });

    // Fast Search (updates ONLY the table section — zero page re-render or focus flicker even on 200+ students!)
    const searchInp = container.querySelector('#stuSearch');
    const tableSec = container.querySelector('#stuTableSection');
    searchInp.addEventListener('input', () => {
      st.studentSearchQuery = searchInp.value;
      const q = searchInp.value.trim().toLowerCase();
      const list = (activeClass.students || []).filter((s) => s.name.toLowerCase().includes(q));
      if (list.length === 0) {
        tableSec.innerHTML = `<div class="empty-state" style="padding:36px 16px;"><p>${q ? 'Không tìm thấy học sinh nào khớp từ khóa.' : 'Lớp này chưa có học sinh nào.'}</p></div>`;
      } else {
        const editIcon = svg('edit', 15);
        const trashIcon = svg('trash', 15);
        tableSec.innerHTML = `<div class="table-wrap" style="max-height:calc(100vh - 330px);overflow-y:auto;"><table class="data-table"><thead><tr><th style="width:60px;">STT</th><th>Họ và tên học sinh</th><th style="width:150px;text-align:center;">Điểm cộng (Sao)</th><th style="width:110px;text-align:center;">Điểm danh</th><th style="width:110px;text-align:right;">Thao tác</th></tr></thead><tbody>${list
          .map(
            (s, idx) =>
              `<tr style="${s.absent ? 'opacity:0.58;background:#FEF2F2;' : ''}"><td class="tabular-nums" style="color:var(--color-fg-muted);font-weight:600;">${idx + 1}</td><td style="font-weight:600;color:var(--color-fg);${s.absent ? 'text-decoration:line-through;' : ''}">${esc(s.name)}</td><td style="text-align:center;"><div style="display:inline-flex;align-items:center;gap:6px;"><button class="btn btn-secondary btn-icon" style="width:26px;height:26px;min-height:26px;" data-star-stu="${esc(s.id)}" data-star-delta="-1" type="button">−</button><span class="badge badge-warning tabular-nums" style="min-width:48px;justify-content:center;">★ ${s.stars || 0}</span><button class="btn btn-secondary btn-icon" style="width:26px;height:26px;min-height:26px;" data-star-stu="${esc(s.id)}" data-star-delta="1" type="button">+</button></div></td><td style="text-align:center;"><button class="badge ${s.absent ? 'badge-warning' : 'badge-mint'}" style="cursor:pointer;border:none;" data-absent-stu="${esc(s.id)}" type="button">${s.absent ? 'Vắng mặt' : 'Có mặt'}</button></td><td style="text-align:right;"><button class="btn btn-ghost btn-icon" data-edit-stu="${esc(s.id)}" data-stu-name="${esc(s.name)}" title="Sửa tên" type="button">${editIcon}</button><button class="btn btn-ghost btn-icon" style="color:var(--color-danger);" data-del-stu="${esc(s.id)}" title="Xóa học sinh" type="button">${trashIcon}</button></td></tr>`
          )
          .join('')}</tbody></table></div>`;
      }
    });

    container.querySelector('#stuClearAbsent').addEventListener('click', async () => {
      const updated = await window.API.clearClassAbsences(activeClass.id);
      syncClassInState(updated);
      toast('Đã đặt lại có mặt cả lớp.', 'success');
      renderClasses(container);
    });

    container.querySelector('#stuResetStars').addEventListener('click', async () => {
      const updated = await window.API.resetClassStars(activeClass.id);
      syncClassInState(updated);
      toast('Đã đặt lại điểm cộng (Sao) của lớp về 0.', 'info');
      renderClasses(container);
    });

    // Sort
    container.querySelector('#stuSortAsc').addEventListener('click', async () => {
      const updated = await window.API.sortStudents(activeClass.id, 'asc');
      syncClassInState(updated);
      toast('Đã sắp xếp danh sách A → Z theo tên.', 'success');
      renderClasses(container);
    });
    container.querySelector('#stuSortDesc').addEventListener('click', async () => {
      const updated = await window.API.sortStudents(activeClass.id, 'desc');
      syncClassInState(updated);
      toast('Đã sắp xếp danh sách Z → A theo tên.', 'success');
      renderClasses(container);
    });

    // Add students (bulk paste modal)
    container.querySelector('#stuAddBtn').addEventListener('click', () => {
      openModal({
        title: `Dán nhiều học sinh vào ${activeClass.name}`,
        bodyHTML: `
          <div>
            <label class="field-label" for="addStuTextarea">Nhập hoặc dán danh sách học sinh (mỗi học sinh một dòng)</label>
            <textarea id="addStuTextarea" class="textarea" rows="8" placeholder="Nguyễn Minh Anh&#10;Trần Bảo Khang&#10;Lê Hoàng Gia Huy"></textarea>
            <p style="font-size:12.5px;color:var(--color-fg-muted);margin-top:6px;">Có thể copy trực tiếp một cột tên từ Word hoặc Excel rồi dán vào đây.</p>
          </div>
        `,
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-primary" id="confirmAddStu" type="button">Thêm vào lớp</button>
        `,
        onMount: (root) => {
          const ta = root.querySelector('#addStuTextarea');
          ta.focus();
          root.querySelector('#confirmAddStu').addEventListener('click', async () => {
            const lines = ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
            if (lines.length === 0) {
              toast('Vui lòng nhập ít nhất 1 tên học sinh.', 'warning');
              return;
            }
            try {
              const updated = await window.API.addStudents(activeClass.id, lines);
              closeModal();
              syncClassInState(updated);
              st.studentSearchQuery = '';
              toast(`Đã thêm ${lines.length} học sinh.`, 'success');
              renderClasses(container);
            } catch (err) {
              toast(String(err), 'error');
            }
          });
        },
      });
    });

    // Single delegated listener for Stars, Attendance, Edit & Delete across 200+ students
    tableSec.addEventListener('click', async (e) => {
      const starBtn = e.target.closest('[data-star-stu]');
      if (starBtn) {
        const stuId = starBtn.getAttribute('data-star-stu');
        const delta = Number(starBtn.getAttribute('data-star-delta')) || 1;
        const updated = await window.API.addStudentStars(activeClass.id, stuId, delta);
        syncClassInState(updated);
        renderClasses(container);
        return;
      }

      const absBtn = e.target.closest('[data-absent-stu]');
      if (absBtn) {
        const stuId = absBtn.getAttribute('data-absent-stu');
        const updated = await window.API.toggleStudentAbsent(activeClass.id, stuId);
        syncClassInState(updated);
        renderClasses(container);
        return;
      }

      const editBtn = e.target.closest('[data-edit-stu]');
      if (editBtn) {
        const stuId = editBtn.getAttribute('data-edit-stu');
        const oldName = editBtn.getAttribute('data-stu-name');
        openModal({
          title: 'Sửa tên học sinh',
          bodyHTML: `
            <div>
              <label class="field-label" for="editStuInput">Họ và tên</label>
              <input id="editStuInput" class="input" value="${esc(oldName)}" />
            </div>
          `,
          footerHTML: `
            <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
            <button class="btn btn-primary" id="confirmEditStu" type="button">Cập nhật</button>
          `,
          onMount: (root) => {
            const inp = root.querySelector('#editStuInput');
            inp.focus();
            inp.select();
            const saveEdit = async () => {
              try {
                const updated = await window.API.updateStudent(activeClass.id, stuId, inp.value);
                closeModal();
                syncClassInState(updated);
                toast('Đã cập nhật tên học sinh.', 'success');
                renderClasses(container);
              } catch (err) {
                toast(String(err), 'error');
              }
            };
            root.querySelector('#confirmEditStu').addEventListener('click', saveEdit);
            inp.addEventListener('keydown', (ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                saveEdit();
              }
            });
          },
        });
        return;
      }

      const delBtn = e.target.closest('[data-del-stu]');
      if (delBtn) {
        const stuId = delBtn.getAttribute('data-del-stu');
        try {
          const updated = await window.API.deleteStudent(activeClass.id, stuId);
          syncClassInState(updated);
          toast('Đã xóa học sinh khỏi lớp.', 'info');
          renderClasses(container);
        } catch (err) {
          toast(String(err), 'error');
        }
      }
    });
  }

  // ==================== CREATE CLASS & EXCEL IMPORT MODALS ====================
  function openCreateClassModal() {
    openModal({
      title: 'Tạo danh sách lớp mới',
      bodyHTML: `
        <div>
          <label class="field-label" for="newClassName">Tên lớp học</label>
          <input id="newClassName" class="input" placeholder="Ví dụ: Lớp 8C, Lớp 7A..." />
        </div>
        <div>
          <label class="field-label" for="newClassStudents">Danh sách học sinh (tùy chọn — mỗi tên một dòng)</label>
          <textarea id="newClassStudents" class="textarea" placeholder="Nguyễn Văn A&#10;Trần Thị B&#10;Lê Minh C"></textarea>
        </div>
      `,
      footerHTML: `
        <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
        <button class="btn btn-primary" id="confirmCreateClass" type="button">Tạo danh sách</button>
      `,
      onMount: (root) => {
        const nameInp = root.querySelector('#newClassName');
        const stuTa = root.querySelector('#newClassStudents');
        nameInp.focus();
        root.querySelector('#confirmCreateClass').addEventListener('click', async () => {
          const name = nameInp.value.trim();
          if (!name) {
            toast('Vui lòng nhập tên lớp học.', 'warning');
            return;
          }
          const lines = stuTa.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          try {
            const created = await window.API.createClass(name, lines);
            closeModal();
            await window.App.reloadData();
            window.AppState.manageClassId = created.id;
            window.AppState.selectedClassId = created.id;
            toast(`Đã tạo ${created.name} (${created.students.length} học sinh).`, 'success');
            window.App.renderCurrentView();
          } catch (err) {
            toast(String(err), 'error');
          }
        });
      },
    });
  }

  async function startExcelImportFlow() {
    try {
      const preview = await window.API.selectAndPreviewExcel();
      if (!preview) return; // user cancelled file dialog

      const defaultClassName = preview.fileName.replace(/\.(xlsx|csv)$/i, '');
      let selectedCol = preview.suggestedColumn || 0;
      let skipHeader = true;

      const countValid = (colIdx, skip) => {
        const start = skip && preview.rows.length > 1 ? 1 : 0;
        let count = 0;
        for (let i = start; i < preview.rows.length; i++) {
          if ((preview.rows[i][colIdx] || '').trim() !== '') count++;
        }
        return count;
      };

      const renderPreviewTable = (colIdx, skip) => {
        const sampleRows = preview.rows.slice(0, 14);
        return `
          <div class="table-wrap" style="max-height:240px;overflow-y:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:52px;">Dòng</th>
                  ${preview.headers
                    .map(
                      (h, idx) =>
                        `<th style="${idx === colIdx ? 'background:var(--color-accent-soft);color:var(--color-accent);' : ''}">${esc(h)}</th>`
                    )
                    .join('')}
                </tr>
              </thead>
              <tbody>
                ${sampleRows
                  .map(
                    (row, rIdx) => `
                  <tr style="${skip && rIdx === 0 ? 'opacity:0.48;text-decoration:line-through;' : ''}">
                    <td class="tabular-nums" style="color:var(--color-fg-muted);">${rIdx + 1}</td>
                    ${row
                      .map(
                        (cell, cIdx) =>
                          `<td style="${cIdx === colIdx ? 'background:var(--color-mint-soft);font-weight:600;' : ''}">${esc(cell)}</td>`
                      )
                      .join('')}
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      };

      openModal({
        title: `Xem trước nhập Excel: ${preview.fileName}`,
        wide: true,
        bodyHTML: `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
            <div>
              <label class="field-label" for="impClassName">Tên danh sách lớp sẽ lưu</label>
              <input id="impClassName" class="input" value="${esc(defaultClassName)}" />
            </div>
            <div>
              <label class="field-label" for="impColSelect">Chọn cột chứa Họ và tên</label>
              <select id="impColSelect" class="select">
                ${preview.headers
                  .map((h, idx) => `<option value="${idx}" ${idx === selectedCol ? 'selected' : ''}>Cột ${idx + 1}: ${esc(h)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <label style="display:inline-flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;">
              <input type="checkbox" id="impSkipHeader" checked />
              <span>Bỏ qua dòng đầu tiên (tiêu đề cột)</span>
            </label>
            <span class="badge badge-mint tabular-nums" id="impValidBadge">
              Hợp lệ: ${countValid(selectedCol, skipHeader)} học sinh
            </span>
          </div>

          <div id="impPreviewWrap">${renderPreviewTable(selectedCol, skipHeader)}</div>
        `,
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-mint" id="confirmExcelImport" type="button">${svg('check', 16)} Xác nhận nhập</button>
        `,
        onMount: (root) => {
          const colSel = root.querySelector('#impColSelect');
          const skipChk = root.querySelector('#impSkipHeader');
          const badge = root.querySelector('#impValidBadge');
          const wrap = root.querySelector('#impPreviewWrap');
          const nameInp = root.querySelector('#impClassName');

          const refresh = () => {
            selectedCol = Number(colSel.value);
            skipHeader = skipChk.checked;
            const valid = countValid(selectedCol, skipHeader);
            badge.textContent = `Hợp lệ: ${valid} học sinh`;
            wrap.innerHTML = renderPreviewTable(selectedCol, skipHeader);
          };

          colSel.addEventListener('change', refresh);
          skipChk.addEventListener('change', refresh);

          root.querySelector('#confirmExcelImport').addEventListener('click', async () => {
            const clsName = nameInp.value.trim();
            if (!clsName) {
              toast('Vui lòng đặt tên cho danh sách lớp.', 'warning');
              return;
            }
            try {
              const created = await window.API.confirmImportExcel(
                preview.filePath,
                clsName,
                selectedCol,
                skipHeader
              );
              closeModal();
              await window.App.reloadData();
              window.AppState.manageClassId = created.id;
              window.AppState.selectedClassId = created.id;
              toast(`Nhập thành công ${created.students.length} học sinh vào ${created.name}!`, 'success');
              window.App.navigate('classes');
            } catch (err) {
              toast('Lỗi nhập dữ liệu: ' + err, 'error');
            }
          });
        },
      });
    } catch (err) {
      toast('Không thể đọc tệp Excel/CSV: ' + err, 'error');
    }
  }

  // ==================== 5. HISTORY ====================
  async function renderHistory(container) {
    const st = window.AppState;
    const filterId = st.historyFilterClassId || '';
    const entries = await window.API.listHistory(filterId);
    const stats = await window.API.getHistoryStats(filterId);

    // Collect distinct class/number groups present in history + saved classes
    const groupMap = new Map();
    st.classes.forEach((c) => groupMap.set(c.id, c.name));
    st.history.forEach((h) => {
      if (!groupMap.has(h.classId)) groupMap.set(h.classId, h.className);
    });

    const topTargets = Object.entries(stats.byTarget || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-group">
          <h1>Lịch sử gọi học sinh</h1>
          <p>Theo dõi chi tiết các lượt gọi theo từng lớp, không bị lẫn giữa các lớp khác nhau.</p>
        </div>
        <div class="page-actions">
          <select id="histClassFilter" class="select" style="width:230px;">
            <option value="">Tất cả các lớp & nhóm số</option>
            ${Array.from(groupMap.entries())
              .map(([id, name]) => `<option value="${esc(id)}" ${id === filterId ? 'selected' : ''}>${esc(name)}</option>`)
              .join('')}
          </select>
          <button class="btn btn-secondary" id="histResetSession" type="button">${svg('refresh', 16)} Đặt lại phiên gọi</button>
          <button class="btn btn-danger" id="histClearBtn" type="button" ${entries.length === 0 ? 'disabled' : ''}>${svg('trash', 16)} Xóa lịch sử</button>
        </div>
      </div>

      ${
        topTargets.length > 0
          ? `<div class="card card-compact" style="margin-bottom:16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                <strong style="font-size:14px;">Thống kê số lượt được gọi (${stats.totalCalls} lượt)</strong>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${topTargets
                  .map(([lbl, cnt]) => `<span class="badge badge-blue">${esc(lbl)}: <strong>${cnt}</strong> lần</span>`)
                  .join('')}
              </div>
            </div>`
          : ''
      }

      <div class="card" style="padding:0;overflow:hidden;">
        ${
          entries.length === 0
            ? `<div class="empty-state">
                <div class="empty-state-icon">${svg('clock', 26)}</div>
                <h3>Chưa có lịch sử gọi</h3>
                <p>Mỗi lượt gọi theo tên hoặc theo số sẽ được lưu tự động kèm thời gian và trò chơi đã dùng.</p>
              </div>`
            : `<div class="table-wrap" style="border:none;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Lớp / Nhóm</th>
                      <th>Học sinh / Số</th>
                      <th>Trò chơi</th>
                      <th>Chế độ</th>
                      <th style="width:72px;text-align:right;">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${entries
                      .map(
                        (h) => `
                      <tr>
                        <td class="tabular-nums" style="color:var(--color-fg-muted);">${esc(h.timestamp)}</td>
                        <td style="font-weight:600;">${esc(h.className)}</td>
                        <td style="font-weight:700;color:var(--color-primary);">${esc(h.targetLabel)}</td>
                        <td>${esc(h.gameName)}</td>
                        <td><span class="badge ${h.mode === 'no_repeat' ? 'badge-mint' : 'badge-neutral'}">${modeLabel(h.mode)}</span></td>
                        <td style="text-align:right;">
                          <button class="btn btn-ghost btn-icon" style="color:var(--color-danger);" data-del-hist="${esc(h.id)}" type="button" title="Xóa kết quả này">${svg('trash', 15)}</button>
                        </td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `;

    container.querySelector('#histClassFilter').addEventListener('change', (e) => {
      st.historyFilterClassId = e.target.value;
      renderHistory(container);
    });

    container.querySelector('#histResetSession').addEventListener('click', async () => {
      const key = filterId ? (filterId.startsWith('number:') ? filterId : `class:${filterId}`) : '';
      await window.API.resetSession(key);
      toast('Đã đặt lại trạng thái phiên gọi.', 'success');
    });

    container.querySelector('#histClearBtn').addEventListener('click', () => {
      openModal({
        title: 'Xóa lịch sử gọi',
        bodyHTML: `<p>Bạn có chắc muốn xóa ${filterId ? 'lịch sử của lớp đang chọn' : 'toàn bộ lịch sử gọi'}?</p>`,
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-danger" id="confirmClearHist" type="button">Xóa lịch sử</button>
        `,
        onMount: (root) => {
          root.querySelector('#confirmClearHist').addEventListener('click', async () => {
            await window.API.clearHistory(filterId);
            closeModal();
            await window.App.reloadData();
            toast('Đã xóa lịch sử.', 'info');
            renderHistory(container);
          });
        },
      });
    });

    container.querySelectorAll('[data-del-hist]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.API.deleteHistoryEntry(btn.getAttribute('data-del-hist'));
        await window.App.reloadData();
        toast('Đã xóa một mục lịch sử.', 'info');
        renderHistory(container);
      });
    });
  }

  // ==================== 6. SETTINGS ====================
  async function renderSettings(container) {
    const st = window.AppState;
    const s = st.settings;
    const [dataInfo, monitors] = await Promise.all([
      window.API.getDataInfo(),
      window.API.listMonitors ? window.API.listMonitors().catch(() => []) : Promise.resolve([]),
    ]);
    const curVer = dataInfo.version || st.appVersion || '1.5.0';
    const curMon = typeof s.projectorMonitor === 'number' ? s.projectorMonitor : -1;
    const curAutoHide = Number(s.autoHideTvSec) || 0;
    const curTvScale = Number(s.tvScale) || 100;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-group">
          <h1>Cài đặt ứng dụng</h1>
          <p>Tùy chỉnh khởi động cùng Windows, chạy ngầm khay hệ thống, âm thanh và sao lưu an toàn.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary btn-sm" id="setHideToTray" type="button">Thu nhỏ xuống khay hệ thống</button>
          <button class="btn btn-danger btn-sm" id="setQuitApp" type="button">${svg('close', 14)} Thoát hoàn toàn</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:18px;max-width:1140px;">
        <!-- Card 1: Windows Integration & Background Tray -->
        <section class="card" style="display:flex;flex-direction:column;gap:18px;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <h2 style="font-size:17px;">Hệ thống Windows & Chạy ngầm</h2>
            <span class="badge badge-mint">Win 10 / 11</span>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">Khởi động cùng Windows</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Tự động chạy sẵn khi bật máy tính giáo viên.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setStartup" ${s.launchAtStartup ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">Chạy ngầm ở khay hệ thống khi đóng [X]</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Thu nhỏ xuống góc phải thanh Taskbar, bấm vào biểu tượng là mở lại tức thì.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setTray" ${s.minimizeToTray ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">Khởi động thu gọn dưới khay hệ thống</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Khi mở máy sẽ nằm sẵn ở khay hệ thống, không bật đè lên màn hình.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setStartMin" ${s.startMinimized ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:10px;border-top:1px solid var(--color-border);">
            <div>
              <div style="font-weight:600;">Tự động chiếu lên TV / Máy chiếu khi bấm Random</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Mở cửa sổ TV độc lập trên màn hình thứ 2, giữ nguyên cửa sổ điều khiển ở máy giáo viên.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setAutoProject" ${s.autoProject !== false ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label class="field-label" for="setProjectorMonitor">Màn hình xuất TV / Máy chiếu</label>
              <select id="setProjectorMonitor" class="select" style="min-height:36px;font-size:13px;">
                <option value="-1" ${curMon < 0 ? 'selected' : ''}>Tự động (Màn phụ / TV)</option>
                ${(monitors || [])
                  .map(
                    (m) =>
                      `<option value="${m.index}" ${curMon === m.index ? 'selected' : ''}>${esc(m.label)} (${m.width}×${m.height})</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div>
              <label class="field-label" for="setAutoHideTv">Tự tắt màn TV quay lại PowerPoint</label>
              <select id="setAutoHideTv" class="select" style="min-height:36px;font-size:13px;">
                <option value="0" ${curAutoHide === 0 ? 'selected' : ''}>Giữ màn TV (không tự tắt)</option>
                <option value="2" ${curAutoHide === 2 ? 'selected' : ''}>Sau 2 giây</option>
                <option value="3" ${curAutoHide === 3 ? 'selected' : ''}>Sau 3 giây (Khuyên dùng)</option>
                <option value="5" ${curAutoHide === 5 ? 'selected' : ''}>Sau 5 giây</option>
                <option value="8" ${curAutoHide === 8 ? 'selected' : ''}>Sau 8 giây</option>
              </select>
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
              <label class="field-label" for="setTvScale" style="margin:0;">Cỡ chữ hiển thị trên màn hình TV lớp học</label>
              <span class="tabular-nums" id="setTvScaleVal" style="font-size:13px;font-weight:700;color:var(--color-accent);">${curTvScale}%</span>
            </div>
            <input type="range" id="setTvScale" min="80" max="140" step="10" value="${curTvScale}" style="width:100%;" />
          </div>

          <div style="padding:10px 12px;border-radius:10px;background:var(--color-surface-subtle);border:1px solid var(--color-border);font-size:12px;color:var(--color-fg-secondary);line-height:1.55;">
            <strong style="color:var(--color-primary);">5 Phím tắt PowerPoint toàn cục:</strong><br/>
            • <strong>Ctrl+Alt+R</strong>: Gọi ngay &nbsp;|&nbsp; <strong>Ctrl+Alt+T</strong>: Bật/Tắt TV &nbsp;|&nbsp; <strong>Ctrl+Alt+B</strong>: Che đen TV<br/>
            • <strong>Ctrl+Alt+X</strong>: Ẩn bảng kết quả TV &nbsp;|&nbsp; <strong>Ctrl+Alt+H</strong>: Hiện bảng điều khiển GV
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:10px;border-top:1px solid var(--color-border);">
            <div>
              <div style="font-weight:600;">Lối tắt Desktop & Thanh Taskbar</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Tạo biểu tượng ngoài màn hình chính & ghim vào thanh công cụ Windows.</div>
            </div>
            <button class="btn btn-primary btn-sm" id="setCreateShortcuts" type="button">
              ${svg('pin', 14)} Tạo Shortcut & Ghim
            </button>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:10px;border-top:1px solid var(--color-border);">
            <div>
              <div style="font-weight:600;">Chế độ trình chiếu toàn màn hình</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Phím tắt nhanh: F11</div>
            </div>
            <button class="btn btn-secondary btn-sm" id="setFullscreenBtn" type="button">
              ${svg(st.isPresentation ? 'minimize' : 'maximize', 15)} ${st.isPresentation ? 'Thoát chiếu' : 'Toàn màn hình'}
            </button>
          </div>
        </section>

        <!-- Card 2: Audio, Effects & Defaults -->
        <section class="card" style="display:flex;flex-direction:column;gap:16px;">
          <h2 style="font-size:17px;">Âm thanh, Hiệu ứng & Mặc định</h2>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">Âm thanh trò chơi</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Hiệu ứng âm thanh vui nhộn hoạt động 100% offline.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setSound" ${s.soundEnabled ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;margin-bottom:5px;">
              <label class="field-label" for="setVolume" style="margin:0;">Âm lượng</label>
              <span class="tabular-nums" id="setVolVal" style="font-size:13px;font-weight:600;">${Math.round(s.volume * 100)}%</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <input type="range" id="setVolume" min="0" max="100" value="${Math.round(s.volume * 100)}" style="flex:1;" />
              <button class="btn btn-secondary btn-sm" id="btnTestSound" type="button">${svg('volume', 15)} Thử</button>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">Hiệu ứng chuyển động</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Tắt nếu muốn công bố kết quả nhanh tức thì.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="setEffects" ${s.effectsEnabled ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;margin-bottom:5px;">
              <label class="field-label" for="setDuration" style="margin:0;">Thời gian diễn trò chơi</label>
              <span class="tabular-nums" id="setDurVal" style="font-size:13px;font-weight:600;">${Number(s.animationDuration).toFixed(1)} giây</span>
            </div>
            <input type="range" id="setDuration" min="1.5" max="8" step="0.5" value="${s.animationDuration}" style="width:100%;" />
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label class="field-label" for="setDefaultGame">Trò chơi mặc định</label>
              <select id="setDefaultGame" class="select">
                ${st.games
                  .map((g) => `<option value="${esc(g.id)}" ${g.id === s.defaultGame ? 'selected' : ''}>${esc(g.shortName)}</option>`)
                  .join('')}
              </select>
            </div>
            <div>
              <label class="field-label" for="setDefaultMode">Chế độ mặc định</label>
              <select id="setDefaultMode" class="select">
                <option value="no_repeat" ${s.defaultMode === 'no_repeat' ? 'selected' : ''}>Không trùng</option>
                <option value="allow_repeat" ${s.defaultMode === 'allow_repeat' ? 'selected' : ''}>Cho phép trùng</option>
              </select>
            </div>
          </div>
        </section>

        <!-- Card 3: Auto-Update & Safe Data Backup -->
        <section class="card" style="display:flex;flex-direction:column;gap:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <h2 style="font-size:17px;">Cập nhật & Bảo vệ dữ liệu</h2>
            <span class="badge badge-blue tabular-nums">Phiên bản v${esc(curVer)}</span>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btnCheckUpdateNow" type="button">${svg('refresh', 14)} Kiểm tra cập nhật</button>
            <button class="btn btn-secondary btn-sm" id="btnPreviewUpdateBanner" type="button">${svg('sparkles', 14)} Xem thử thông báo update</button>
          </div>

          <div>
            <label class="field-label" for="setUpdateUrl">Nguồn kiểm tra cập nhật (JSON / GitHub Release API)</label>
            <input type="text" id="setUpdateUrl" class="input" style="font-size:12.5px;" value="${esc(s.updateManifestUrl || '')}" placeholder="https://.../version.json" />
          </div>

          <div style="padding-top:12px;border-top:1px solid var(--color-border);display:flex;flex-direction:column;gap:10px;">
            <div style="font-weight:600;font-size:14px;">Sao lưu & Khôi phục toàn bộ dữ liệu</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-mint btn-sm" id="btnBackupJson" type="button">${svg('download', 14)} Sao lưu ra tệp</button>
              <button class="btn btn-secondary btn-sm" id="btnRestoreJson" type="button">${svg('upload', 14)} Khôi phục từ tệp</button>
              <button class="btn btn-danger btn-sm" id="setResetAllSessions" type="button">${svg('refresh', 14)} Đặt lại phiên gọi</button>
            </div>
            <div style="font-size:12px;color:var(--color-fg-muted);line-height:1.45;">
              Tự động ghi an toàn + sao lưu dự phòng mỗi ngày tại:<br/>
              <code style="font-family:var(--font-mono);font-size:11.5px;word-break:break-all;">${esc(dataInfo.filePath || '')}</code>
            </div>
          </div>
        </section>
      </div>
    `;

    const persist = async () => {
      const updated = {
        soundEnabled: container.querySelector('#setSound').checked,
        effectsEnabled: container.querySelector('#setEffects').checked,
        volume: Number(container.querySelector('#setVolume').value) / 100,
        animationDuration: Number(container.querySelector('#setDuration').value),
        defaultGame: container.querySelector('#setDefaultGame').value,
        defaultMode: container.querySelector('#setDefaultMode').value,
        launchAtStartup: container.querySelector('#setStartup').checked,
        minimizeToTray: container.querySelector('#setTray').checked,
        startMinimized: container.querySelector('#setStartMin').checked,
        autoProject: container.querySelector('#setAutoProject').checked,
        projectorMonitor: Number(container.querySelector('#setProjectorMonitor').value),
        autoHideTvSec: Number(container.querySelector('#setAutoHideTv').value) || 0,
        tvScale: Number(container.querySelector('#setTvScale').value) || 100,
        firstRunCompleted: true,
        skippedVersion: st.settings.skippedVersion || '',
        updateManifestUrl: container.querySelector('#setUpdateUrl').value.trim(),
        quizQuestions: st.settings.quizQuestions || [],
      };
      try {
        st.settings = await window.API.saveSettings(updated);
        window.SoundFX.configure(st.settings);
        toast('Đã lưu cài đặt hệ thống.', 'success');
      } catch (err) {
        toast('Lỗi lưu cài đặt: ' + err, 'error');
      }
    };

    [
      '#setSound',
      '#setEffects',
      '#setDefaultGame',
      '#setDefaultMode',
      '#setStartup',
      '#setTray',
      '#setStartMin',
      '#setAutoProject',
      '#setProjectorMonitor',
      '#setAutoHideTv',
      '#setUpdateUrl',
    ].forEach((sel) => {
      container.querySelector(sel).addEventListener('change', persist);
    });

    const tvScaleRange = container.querySelector('#setTvScale');
    tvScaleRange.addEventListener('input', () => {
      container.querySelector('#setTvScaleVal').textContent = tvScaleRange.value + '%';
    });
    tvScaleRange.addEventListener('change', persist);

    const volRange = container.querySelector('#setVolume');
    volRange.addEventListener('input', () => {
      container.querySelector('#setVolVal').textContent = volRange.value + '%';
    });
    volRange.addEventListener('change', persist);

    const durRange = container.querySelector('#setDuration');
    durRange.addEventListener('input', () => {
      container.querySelector('#setDurVal').textContent = Number(durRange.value).toFixed(1) + ' giây';
    });
    durRange.addEventListener('change', persist);

    container.querySelector('#btnTestSound').addEventListener('click', () => {
      window.SoundFX.configure({
        soundEnabled: true,
        volume: Number(volRange.value) / 100,
      });
      window.SoundFX.fanfare();
    });

    container.querySelector('#setFullscreenBtn').addEventListener('click', () => {
      window.App.togglePresentation();
    });

    container.querySelector('#setCreateShortcuts').addEventListener('click', async () => {
      try {
        const lnk = await window.API.createDesktopAndTaskbarShortcuts();
        toast('Đã tạo biểu tượng ngoài Desktop & Start Menu (và gửi lệnh ghim Taskbar)! ' + (lnk || ''), 'success');
      } catch (err) {
        toast('Không thể tạo lối tắt: ' + err, 'error');
      }
    });

    container.querySelector('#setHideToTray').addEventListener('click', () => {
      window.API.hideToTray();
    });

    container.querySelector('#setQuitApp').addEventListener('click', () => {
      openModal({
        title: 'Thoát hoàn toàn ứng dụng',
        bodyHTML: '<p>Dữ liệu lớp học và lịch sử đã được lưu an toàn. Bạn có muốn đóng hẳn ứng dụng (kể cả biểu tượng dưới khay hệ thống) không?</p>',
        footerHTML: `
          <button class="btn btn-secondary" data-close-modal type="button">Hủy</button>
          <button class="btn btn-danger" id="confirmRealQuit" type="button">Thoát hoàn toàn</button>
        `,
        onMount: (root) => {
          root.querySelector('#confirmRealQuit').addEventListener('click', () => {
            window.API.quitApp();
          });
        },
      });
    });

    container.querySelector('#btnCheckUpdateNow').addEventListener('click', () => {
      window.App.checkUpdate(true);
    });

    container.querySelector('#btnPreviewUpdateBanner').addEventListener('click', () => {
      window.App.showUpdateBanner({
        currentVersion: curVer,
        latestVersion: '1.6.0',
        hasUpdate: true,
        releaseNotes: 'Tối ưu hiệu năng trình chiếu TV Studio và bổ sung tính năng mới cho lớp học.',
        downloadUrl: '',
        isDemo: true,
      });
      toast('Đã hiển thị thanh thông báo cập nhật mẫu ở phía trên màn hình.', 'info');
    });

    container.querySelector('#btnBackupJson').addEventListener('click', async () => {
      try {
        const dest = await window.API.exportFullBackup();
        if (dest) toast('Đã sao lưu toàn bộ dữ liệu tại: ' + dest, 'success');
      } catch (err) {
        toast('Lỗi sao lưu: ' + err, 'error');
      }
    });

    container.querySelector('#btnRestoreJson').addEventListener('click', async () => {
      try {
        const ok = await window.API.importFullBackup();
        if (ok) {
          await window.App.reloadData();
          toast('Đã khôi phục dữ liệu thành công!', 'success');
          renderSettings(container);
        }
      } catch (err) {
        toast('Không thể khôi phục: ' + err, 'error');
      }
    });

    container.querySelector('#setResetAllSessions').addEventListener('click', async () => {
      await window.API.resetAllSessions();
      toast('Đã đặt lại tất cả các phiên gọi.', 'success');
    });
  }

  // ==================== 7. FIRST-RUN SETUP WIZARD ====================
  function openFirstRunWizard() {
    const s = window.AppState.settings;
    openModal({
      title: 'Chào mừng đến với Gọi Học Sinh!',
      lockBackdrop: true,
      bodyHTML: `
        <p style="font-size:14.5px;color:var(--color-fg-secondary);">
          Thiết lập nhanh ứng dụng trước khi bắt đầu tiết học (bạn luôn có thể thay đổi lại trong mục <strong>Cài đặt</strong>):
        </p>

        <div style="display:flex;flex-direction:column;gap:14px;padding:14px 16px;border-radius:14px;background:var(--color-surface-subtle);border:1px solid var(--color-border);">
          <label style="display:flex;align-items:flex-start;gap:12px;cursor:pointer;">
            <input type="checkbox" id="wizStartup" checked style="margin-top:4px;width:17px;height:17px;" />
            <div>
              <div style="font-weight:700;">Khởi động cùng Windows (Win 10 & Win 11)</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Mở máy tính là ứng dụng tự chạy ngầm sẵn sàng phục vụ tiết dạy.</div>
            </div>
          </label>

          <label style="display:flex;align-items:flex-start;gap:12px;cursor:pointer;">
            <input type="checkbox" id="wizTray" checked style="margin-top:4px;width:17px;height:17px;" />
            <div>
              <div style="font-weight:700;">Thu nhỏ xuống khay hệ thống (System Tray)</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Xuất hiện ở góc phải thanh Taskbar — nhấp chuột là mở ngay lập tức, chuột phải để Thoát.</div>
            </div>
          </label>

          <label style="display:flex;align-items:flex-start;gap:12px;cursor:pointer;">
            <input type="checkbox" id="wizSound" ${s.soundEnabled ? 'checked' : ''} style="margin-top:4px;width:17px;height:17px;" />
            <div>
              <div style="font-weight:700;">Bật âm thanh trò chơi vui nhộn</div>
              <div style="font-size:13px;color:var(--color-fg-muted);">Tạo không khí hào hứng khi quay số, đua vịt, UFO bắt học sinh.</div>
            </div>
          </label>
        </div>
      `,
      footerHTML: `
        <button class="btn btn-secondary" id="wizFinishAndImport" type="button">${svg('upload', 15)} Hoàn tất & Nhập Excel</button>
        <button class="btn btn-mint" id="wizFinishBtn" type="button">${svg('check', 16)} Hoàn tất thiết lập</button>
      `,
      onMount: (root) => {
        const finish = async (goImport) => {
          const startup = root.querySelector('#wizStartup').checked;
          const tray = root.querySelector('#wizTray').checked;
          const sound = root.querySelector('#wizSound').checked;
          try {
            const updated = await window.API.completeFirstRunSetup(startup, tray, sound);
            window.AppState.settings = updated;
            window.SoundFX.configure(updated);
            closeModal();
            toast('Thiết lập hoàn tất! Chúc thầy cô có tiết học thật vui.', 'success');
            if (goImport) {
              window.App.navigate('classes');
              setTimeout(() => startExcelImportFlow(), 120);
            }
          } catch (err) {
            toast('Lỗi lưu thiết lập: ' + err, 'error');
            closeModal();
          }
        };
        root.querySelector('#wizFinishBtn').addEventListener('click', () => finish(false));
        root.querySelector('#wizFinishAndImport').addEventListener('click', () => finish(true));
      },
    });
  }

  return {
    renderOverview,
    renderPicker,
    renderClasses,
    renderHistory,
    renderSettings,
    openFirstRunWizard,
  };
})();
