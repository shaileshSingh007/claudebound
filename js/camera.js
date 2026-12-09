import * as THREE from 'three';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class ThirdPersonCamera {
  constructor(camera, platformManager) {
    this.camera = camera;
    this.pm = platformManager;

    this.yaw = 0; // 0 looks along -Z (forward up the climb)
    this.pitch = 0.32; // over-the-head downward angle
    this.defaultPitch = 0.32;
    this.minPitch = 0.16; // always stays above the character's head
    this.maxPitch = 1.05;

    this.baseFov = 62;
    this.currentFov = 62;

    this.targetDistance = 5.6;
    this.smoothDistance = 5.6;
    this.minDistance = 3.4;
    this.maxDistance = 10.5;
    this.sensitivity = 1.0;

    // Cooldown after manual mouse/touch/gamepad look before auto-centering behind character resumes
    this.manualLookTimer = 0;
    this.backwardMoveTimer = 0;
    this.resetAnimTimer = 0;
    this.resetTargetYaw = 0;

    this.lookTarget = new THREE.Vector3(0, 1.5, 0);
    this.desiredPos = new THREE.Vector3();
    this.currentPos = new THREE.Vector3(0, 3.6, 6.2);
    this._followPivot = new THREE.Vector3(0, 0, 0);
    this._smoothLookYOffset = 1.65;
    this._smoothLead = 0.45;
    this.orbitAngle = 0.4;

    this._tmpDir = new THREE.Vector3();
    this._tmpSample = new THREE.Vector3();
    this._tmpTargetGoal = new THREE.Vector3();
    this._tmpTorsoOrigin = new THREE.Vector3();
  }

  setSensitivity(val) {
    this.sensitivity = val;
  }

  rotate(dx, dy) {
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    const scale = 0.0032 * this.sensitivity;
    this.yaw = normalizeAngle(this.yaw - dx * scale);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * scale, this.minPitch, this.maxPitch);
    // Pause auto-follow briefly while player actively inspects with mouse/stick
    this.manualLookTimer = 1.65;
    this.resetAnimTimer = 0;
  }

  zoom(deltaY) {
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance + Math.sign(deltaY) * 0.6,
      this.minDistance,
      this.maxDistance
    );
  }

  /**
   * Smoothly recenter the camera behind the character during gameplay (triggered by Q / CAM button).
   */
  smoothResetBehind(targetYaw) {
    this.resetTargetYaw = normalizeAngle(targetYaw);
    this.resetAnimTimer = 0.42;
    this.manualLookTimer = 0;
  }

  snapBehind(playerPos, yaw = 0) {
    this.yaw = normalizeAngle(yaw);
    this.pitch = this.defaultPitch;
    this.manualLookTimer = 0;
    this.backwardMoveTimer = 0;
    this.resetAnimTimer = 0;
    this.smoothDistance = this.targetDistance;
    this._followPivot.copy(playerPos);
    this._smoothLookYOffset = 1.65;
    this._smoothLead = 0.45;
    this.lookTarget.set(playerPos.x, playerPos.y + 1.6, playerPos.z);
    this._computeDesired(playerPos, this.targetDistance, 0);
    this.currentPos.copy(this.desiredPos);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.lookTarget);
  }

  _getIdealDistance(playerPos, playerState) {
    const altitudeBonus = THREE.MathUtils.clamp(playerPos.y / 240, 0, 1) * 1.0;
    const fallBonus = playerState.isFalling ? 1.4 : 0;
    const glideBonus = playerState.isGliding ? 0.95 : 0;
    const climbPullIn = (playerState.isClimbing || playerState.isMantling) ? -0.85 : 0;
    return THREE.MathUtils.clamp(
      this.targetDistance + altitudeBonus + fallBonus + glideBonus + climbPullIn,
      this.minDistance - 0.5,
      this.maxDistance + 2.0
    );
  }

  _computeDesired(playerPos, dist, extraLift = 0) {
    const horiz = Math.cos(this.pitch) * dist;
    const vert = Math.sin(this.pitch) * dist;

    this.desiredPos.set(
      playerPos.x + Math.sin(this.yaw) * horiz,
      playerPos.y + 1.65 + vert + extraLift,
      playerPos.z + Math.cos(this.yaw) * horiz
    );
  }

  _computeSafeDistance(target, desired, totalLen, playerY) {
    if (totalLen < 0.5) return totalLen;
    this._tmpDir.subVectors(desired, target).divideScalar(totalLen);

    let safeLen = totalLen;
    const steps = 16;
    const margin = 0.28;

    for (let s = 1; s <= steps; s++) {
      const d = (s / steps) * totalLen;
      this._tmpSample.copy(target).addScaledVector(this._tmpDir, d);

      for (let i = 0; i < this.pm.platforms.length; i++) {
        const p = this.pm.platforms[i];
        if (!p.solid) continue;

        // Ignore low ground/ledges below the player's waist so small steps/crates don't yank camera in
        const topY = p.position.y + p.halfSize.y;
        if (topY <= playerY + 0.55) continue;

        if (Math.abs(this._tmpSample.y - p.position.y) > p.halfSize.y + margin) continue;

        const dx = this._tmpSample.x - p.position.x;
        const dz = this._tmpSample.z - p.position.z;
        let lx = dx;
        let lz = dz;
        if (p.rotY !== 0) {
          const cos = Math.cos(-p.rotY);
          const sin = Math.sin(-p.rotY);
          lx = dx * cos - dz * sin;
          lz = dx * sin + dz * cos;
        }

        if (Math.abs(lx) < p.halfSize.x + margin && Math.abs(lz) < p.halfSize.z + margin) {
          safeLen = Math.min(safeLen, Math.max(2.4, d - 0.45));
          break;
        }
      }
      if (safeLen < totalLen) break;
    }

    return safeLen;
  }

  update(dt, mode, playerState, characterFacingYaw = Math.PI, input = null) {
    if (mode === 'title') {
      // Live scenic camera showcasing the explorer and the towering vertical climb ahead
      this.orbitAngle += dt * 0.16;
      const r = 10.5;
      const cx = Math.sin(this.orbitAngle) * r;
      const cz = Math.cos(this.orbitAngle) * r + 2.0;
      this.camera.position.set(cx, 5.2 + Math.sin(this.orbitAngle * 0.7) * 1.1, cz);
      this.camera.lookAt(0, 3.8, -4.5);
      return;
    }

    if (mode === 'victory') {
      this.orbitAngle += dt * 0.32;
      const p = playerState.position;
      this.camera.position.set(
        p.x + Math.sin(this.orbitAngle) * 11.5,
        p.y + 5.5,
        p.z + Math.cos(this.orbitAngle) * 11.5
      );
      this.camera.lookAt(p.x, p.y + 2.2, p.z);
      return;
    }

    // Active gameplay follow camera — always behind the character's back and above the head
    if (this.manualLookTimer > 0) {
      this.manualLookTimer = Math.max(0, this.manualLookTimer - dt);
    }

    // Smooth camera reset animation when player taps Q / CAM reset
    if (this.resetAnimTimer > 0) {
      this.resetAnimTimer = Math.max(0, this.resetAnimTimer - dt);
      const yawDiff = normalizeAngle(this.resetTargetYaw - this.yaw);
      const alpha = 1 - Math.exp(-13 * dt);
      this.yaw = normalizeAngle(this.yaw + yawDiff * alpha);
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.defaultPitch, alpha);
    }

    const p = playerState.position;
    const isClimbingOrMantling = playerState.isClimbing || playerState.isMantling;

    // Keep camera behind the character's back while climbing/mantling a ledge
    if (isClimbingOrMantling) {
      const behindYaw = normalizeAngle(characterFacingYaw + Math.PI);
      const yawDiff = normalizeAngle(behindYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * (1 - Math.exp(-10 * dt)));
    } else if (this.manualLookTimer <= 0 && this.resetAnimTimer <= 0) {
      const moveY = input ? input.moveY : 0;
      if (moveY > 0.2 || playerState.isGliding) {
        const targetPitch = playerState.isGliding ? 0.26 : this.defaultPitch;
        this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, 1 - Math.exp(-1.2 * dt));
      }
    }

    // Dynamic FOV for sprint & glide speed sensation
    const targetFov = playerState.isGliding
      ? 67.5
      : playerState.isSprinting
        ? 65.5
        : this.baseFov;
    const nextFov = THREE.MathUtils.lerp(this.currentFov, targetFov, 1 - Math.exp(-6.5 * dt));
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Smoothly track character position while keeping yaw angle locked directly behind back
    const pivotLerpXZ = 1 - Math.exp(-16 * dt);
    const pivotLerpY = 1 - Math.exp(-(playerState.grounded ? 12 : 16) * dt);
    this._followPivot.x = THREE.MathUtils.lerp(this._followPivot.x, p.x, pivotLerpXZ);
    this._followPivot.y = THREE.MathUtils.lerp(this._followPivot.y, p.y, pivotLerpY);
    this._followPivot.z = THREE.MathUtils.lerp(this._followPivot.z, p.z, pivotLerpXZ);

    const lookYOffset = playerState.isFalling
      ? 0.85
      : isClimbingOrMantling
        ? 1.95
        : 1.65;
    const leadAmount = playerState.isGliding ? 1.15 : isClimbingOrMantling ? 0.65 : 0.45;
    this._smoothLookYOffset = THREE.MathUtils.lerp(this._smoothLookYOffset, lookYOffset, 1 - Math.exp(-8 * dt));
    this._smoothLead = THREE.MathUtils.lerp(this._smoothLead, leadAmount, 1 - Math.exp(-8 * dt));

    this.lookTarget.set(
      this._followPivot.x - Math.sin(this.yaw) * this._smoothLead,
      this._followPivot.y + this._smoothLookYOffset,
      this._followPivot.z - Math.cos(this.yaw) * this._smoothLead
    );

    // Collision-safe camera distance with fast pull-in and smooth ease-out
    const idealDist = this._getIdealDistance(this._followPivot, playerState);
    this._computeDesired(this._followPivot, idealDist, 0);
    const totalLen = this.desiredPos.distanceTo(this.lookTarget);
    const safeDistHead = this._computeSafeDistance(this.lookTarget, this.desiredPos, totalLen, p.y);

    // Also check torso-level sightline so crates/barrels don't hide the character's body
    this._tmpTorsoOrigin.set(p.x, p.y + 0.95, p.z);
    const safeDistTorso = this._computeSafeDistance(this._tmpTorsoOrigin, this.desiredPos, totalLen, p.y);
    const safeDist = Math.min(safeDistHead, Math.max(3.0, safeDistTorso));

    const distRate = safeDist < this.smoothDistance ? 14.0 : 4.2;
    this.smoothDistance = THREE.MathUtils.lerp(
      this.smoothDistance,
      safeDist,
      1 - Math.exp(-distRate * dt)
    );

    // Subtle upward lift when pulled close by an obstacle so camera looks cleanly over crates/barrels
    const compression = THREE.MathUtils.clamp((idealDist - this.smoothDistance) / Math.max(idealDist, 1), 0, 1);
    const extraLift = compression * 1.15 + (isClimbingOrMantling ? 0.35 : 0);

    this._computeDesired(this._followPivot, this.smoothDistance, extraLift);

    // Guarantee camera stays above character's head (1.78m) and above floor
    const minCamY = Math.max(0.95, this._followPivot.y + 2.05);
    if (this.desiredPos.y < minCamY) {
      this.desiredPos.y = minCamY;
    }

    this.currentPos.copy(this.desiredPos);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.lookTarget);
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.ThirdPersonCamera = ThirdPersonCamera;
