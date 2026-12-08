export class DesktopControls {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks || {};

    this.keys = new Set();
    this.isDragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.enabled = false;
    this.crouchToggle = false;

    // Edge-triggered gamepad buttons
    this._gpPausePrev = false;
    this._gpCamResetPrev = false;
    this._gpRespawnPrev = false;

    this.input = {
      moveX: 0,
      moveY: 0,
      walk: false,
      run: false,
      jump: false,
      crouch: false,
      climb: false,
      glide: false
    };

    this._bindEvents();
  }

  _clearInputs() {
    this.keys.clear();
    this.isDragging = false;
    this.crouchToggle = false;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this._clearInputs();
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock();
        } catch (_) {}
      }
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        this.callbacks.onPauseToggle?.();
        return;
      }
      if (!this.enabled) return;

      if (e.code === 'KeyR' && !e.repeat) {
        this.callbacks.onCheckpointRespawn?.();
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        this.callbacks.onMuteToggle?.();
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat) {
        this.callbacks.onCameraReset?.();
        return;
      }
      if (e.code === 'KeyC' && !e.repeat) {
        this.crouchToggle = !this.crouchToggle;
      }

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this._clearInputs();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._clearInputs();
      }
    });

    // Mouse look: supports both click-drag and pointer lock
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.canvas) {
        this.callbacks.onLook?.(e.movementX, e.movementY);
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.callbacks.onLook?.(dx * 1.4, dy * 1.4);
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.callbacks.onZoom?.(e.deltaY);
    }, { passive: false });
  }

  /**
   * Polls desktop keyboard, hardware gamepad, and optional mobile touch input into one unified input object.
   */
  poll(mobileInput = null) {
    let mx = 0;
    let my = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my -= 1;

    // Normalize digital keyboard diagonals
    const keyLen = Math.hypot(mx, my);
    if (keyLen > 1) {
      mx /= keyLen;
      my /= keyLen;
    }

    let walk = this.keys.has('AltLeft') || this.keys.has('AltRight');
    let run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    let jump = this.keys.has('Space');
    let crouch = this.crouchToggle || this.keys.has('ControlLeft');
    let climb = this.keys.has('KeyE');
    let glide = this.keys.has('KeyE');

    // Hardware Gamepad support (standard mapping with radial deadzone)
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      let pad = null;
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) {
            pad = pads[i];
            break;
          }
        }
      }
      if (pad) {
        const pauseNow = Boolean(pad.buttons[9]?.pressed);
        if (pauseNow && !this._gpPausePrev) {
          this.callbacks.onPauseToggle?.();
        }
        this._gpPausePrev = pauseNow;

        if (this.enabled) {
          const deadzone = 0.16;
          const lx = pad.axes[0] || 0;
          const ly = pad.axes[1] || 0;
          const lMag = Math.hypot(lx, ly);
          if (lMag > deadzone) {
            const norm = Math.min(1, (lMag - deadzone) / (1 - deadzone));
            mx += (lx / lMag) * norm;
            my -= (ly / lMag) * norm;
          }

          const rx = pad.axes[2] || 0;
          const ry = pad.axes[3] || 0;
          const rMag = Math.hypot(rx, ry);
          if (rMag > deadzone) {
            const normR = Math.min(1, (rMag - deadzone) / (1 - deadzone));
            this.callbacks.onLook?.((rx / rMag) * normR * 14, (ry / rMag) * normR * 10);
          }

          if (pad.buttons[0]?.pressed) jump = true;
          if (pad.buttons[1]?.pressed) crouch = true;
          if (pad.buttons[2]?.pressed) {
            climb = true;
            glide = true;
          }
          if (pad.buttons[5]?.pressed || pad.buttons[7]?.pressed || pad.buttons[10]?.pressed) {
            run = true;
          }

          const camResetNow = Boolean(pad.buttons[3]?.pressed || pad.buttons[11]?.pressed);
          if (camResetNow && !this._gpCamResetPrev) {
            this.callbacks.onCameraReset?.();
          }
          this._gpCamResetPrev = camResetNow;

          const respawnNow = Boolean(pad.buttons[8]?.pressed);
          if (respawnNow && !this._gpRespawnPrev) {
            this.callbacks.onCheckpointRespawn?.();
          }
          this._gpRespawnPrev = respawnNow;
        }
      }
    }

    // Merge mobile landscape controls seamlessly into the exact same movement input
    if (mobileInput) {
      if (Math.abs(mobileInput.moveX) > 0.01 || Math.abs(mobileInput.moveY) > 0.01) {
        mx = mobileInput.moveX;
        my = mobileInput.moveY;
      }
      if (mobileInput.run) run = true;
      if (mobileInput.jump) jump = true;
      if (mobileInput.crouch) crouch = true;
      if (mobileInput.climb) climb = true;
      if (mobileInput.glide) glide = true;
    }

    // Jumping cancels desktop crouch toggle cleanly
    if (jump) {
      this.crouchToggle = false;
    }

    // Final vector clamp preserving analog circle
    const finalLen = Math.hypot(mx, my);
    if (finalLen > 1) {
      mx /= finalLen;
      my /= finalLen;
    }

    this.input.moveX = mx;
    this.input.moveY = my;
    this.input.walk = walk;
    this.input.run = run;
    this.input.jump = jump;
    this.input.crouch = crouch;
    this.input.climb = climb;
    this.input.glide = glide;

    return this.input;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.DesktopControls = DesktopControls;
