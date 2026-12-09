import * as THREE from 'three';

const getWorldMeta = () => ({
  SUMMIT_HEIGHT: window.Cloudbound.SUMMIT_HEIGHT,
  ZONES: window.Cloudbound.ZONES
});

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

export class GameManager {
  constructor(systems) {
    this.gameScene = systems.gameScene;
    this.platformManager = systems.platformManager;
    this.specialPlatforms = systems.specialPlatforms;
    this.world = systems.world;
    this.character = systems.character;
    this.movement = systems.movement;
    this.camera = systems.camera;
    this.checkpoints = systems.checkpoints;
    this.progression = systems.progression;
    this.hud = systems.hud;
    this.menus = systems.menus;
    this.controls = systems.controls;
    this.mobileControls = systems.mobileControls;
    this.audio = systems.audio;

    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'victory'
    this.elapsed = 0;
    this.victoryTriggered = false;
    this.portraitPaused = Boolean(this.mobileControls?.orientation?.isPortraitBlocked);
    this._physicsAccum = 0;

    this.settings = {
      cameraSensitivity: 1.0,
      moveSensitivity: 1.0,
      sfxVolume: 0.75,
      musicVolume: 0.45,
      quality: 'medium'
    };

    this._setupWindowHandle();
  }

  async init() {
    await this.progression.hydrate();
    this.settings = await this.progression.loadSettings(this.settings);
    this.applySettings();
    this.menus.applySettingsUI(this.settings);
    this.menus.showMainMenu(this.progression, Boolean(this.progression.savedRun));
    this.hud.setVisible(false);
    this.controls.setEnabled(false);
    this.mobileControls.setGameplayActive(false);

    // Register tab-close / periodic auto-save if platform storage is available
    if (window.pillowfort?.storage?.onAutoSave) {
      window.pillowfort.storage.onAutoSave(() => ({
        records_v1: {
          personalBest: Math.round(this.progression.personalBest * 10) / 10,
          bestTimeSec: this.progression.bestTimeSec
            ? Math.round(this.progression.bestTimeSec * 10) / 10
            : null
        }
      }), { intervalMs: 12000 });
    }
  }

  applySettings() {
    this.camera.setSensitivity(this.settings.cameraSensitivity);
    this.movement.setSensitivity(this.settings.moveSensitivity);
    this.mobileControls.setMoveSensitivity?.(this.settings.moveSensitivity);
    this.audio.setSfxVolume(this.settings.sfxVolume);
    this.audio.setMusicVolume(this.settings.musicVolume);
    this.gameScene.setQuality(this.settings.quality);
  }

  updateSetting(key, value) {
    this.settings[key] = value;
    this.applySettings();
    this.progression.saveSettings(this.settings);
  }

  resetCameraBehind() {
    if (this.mode !== 'playing') return;
    const behindYaw = (this.character?.facingYaw ?? Math.PI) + Math.PI;
    if (this.camera.smoothResetBehind) {
      this.camera.smoothResetBehind(behindYaw);
    } else {
      this.camera.snapBehind(this.movement.state.position, behindYaw);
    }
  }

  setPortraitPaused(paused) {
    this.portraitPaused = Boolean(paused);
    if (this.mode === 'playing') {
      this.controls.setEnabled(!this.portraitPaused);
    }
    this.audio.setPaused?.(this.portraitPaused || this.mode === 'paused');
  }

  startNewClimb() {
    this.audio.setPaused?.(this.portraitPaused);
    this.audio.unlock();
    this.mobileControls.requestLandscapeLock?.();
    this.victoryTriggered = false;
    this.movement.state.victory = false;
    this._physicsAccum = 0;
    this.world.resetSummit();
    this.checkpoints.resetAll();
    this.platformManager.resetDynamicPlatforms();
    this.progression.resetRun();
    this.progression.clearActiveRun();

    const startPos = new THREE.Vector3(0, 0.2, 0);
    this.movement.teleport(startPos);
    this.character.setFacingYaw?.(Math.PI);
    this.character.triggerRespawn?.();
    this.camera.snapBehind(startPos, 0);

    this._enterPlaying();
    this.hud.showZoneBanner(getWorldMeta().ZONES[0]);
  }

  continueClimb() {
    this.audio.setPaused?.(this.portraitPaused);
    this.audio.unlock();
    this.mobileControls.requestLandscapeLock?.();
    const saved = this.progression.savedRun;
    if (!saved || !saved.checkpointId) {
      this.startNewClimb();
      return;
    }
    this.victoryTriggered = false;
    this.movement.state.victory = false;
    this._physicsAccum = 0;
    this.platformManager.resetDynamicPlatforms();
    this.checkpoints.resetAll();
    this.checkpoints.activateById(saved.checkpointId);
    this.progression.elapsedRunSec = Number.isFinite(saved.elapsedRunSec) ? saved.elapsedRunSec : 0;
    this.progression.runMaxHeight = Number.isFinite(saved.runMaxHeight) ? saved.runMaxHeight : 0;

    const respawnPos = this.checkpoints.getRespawnPosition();
    this.movement.teleport(respawnPos);
    this.character.setFacingYaw?.(Math.PI);
    this.character.triggerRespawn?.();
    this.camera.snapBehind(respawnPos, 0);

    this._enterPlaying();
  }

  _enterPlaying() {
    this.mode = 'playing';
    this.audio.setPaused?.(this.portraitPaused);
    this.menus.hideAll();
    this.hud.setVisible(true);
    this.controls.setEnabled(!this.portraitPaused);
    this.mobileControls.setGameplayActive(true);
    this._syncWindowState();
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.controls.setEnabled(false);
    this.mobileControls.setGameplayActive(false);
    this.audio.setPaused?.(true);
    this.menus.showPauseMenu(this.progression);
    this._syncWindowState();
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mobileControls.requestLandscapeLock?.();
    this.audio.setPaused?.(this.portraitPaused);
    this.audio.unlock();
    this._enterPlaying();
  }

  togglePause() {
    if (this.mode === 'playing') this.pause();
    else if (this.mode === 'paused') this.resume();
  }

  respawnAtCheckpoint() {
    if (this.mode !== 'playing' && this.mode !== 'paused') return;
    this._physicsAccum = 0;
    this.platformManager.resetDynamicPlatforms();
    const pos = this.checkpoints.getRespawnPosition();
    this.movement.teleport(pos);
    this.character.setFacingYaw?.(Math.PI);
    this.character.triggerRespawn?.();
    this.camera.snapBehind(pos, 0);
    if (this.mode === 'paused') {
      this.audio.setPaused?.(false);
      this._enterPlaying();
    }
  }

  returnToMainMenu() {
    this.mode = 'title';
    this.controls.setEnabled(false);
    this.mobileControls.setGameplayActive(false);
    this.audio.setPaused?.(false);
    this.audio.updateWind(0);
    this.hud.setVisible(false);
    this.menus.showMainMenu(this.progression, Boolean(this.progression.savedRun));
    this._syncWindowState();
  }

  exploreSummit() {
    this.movement.state.victory = false;
    this._enterPlaying();
  }

  step(dt) {
    const clampedDt = Math.min(dt, 0.05);

    if (this.mode === 'playing' && !this.portraitPaused) {
      const mobileInput = this.mobileControls.poll?.() || null;
      const input = this.controls.poll(mobileInput);

      // Fixed-step physics accumulator for frame-rate-independent jumps, platforms, and collisions
      this._physicsAccum += clampedDt;
      let steps = 0;
      while (this._physicsAccum >= FIXED_DT - 0.0001 && steps < MAX_SUBSTEPS) {
        this._physicsAccum = Math.max(0, this._physicsAccum - FIXED_DT);
        this.elapsed += FIXED_DT;
        this.world.update(FIXED_DT, this.elapsed);
        this.specialPlatforms.update(FIXED_DT, this.elapsed, this.movement.state.position);
        const status = this.movement.update(FIXED_DT, input, this.camera.yaw);

        if (status === 'fell_out') {
          this.respawnAtCheckpoint();
          break;
        }

        // Check checkpoints
        const newCp = this.checkpoints.update(FIXED_DT, this.elapsed, this.movement.state.position);
        if (newCp) {
          this.hud.showCheckpointToast(newCp.name, newCp.position.y);
          this.progression.saveActiveRun(newCp.id);
          this.progression.saveRecords();
        }

        // Update height & zone progression
        const { zoneChanged } = this.progression.update(FIXED_DT, this.movement.state.position.y);
        if (zoneChanged) {
          this.hud.showZoneBanner(this.progression.currentZone);
        }

        // Check Summit Victory condition
        if (!this.victoryTriggered && this.movement.state.position.y >= getWorldMeta().SUMMIT_HEIGHT - 1.2) {
          const distToBeacon = this.movement.state.position.distanceTo(this.world.summitPosition);
          if (distToBeacon < 6.5) {
            this._triggerVictory();
            break;
          }
        }
        steps++;
      }

      if (this.mode === 'playing') {
        this.character.update(clampedDt, this.movement.state, this.camera.yaw);
        this.camera.update(clampedDt, 'playing', this.movement.state, this.character.facingYaw, input);
        this.gameScene.updateAtmosphere(this.movement.state.position, this.elapsed, clampedDt);
        this.hud.update(clampedDt, this.progression, this.checkpoints.getActiveInfo(), this.movement.state);
        this.mobileControls.updateUI?.(this.movement.state);
      }
    } else if (this.mode === 'title') {
      this.elapsed += clampedDt;
      this.world.update(clampedDt, this.elapsed);
      this.specialPlatforms.update(clampedDt, this.elapsed, this.movement.state.position);
      this.character.update(clampedDt, this.movement.state);
      this.camera.update(clampedDt, 'title', this.movement.state, this.character.facingYaw);
      this.gameScene.updateAtmosphere(this.movement.state.position, this.elapsed, clampedDt);
    } else if (this.mode === 'victory') {
      this.elapsed += clampedDt;
      this.world.update(clampedDt, this.elapsed);
      this.character.update(clampedDt, this.movement.state);
      this.camera.update(clampedDt, 'victory', this.movement.state, this.character.facingYaw);
      this.gameScene.updateAtmosphere(this.movement.state.position, this.elapsed, clampedDt);
    }

    this._syncWindowState();
  }

  _triggerVictory() {
    this.victoryTriggered = true;
    this.mode = 'victory';
    this.movement.state.victory = true;
    this.world.activateSummit();
    this.progression.recordSummitVictory();
    this.audio.updateWind(0);
    this.audio.playVictory();
    this.controls.setEnabled(false);
    this.mobileControls.setGameplayActive(false);
    this.hud.setVisible(false);
    this.menus.showVictory(this.progression);
  }

  _setupWindowHandle() {
    window.game = {
      state: {
        screen: 'title',
        score: 0,
        lives: 1,
        zone: 1,
        zoneName: getWorldMeta().ZONES[0].name,
        height: 0,
        personalBest: 0,
        player: {
          x: 0,
          y: 0,
          z: 0,
          grounded: true,
          gliding: false,
          crouching: false,
          climbing: false,
          canClimb: false,
          animState: 'idle',
          hasSkeleton: false
        }
      },
      sim: (seconds) => {
        const dt = FIXED_DT;
        const steps = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < steps; i++) {
          this.step(dt);
        }
      },
      pause: () => this.pause(),
      resume: () => this.resume(),
      start: () => this.startNewClimb(),
      teleportToZone: (zoneIndex) => {
        const maxIdx = Math.max(1, this.checkpoints.checkpoints.length);
        const idx = Math.max(1, Math.min(maxIdx, zoneIndex));
        const cp = this.checkpoints.checkpoints[idx - 1];
        if (cp) {
          this.movement.teleport(cp.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
          this.camera.snapBehind(this.movement.state.position, 0);
        }
      },
      teleportToSummit: () => {
        const pos = this.world.summitPosition.clone().add(new THREE.Vector3(0, 0.6, 2.5));
        this.movement.teleport(pos);
        this.camera.snapBehind(pos, 0);
      }
    };
  }

  _syncWindowState() {
    if (!window.game) return;
    const p = this.movement.state.position;
    window.game.state.screen = this.mode === 'victory' ? 'gameover' : this.mode;
    window.game.state.score = Math.round(this.progression.currentHeight * 10) / 10;
    window.game.state.height = Math.round(this.progression.currentHeight * 10) / 10;
    window.game.state.personalBest = Math.round(this.progression.personalBest * 10) / 10;
    window.game.state.zone = this.progression.currentZone.id;
    window.game.state.zoneName = this.progression.currentZone.name;
    window.game.state.player = {
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      z: Math.round(p.z * 100) / 100,
      grounded: this.movement.state.grounded,
      gliding: this.movement.state.isGliding,
      crouching: this.movement.state.isCrouching,
      climbing: this.movement.state.isClimbing || this.movement.state.isMantling,
      canClimb: this.movement.state.canClimb,
      animState: this.character?.animState || 'idle',
      hasSkeleton: Boolean(this.character?.skeleton)
    };
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.GameManager = GameManager;
