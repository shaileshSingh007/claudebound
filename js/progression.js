const getWorldMeta = () => ({
  ZONES: window.Cloudbound.ZONES,
  SUMMIT_HEIGHT: window.Cloudbound.SUMMIT_HEIGHT
});

const memStore = new Map();

async function storageGet(key, fallback) {
  try {
    if (window.pillowfort?.storage?.get) {
      const val = await window.pillowfort.storage.get(key, fallback);
      return val ?? fallback;
    }
    const raw = window.localStorage.getItem('cloudbound_' + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return memStore.has(key) ? memStore.get(key) : fallback;
  }
}

async function storageSet(key, value) {
  memStore.set(key, value);
  try {
    if (window.pillowfort?.storage?.set) {
      await window.pillowfort.storage.set(key, value);
      return;
    }
    window.localStorage.setItem('cloudbound_' + key, JSON.stringify(value));
  } catch (_) {
    // Fallback already stored in memStore
  }
}

async function storageDelete(key) {
  memStore.delete(key);
  try {
    if (window.pillowfort?.storage?.delete) {
      await window.pillowfort.storage.delete(key);
      return;
    }
    window.localStorage.removeItem('cloudbound_' + key);
  } catch (_) {}
}

export class ProgressionManager {
  constructor() {
    this.currentHeight = 0;
    this.runMaxHeight = 0;
    this.personalBest = 0;
    this.bestTimeSec = null;
    this.elapsedRunSec = 0;
    this.currentZone = getWorldMeta().ZONES[0];
    this.progressPct = 0;
    this.summitReached = false;
    this.savedRun = null;
  }

  async hydrate() {
    const records = await storageGet('records_v1', null);
    if (records && typeof records === 'object') {
      if (Number.isFinite(records.personalBest)) {
        this.personalBest = Math.max(0, records.personalBest);
      }
      if (Number.isFinite(records.bestTimeSec) && records.bestTimeSec > 0) {
        this.bestTimeSec = records.bestTimeSec;
      }
    }

    const run = await storageGet('active_run_v1', null);
    if (run && typeof run === 'object' && Number.isFinite(run.checkpointId) && run.checkpointId > 0) {
      this.savedRun = run;
    }
  }

  async saveRecords() {
    await storageSet('records_v1', {
      personalBest: Math.round(this.personalBest * 10) / 10,
      bestTimeSec: this.bestTimeSec ? Math.round(this.bestTimeSec * 10) / 10 : null
    });
  }

  async saveActiveRun(checkpointId) {
    const payload = {
      checkpointId,
      runMaxHeight: Math.round(this.runMaxHeight * 10) / 10,
      elapsedRunSec: Math.round(this.elapsedRunSec * 10) / 10
    };
    this.savedRun = checkpointId > 0 ? payload : null;
    await storageSet('active_run_v1', payload);
  }

  async clearActiveRun() {
    this.savedRun = null;
    await storageDelete('active_run_v1');
  }

  async loadSettings(defaults) {
    const saved = await storageGet('settings_v1', null);
    if (!saved || typeof saved !== 'object') {
      return { ...defaults };
    }
    return {
      cameraSensitivity: Number.isFinite(saved.cameraSensitivity)
        ? Math.max(0.3, Math.min(2.5, saved.cameraSensitivity))
        : defaults.cameraSensitivity,
      moveSensitivity: Number.isFinite(saved.moveSensitivity)
        ? Math.max(0.6, Math.min(1.5, saved.moveSensitivity))
        : defaults.moveSensitivity,
      sfxVolume: Number.isFinite(saved.sfxVolume)
        ? Math.max(0, Math.min(1, saved.sfxVolume))
        : defaults.sfxVolume,
      musicVolume: Number.isFinite(saved.musicVolume)
        ? Math.max(0, Math.min(1, saved.musicVolume))
        : defaults.musicVolume,
      quality: ['low', 'medium', 'high'].includes(saved.quality)
        ? saved.quality
        : defaults.quality
    };
  }

  async saveSettings(settings) {
    await storageSet('settings_v1', {
      cameraSensitivity: settings.cameraSensitivity,
      moveSensitivity: settings.moveSensitivity,
      sfxVolume: settings.sfxVolume,
      musicVolume: settings.musicVolume,
      quality: settings.quality
    });
  }

  resetRun() {
    this.currentHeight = 0;
    this.runMaxHeight = 0;
    this.elapsedRunSec = 0;
    this.currentZone = getWorldMeta().ZONES[0];
    this.progressPct = 0;
    this.summitReached = false;
  }

  update(dt, playerY) {
    const { ZONES, SUMMIT_HEIGHT } = getWorldMeta();
    this.elapsedRunSec += dt;
    this.currentHeight = Math.max(0, playerY);

    let newBest = false;
    if (this.currentHeight > this.runMaxHeight) {
      this.runMaxHeight = this.currentHeight;
    }
    if (this.currentHeight > this.personalBest) {
      this.personalBest = this.currentHeight;
      newBest = true;
    }

    this.progressPct = Math.max(0, Math.min(100, (this.currentHeight / SUMMIT_HEIGHT) * 100));

    let nextZone = ZONES[0];
    for (let i = 0; i < ZONES.length; i++) {
      if (this.currentHeight >= ZONES[i].minY) {
        nextZone = ZONES[i];
      }
    }

    const zoneChanged = nextZone.id !== this.currentZone.id;
    this.currentZone = nextZone;
    return { zoneChanged, newBest };
  }

  recordSummitVictory() {
    const { SUMMIT_HEIGHT } = getWorldMeta();
    this.summitReached = true;
    this.personalBest = Math.max(this.personalBest, SUMMIT_HEIGHT);
    if (this.bestTimeSec === null || this.elapsedRunSec < this.bestTimeSec) {
      this.bestTimeSec = this.elapsedRunSec;
    }
    this.saveRecords();
  }

  formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '--:--';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.ProgressionManager = ProgressionManager;
