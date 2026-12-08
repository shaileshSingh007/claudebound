import * as THREE from 'three';

export class CheckpointManager {
  constructor(scene, checkpointDefs, audio) {
    this.scene = scene;
    this.audio = audio;
    this.spawnBase = new THREE.Vector3(0, 0.2, 0);
    this.checkpoints = [];
    this.activeCheckpoint = null;

    this._buildCheckpoints(checkpointDefs);
  }

  _buildCheckpoints(defs) {
    for (const def of defs) {
      const group = new THREE.Group();
      group.position.copy(def.pos);

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xf5b942,
        emissive: 0xd98a1a,
        emissiveIntensity: 0.75,
        roughness: 0.3
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 10, 24), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.14;
      group.add(ring);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffd266,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      // Bright vertical light beam shooting into the sky
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.9, 55, 12, 1, true), coreMat);
      beam.position.y = 27.5;
      group.add(beam);

      // Floating beacon diamond
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ringMat);
      crystal.position.y = 1.9;
      group.add(crystal);

      // Rising activation pulse ring
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0x62fff2,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const pulseRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.85, 28), pulseMat);
      pulseRing.rotation.x = -Math.PI / 2;
      pulseRing.position.y = 0.2;
      pulseRing.visible = false;
      group.add(pulseRing);

      this.scene.add(group);
      this.checkpoints.push({
        id: def.id,
        name: def.name,
        position: def.pos.clone(),
        activated: false,
        pulseTimer: 0,
        group,
        ring,
        beam,
        crystal,
        pulseRing,
        pulseMat,
        ringMat,
        coreMat
      });
    }
  }

  update(dt, elapsed, playerPos) {
    let newlyActivated = null;

    for (const cp of this.checkpoints) {
      cp.crystal.rotation.y += dt * (cp.activated ? 2.2 : 1.0);
      cp.crystal.position.y = 1.9 + Math.sin(elapsed * 2.5 + cp.id) * 0.2;
      cp.beam.material.opacity = (cp.activated ? 0.34 : 0.22) + Math.sin(elapsed * 3.0 + cp.id) * 0.06;

      if (cp.pulseTimer > 0) {
        cp.pulseTimer = Math.max(0, cp.pulseTimer - dt);
        const t = 1 - cp.pulseTimer / 1.1;
        cp.pulseRing.visible = true;
        const s = 1 + t * 2.6;
        cp.pulseRing.scale.set(s, s, 1);
        cp.pulseRing.position.y = 0.2 + t * 5.2;
        cp.pulseMat.opacity = (1 - t) * 0.8;
        if (cp.pulseTimer <= 0) {
          cp.pulseRing.visible = false;
        }
      }

      if (!cp.activated) {
        const dx = playerPos.x - cp.position.x;
        const dz = playerPos.z - cp.position.z;
        const dy = Math.abs(playerPos.y - cp.position.y);
        if (dx * dx + dz * dz < 2.6 * 2.6 && dy < 2.4) {
          this.activate(cp);
          newlyActivated = cp;
        }
      }
    }

    return newlyActivated;
  }

  activate(cp, silent = false) {
    cp.activated = true;
    cp.ringMat.color.setHex(0x4de3d6);
    cp.ringMat.emissive.setHex(0x1ea89c);
    cp.coreMat.color.setHex(0x4de3d6);
    if (!this.activeCheckpoint || cp.id >= this.activeCheckpoint.id) {
      this.activeCheckpoint = cp;
    }
    if (!silent) {
      cp.pulseTimer = 1.1;
      this.audio?.playCheckpoint();
    }
  }

  activateById(id) {
    for (const cp of this.checkpoints) {
      if (cp.id <= id) {
        this.activate(cp, true);
      }
    }
  }

  getRespawnPosition() {
    if (this.activeCheckpoint) {
      return this.activeCheckpoint.position.clone().add(new THREE.Vector3(0, 0.5, 0));
    }
    return this.spawnBase.clone();
  }

  getActiveInfo() {
    if (!this.activeCheckpoint) {
      return { id: 0, name: 'Base Camp', height: 0, active: false };
    }
    return {
      id: this.activeCheckpoint.id,
      name: this.activeCheckpoint.name,
      height: Math.round(this.activeCheckpoint.position.y),
      active: true
    };
  }

  resetAll() {
    this.activeCheckpoint = null;
    for (const cp of this.checkpoints) {
      cp.activated = false;
      cp.ringMat.color.setHex(0xf5b942);
      cp.ringMat.emissive.setHex(0xd98a1a);
      cp.coreMat.color.setHex(0xffd266);
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.CheckpointManager = CheckpointManager;
