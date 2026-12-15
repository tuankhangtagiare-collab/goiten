// Main Application Bootstrapper, Auto-Update Banner & Navigation Controller
window.App = (function () {
  let triggerCurrentPick = null;
  let republishScene = null;

  async function reloadData() {
    if (window.API.getBootstrap) {
      const boot = await window.API.getBootstrap();
      window.AppState.appVersion = boot.appVersion || '1.4.0';
      window.AppState.classes = boot.classes || [];
      window.AppState.games = boot.games || [];
      window.AppState.history = boot.recentHistory || [];
      window.AppState.historyCount = typeof boot.historyCount === 'number' ? boot.historyCount : window.AppState.history.length;
      window.AppState.settings = boot.settings || window.AppState.settings;
    } else {
      const [classes, games, history, settings] = await Promise.all([
        window.API.listClasses(),
        window.API.listGames(),
        window.API.listHistory(''),
        window.API.getSettings(),
      ]);
      window.AppState.classes = classes || [];
      window.AppState.games = games || [];
      window.AppState.history = history || [];
      window.AppState.historyCount = window.AppState.history.length;
      window.AppState.settings = settings || window.AppState.settings;
    }
    if (window.API.isProjectorActive) {
      window.AppState.projectorOn = await window.API.isProjectorActive().catch(() => false);
      if (window.API.isProjectorBlackout) {
        window.AppState.projectorBlackout = await window.API.isProjectorBlackout().catch(() => false);
      }
    }
    const verEl = document.getElementById('sidebarVersion');
    if (verEl) verEl.textContent = 'v' + window.AppState.appVersion;
    window.SoundFX.configure(window.AppState.settings);
  }

  function showUpdateBanner(info) {
    const banner = document.getElementById('updateBanner');
    if (!banner || !info || !info.hasUpdate) return;
    window.AppState.updateInfo = info;

    const { esc, toast, openModal, closeModal } = window.UI;
    banner.innerHTML = `
      <div class="update-banner-text">
        <span class="update-banner-badge">Bản mới v${esc(info.latestVersion)}</span>
        <span>Đã có phiên bản mới! Vui lòng cập nhật để sử dụng tính năng và tối ưu mới nhất.</span>
      </div>
      <div class="update-banner-actions">
        <button class="btn-update-now" id="btnBannerUpdateNow" type="button">Cập nhật ngay</button>
        <button class="btn-update-skip" id="btnBannerSkip" type="button">Bỏ qua</button>
      </div>
    `;
    banner.classList.remove('hidden');

    banner.querySelector('#btnBannerSkip').addEventListener('click', async () => {
      banner.classList.add('hidden');
      if (!info.isDemo) {
        try {
          await window.API.skipUpdateVersion(info.latestVersion);
          window.AppState.settings.skippedVersion = info.latestVersion;
        } catch (_) {}
      }
      toast('Đã bỏ qua thông báo phiên bản v' + info.latestVersion + '.', 'info');
    });

    banner.querySelector('#btnBannerUpdateNow').addEventListener('click', async () => {
      if (info.isDemo || !info.downloadUrl) {
        openModal({
          title: `Cập nhật phiên bản v${info.latestVersion}`,
          bodyHTML: `
            <p><strong>Ghi chú phiên bản mới:</strong></p>
            <p style="font-size:14px;color:var(--color-fg-secondary);white-space:pre-line;">${esc(info.releaseNotes || 'Cải thiện hiệu năng và giao diện.')}</p>
            ${
              info.isDemo
                ? '<p style="font-size:13px;color:var(--color-mint);font-weight:600;">(Đây là bản xem thử giao diện thông báo cập nhật. Khi bạn đăng file version.json thật lên GitHub/Server, nút này sẽ tự động tải và chạy bộ cài đặt mới!)</p>'
                : '<p style="font-size:13px;color:var(--color-fg-muted);">Chưa có đường dẫn tệp cài đặt trực tiếp trong cấu hình cập nhật.</p>'
            }
          `,
          footerHTML: `<button class="btn btn-primary" data-close-modal type="button">Đã hiểu</button>`,
        });
        return;
      }

      openModal({
        title: `Đang cập nhật lên v${info.latestVersion}...`,
        lockBackdrop: true,
        bodyHTML: `
          <p style="font-size:14px;color:var(--color-fg-secondary);">Đang tải bộ cài đặt mới, dữ liệu lớp học của bạn được giữ nguyên 100%...</p>
          <div style="width:100%;height:12px;border-radius:999px;background:var(--color-surface-subtle);overflow:hidden;border:1px solid var(--color-border);">
            <div id="updProgFill" style="width:8%;height:100%;background:var(--color-mint);transition:width 150ms ease;"></div>
          </div>
          <div id="updProgLabel" class="tabular-nums" style="font-size:13px;font-weight:700;text-align:right;color:var(--color-primary);">Đang kết nối...</div>
        `,
      });

      try {
        await window.API.applyUpdate(info.downloadUrl);
        closeModal();
        banner.classList.add('hidden');
        toast('Đã mở bộ cập nhật phiên bản mới!', 'success');
      } catch (err) {
        closeModal();
        toast('Không thể cập nhật tự động: ' + err, 'error');
      }
    });
  }

  async function checkUpdate(manual = false) {
    try {
      const info = await window.API.checkForUpdate(manual);
      if (info && info.hasUpdate) {
        showUpdateBanner(info);
        if (manual) {
          window.UI.toast(`Phát hiện phiên bản mới v${info.latestVersion}!`, 'success');
        }
      } else if (manual) {
        window.UI.toast(`Bạn đang sử dụng phiên bản mới nhất (v${window.AppState.appVersion}).`, 'success');
      }
    } catch (err) {
      if (manual) {
        window.UI.toast(String(err && err.message ? err.message : err), 'warning');
      }
    }
  }

  function updateSidebarActive(view) {
    document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-view') === view);
    });
  }

  async function renderCurrentView() {
    window.GameEngine.destroy();
    window.App.triggerCurrentPick = null;
    window.App.republishScene = null;
    const container = document.getElementById('mainContent');
    const view = window.AppState.view;
    updateSidebarActive(view);

    switch (view) {
      case 'overview':
        window.Views.renderOverview(container);
        break;
      case 'pick-name':
        await window.Views.renderPicker(container, 'name');
        break;
      case 'pick-number':
        await window.Views.renderPicker(container, 'number');
        break;
      case 'classes':
        window.Views.renderClasses(container);
        break;
      case 'history':
        await window.Views.renderHistory(container);
        break;
      case 'settings':
        await window.Views.renderSettings(container);
        break;
      default:
        window.Views.renderOverview(container);
    }
  }

  function renderIfPicker() {
    const v = window.AppState.view;
    if ((v === 'pick-name' || v === 'pick-number') && !window.AppState.isPicking) {
      renderCurrentView();
    }
  }

  function navigate(view) {
    if (window.AppState.isPicking) return;
    window.AppState.view = view;
    renderCurrentView();
  }

  async function togglePresentation() {
    try {
      const fs = await window.API.toggleFullscreen();
      window.AppState.isPresentation = Boolean(fs);
    } catch (_) {
      window.AppState.isPresentation = !window.AppState.isPresentation;
    }
    const shell = document.getElementById('app');
    shell.classList.toggle('is-presentation', window.AppState.isPresentation);
    renderCurrentView();
  }

  function bindGlobalEvents() {
    document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(btn.getAttribute('data-view'));
      });
    });

    const fsBtn = document.getElementById('btnToggleFullscreen');
    if (fsBtn) {
      fsBtn.addEventListener('click', togglePresentation);
    }

    // Listen to Wails runtime events (tray menu update check, download progress & global PowerPoint hotkeys)
    if (window.runtime && typeof window.runtime.EventsOn === 'function') {
      window.runtime.EventsOn('app:trigger-update-check', () => {
        checkUpdate(true);
      });
      window.runtime.EventsOn('update:progress', (pct) => {
        const fill = document.getElementById('updProgFill');
        const lbl = document.getElementById('updProgLabel');
        if (fill) fill.style.width = Math.max(5, Math.min(100, Number(pct) || 0)) + '%';
        if (lbl) lbl.textContent = `Đã tải ${pct}%`;
      });
      window.runtime.EventsOn('projector:closed', () => {
        window.AppState.projectorOn = false;
        window.AppState.projectorBlackout = false;
        renderIfPicker();
      });
      window.runtime.EventsOn('projector:blackout', (b) => {
        window.AppState.projectorBlackout = Boolean(b);
        renderIfPicker();
      });
      window.runtime.EventsOn('app:hotkey-hide', () => {
        const ov = document.getElementById('winnerOverlay');
        if (ov) ov.classList.add('hidden');
      });
      window.runtime.EventsOn('app:hotkey-projector', () => {
        if (window.Projector) window.Projector.toggle();
      });
      window.runtime.EventsOn('app:hotkey-pick', async () => {
        if (window.AppState.isPicking) return;
        const v = window.AppState.view;
        if (v !== 'pick-name' && v !== 'pick-number') {
          window.AppState.view = window.AppState.classes.length > 0 ? 'pick-name' : 'pick-number';
          await renderCurrentView();
        }
        if (typeof window.App.triggerCurrentPick === 'function') {
          window.App.triggerCurrentPick();
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'F11') {
        e.preventDefault();
        togglePresentation();
        return;
      }

      if (e.key === 'Escape') {
        const modal = document.getElementById('modalRoot');
        if (modal && !modal.classList.contains('hidden')) {
          window.UI.closeModal();
          return;
        }
        if (window.AppState.isPresentation) {
          togglePresentation();
          return;
        }
      }

      if (e.code === 'Space' && !isInput) {
        const modal = document.getElementById('modalRoot');
        const modalOpen = modal && !modal.classList.contains('hidden');
        if (!modalOpen && typeof window.App.triggerCurrentPick === 'function') {
          e.preventDefault();
          window.App.triggerCurrentPick();
        }
      }
    });
  }

  async function init() {
    // Dedicated TV / Projector display process mode (--projector=<port>)
    if (window.go && window.go.main && window.go.main.ProjectorApp) {
      window.Projector.start();
      return;
    }

    window.Icons.hydrate(document);
    bindGlobalEvents();
    try {
      await reloadData();
      window.AppState.selectedGameId = window.AppState.settings.defaultGame || 'ufo';
      window.AppState.mode = window.AppState.settings.defaultMode || 'no_repeat';
      if (window.AppState.classes.length > 0) {
        window.AppState.selectedClassId = window.AppState.classes[0].id;
        window.AppState.manageClassId = window.AppState.classes[0].id;
        // Boot straight into 'pick-name' when teacher already has classes saved — zero extra clicks!
        window.AppState.view = 'pick-name';
      }
      await renderCurrentView();

      // Show first-run setup wizard on very first launch
      if (!window.AppState.settings.firstRunCompleted) {
        window.Views.openFirstRunWizard();
      }

      // Non-blocking background update check 1.8s after startup (zero startup lag!)
      setTimeout(() => {
        checkUpdate(false);
      }, 1800);
    } catch (err) {
      window.UI.toast('Lỗi khởi động ứng dụng: ' + err, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    reloadData,
    navigate,
    renderCurrentView,
    renderIfPicker,
    togglePresentation,
    triggerCurrentPick,
    republishScene,
    checkUpdate,
    showUpdateBanner,
  };
})();
