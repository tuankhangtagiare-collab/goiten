// Central frontend state, toast notifications, and accessible modal manager
window.AppState = {
  appVersion: '1.5.0',
  view: 'overview',
  classes: [],
  games: [],
  history: [],
  historyCount: 0,
  settings: {
    soundEnabled: true,
    effectsEnabled: true,
    volume: 0.7,
    animationDuration: 4.5,
    defaultGame: 'ufo',
    defaultMode: 'no_repeat',
    minimizeToTray: true,
    launchAtStartup: false,
    startMinimized: true,
    firstRunCompleted: true,
    autoProject: true,
    autoHideTvSec: 0,
    projectorMonitor: -1,
    tvScale: 100,
    skippedVersion: '',
    updateManifestUrl: '',
  },
  updateInfo: null,
  selectedClassId: '',
  manageClassId: '',
  selectedGameId: 'ufo',
  mode: 'no_repeat',
  rangeMin: 1,
  rangeMax: 35,
  isPicking: false,
  isPresentation: false,
  isMiniMode: false,
  onProjector: false,
  projectorOn: false,
  projectorBlackout: false,
  noSecondMonitor: false,
  alwaysTop: false,
  timerSeconds: 0,
  timerRunning: false,
  lastPick: null,
  sessionStatus: null,
  historyFilterClassId: '',
  studentSearchQuery: '',
};

window.UI = (function () {
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type = 'info') {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast is-${type}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 180ms ease, transform 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3200);
  }

  function openModal({ title, bodyHTML, footerHTML, wide = false, lockBackdrop = false, onMount }) {
    const root = document.getElementById('modalRoot');
    if (!root) return;
    root.innerHTML = `
      <div class="modal-card ${wide ? 'modal-wide' : ''}">
        <div class="modal-header">
          <h3>${esc(title)}</h3>
          ${
            lockBackdrop
              ? ''
              : `<button class="btn btn-ghost btn-icon" type="button" data-close-modal aria-label="Đóng">
                  ${window.Icons.svg('close', 18)}
                </button>`
          }
        </div>
        <div class="modal-body">${bodyHTML}</div>
        ${footerHTML ? `<div class="modal-footer">${footerHTML}</div>` : ''}
      </div>
    `;
    root.classList.remove('hidden');

    root.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });
    root.onclick = (e) => {
      if (!lockBackdrop && e.target === root) closeModal();
    };
    window.Icons.hydrate(root);
    if (typeof onMount === 'function') onMount(root);
  }

  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (!root) return;
    root.classList.add('hidden');
    root.innerHTML = '';
    root.onclick = null;
  }

  return { esc, toast, openModal, closeModal };
})();
