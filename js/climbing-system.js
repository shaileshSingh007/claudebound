import * as THREE from 'three';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function rotatePointAroundY(pt, center, angle) {
  const dx = pt.x - center.x;
  const dz = pt.z - center.z;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  pt.x = center.x + dx * cos + dz * sin;
  pt.z = center.z - dx * sin + dz * cos;
}

/**
 * Contextual Ledge Detection, Climbing & Mantling System.
 * Detects climbable platform edges in front of the explorer and smoothly pulls
 * the character up onto the upper surface (including moving & rotating platforms)
 * without teleporting.
 */
export class ClimbingSystem {
  constructor(platformManager, audio) {
    this.pm = platformManager;
    this.audio = audio;

    this.active = false;
    this.mode = 'mantle'; // 'mantle' | 'climb'
    this.progress = 0;
    this.duration = 0.52;
    this.availableLedge = null;

    this._targetPlatform = null;
    this._startPos = new THREE.Vector3();
    this._midPos = new THREE.Vector3();
    this._endPos = new THREE.Vector3();
    this._faceYaw = Math.PI;
    this._ledgeTopY = 0;
    this._cooldown = 0;
    this._stepAudioFired = false;
  }

  reset() {
    this.active = false;
    this.progress = 0;
    this.availableLedge = null;
    this._targetPlatform = null;
    this._cooldown = 0;
  }

  /**
   * Probes nearby solid platforms in front of the character to find the best climbable ledge.
   */
  detectLedge(playerPos, facingYaw, wishDir, grounded, radius = 0.4) {
    if (this.active || this._cooldown > 0) {
      this.availableLedge = null;
      return null;
    }

    // Use movement direction if actively pressing, otherwise character facing direction
    let dirX = Math.sin(facingYaw);
    let dirZ = Math.cos(facingYaw);
    if (wishDir && wishDir.lengthSq() > 0.08) {
      const len = Math.hypot(wishDir.x, wishDir.z);
      if (len > 0.01) {
        dirX = wishDir.x / len;
        dirZ = wishDir.z / len;
      }
    }

    const reachDist = radius + (grounded ? 0.85 : 0.96);
    const minDeltaY = grounded ? 0.45 : 0.22;
    const maxDeltaY = 2.75;

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.pm.platforms.length; i++) {
      const p = this.pm.platforms[i];
      if (!p.solid || p.style === 'ground') continue;

      const topY = p.position.y + p.halfSize.y;
      const deltaY = topY - playerPos.y;
      if (deltaY < minDeltaY || deltaY > maxDeltaY) continue;

      // Transform player position into platform local space
      const dx = playerPos.x - p.position.x;
      const dz = playerPos.z - p.position.z;
      let lx = dx;
      let lz = dz;
      const cosNeg = p.rotY !== 0 ? Math.cos(-p.rotY) : 1;
      const sinNeg = p.rotY !== 0 ? Math.sin(-p.rotY) : 0;
      if (p.rotY !== 0) {
        lx = dx * cosNeg - dz * sinNeg;
        lz = dx * sinNeg + dz * cosNeg;
      }

      // Clamp to platform footprint to find closest point on perimeter
      const clampedX = THREE.MathUtils.clamp(lx, -p.halfSize.x, p.halfSize.x);
      const clampedZ = THREE.MathUtils.clamp(lz, -p.halfSize.z, p.halfSize.z);
      const diffX = lx - clampedX;
      const diffZ = lz - clampedZ;
      const horizDist = Math.hypot(diffX, diffZ);

      // Must be outside or right at the edge, within reach
      if (horizDist > reachDist || horizDist < 0.02) continue;

      // Outward normal from ledge face in local space -> world space
      const lnx = diffX / horizDist;
      const lnz = diffZ / horizDist;
      const cosPos = p.rotY !== 0 ? Math.cos(p.rotY) : 1;
      const sinPos = p.rotY !== 0 ? Math.sin(p.rotY) : 0;
      const wnx = lnx * cosPos - lnz * sinPos;
      const wnz = lnx * sinPos + lnz * cosPos;

      // Character must be facing generally toward the ledge (-normal)
      const facingDot = -(dirX * wnx + dirZ * wnz);
      if (facingDot < 0.30) continue;

      // Compute landing point safely inside the top surface
      const inset = Math.min(0.55, Math.min(p.halfSize.x, p.halfSize.z) * 0.65);
      const landLx = THREE.MathUtils.clamp(clampedX - lnx * inset, -p.halfSize.x + 0.2, p.halfSize.x - 0.2);
      const landLz = THREE.MathUtils.clamp(clampedZ - lnz * inset, -p.halfSize.z + 0.2, p.halfSize.z - 0.2);

      const landWx = p.position.x + landLx * cosPos - landLz * sinPos;
      const landWz = p.position.z + landLx * sinPos + landLz * cosPos;

      // Verify landing headroom isn't blocked by another solid platform
      if (this._isSpaceBlocked(landWx, topY + 0.25, landWz, p)) continue;

      // Closest edge point in world space (for hand alignment)
      const edgeWx = p.position.x + clampedX * cosPos - clampedZ * sinPos;
      const edgeWz = p.position.z + clampedX * sinPos + clampedZ * cosPos;

      const score = horizDist * 1.4 + Math.abs(deltaY - 1.35) * 0.45 - facingDot * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = {
          platform: p,
          topY,
          deltaY,
          mode: deltaY > 1.42 ? 'climb' : 'mantle',
          edgePos: new THREE.Vector3(edgeWx, topY, edgeWz),
          landPos: new THREE.Vector3(landWx, topY, landWz),
          normalX: wnx,
          normalZ: wnz,
          faceYaw: Math.atan2(-wnx, -wnz)
        };
      }
    }

    this.availableLedge = best;
    return best;
  }

  _isSpaceBlocked(wx, wy, wz, ignorePlatform) {
    for (let i = 0; i < this.pm.platforms.length; i++) {
      const p = this.pm.platforms[i];
      if (!p.solid || p === ignorePlatform) continue;
      const botY = p.position.y - p.halfSize.y;
      const topY = p.position.y + p.halfSize.y;
      if (wy + 1.45 < botY || wy > topY) continue;

      const dx = wx - p.position.x;
      const dz = wz - p.position.z;
      let lx = dx;
      let lz = dz;
      if (p.rotY !== 0) {
        const cos = Math.cos(-p.rotY);
        const sin = Math.sin(-p.rotY);
        lx = dx * cos - dz * sin;
        lz = dx * sin + dz * cos;
      }
      if (Math.abs(lx) < p.halfSize.x + 0.25 && Math.abs(lz) < p.halfSize.z + 0.25) {
        return true;
      }
    }
    return false;
  }

  startClimb(playerState) {
    const ledge = this.availableLedge;
    if (!ledge || this.active) return false;

    this.active = true;
    this.mode = ledge.mode;
    this.progress = 0;
    this.duration = ledge.mode === 'climb' ? 0.76 : 0.46;
    this._targetPlatform = ledge.platform;
    this._faceYaw = ledge.faceYaw;
    this._ledgeTopY = ledge.topY;
    this._stepAudioFired = false;

    this._startPos.copy(playerState.position);
    // Mid-point: chest pulled up to ledge lip right outside the edge
    this._midPos.set(
      ledge.edgePos.x + ledge.normalX * 0.36,
      ledge.topY - 0.58,
      ledge.edgePos.z + ledge.normalZ * 0.36
    );
    this._endPos.copy(ledge.landPos);

    playerState.velocity.set(0, 0, 0);
    playerState.grounded = false;
    playerState.isGliding = false;
    playerState.isFalling = false;
    playerState.isCrouching = false;
    playerState.isClimbing = this.mode === 'climb';
    playerState.isMantling = this.mode === 'mantle';
    playerState.climbFaceYaw = this._faceYaw;
    playerState.climbLedgeY = this._ledgeTopY;

    this.availableLedge = null;
    this.audio?.playClimbGrab?.();
    return true;
  }

  update(dt, playerState) {
    if (this._cooldown > 0) {
      this._cooldown = Math.max(0, this._cooldown - dt);
    }
    if (!this.active) {
      playerState.isClimbing = false;
      playerState.isMantling = false;
      return false;
    }

    // Track moving & rotating platform displacement during climb so player stays anchored to it
    const tp = this._targetPlatform;
    if (tp && tp.solid) {
      if (tp.deltaPos) {
        this._startPos.add(tp.deltaPos);
        this._midPos.add(tp.deltaPos);
        this._endPos.add(tp.deltaPos);
        this._ledgeTopY += tp.deltaPos.y;
      }
      if (tp.deltaRotY && tp.deltaRotY !== 0) {
        rotatePointAroundY(this._startPos, tp.position, tp.deltaRotY);
        rotatePointAroundY(this._midPos, tp.position, tp.deltaRotY);
        rotatePointAroundY(this._endPos, tp.position, tp.deltaRotY);
        this._faceYaw += tp.deltaRotY;
      }
    }

    this.progress = Math.min(1, this.progress + dt / this.duration);
    const split = this.mode === 'climb' ? 0.54 : 0.34;

    if (this.progress < split) {
      // Phase 1: Vertical pull-up along the wall face
      const t = easeInOutCubic(this.progress / split);
      playerState.position.lerpVectors(this._startPos, this._midPos, t);
      playerState.isClimbing = this.mode === 'climb';
      playerState.isMantling = this.mode === 'mantle';
    } else {
      // Phase 2: Smooth mantle / step-up onto the upper surface
      if (!this._stepAudioFired) {
        this._stepAudioFired = true;
        this.audio?.playFootstep?.(playerState.surfaceMaterial || 'concrete');
      }
      const t = easeInOutCubic((this.progress - split) / (1 - split));
      playerState.position.lerpVectors(this._midPos, this._endPos, t);
      // Slight smooth arc over the ledge lip so knees clear the corner
      playerState.position.y += Math.sin(t * Math.PI) * 0.14;
      playerState.isClimbing = false;
      playerState.isMantling = true;
    }

    playerState.velocity.set(0, 0, 0);
    playerState.climbFaceYaw = this._faceYaw;
    playerState.climbLedgeY = this._ledgeTopY;

    if (this.progress >= 1) {
      playerState.position.copy(this._endPos);
      playerState.velocity.set(0, 0, 0);
      playerState.grounded = true;
      playerState.groundPlatform = this._targetPlatform;
      playerState.isClimbing = false;
      playerState.isMantling = false;
      playerState.fallStartY = playerState.position.y;
      playerState.fallDistance = 0;
      this.active = false;
      this._targetPlatform = null;
      this._cooldown = 0.24;
      this.audio?.playLand?.(0.24, playerState.surfaceMaterial || 'concrete');
    }

    return true;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.ClimbingSystem = ClimbingSystem;
