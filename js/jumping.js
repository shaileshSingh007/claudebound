export class JumpController {
  constructor(audio) {
    this.audio = audio;
    this.gravity = 26.0;
    this.jumpVelocity = 11.8;
    this.coyoteDuration = 0.13;
    this.bufferDuration = 0.13;

    this.coyoteTimer = 0;
    this.bufferTimer = 0;
    this.jumpHeldPrev = false;
    this.gliderTogglePrev = false;
    this.isGliding = false;
    this.canAirGlide = false;
  }

  reset() {
    this.coyoteTimer = 0;
    this.bufferTimer = 0;
    this.isGliding = false;
    this.canAirGlide = false;
  }

  update(dt, input, playerState) {
    const jumpPressed = input.jump && !this.jumpHeldPrev;
    const jumpReleased = !input.jump && this.jumpHeldPrev;
    const glidePressed = input.glide && !this.gliderTogglePrev;

    this.jumpHeldPrev = input.jump;
    this.gliderTogglePrev = input.glide;

    if (playerState.grounded) {
      this.coyoteTimer = this.coyoteDuration;
      if (this.isGliding) {
        this._setGliding(false, true);
      }
      this.canAirGlide = false;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (jumpPressed) {
      if (playerState.grounded || this.coyoteTimer > 0) {
        this.bufferTimer = this.bufferDuration;
      } else if (this.canAirGlide) {
        // Second Space tap in mid-air toggles glider wings
        this._setGliding(!this.isGliding);
      } else {
        this.bufferTimer = this.bufferDuration;
      }
    } else {
      this.bufferTimer = Math.max(0, this.bufferTimer - dt);
    }

    // Dedicated E key / mobile Glide button toggles glider whenever airborne
    if (glidePressed && !playerState.grounded) {
      this._setGliding(!this.isGliding);
    }

    // Execute jump if buffered and within coyote window
    let jumped = false;
    if (this.bufferTimer > 0 && this.coyoteTimer > 0) {
      const boostMult = playerState.boostTimer > 0 ? 1.24 : 1.0;
      playerState.velocity.y = this.jumpVelocity * boostMult;
      playerState.grounded = false;
      playerState.groundPlatform = null;
      this.coyoteTimer = 0;
      this.bufferTimer = 0;
      this.isGliding = false;
      this.canAirGlide = true;
      jumped = true;
      this.audio?.playJump();
    }

    // Allow glider deploy once player starts descending or approaches jump apex
    if (!playerState.grounded && playerState.velocity.y < 3.5) {
      this.canAirGlide = true;
    }

    // Variable jump height: releasing jump early trims upward velocity
    if (jumpReleased && playerState.velocity.y > 5.0 && !this.isGliding) {
      playerState.velocity.y *= 0.52;
    }

    // Apply gravity (with subtle apex hang-time softening or gentle glide descent)
    if (!playerState.grounded) {
      if (this.isGliding && playerState.velocity.y < 0) {
        playerState.velocity.y = Math.max(playerState.velocity.y - this.gravity * 0.24 * dt, -2.65);
      } else {
        const apexFactor = Math.abs(playerState.velocity.y) < 1.8 ? 0.82 : 1.0;
        playerState.velocity.y = Math.max(playerState.velocity.y - this.gravity * apexFactor * dt, -34.0);
      }
    }

    playerState.isGliding = this.isGliding;
    return jumped;
  }

  applyBounce(playerState, bounceVel) {
    playerState.velocity.y = bounceVel;
    playerState.grounded = false;
    playerState.groundPlatform = null;
    this.coyoteTimer = 0;
    this.isGliding = false;
    this.canAirGlide = true;
    this.audio?.playBounce();
  }

  _setGliding(active, silent = false) {
    if (this.isGliding === active) return;
    this.isGliding = active;
    if (!silent) {
      if (active) {
        this.audio?.playGlider();
      } else {
        this.audio?.playGliderRetract?.();
      }
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.JumpController = JumpController;
