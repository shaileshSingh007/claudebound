import * as THREE from 'three';

function getSurfaceMaterial(platform) {
  if (!platform) return 'concrete';
  switch (platform.style) {
    case 'crate':
    case 'scaffold':
    case 'table':
    case 'chair':
    case 'book':
    case 'pencil':
    case 'balloon':
      return 'wood';
    case 'container':
    case 'barrel':
    case 'vehicle':
    case 'beam':
    case 'water_tank':
    case 'springboard':
    case 'trampoline':
    case 'sliding_block':
    case 'conveyor':
      return 'metal';
    case 'rock':
      return 'stone';
    case 'island':
    case 'mushroom':
      return 'grass';
    case 'ice':
    case 'glass':
      return 'ice';
    case 'cloud':
      return 'cloud';
    default:
      return 'concrete';
  }
}

export class MovementController {
  constructor(platformManager, specialPlatforms, jumpController, character, audio, climbingSystem = null) {
    this.pm = platformManager;
    this.special = specialPlatforms;
    this.jumper = jumpController;
    this.character = character;
    this.audio = audio;
    this.climbing = climbingSystem;

    this.radius = 0.4;
    this.standHeight = 1.78;
    this.crouchHeight = 1.18;
    this.height = this.standHeight;

    // Distinct movement speed tiers so Walk, Run, Sprint, and CrouchWalk feel unmistakable
    this.walkSpeed = 4.6;
    this.runSpeed = 7.6;
    this.sprintSpeed = 10.8;
    this.crouchSpeed = 3.0;
    this.glideSpeed = 8.4;
    this.moveSensitivity = 1.0;

    this.state = {
      position: new THREE.Vector3(0, 0, 0),
      velocity: new THREE.Vector3(0, 0, 0),
      grounded: true,
      groundPlatform: null,
      groundBelowY: 0,
      surfaceMaterial: 'concrete',
      isWalking: false,
      isRunning: false,
      isSprinting: false,
      isCrouching: false,
      isGliding: false,
      isFalling: false,
      isClimbing: false,
      isMantling: false,
      isBalancing: false,
      isBraking: false,
      isSliding: false,
      canClimb: false,
      climbMode: null,
      climbFaceYaw: Math.PI,
      climbLedgeY: 0,
      fallStartY: 0,
      fallDistance: 0,
      boostTimer: 0,
      victory: false
    };

    this._stepTimer = 0;
    this._climbPressedPrev = false;
    this._prevHorizSpeed = 0;
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._wishDir = new THREE.Vector3();
    this._platformVel = new THREE.Vector3();
  }

  setSensitivity(val) {
    this.moveSensitivity = val;
  }

  teleport(pos) {
    this.state.position.copy(pos);
    this.state.velocity.set(0, 0, 0);
    this.state.grounded = false;
    this.state.groundPlatform = null;
    this.state.groundBelowY = pos.y;
    this.state.isGliding = false;
    this.state.isFalling = false;
    this.state.isClimbing = false;
    this.state.isMantling = false;
    this.state.isCrouching = false;
    this.state.isBalancing = false;
    this.state.isBraking = false;
    this.state.isSliding = false;
    this.state.canClimb = false;
    this.state.fallDistance = 0;
    this.state.fallStartY = pos.y;
    this.height = this.standHeight;
    this._prevHorizSpeed = 0;
    this.jumper.reset();
    this.climbing?.reset();
  }

  _hasStandClearance() {
    const s = this.state;
    const headTop = s.position.y + this.standHeight;
    const curTop = s.position.y + this.crouchHeight;
    for (let i = 0; i < this.pm.platforms.length; i++) {
      const p = this.pm.platforms[i];
      if (!p.solid || p === s.groundPlatform) continue;
      const botY = p.position.y - p.halfSize.y;
      const topY = p.position.y + p.halfSize.y;
      if (botY < headTop && topY > curTop) {
        const dx = Math.abs(s.position.x - p.position.x);
        const dz = Math.abs(s.position.z - p.position.z);
        if (dx < p.halfSize.x + this.radius * 0.8 && dz < p.halfSize.z + this.radius * 0.8) {
          return false;
        }
      }
    }
    return true;
  }

  _checkNarrowEdgeBalance() {
    const s = this.state;
    const gp = s.groundPlatform;
    if (!s.grounded || !gp || gp.style === 'ground') return false;

    const dx = s.position.x - gp.position.x;
    const dz = s.position.z - gp.position.z;
    let lx = dx;
    let lz = dz;
    if (gp.rotY !== 0) {
      const cos = Math.cos(-gp.rotY);
      const sin = Math.sin(-gp.rotY);
      lx = dx * cos - dz * sin;
      lz = dx * sin + dz * cos;
    }

    const marginX = gp.halfSize.x - Math.abs(lx);
    const marginZ = gp.halfSize.z - Math.abs(lz);
    const isNarrowBeam = Math.min(gp.halfSize.x, gp.halfSize.z) < 0.65;
    return isNarrowBeam || marginX < 0.16 || marginZ < 0.16;
  }

  _findGroundBelowY() {
    const s = this.state;
    if (s.grounded && s.groundPlatform) {
      return s.position.y;
    }
    let highestY = -Infinity;
    const px = s.position.x;
    const py = s.position.y;
    const pz = s.position.z;

    for (let i = 0; i < this.pm.platforms.length; i++) {
      const p = this.pm.platforms[i];
      if (!p.solid) continue;
      const topY = p.position.y + p.halfSize.y;
      if (topY > py + 0.15 || topY <= highestY || py - topY > 15) continue;

      const dx = px - p.position.x;
      const dz = pz - p.position.z;
      let lx = dx;
      let lz = dz;
      if (p.rotY !== 0) {
        const cos = Math.cos(-p.rotY);
        const sin = Math.sin(-p.rotY);
        lx = dx * cos - dz * sin;
        lz = dx * sin + dz * cos;
      }
      if (Math.abs(lx) <= p.halfSize.x + 0.2 && Math.abs(lz) <= p.halfSize.z + 0.2) {
        highestY = topY;
      }
    }
    return highestY > -Infinity ? highestY : NaN;
  }

  update(dt, input, cameraYaw) {
    const s = this.state;

    if (s.boostTimer > 0) {
      s.boostTimer = Math.max(0, s.boostTimer - dt);
    }

    // 0. If currently climbing or mantling, let ClimbingSystem drive position smoothly
    if (this.climbing && this.climbing.active) {
      this.climbing.update(dt, s);
      s.canClimb = false;
      s.isBraking = false;
      s.isSliding = false;
      s.groundBelowY = s.position.y;
      this._climbPressedPrev = Boolean(input.climb);
      return 'ok';
    }

    // 1. Carry player with moving / sliding / rotating / conveyor platform if standing on one
    this._platformVel.set(0, 0, 0);
    if (s.grounded && s.groundPlatform && s.groundPlatform.solid) {
      const gp = s.groundPlatform;
      s.position.add(gp.deltaPos);
      if (dt > 0.0001) {
        this._platformVel.copy(gp.deltaPos).divideScalar(dt);
      }
      if (gp.type === 'conveyor' && gp.conveyorVel) {
        s.position.addScaledVector(gp.conveyorVel, dt);
        this._platformVel.add(gp.conveyorVel);
      }
      if (gp.deltaRotY !== 0) {
        const dx = s.position.x - gp.position.x;
        const dz = s.position.z - gp.position.z;
        const cos = Math.cos(gp.deltaRotY);
        const sin = Math.sin(gp.deltaRotY);
        s.position.x = gp.position.x + dx * cos + dz * sin;
        s.position.z = gp.position.z - dx * sin + dz * cos;
      }
    }

    // 2. Compute camera-relative desired horizontal direction
    this._forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this._right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    this._wishDir.set(0, 0, 0);
    this._wishDir.addScaledVector(this._forward, input.moveY);
    this._wishDir.addScaledVector(this._right, input.moveX);
    const wishLen = this._wishDir.length();
    if (wishLen > 1) this._wishDir.divideScalar(wishLen);

    // 2b. Contextual Ledge Climb / Mantle Detection
    const climbPressed = Boolean(input.climb) && !this._climbPressedPrev;
    this._climbPressedPrev = Boolean(input.climb);

    let ledge = null;
    if (this.climbing && !s.isGliding) {
      ledge = this.climbing.detectLedge(
        s.position,
        this.character?.facingYaw ?? Math.PI,
        this._wishDir,
        s.grounded,
        this.radius
      );
    }
    s.canClimb = Boolean(ledge);
    s.climbMode = ledge ? ledge.mode : null;

    // Trigger climb/mantle when player presses Climb (E / mobile Climb button)
    if (ledge && climbPressed) {
      if (this.climbing.startClimb(s)) {
        this.jumper.reset();
        return 'ok';
      }
    }

    // 2c. Crouching state (with stand-up headroom verification)
    const wantsCrouch = Boolean(input.crouch) && s.grounded;
    if (wantsCrouch) {
      s.isCrouching = true;
      this.height = this.crouchHeight;
    } else if (s.isCrouching) {
      if (!s.grounded || this._hasStandClearance()) {
        s.isCrouching = false;
        this.height = this.standHeight;
      }
    } else {
      this.height = this.standHeight;
    }

    // 2d. Determine movement tier (Walk / Run / Sprint / Crouch) with realistic acceleration & friction
    const isMoving = wishLen > 0.08;
    const isGentleWalk = isMoving && (wishLen < 0.52 || Boolean(input.walk));
    s.isSprinting = Boolean(input.run) && isMoving && !s.isCrouching && !s.isGliding;
    s.isRunning = isMoving && !isGentleWalk && !s.isCrouching && !s.isSprinting;
    s.isWalking = isMoving && isGentleWalk && !s.isCrouching;

    const boostMult = s.boostTimer > 0 ? 1.25 : 1.0;
    let baseSpeed;
    if (s.isGliding) {
      baseSpeed = this.glideSpeed;
    } else if (s.isCrouching) {
      baseSpeed = this.crouchSpeed;
    } else if (s.isSprinting) {
      baseSpeed = this.sprintSpeed;
    } else if (isGentleWalk) {
      baseSpeed = this.walkSpeed;
    } else {
      baseSpeed = this.runSpeed;
    }

    const targetSpeed = baseSpeed * boostMult * THREE.MathUtils.clamp(this.moveSensitivity, 0.7, 1.35);
    let targetVx = this._wishDir.x * targetSpeed;
    let targetVz = this._wishDir.z * targetSpeed;

    // When gliding without stick input, maintain a gentle forward aerodynamic drift
    if (s.isGliding && !isMoving) {
      const yaw = this.character?.facingYaw ?? Math.PI;
      targetVx = Math.sin(yaw) * 3.4;
      targetVz = Math.cos(yaw) * 3.4;
    }

    const onSlippery = s.grounded && s.groundPlatform && s.groundPlatform.slippery;
    let accel;
    if (s.grounded) {
      if (onSlippery) {
        accel = isMoving ? 2.6 : 1.4;
      } else {
        // Natural grounded acceleration & deceleration momentum (never instant 0<->max snap)
        accel = isMoving ? (s.isSprinting ? 13.5 : 15.0) : 12.2;
      }
    } else if (s.isGliding) {
      accel = 5.8;
    } else {
      // Responsive air control with realistic inertia
      accel = isMoving ? 6.8 : 1.4;
    }

    const blend = 1 - Math.exp(-accel * dt);
    s.velocity.x += (targetVx - s.velocity.x) * blend;
    s.velocity.z += (targetVz - s.velocity.z) * blend;

    // Clean stop threshold so character doesn't creep indefinitely
    const horizSpeed = Math.hypot(s.velocity.x, s.velocity.z);
    if (s.grounded && !isMoving && horizSpeed < 0.08) {
      s.velocity.x = 0;
      s.velocity.z = 0;
    }

    // Detect braking (rapid deceleration from fast run/sprint) and ice sliding
    const speedDrop = this._prevHorizSpeed - horizSpeed;
    const reversing = isMoving && horizSpeed > 4.0 &&
      ((s.velocity.x * this._wishDir.x + s.velocity.z * this._wishDir.z) / Math.max(horizSpeed, 0.01)) < -0.45;
    s.isBraking = s.grounded && !onSlippery && !s.isCrouching && (
      (!isMoving && horizSpeed > 2.2 && this._prevHorizSpeed > 5.5) ||
      (reversing && speedDrop > 0)
    );
    s.isSliding = Boolean(onSlippery && horizSpeed > 1.8 && !s.isCrouching);
    this._prevHorizSpeed = horizSpeed;

    // 3. Jump & Glider & Gravity (only allow E to toggle glider when NOT near a climbable ledge)
    const jumpInput = ledge
      ? { jump: input.jump, glide: false }
      : { jump: input.jump, glide: input.glide };
    const didJump = this.jumper.update(dt, jumpInput, s);
    if (didJump) {
      // Transfer a realistic fraction of moving platform momentum on takeoff
      s.velocity.x += THREE.MathUtils.clamp(this._platformVel.x * 0.55, -4.5, 4.5);
      s.velocity.z += THREE.MathUtils.clamp(this._platformVel.z * 0.55, -4.5, 4.5);
      if (this._platformVel.y > 0.5) {
        s.velocity.y += Math.min(this._platformVel.y * 0.45, 2.2);
      }
      s.isCrouching = false;
      this.height = this.standHeight;
      this.character?.triggerJumpLaunch?.();
    }

    // 4. Wind Tunnels & Rotating Fans (glider catches extra upward lift!)
    let inWindVolume = false;
    for (const v of this.pm.volumes) {
      const cx = s.position.x - v.position.x;
      const cy = (s.position.y + this.height * 0.5) - v.position.y;
      const cz = s.position.z - v.position.z;
      if (Math.abs(cx) <= v.halfSize.x && Math.abs(cy) <= v.halfSize.y && Math.abs(cz) <= v.halfSize.z) {
        inWindVolume = true;
        const glideLiftMult = s.isGliding ? 1.35 : 1.0;
        s.velocity.x += v.force.x * dt;
        s.velocity.y += v.force.y * glideLiftMult * dt;
        s.velocity.z += v.force.z * dt;
        if (v.force.y > 10) {
          s.grounded = false;
          s.groundPlatform = null;
          s.velocity.y = Math.min(s.velocity.y, s.isGliding ? 16.5 : 14.5);
        }
      }
    }

    // 5. Swinging Pendulum Hazard Collision
    const playerCenterY = s.position.y + this.height * 0.52;
    for (const h of this.pm.hazards) {
      const dx = s.position.x - h.worldBobPos.x;
      const dy = playerCenterY - h.worldBobPos.y;
      const dz = s.position.z - h.worldBobPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const minDist = h.bobRadius + this.radius;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        s.velocity.x = nx * 9.5;
        s.velocity.z = nz * 9.5;
        s.velocity.y = Math.max(s.velocity.y, 4.5);
        s.grounded = false;
        s.groundPlatform = null;
        this.audio?.playBounce();
      }
    }

    // 6. Integrate & Resolve Platform Collisions (sub-stepped if moving fast)
    const prevGrounded = s.grounded;
    const prevVy = s.velocity.y;
    const subSteps = Math.max(1, Math.ceil((Math.abs(s.velocity.y) * dt) / 0.35));
    const subDt = dt / subSteps;

    let landedPlatform = null;
    for (let step = 0; step < subSteps; step++) {
      s.position.x += s.velocity.x * subDt;
      s.position.y += s.velocity.y * subDt;
      s.position.z += s.velocity.z * subDt;

      const hit = this._resolveCollisions();
      if (hit) landedPlatform = hit;
    }

    // 7. Landing feedback & special platform triggers
    if (s.grounded && landedPlatform) {
      const surface = getSurfaceMaterial(landedPlatform);
      s.surfaceMaterial = surface;

      if (!prevGrounded) {
        const impact = Math.min(1, Math.abs(prevVy) / 18);
        if (impact > 0.12) {
          this.character?.triggerLandSquash?.(0.32 + impact * 0.68);
        }
        if (landedPlatform.bounceVelocity > 0) {
          this.jumper.applyBounce(s, landedPlatform.bounceVelocity);
          this.character?.triggerJumpLaunch?.();
          this.special.onPlayerLanded(landedPlatform, s);
        } else {
          this.audio?.playLand(impact, surface);
          this.special.onPlayerLanded(landedPlatform, s);
        }
      } else if (landedPlatform.bounceVelocity > 0) {
        this.jumper.applyBounce(s, landedPlatform.bounceVelocity);
        this.character?.triggerJumpLaunch?.();
        this.special.onPlayerLanded(landedPlatform, s);
      } else if (landedPlatform !== s.groundPlatform) {
        this.special.onPlayerLanded(landedPlatform, s);
      }
      s.groundPlatform = landedPlatform;
      s.fallStartY = s.position.y;
      s.fallDistance = 0;
      s.isFalling = false;
      s.isBalancing = Math.hypot(s.velocity.x, s.velocity.z) < 0.5 && this._checkNarrowEdgeBalance();
    } else if (!s.grounded) {
      s.groundPlatform = null;
      s.isBalancing = false;
      if (s.velocity.y < -1.0) {
        if (!s.isFalling) {
          s.fallStartY = Math.max(s.fallStartY, s.position.y);
        }
        s.fallDistance = Math.max(0, s.fallStartY - s.position.y);
        s.isFalling = s.fallDistance > 3.5;
      } else {
        s.fallStartY = Math.max(s.fallStartY, s.position.y);
        s.isFalling = false;
      }
    }

    // 7b. Update downward ground clearance for contact shadow
    s.groundBelowY = this._findGroundBelowY();

    // 8. Footstep cadence synchronized with walk / run / sprint / crouch speed & surface material
    const curHorizSpeed = Math.hypot(s.velocity.x, s.velocity.z);
    if (s.grounded && curHorizSpeed > 1.2 && !s.isSliding) {
      const cadence = s.isSprinting ? 1.85 : s.isCrouching ? 0.72 : (curHorizSpeed / 6.2);
      this._stepTimer -= dt * cadence;
      if (this._stepTimer <= 0) {
        this.audio?.playFootstep(s.surfaceMaterial);
        this._stepTimer = 0.34;
      }
    } else {
      this._stepTimer = 0.1;
    }

    // 9. Update wind sound volume based on altitude, gliding, wind volumes, and falling speed
    const altWind = THREE.MathUtils.clamp((s.position.y - 75) / 180, 0, 0.32);
    const fallWind = s.grounded ? 0 : THREE.MathUtils.clamp(Math.max(0, -s.velocity.y - 5.0) / 20.0, 0, 0.85);
    const glideWind = s.isGliding ? 0.36 + THREE.MathUtils.clamp(curHorizSpeed / 18, 0, 0.28) : 0;
    const volumeWind = inWindVolume ? 0.55 : 0;
    this.audio?.updateWind(Math.min(1, Math.max(altWind, fallWind, glideWind, volumeWind)));

    // 10. Safety floor recovery if player falls far outside the junkyard boundary
    if (s.position.y < -18) {
      return 'fell_out';
    }
    return 'ok';
  }

  _resolveCollisions() {
    const s = this.state;
    let groundedNow = false;
    let bestPlatform = null;
    let bestTopY = -Infinity;

    for (let i = 0; i < this.pm.platforms.length; i++) {
      const p = this.pm.platforms[i];
      if (!p.solid) continue;

      const topY = p.position.y + p.halfSize.y;
      const botY = p.position.y - p.halfSize.y;
      if (s.position.y > topY + 0.35 || s.position.y + this.height < botY - 0.1) {
        continue;
      }

      const dx = s.position.x - p.position.x;
      const dz = s.position.z - p.position.z;
      let lx = dx;
      let lz = dz;
      if (p.rotY !== 0) {
        const cos = Math.cos(-p.rotY);
        const sin = Math.sin(-p.rotY);
        lx = dx * cos - dz * sin;
        lz = dx * sin + dz * cos;
      }

      const hx = p.halfSize.x + this.radius;
      const hz = p.halfSize.z + this.radius;
      if (Math.abs(lx) > hx || Math.abs(lz) > hz) continue;

      const feetY = s.position.y;
      const headY = s.position.y + this.height;

      // Landing on top surface
      if (s.velocity.y <= 0.6 && feetY >= topY - 0.55 && feetY <= topY + 0.14) {
        if (topY > bestTopY) {
          bestTopY = topY;
          bestPlatform = p;
          groundedNow = true;
        }
        continue;
      }

      // Ceiling bump
      if (s.velocity.y > 0 && headY >= botY && headY <= botY + 0.45 && feetY < botY) {
        s.position.y = botY - this.height;
        s.velocity.y = 0;
        continue;
      }

      // Side wall push-out
      if (feetY < topY - 0.25 && headY > botY + 0.15) {
        const penX = hx - Math.abs(lx);
        const penZ = hz - Math.abs(lz);
        let pushLx = 0;
        let pushLz = 0;
        if (penX < penZ) {
          pushLx = lx >= 0 ? penX : -penX;
        } else {
          pushLz = lz >= 0 ? penZ : -penZ;
        }

        if (p.rotY !== 0) {
          const cos = Math.cos(p.rotY);
          const sin = Math.sin(p.rotY);
          s.position.x += pushLx * cos - pushLz * sin;
          s.position.z += pushLx * sin + pushLz * cos;
        } else {
          s.position.x += pushLx;
          s.position.z += pushLz;
        }
      }
    }

    if (groundedNow && bestPlatform) {
      s.position.y = bestTopY;
      s.velocity.y = 0;
      s.grounded = true;
      return bestPlatform;
    }

    s.grounded = false;
    return null;
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.MovementController = MovementController;
