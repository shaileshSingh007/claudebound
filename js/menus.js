export class MenuController {
  constructor(callbacks) {
    this.callbacks = callbacks || {};
    this.returnModal = 'main';

    this.mainMenu = document.getElementById('main-menu');
    this.pauseMenu = document.getElementById('pause-menu');
    this.settingsModal = document.getElementById('settings-modal');
    this.controlsModal = document.getElementById('controls-modal');
    this.creditsModal = document.getElementById('credits-modal');
    this.victoryOverlay = document.getElementById('victory-overlay');

    this.btnPlay = document.getElementById('btn-play');
    this.btnContinue = document.getElementById('btn-continue');
    this.btnRestartMain = document.getElementById('btn-restart-main');

    this._bindButtons();
    this._bindSettingsInputs();
  }

  _bindButtons() {
    const click = (id, fn) => {
      document.getElementById(id)?.addEventListener('click', () => {
        this.callbacks.onUiClick?.();
        fn();
      });
    };

    click('btn-play', () => this.callbacks.onPlay?.());
    click('btn-continue', () => this.callbacks.onContinue?.());
    click('btn-restart-main', () => this.callbacks.onNewClimb?.());
    click('btn-settings-main', () => this.openSettings('main'));
    click('btn-controls-main', () => this.openModal(this.controlsModal, 'main'));
    click('btn-credits-main', () => this.openModal(this.creditsModal, 'main'));

    click('btn-resume', () => this.callbacks.onResume?.());
    click('btn-respawn-cp', () => this.callbacks.onRespawnCheckpoint?.());
    click('btn-restart-pause', () => this.callbacks.onNewClimb?.());
    click('btn-settings-pause', () => this.openSettings('pause'));
    click('btn-main-menu-pause', () => this.callbacks.onReturnMainMenu?.());

    click('btn-settings-close', () => this._closeSubModal());
    click('btn-controls-close', () => this._closeSubModal());
    click('btn-credits-close', () => this._closeSubModal());

    click('btn-victory-continue', () => this.callbacks.onExploreSummit?.());
    click('btn-victory-restart', () => this.callbacks.onNewClimb?.());
    click('btn-victory-menu', () => this.callbacks.onReturnMainMenu?.());
  }

  _bindSettingsInputs() {
    const bindRange = (inputId, labelId, fmt, key) => {
      const el = document.getElementById(inputId);
      const lbl = document.getElementById(labelId);
      if (!el) return;
      el.addEventListener('input', () => {
        const val = parseFloat(el.value);
        if (lbl) lbl.textContent = fmt(val);
        this.callbacks.onSettingChange?.(key, val);
      });
    };

    bindRange('opt-cam-sens', 'val-cam-sens', (v) => v.toFixed(1), 'cameraSensitivity');
    bindRange('opt-move-sens', 'val-move-sens', (v) => v.toFixed(1), 'moveSensitivity');
    bindRange('opt-sfx-vol', 'val-sfx-vol', (v) => `${Math.round(v * 100)}%`, 'sfxVolume');
    bindRange('opt-music-vol', 'val-music-vol', (v) => `${Math.round(v * 100)}%`, 'musicVolume');

    const qualEl = document.getElementById('opt-quality');
    qualEl?.addEventListener('change', () => {
      this.callbacks.onSettingChange?.('quality', qualEl.value);
    });
  }

  applySettingsUI(settings) {
    const setVal = (id, lblId, val, fmt) => {
      const el = document.getElementById(id);
      const lbl = document.getElementById(lblId);
      if (el) el.value = String(val);
      if (lbl && fmt) lbl.textContent = fmt(val);
    };
    setVal('opt-cam-sens', 'val-cam-sens', settings.cameraSensitivity, (v) => v.toFixed(1));
    setVal('opt-move-sens', 'val-move-sens', settings.moveSensitivity, (v) => v.toFixed(1));
    setVal('opt-sfx-vol', 'val-sfx-vol', settings.sfxVolume, (v) => `${Math.round(v * 100)}%`);
    setVal('opt-music-vol', 'val-music-vol', settings.musicVolume, (v) => `${Math.round(v * 100)}%`);
    const qualEl = document.getElementById('opt-quality');
    if (qualEl) qualEl.value = settings.quality;
  }

  hideAll() {
    [
      this.mainMenu,
      this.pauseMenu,
      this.settingsModal,
      this.controlsModal,
      this.creditsModal,
      this.victoryOverlay
    ].forEach((el) => el?.classList.add('hidden'));
  }

  showMainMenu(progression, hasContinue) {
    this.hideAll();
    const bestH = document.getElementById('menu-best-height');
    const bestT = document.getElementById('menu-best-time');
    if (bestH) bestH.textContent = `${progression.personalBest.toFixed(1)} m`;
    if (bestT) bestT.textContent = progression.formatTime(progression.bestTimeSec);

    if (hasContinue) {
      this.btnPlay?.classList.add('hidden');
      this.btnContinue?.classList.remove('hidden');
      this.btnRestartMain?.classList.remove('hidden');
    } else {
      this.btnPlay?.classList.remove('hidden');
      this.btnContinue?.classList.add('hidden');
      this.btnRestartMain?.classList.add('hidden');
    }
    this.mainMenu?.classList.remove('hidden');
  }

  showPauseMenu(progression) {
    this.hideAll();
    const hEl = document.getElementById('pause-height');
    const zEl = document.getElementById('pause-zone');
    if (hEl) hEl.textContent = `${progression.currentHeight.toFixed(1)} m`;
    if (zEl) zEl.textContent = progression.currentZone.name;
    this.pauseMenu?.classList.remove('hidden');
  }

  openSettings(from) {
    this.openModal(this.settingsModal, from);
  }

  openModal(modalEl, from) {
    this.returnModal = from;
    this.hideAll();
    modalEl?.classList.remove('hidden');
  }

  _closeSubModal() {
    this.hideAll();
    if (this.returnModal === 'pause') {
      this.pauseMenu?.classList.remove('hidden');
    } else {
      this.mainMenu?.classList.remove('hidden');
    }
  }

  showVictory(progression) {
    this.hideAll();
    const vh = document.getElementById('vic-height');
    const vt = document.getElementById('vic-time');
    const vb = document.getElementById('vic-best');
    if (vh) vh.textContent = `${progression.currentHeight.toFixed(1)} m`;
    if (vt) vt.textContent = progression.formatTime(progression.elapsedRunSec);
    if (vb) vb.textContent = `${progression.personalBest.toFixed(1)} m`;
    this.victoryOverlay?.classList.remove('hidden');
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.MenuController = MenuController;
