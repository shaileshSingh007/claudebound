export class HudController {
  constructor(callbacks) {
    this.callbacks = callbacks || {};

    this.layer = document.getElementById('hud-layer');
    this.heightEl = document.getElementById('hud-height');
    this.bestEl = document.getElementById('hud-best');
    this.timeEl = document.getElementById('hud-time');
    this.zoneNumEl = document.getElementById('hud-zone-num');
    this.zoneNameEl = document.getElementById('hud-zone-name');
    this.cpDotEl = document.getElementById('hud-cp-dot');
    this.cpTextEl = document.getElementById('hud-cp-text');

    this.railTrack = document.getElementById('hud-rail-track');
    this.railFill = document.getElementById('hud-rail-fill');
    this.railPin = document.getElementById('hud-rail-pin');
    this.railBest = document.getElementById('hud-rail-best');

    this.zoneBanner = document.getElementById('zone-banner');
    this.zoneBannerKicker = document.getElementById('zone-banner-kicker');
    this.zoneBannerTitle = document.getElementById('zone-banner-title');

    this.cpToast = document.getElementById('checkpoint-toast');
    this.cpToastText = document.getElementById('checkpoint-toast-text');

    this.gliderBadge = document.getElementById('hud-glider-badge');
    this.fallBadge = document.getElementById('hud-fall-badge');
    this.boostBadge = document.getElementById('hud-boost-badge');
    this.climbBadge = document.getElementById('hud-climb-badge');

    this.muteBtn = document.getElementById('btn-hud-mute');
    this.pauseBtn = document.getElementById('btn-hud-pause');
    this.cpRespawnBtn = document.getElementById('btn-hud-checkpoint');

    this._zoneBannerTimer = 0;
    this._cpToastTimer = 0;

    this._initRailTicks();
    this._bindButtons();
  }

  _initRailTicks() {
    if (!this.railTrack) return;
    const { ZONES, SUMMIT_HEIGHT } = window.Cloudbound;
    for (let i = 1; i < ZONES.length; i++) {
      const pct = Math.min(100, (ZONES[i].minY / SUMMIT_HEIGHT) * 100);
      const tick = document.createElement('div');
      tick.className = 'rail-zone-tick';
      tick.style.bottom = `${pct}%`;
      this.railTrack.appendChild(tick);
    }
  }

  _bindButtons() {
    this.pauseBtn?.addEventListener('click', () => this.callbacks.onPause?.());
    this.cpRespawnBtn?.addEventListener('click', () => this.callbacks.onRespawnCheckpoint?.());
    this.muteBtn?.addEventListener('click', () => {
      const muted = this.callbacks.onMuteToggle?.();
      this.setMutedIcon(!!muted);
    });
  }

  setVisible(visible) {
    this.layer?.classList.toggle('hidden', !visible);
  }

  setMutedIcon(muted) {
    if (this.muteBtn) {
      this.muteBtn.textContent = muted ? '♪ OFF' : '♪ ON';
    }
  }

  showZoneBanner(zone) {
    if (!this.zoneBanner) return;
    const { ZONES } = window.Cloudbound;
    this.zoneBannerKicker.textContent = `ZONE ${zone.id} OF ${ZONES.length}`;
    this.zoneBannerTitle.textContent = zone.name;
    this.zoneBanner.classList.remove('hidden');
    this._zoneBannerTimer = 3.2;
  }

  showCheckpointToast(cpName, height) {
    if (!this.cpToast) return;
    this.cpToastText.textContent = `Checkpoint: ${cpName} (${Math.round(height)}m)`;
    this.cpToast.classList.remove('hidden');
    this._cpToastTimer = 3.4;
  }

  update(dt, progression, cpInfo, playerState) {
    const { ZONES, SUMMIT_HEIGHT } = window.Cloudbound;
    if (this.heightEl) this.heightEl.textContent = progression.currentHeight.toFixed(1);
    if (this.bestEl) this.bestEl.textContent = `${progression.personalBest.toFixed(1)}m`;
    if (this.timeEl) this.timeEl.textContent = progression.formatTime(progression.elapsedRunSec);

    if (this.zoneNumEl) this.zoneNumEl.textContent = `ZONE ${progression.currentZone.id}/${ZONES.length}`;
    if (this.zoneNameEl) this.zoneNameEl.textContent = progression.currentZone.name;

    if (this.cpTextEl) {
      this.cpTextEl.textContent = `${cpInfo.name} (${cpInfo.height}m)`;
    }
    this.cpDotEl?.classList.toggle('active', cpInfo.active);

    const pct = progression.progressPct;
    const bestPct = Math.min(100, (progression.personalBest / SUMMIT_HEIGHT) * 100);
    if (this.railFill) this.railFill.style.height = `${pct}%`;
    if (this.railPin) this.railPin.style.bottom = `${pct}%`;
    if (this.railBest) this.railBest.style.bottom = `${bestPct}%`;

    // Contextual status pills
    const showClimb = Boolean(playerState.canClimb && !playerState.isClimbing && !playerState.isMantling);
    if (this.climbBadge) {
      this.climbBadge.classList.toggle('hidden', !showClimb);
      if (showClimb) {
        this.climbBadge.textContent = playerState.climbMode === 'climb'
          ? 'PRESS E TO CLIMB LEDGE'
          : 'PRESS E TO MANTLE UP';
      }
    }
    this.gliderBadge?.classList.toggle('hidden', !playerState.isGliding);
    this.fallBadge?.classList.toggle('hidden', !(playerState.isFalling && !playerState.isGliding && !showClimb));
    this.boostBadge?.classList.toggle('hidden', playerState.boostTimer <= 0);

    // Toast timers
    if (this._zoneBannerTimer > 0) {
      this._zoneBannerTimer -= dt;
      if (this._zoneBannerTimer <= 0) {
        this.zoneBanner?.classList.add('hidden');
      }
    }
    if (this._cpToastTimer > 0) {
      this._cpToastTimer -= dt;
      if (this._cpToastTimer <= 0) {
        this.cpToast?.classList.add('hidden');
      }
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.HudController = HudController;
