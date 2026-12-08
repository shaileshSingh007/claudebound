/**
 * Responsive Landscape Virtual Thumbstick.
 * Features a fixed outer ring, movable inner thumb knob, dead-zone handling,
 * sensitivity scaling, directional indicator, and multi-touch pointer isolation.
 */
export class VirtualJoystick {
  constructor(zoneEl, baseEl, thumbEl, options = {}) {
    this.zoneEl = zoneEl;
    this.baseEl = baseEl;
    this.thumbEl = thumbEl;

    this.deadZone = options.deadZone ?? 0.14;
    this.sensitivity = options.sensitivity ?? 1.0;
    this.maxRadius = options.maxRadius ?? 52;

    this.activePointerId = null;
    this.centerX = 0;
    this.centerY = 0;
    this.x = 0; // -1..1 (right)
    this.y = 0; // -1..1 (up/forward)
    this.magnitude = 0;

    this._bindEvents();
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.5, Math.min(2.0, val));
  }

  reset() {
    this.activePointerId = null;
    this.x = 0;
    this.y = 0;
    this.magnitude = 0;
    this.baseEl?.classList.remove('active');
    if (this.thumbEl) {
      this.thumbEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  _bindEvents() {
    if (!this.zoneEl) return;

    this.zoneEl.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();

      this.activePointerId = e.pointerId;
      try {
        this.zoneEl.setPointerCapture(e.pointerId);
      } catch (_) {}

      const rect = this.baseEl.getBoundingClientRect();
      this.centerX = rect.left + rect.width * 0.5;
      this.centerY = rect.top + rect.height * 0.5;
      this.maxRadius = Math.max(36, rect.width * 0.42);
      this.baseEl.classList.add('active');

      this._updateFromPoint(e.clientX, e.clientY);
    }, { passive: false });

    this.zoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this._updateFromPoint(e.clientX, e.clientY);
    }, { passive: false });

    const onEnd = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      this.reset();
    };

    this.zoneEl.addEventListener('pointerup', onEnd, { passive: false });
    this.zoneEl.addEventListener('pointercancel', onEnd, { passive: false });
    window.addEventListener('blur', () => this.reset());
  }

  _updateFromPoint(clientX, clientY) {
    const dx = clientX - this.centerX;
    const dy = clientY - this.centerY;
    const rawDist = Math.hypot(dx, dy);
    const clampedDist = Math.min(rawDist, this.maxRadius);
    const angle = Math.atan2(dy, dx);

    const knobX = Math.cos(angle) * clampedDist;
    const knobY = Math.sin(angle) * clampedDist;

    if (this.thumbEl) {
      this.thumbEl.style.transform = `translate(calc(-50% + ${knobX.toFixed(1)}px), calc(-50% + ${knobY.toFixed(1)}px))`;
    }

    const normDist = clampedDist / this.maxRadius;
    if (normDist < this.deadZone) {
      this.x = 0;
      this.y = 0;
      this.magnitude = 0;
      return;
    }

    const linear = (normDist - this.deadZone) / (1 - this.deadZone);
    // Smooth analog curve: gentle precision for walking, crisp ramp to full speed
    const curved = Math.pow(linear, 1.24);
    const scaled = Math.min(1, curved * this.sensitivity);
    this.x = Math.cos(angle) * scaled;
    // Screen Y is downward, forward movement is +Y
    this.y = -Math.sin(angle) * scaled;
    this.magnitude = scaled;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.VirtualJoystick = VirtualJoystick;
