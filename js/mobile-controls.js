/**
 * Landscape-Oriented Mobile Control System.
 * - Left-side VirtualJoystick (fixed outer ring, movable inner thumb, dead-zone)
 * - Right-half full-area camera swipe (multi-touch safe, smooth horizontal/vertical look)
 * - Lower-right Jump button (hold for variable jump height)
 * - Sprint toggle button with active indicator
 * - Contextual Climb / Mantle button (only visible near a climbable ledge)
 * - Crouch toggle button
 * - Contextual Glide button (only visible when airborne)
 * - Camera Reset button
 */
export class MobileControls {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;

    this.layer = document.getElementById('mobile-controls-layer');
    this.cameraZone = document.getElementById('touch-camera-zone');
    this.joyZone = document.getElementById('joystick-zone');
    this.joyBase = document.getElementById('joystick-base');
    this.joyThumb = document.getElementById('joystick-thumb');

    this.btnJump = document.getElementById('btn-touch-jump');
    this.btnSprint = document.getElementById('btn-touch-sprint');
    this.btnCrouch = document.getElementById('btn-touch-crouch');
    this.btnClimb = document.getElementById('btn-touch-climb');
    this.btnGlide = document.getElementById('btn-touch-glide');
    this.btnCamReset = document.getElementById('btn-touch-cam-reset');

    this.gameplayActive = false;
    this.touchDetected = this._detectTouch();
    this._camPointerId = null;
    this._lastCamX = 0;
    this._lastCamY = 0;

    this.state = {
      moveX: 0,
      moveY: 0,
      jump: false,
      run: false,
      crouch: false,
      climb: false,
      glide: false
    };

    const { VirtualJoystick, OrientationManager } = window.Cloudbound;
    this.joystick = new VirtualJoystick(this.joyZone, this.joyBase, this.joyThumb, {
      deadZone: 0.14,
      sensitivity: 1.0
    });

    this.orientation = new OrientationManager({
      onPortraitPause: () => {
        this._resetInputs();
        this._syncVisibility();
        this.callbacks.onPortraitPause?.();
      },
      onLandscapeResume: () => {
        this._syncVisibility();
        this.callbacks.onLandscapeResume?.();
      }
    });

    this._bindCameraSwipe();
    this._bindActionButtons();

    // Auto-reveal touch controls if user touches screen on hybrid/tablet devices
    window.addEventListener('touchstart', () => {
      if (!this.touchDetected) {
        this.touchDetected = true;
        this._syncVisibility();
      }
    }, { passive: true, once: true });

    window.addEventListener('resize', () => this._syncVisibility());
    window.addEventListener('blur', () => this._resetInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._resetInputs();
    });
    this._syncVisibility();
  }

  _detectTouch() {
    return (
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  }

  setMoveSensitivity(val) {
    this.joystick?.setSensitivity(val);
  }

  requestLandscapeLock() {
    this.orientation?.requestLandscapeLock();
  }

  setGameplayActive(active) {
    this.gameplayActive = active;
    // Keep platform generic touch-gamepad disabled so our custom landscape controls own touch UI cleanly
    window.pillowfort?.gamepad?.setControls(null);

    if (!active) {
      this._resetInputs();
    }
    this.orientation?.setGameplayActive(active);
    this._syncVisibility();
  }

  _syncVisibility() {
    if (!this.layer) return;
    const blocked = Boolean(this.orientation?.isPortraitBlocked);
    const show = this.gameplayActive && this.touchDetected && !blocked;
    this.layer.classList.toggle('hidden', !show);
  }

  _resetInputs() {
    this.joystick?.reset();
    this._camPointerId = null;
    this.state.moveX = 0;
    this.state.moveY = 0;
    this.state.jump = false;
    this.state.run = false;
    this.state.crouch = false;
    this.state.climb = false;
    this.state.glide = false;
    this.btnJump?.classList.remove('pressed');
    this.btnSprint?.classList.remove('active');
    this.btnCrouch?.classList.remove('active');
    this.btnClimb?.classList.remove('pressed');
    this.btnGlide?.classList.remove('active');
  }

  _bindCameraSwipe() {
    if (!this.cameraZone) return;

    this.cameraZone.addEventListener('pointerdown', (e) => {
      if (this._camPointerId !== null) return;
      e.preventDefault();
      this._camPointerId = e.pointerId;
      this._lastCamX = e.clientX;
      this._lastCamY = e.clientY;
      try {
        this.cameraZone.setPointerCapture(e.pointerId);
      } catch (_) {}
    }, { passive: false });

    this.cameraZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._camPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this._lastCamX;
      const dy = e.clientY - this._lastCamY;
      this._lastCamX = e.clientX;
      this._lastCamY = e.clientY;
      this.callbacks.onLook?.(dx * 1.45, dy * 1.25);
    }, { passive: false });

    const endCam = (e) => {
      if (e.pointerId !== this._camPointerId) return;
      this._camPointerId = null;
    };
    this.cameraZone.addEventListener('pointerup', endCam, { passive: false });
    this.cameraZone.addEventListener('pointercancel', endCam, { passive: false });
  }

  _bindHoldButton(el, onDown, onUp) {
    if (!el) return;
    let pointerId = null;

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pointerId = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {}
      el.classList.add('pressed');
      onDown();
    }, { passive: false });

    const release = (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      el.classList.remove('pressed');
      onUp();
    };
    el.addEventListener('pointerup', release, { passive: false });
    el.addEventListener('pointercancel', release, { passive: false });
  }

  _bindActionButtons() {
    // Jump (hold for variable jump height)
    this._bindHoldButton(
      this.btnJump,
      () => {
        this.state.jump = true;
        this.state.crouch = false;
        this.btnCrouch?.classList.remove('active');
      },
      () => {
        this.state.jump = false;
      }
    );

    // Contextual Climb / Mantle
    this._bindHoldButton(
      this.btnClimb,
      () => {
        this.state.climb = true;
      },
      () => {
        this.state.climb = false;
      }
    );

    // Contextual Glide toggle (when airborne)
    this._bindHoldButton(
      this.btnGlide,
      () => {
        this.state.glide = true;
      },
      () => {
        this.state.glide = false;
      }
    );

    // Sprint toggle button
    this.btnSprint?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.state.run = !this.state.run;
      if (this.state.run) {
        this.state.crouch = false;
        this.btnCrouch?.classList.remove('active');
      }
      this.btnSprint.classList.toggle('active', this.state.run);
      this.btnSprint.classList.add('pressed');
    }, { passive: false });
    this.btnSprint?.addEventListener('pointerup', () => this.btnSprint.classList.remove('pressed'));
    this.btnSprint?.addEventListener('pointercancel', () => this.btnSprint.classList.remove('pressed'));

    // Crouch toggle button
    this.btnCrouch?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.state.crouch = !this.state.crouch;
      if (this.state.crouch) {
        this.state.run = false;
        this.btnSprint?.classList.remove('active');
      }
      this.btnCrouch.classList.toggle('active', this.state.crouch);
      this.btnCrouch.classList.add('pressed');
    }, { passive: false });
    this.btnCrouch?.addEventListener('pointerup', () => this.btnCrouch.classList.remove('pressed'));
    this.btnCrouch?.addEventListener('pointercancel', () => this.btnCrouch.classList.remove('pressed'));

    // Camera Reset button
    this.btnCamReset?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.btnCamReset.classList.add('pressed');
      this.callbacks.onCameraReset?.();
    }, { passive: false });
    this.btnCamReset?.addEventListener('pointerup', () => this.btnCamReset.classList.remove('pressed'));
    this.btnCamReset?.addEventListener('pointercancel', () => this.btnCamReset.classList.remove('pressed'));
  }

  /**
   * Updates contextual mobile buttons (Climb appears only near ledges; Glide appears when airborne).
   */
  updateUI(playerState) {
    if (!this.gameplayActive || !this.touchDetected) return;

    const showClimb = Boolean(playerState.canClimb && !playerState.isClimbing && !playerState.isMantling);
    if (this.btnClimb) {
      this.btnClimb.classList.toggle('hidden', !showClimb);
      if (showClimb) {
        const lbl = this.btnClimb.querySelector('.touch-btn-label');
        if (lbl) lbl.textContent = playerState.climbMode === 'climb' ? 'CLIMB' : 'MANTLE';
      }
    }

    if (this.btnGlide) {
      const showGlide = !playerState.grounded && !playerState.isClimbing && !playerState.isMantling && !showClimb;
      this.btnGlide.classList.toggle('hidden', !showGlide);
      this.btnGlide.classList.toggle('active', Boolean(playerState.isGliding));
      if (!showGlide) {
        this.state.glide = false;
      }
    }

    // Keep crouch button synced if jumping auto-cleared crouch
    if (!playerState.isCrouching && this.state.crouch && !playerState.grounded) {
      this.state.crouch = false;
      this.btnCrouch?.classList.remove('active');
    }
  }

  poll() {
    if (!this.gameplayActive || !this.touchDetected) {
      return null;
    }
    this.state.moveX = this.joystick.x;
    this.state.moveY = this.joystick.y;
    return this.state;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.MobileControls = MobileControls;
