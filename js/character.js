import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpLocalDelta = new THREE.Quaternion();
const _tmpFootL = new THREE.Vector3();
const _tmpFootR = new THREE.Vector3();

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(6, 12, 22, 0.62)');
  grad.addColorStop(0.55, 'rgba(6, 12, 22, 0.30)');
  grad.addColorStop(1, 'rgba(6, 12, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rigged 3D Humanoid Explorer Character.
 * Loads assets/models/explorer.glb (19-bone humanoid Skeleton + SkinnedMesh),
 * attaches deployable glider wings & scarf tails to the Chest bone, projects a
 * crisp landing contact shadow beneath the explorer, and drives all movement
 * states through AnimationStateMachine + THREE.AnimationMixer.
 */
export class ExplorerCharacter {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'ExplorerCharacter';

    // Default facing -Z (toward the opening climb)
    this.facingYaw = Math.PI;
    this.root.rotation.y = this.facingYaw;

    this.loaded = false;
    this.model = null;
    this.skeleton = null;
    this.bones = {};
    this.bindPose = null;
    this.stateMachine = null;

    this.animState = 'idle';
    this.animTime = 0;
    this.gliderOpen = 0;
    this.turnRate = 0;
    this.accelPitch = 0;
    this._footOffsetY = 0;

    this.gliderGroup = null;
    this.leftWing = null;
    this.rightWing = null;
    this.scarfTailPivot = null;

    // Grounded/airborne downward-projected contact shadow for landing depth perception
    const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.renderOrder = 2;
    this.contactShadow.visible = false;
    scene.add(this.contactShadow);

    scene.add(this.root);
  }

  async load() {
    if (this.loaded) return;
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('assets/models/explorer.glb');
    this.model = gltf.scene;
    this.model.name = 'ExplorerRiggedModel';

    this.bones = {};
    this.model.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false; // Prevent premature culling when skeleton animates
        if (obj.skeleton && !this.skeleton) {
          this.skeleton = obj.skeleton;
        }
      } else if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      if (obj.isBone) {
        this.bones[obj.name] = obj;
      }
    });

    this.root.add(this.model);
    this.root.updateMatrixWorld(true);

    // Build skeletal AnimationClips & AnimationStateMachine in model-local space
    const { buildExplorerAnimationClips, AnimationStateMachine } = window.Cloudbound;
    const { clips, bind } = buildExplorerAnimationClips(this.bones, this.model);
    this.bindPose = bind;
    this.stateMachine = new AnimationStateMachine(this.model, clips);

    // Attach deployable glider wings & scarf tails directly to the Chest bone
    this._attachAccessories();
    this.loaded = true;
  }

  _attachAccessories() {
    const chestBone = this.bones.Chest || this.bones.Spine || this.model;
    if (!chestBone) return;

    // Attach a neutral character-aligned mount on the Chest bone using bind-pose world orientation
    const chestMount = new THREE.Group();
    chestMount.name = 'ChestAccessoryMount';
    if (this.bindPose && this.bindPose.Chest) {
      // Cancel bone's internal bind orientation so +Z is forward and +Y is up inside chestMount
      chestMount.quaternion.copy(this.bindPose.Chest.worldQuat).invert();
    }
    chestBone.add(chestMount);

    // Fluttering explorer scarf tails
    const matPatchTeal = new THREE.MeshStandardMaterial({ color: 0x2f9492, roughness: 0.78, metalness: 0.04 });
    const matPatchRust = new THREE.MeshStandardMaterial({ color: 0xc4533e, roughness: 0.8, metalness: 0.04 });

    this.scarfTailPivot = new THREE.Group();
    this.scarfTailPivot.position.set(0.06, 0.21, -0.12);
    chestMount.add(this.scarfTailPivot);

    const tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.022), matPatchTeal);
    tail1.position.set(0, -0.11, -0.02);
    tail1.rotation.x = 0.22;
    tail1.castShadow = true;
    this.scarfTailPivot.add(tail1);

    const tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.19, 0.018), matPatchRust);
    tail2.position.set(-0.04, -0.09, -0.03);
    tail2.rotation.x = 0.30;
    tail2.rotation.z = -0.18;
    this.scarfTailPivot.add(tail2);

    // Deployable aerodynamic delta glider wings
    const matWingFabric = new THREE.MeshStandardMaterial({
      color: 0xf7b944,
      emissive: 0x522e04,
      emissiveIntensity: 0.22,
      roughness: 0.55,
      side: THREE.DoubleSide
    });
    const matWingTrim = new THREE.MeshStandardMaterial({ color: 0x253c54, roughness: 0.42, metalness: 0.45 });
    const matMagGlow = new THREE.MeshStandardMaterial({
      color: 0x62fff2,
      emissive: 0x26d9cc,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.2
    });

    this.gliderGroup = new THREE.Group();
    this.gliderGroup.position.set(0, 0.16, -0.25);
    chestMount.add(this.gliderGroup);

    const createWing = (dir) => {
      const pivot = new THREE.Group();
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.02, 1.44, 8), matWingTrim);
      spar.rotation.z = Math.PI / 2;
      spar.rotation.y = -dir * 0.22;
      spar.position.set(dir * 0.70, 0.02, -0.04);
      pivot.add(spar);

      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0.14);
      sailShape.lineTo(dir * 1.38, -0.18);
      sailShape.lineTo(dir * 1.20, -0.60);
      sailShape.lineTo(0, -0.50);
      sailShape.closePath();
      const sailGeo = new THREE.ExtrudeGeometry(sailShape, { depth: 0.02, bevelEnabled: false });
      const sail = new THREE.Mesh(sailGeo, matWingFabric);
      sail.rotation.x = Math.PI / 2;
      sail.position.set(0, 0.01, 0);
      sail.castShadow = true;
      pivot.add(sail);

      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.028, 0.40), matPatchTeal);
      tip.position.set(dir * 1.28, 0.01, -0.34);
      tip.rotation.y = -dir * 0.2;
      pivot.add(tip);

      const tipGlow = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), matMagGlow);
      tipGlow.position.set(dir * 1.40, 0.02, -0.21);
      pivot.add(tipGlow);

      return pivot;
    };

    this.leftWing = createWing(-1);
    this.rightWing = createWing(1);
    this.gliderGroup.add(this.leftWing, this.rightWing);
    this.gliderGroup.scale.set(0.01, 0.01, 0.01);
    this.gliderGroup.visible = false;
  }

  _applyAdditiveBoneEuler(boneName, rx, ry, rz) {
    const bone = this.bones[boneName];
    const bi = this.bindPose?.[boneName];
    if (!bone || !bi) return;
    _tmpEuler.set(rx, ry, rz, 'XYZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpLocalDelta.copy(bi.parentWorldQuatInv).multiply(_tmpQuat).multiply(bi.parentWorldQuat);
    bone.quaternion.premultiply(_tmpLocalDelta);
  }

  setFacingYaw(yaw) {
    this.facingYaw = yaw;
    this.root.rotation.y = yaw;
  }

  triggerLandSquash(strength = 1.0) {
    this.stateMachine?.triggerLanding(strength);
  }

  triggerJumpLaunch() {
    this.stateMachine?.triggerJumpStart();
  }

  triggerRespawn() {
    this.stateMachine?.triggerRespawn();
  }

  update(dt, state) {
    if (!this.root.visible) return;
    this.animTime += dt;

    const { position, velocity, grounded, isGliding, isClimbing, isMantling, isSprinting, isBraking, climbFaceYaw } = state;

    // 1. Smooth character rotation (aligns to ledge face during climb/mantle, or movement vector otherwise)
    const horizSpeed = Math.hypot(velocity.x, velocity.z);
    let yawDelta = 0;

    if ((isClimbing || isMantling) && Number.isFinite(climbFaceYaw)) {
      let diff = climbFaceYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const step = diff * (1 - Math.exp(-16 * dt));
      this.facingYaw += step;
    } else if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(velocity.x, velocity.z);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnSpeed = grounded ? 12.5 : 7.0;
      const step = diff * (1 - Math.exp(-turnSpeed * dt));
      this.facingYaw += step;
      yawDelta = dt > 0.0001 ? step / dt : 0;
    }

    this.turnRate = damp(this.turnRate, THREE.MathUtils.clamp(yawDelta, -5, 5), 10, dt);
    this.root.rotation.y = this.facingYaw;

    // 2. Step Skeletal AnimationStateMachine
    if (this.stateMachine) {
      this.stateMachine.update(dt, state);
      this.animState = this.stateMachine.currentState || 'idle';
    }

    // 3. Subtle additive dynamic posture (turn-banking, sprint tilt, braking lean, head look-into-turn)
    if (this.loaded && !isClimbing && !isMantling) {
      const bankAngle = THREE.MathUtils.clamp(-this.turnRate * 0.055, -0.22, 0.22);
      const targetPitch = isBraking ? -0.10 : isSprinting ? 0.07 : 0.0;
      this.accelPitch = damp(this.accelPitch, targetPitch, 9, dt);

      if (Math.abs(bankAngle) > 0.002 || Math.abs(this.accelPitch) > 0.002) {
        this._applyAdditiveBoneEuler('Spine', this.accelPitch, 0, bankAngle);
      }
      const headTurn = THREE.MathUtils.clamp(this.turnRate * 0.07, -0.24, 0.24);
      if (Math.abs(headTurn) > 0.004) {
        this._applyAdditiveBoneEuler('Head', 0, headTurn, 0);
      }
    }

    // Ground contact foot-sole alignment: measure lowest ankle bone and keep boot soles flush with platform top
    let targetFootOffset = 0.0;
    if (this.loaded && grounded && this.bones.LeftFoot && this.bones.RightFoot) {
      this.root.position.set(position.x, position.y, position.z);
      this.root.updateMatrixWorld(true);
      const lFootY = this.bones.LeftFoot.getWorldPosition(_tmpFootL).y;
      const rFootY = this.bones.RightFoot.getWorldPosition(_tmpFootR).y;
      // Ankle joint sits 0.11m above boot sole in bind pose
      const lowestSoleY = Math.min(lFootY, rFootY) - 0.11;
      const errorY = position.y - lowestSoleY;
      targetFootOffset = THREE.MathUtils.clamp(errorY, -0.08, 0.14);
    }
    this._footOffsetY = damp(this._footOffsetY, targetFootOffset, 22, dt);
    this.root.position.set(position.x, position.y + this._footOffsetY, position.z);

    // 3b. Update projected landing contact shadow beneath character
    if (this.contactShadow) {
      const groundBelowY = state.groundBelowY;
      if (Number.isFinite(groundBelowY) && !isClimbing && !isMantling) {
        const clearance = Math.max(0, position.y - groundBelowY);
        if (clearance < 14) {
          this.contactShadow.visible = true;
          this.contactShadow.position.set(position.x, groundBelowY + 0.025, position.z);
          const scale = THREE.MathUtils.lerp(1.05, 0.42, THREE.MathUtils.clamp(clearance / 12, 0, 1));
          this.contactShadow.scale.set(scale, scale, 1);
          this.contactShadow.material.opacity = THREE.MathUtils.lerp(0.62, 0.10, THREE.MathUtils.clamp(clearance / 12, 0, 1));
        } else {
          this.contactShadow.visible = false;
        }
      } else {
        this.contactShadow.visible = false;
      }
    }

    // 4. Glider wing unfold interpolation
    if (this.gliderGroup) {
      const targetGlider = isGliding ? 1 : 0;
      this.gliderOpen = damp(this.gliderOpen, targetGlider, 12, dt);
      if (this.gliderOpen > 0.02) {
        this.gliderGroup.visible = true;
        const s = THREE.MathUtils.lerp(0.05, 1.0, this.gliderOpen);
        this.gliderGroup.scale.set(s, s, s);
        const bank = THREE.MathUtils.clamp(-this.turnRate * 0.07, -0.24, 0.24);
        const flutter = Math.sin(this.animTime * 11) * 0.025;
        this.leftWing.rotation.z = -0.1 + bank + flutter;
        this.rightWing.rotation.z = 0.1 + bank - flutter;
      } else {
        this.gliderGroup.visible = false;
      }
    }

    // 5. Dynamic wind-reactive scarf tails
    if (this.scarfTailPivot) {
      const t = this.animTime;
      let scarfPitch = 0.14 + Math.sin(t * 2.8) * 0.07;
      let scarfRoll = Math.cos(t * 2.1) * 0.07;

      if (this.animState === 'falling') {
        const fallInt = THREE.MathUtils.clamp(-velocity.y / 18, 0.2, 1);
        scarfPitch = -0.85 - fallInt * 0.55 + Math.sin(t * 13) * 0.22;
        scarfRoll = Math.cos(t * 10) * 0.25;
      } else if (this.animState === 'glide') {
        scarfPitch = 1.35 + Math.sin(t * 16) * 0.14;
        scarfRoll = THREE.MathUtils.clamp(-this.turnRate * 0.12, -0.3, 0.3);
      } else if (horizSpeed > 1.0) {
        const speedNorm = THREE.MathUtils.clamp(horizSpeed / 10.5, 0, 1);
        scarfPitch = THREE.MathUtils.lerp(0.45, 1.25, speedNorm) + Math.sin(t * 14) * 0.15;
        scarfRoll = Math.cos(t * 11) * 0.14 - this.turnRate * 0.08;
      }

      this.scarfTailPivot.rotation.x = damp(this.scarfTailPivot.rotation.x, scarfPitch, 12, dt);
      this.scarfTailPivot.rotation.z = damp(this.scarfTailPivot.rotation.z, scarfRoll, 12, dt);
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.ExplorerCharacter = ExplorerCharacter;
