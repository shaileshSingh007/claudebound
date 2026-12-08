import * as THREE from 'three';

const ONE_SHOT_STATES = new Set(['jumpStart', 'landing', 'hardLanding', 'mantling', 'respawn']);

const FADE_DURATIONS = {
  idle: 0.22,
  walk: 0.18,
  run: 0.16,
  sprint: 0.15,
  braking: 0.12,
  sliding: 0.16,
  jumpStart: 0.07,
  jumpLoop: 0.14,
  landing: 0.07,
  hardLanding: 0.06,
  falling: 0.18,
  climbing: 0.12,
  mantling: 0.10,
  crouch: 0.18,
  crouchWalk: 0.16,
  balancing: 0.22,
  glide: 0.15,
  respawn: 0.08,
  victory: 0.25
};

/**
 * Centralized Skeletal Animation State Machine.
 * Drives a THREE.AnimationMixer with single-state ownership, smooth crossFades,
 * speed-synchronized playback rates, and clean one-shot transitions.
 */
export class AnimationStateMachine {
  constructor(rootObject, clips) {
    this.mixer = new THREE.AnimationMixer(rootObject);
    this.actions = {};
    this.currentState = null;
    this.stateTime = 0;

    // One-shot timers managed deterministically alongside mixer
    this._jumpStartTimer = 0;
    this._landingTimer = 0;
    this._landingIsHard = false;
    this._respawnTimer = 0;

    for (const [name, clip] of Object.entries(clips)) {
      const action = this.mixer.clipAction(clip);
      if (ONE_SHOT_STATES.has(name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions[name] = action;
    }

    this.transitionTo('idle', 0.01);
  }

  triggerJumpStart() {
    this._jumpStartTimer = 0.24;
    this._landingTimer = 0;
    this._respawnTimer = 0;
    this.transitionTo('jumpStart', 0.06, true);
  }

  triggerLanding(impactStrength = 0.5) {
    const clamped = THREE.MathUtils.clamp(impactStrength, 0, 1);
    this._landingIsHard = clamped > 0.72 && Boolean(this.actions.hardLanding);
    this._landingTimer = this._landingIsHard
      ? THREE.MathUtils.lerp(0.32, 0.44, (clamped - 0.72) / 0.28)
      : THREE.MathUtils.lerp(0.15, 0.28, clamped);
    this._jumpStartTimer = 0;
    this.transitionTo(this._landingIsHard ? 'hardLanding' : 'landing', 0.06, true);
  }

  triggerRespawn() {
    this._jumpStartTimer = 0;
    this._landingTimer = 0;
    this._respawnTimer = 0.40;
    if (this.actions.respawn) {
      this.transitionTo('respawn', 0.05, true);
    } else {
      this.transitionTo('idle', 0.05, true);
    }
  }

  transitionTo(nextState, customFade = null, forceRestart = false) {
    const nextAction = this.actions[nextState];
    if (!nextAction) return;
    if (this.currentState === nextState && !forceRestart) return;

    const prevAction = this.currentState ? this.actions[this.currentState] : null;
    const fade = customFade !== null ? customFade : (FADE_DURATIONS[nextState] ?? 0.18);

    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1.0);
    nextAction.reset();
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fade, false);
    }

    this.currentState = nextState;
    this.stateTime = 0;
  }

  /**
   * Resolves the authoritative full-body state from physics/movement state and steps the mixer.
   */
  update(dt, state) {
    this.stateTime += dt;
    if (this._jumpStartTimer > 0) this._jumpStartTimer = Math.max(0, this._jumpStartTimer - dt);
    if (this._landingTimer > 0) this._landingTimer = Math.max(0, this._landingTimer - dt);
    if (this._respawnTimer > 0) this._respawnTimer = Math.max(0, this._respawnTimer - dt);

    const {
      velocity,
      grounded,
      isSprinting,
      isRunning,
      isCrouching,
      isGliding,
      isClimbing,
      isMantling,
      isBalancing,
      isBraking,
      isSliding,
      victory
    } = state;

    const horizSpeed = Math.hypot(velocity.x, velocity.z);

    // Cancel soft landing recovery early if player actively starts moving fast
    if (this._landingTimer > 0 && !this._landingIsHard && horizSpeed > 3.2) {
      this._landingTimer = Math.min(this._landingTimer, 0.06);
    }
    if (this._respawnTimer > 0 && horizSpeed > 1.0) {
      this._respawnTimer = 0;
    }

    let desired = 'idle';

    if (victory) {
      desired = 'victory';
    } else if (isMantling) {
      desired = 'mantling';
    } else if (isClimbing) {
      desired = 'climbing';
    } else if (isGliding) {
      desired = 'glide';
    } else if (!grounded) {
      if (this._jumpStartTimer > 0 && velocity.y > 0.5) {
        desired = 'jumpStart';
      } else if (velocity.y < -3.6) {
        desired = 'falling';
      } else {
        desired = 'jumpLoop';
      }
    } else if (this._respawnTimer > 0 && this.actions.respawn) {
      desired = 'respawn';
    } else if (this._landingTimer > 0) {
      desired = this._landingIsHard ? 'hardLanding' : 'landing';
    } else if (isCrouching) {
      desired = horizSpeed > 0.45 ? 'crouchWalk' : 'crouch';
    } else if (isSliding && this.actions.sliding) {
      desired = 'sliding';
    } else if (isBraking && this.actions.braking) {
      desired = 'braking';
    } else if (horizSpeed > 0.45) {
      if (isSprinting && horizSpeed > 8.2) {
        desired = 'sprint';
      } else if (horizSpeed > 5.4 || isRunning) {
        desired = 'run';
      } else {
        desired = 'walk';
      }
    } else if (isBalancing) {
      desired = 'balancing';
    } else {
      desired = 'idle';
    }

    this.transitionTo(desired);

    // Synchronize locomotion clip speed to real physical speed so feet don't skate
    const active = this.actions[this.currentState];
    if (active) {
      if (this.currentState === 'walk') {
        active.timeScale = THREE.MathUtils.clamp(horizSpeed / 4.2, 0.55, 1.35);
      } else if (this.currentState === 'run') {
        active.timeScale = THREE.MathUtils.clamp(horizSpeed / 7.8, 0.72, 1.28);
      } else if (this.currentState === 'sprint') {
        active.timeScale = THREE.MathUtils.clamp(horizSpeed / 10.6, 0.85, 1.32);
      } else if (this.currentState === 'crouchWalk') {
        active.timeScale = THREE.MathUtils.clamp(horizSpeed / 3.0, 0.55, 1.35);
      } else if (this.currentState === 'climbing') {
        active.timeScale = 1.15;
      } else {
        active.timeScale = 1.0;
      }
    }

    this.mixer.update(dt);
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.AnimationStateMachine = AnimationStateMachine;
