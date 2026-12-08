import * as THREE from 'three';

export class SpecialPlatformController {
  constructor(platformManager, audio) {
    this.pm = platformManager;
    this.audio = audio;
  }

  onPlayerLanded(platform, playerState) {
    if (!platform) return;

    if (platform.type === 'unstable' && !platform.triggered && !platform.broken) {
      platform.triggered = true;
      platform.stateTimer = 0;
      this.audio?.playCrumble();
    } else if ((platform.type === 'breakable' || platform.type === 'glass') && !platform.triggered && !platform.broken) {
      platform.triggered = true;
      platform.stateTimer = 0;
      this.audio?.playCrumble();
    } else if (platform.type === 'bounce' || platform.type === 'springboard') {
      platform.bounceAnim = 1.0;
    } else if (platform.type === 'mystery' && !platform.mysteryUsed) {
      platform.mysteryUsed = true;
      platform.stateTimer = 8.0; // cooldown before glowing again
      playerState.boostTimer = 7.0;
      this.audio?.playMystery();
    }
  }

  update(dt, elapsed, playerPos) {
    for (const p of this.pm.platforms) {
      p.prevPos.copy(p.position);
      p.prevRotY = p.rotY;

      // 1. Moving / Sliding / Balloon platforms (horizontal, vertical, or diagonal)
      if (p.type === 'moving' || p.type === 'balloon' || p.type === 'sliding') {
        const amp = p.params.amp || [3, 0, 0];
        const speed = p.params.speed || (p.type === 'sliding' ? 1.45 : 1.1);
        const phase = p.params.phase || 0;
        let s = Math.sin(elapsed * speed + phase);
        if (p.type === 'sliding') {
          // Brisk glide with brief endpoint dwell so sliding blocks feel mechanical and readable
          s = Math.tanh(s * 1.65) / Math.tanh(1.65);
        }
        p.position.set(
          p.basePos.x + amp[0] * s,
          p.basePos.y + amp[1] * s,
          p.basePos.z + amp[2] * s
        );
      }

      // 2. Rotating platforms (rotates around Y axis)
      if (p.type === 'rotating') {
        const rotSpeed = p.params.rotSpeed || 0.75;
        p.rotY += rotSpeed * dt;
        p.group.rotation.y = p.rotY;
      }

      // 3. Swinging platforms (suspended pendulum arc)
      if (p.type === 'swinging') {
        const radius = p.params.radius || 4.0;
        const speed = p.params.speed || 1.25;
        const phase = p.params.phase || 0;
        const axis = p.params.axis || 'x';
        const angle = Math.sin(elapsed * speed + phase) * 0.72;
        const dx = Math.sin(angle) * radius;
        const dy = (1 - Math.cos(angle)) * radius * 0.35;
        if (axis === 'x') {
          p.position.set(p.basePos.x + dx, p.basePos.y + dy, p.basePos.z);
        } else {
          p.position.set(p.basePos.x, p.basePos.y + dy, p.basePos.z + dx);
        }
      }

      // 4. Unstable platforms (shake then drop, then respawn)
      if (p.type === 'unstable') {
        if (p.triggered && !p.broken) {
          p.stateTimer += dt;
          const shakeDelay = p.params.delay || 1.05;
          if (p.stateTimer < shakeDelay) {
            const mag = 0.08 * (p.stateTimer / shakeDelay);
            p.position.set(
              p.basePos.x + Math.sin(elapsed * 45) * mag,
              p.basePos.y,
              p.basePos.z + Math.cos(elapsed * 42) * mag
            );
          } else {
            p.broken = true;
            p.solid = false;
            p.respawnTimer = 4.2;
          }
        } else if (p.broken) {
          p.position.y -= 11.0 * dt;
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.broken = false;
            p.triggered = false;
            p.solid = true;
            p.position.copy(p.basePos);
          }
        }
      }

      // 5. Breakable & Fragile Glass platforms (crack/flicker then shatter, respawn after delay)
      if (p.type === 'breakable' || p.type === 'glass') {
        if (p.triggered && !p.broken) {
          p.stateTimer += dt;
          const delay = p.params.delay || (p.type === 'glass' ? 0.9 : 0.85);
          const jitter = p.type === 'glass' ? 0.045 : 0.06;
          p.position.x = p.basePos.x + Math.sin(elapsed * 58) * jitter;
          if (p.type === 'glass') {
            const pulse = Math.sin(elapsed * 32) > 0 ? 1.0 : 0.48;
            this.pm._setGroupOpacity(p.group, pulse);
          }
          if (p.stateTimer >= delay) {
            p.broken = true;
            p.solid = false;
            p.group.visible = false;
            p.respawnTimer = p.type === 'glass' ? 4.2 : 4.5;
          }
        } else if (p.broken) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.broken = false;
            p.triggered = false;
            p.solid = true;
            p.group.visible = true;
            p.position.copy(p.basePos);
            if (p.type === 'glass') {
              this.pm._setGroupOpacity(p.group, 1.0);
            }
          }
        }
      }

      // 6. Temporary platforms (cycle solid / vanished on a predictable rhythm)
      if (p.type === 'temporary') {
        const period = p.params.period || 5.2;
        const phase = p.params.phase || 0;
        const cycle = ((elapsed + phase) % period) / period;
        if (cycle < 0.62) {
          p.solid = true;
          p.group.visible = true;
          // Warning flicker before disappearing
          const warn = cycle > 0.48 ? (Math.sin(elapsed * 26) > 0 ? 1.0 : 0.45) : 1.0;
          this.pm._setGroupOpacity(p.group, warn);
        } else {
          p.solid = false;
          p.group.visible = false;
        }
      }

      // 7. Hidden platforms (reveal smoothly when player comes within 9m)
      if (p.type === 'hidden') {
        const dist = p.position.distanceTo(playerPos);
        const targetAlpha = dist < 9.5 ? 0.92 : 0.1;
        p.hiddenAlpha += (targetAlpha - p.hiddenAlpha) * Math.min(1, dt * 6);
        this.pm._setGroupOpacity(p.group, p.hiddenAlpha);
        p.solid = p.hiddenAlpha > 0.25;
      }

      // 8. Bounce / Springboard squash animation
      if (p.bounceAnim > 0) {
        p.bounceAnim = Math.max(0, p.bounceAnim - dt * 5.0);
        const s = 1 + Math.sin(p.bounceAnim * Math.PI) * 0.22;
        p.visual.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      } else if (p.visual.scale.y !== 1) {
        p.visual.scale.set(1, 1, 1);
      }

      // 9. Mystery platform recharge & subtle emissive shimmer
      if (p.type === 'mystery') {
        if (p.mysteryUsed) {
          p.stateTimer -= dt;
          if (p.stateTimer <= 0) p.mysteryUsed = false;
        }
        const bob = Math.sin(elapsed * 3.2 + p.id) * 0.08;
        p.visual.position.y = bob;
      }

      p.deltaPos.subVectors(p.position, p.prevPos);
      p.deltaRotY = p.rotY - p.prevRotY;
    }

    // Animate wind volumes & rotating fans
    for (const v of this.pm.volumes) {
      if (v.group.userData.fanHub) {
        v.group.userData.fanHub.rotation.x += dt * 11;
      }
      for (const s of v.streaks) {
        if (v.kind === 'fan') {
          const dir = v.force.x >= 0 ? 1 : -1;
          s.position.x += dir * dt * 12;
          if (Math.abs(s.position.x) > v.halfSize.x) {
            s.position.x = -dir * v.halfSize.x;
          }
        } else {
          s.position.y += dt * 11;
          if (s.position.y > v.halfSize.y) {
            s.position.y = -v.halfSize.y;
          }
        }
      }
    }

    // Animate swinging pendulum hazards
    for (const h of this.pm.hazards) {
      const angle = Math.sin(elapsed * h.speed + h.phase) * h.maxAngle;
      if (h.axis === 'z') {
        h.arm.rotation.z = angle;
      } else {
        h.arm.rotation.x = angle;
      }
      h.bob.getWorldPosition(h.worldBobPos);
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.SpecialPlatformController = SpecialPlatformController;
