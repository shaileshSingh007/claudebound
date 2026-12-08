/**
 * Landscape-Only Orientation Manager.
 * Requests landscape orientation lock via Screen Orientation API where supported,
 * and strictly blocks portrait play on mobile/touch or narrow portrait viewports
 * with a clear rotate-device overlay (no CSS page rotation).
 */
export class OrientationManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.overlay = document.getElementById('rotate-overlay');
    this.isPortraitBlocked = false;
    this.gameplayActive = false;

    this._onResize = () => {
      this._update();
    };

    this._onFullscreenChange = () => {
      if (document.fullscreenElement) {
        this.requestLandscapeLock();
      }
      this._update();
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', this._onResize);
    }
    if (screen.orientation && typeof screen.orientation.addEventListener === 'function') {
      screen.orientation.addEventListener('change', this._onResize);
    }
    document.addEventListener('fullscreenchange', this._onFullscreenChange);
    this._update();
  }

  async requestLandscapeLock() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {
      // Many mobile browsers/iOS restrict orientation.lock without fullscreen; overlay handles fallback
    }
  }

  setGameplayActive(active) {
    this.gameplayActive = Boolean(active);
    this._update();
  }

  isTouchDevice() {
    return (
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  }

  isPortraitViewport() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (h <= w) return false;
    // Block portrait on any touch device or any narrow portrait viewport
    return this.isTouchDevice() || w < 900;
  }

  _update() {
    if (!this.overlay) return;
    const shouldShow = this.isPortraitViewport();

    const prevBlocked = this.isPortraitBlocked;
    this.isPortraitBlocked = shouldShow;
    this.overlay.classList.toggle('hidden', !shouldShow);

    if (shouldShow && !prevBlocked) {
      this.callbacks.onPortraitPause?.();
    } else if (!shouldShow && prevBlocked) {
      this.callbacks.onLandscapeResume?.();
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.OrientationManager = OrientationManager;
