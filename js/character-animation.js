import * as THREE from 'three';

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _qChar = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();

/**
 * Captures each bone's bind-pose local and world transforms so we can author
 * intuitive character-space Euler rotations (+X forward pitch, +Y yaw left, +Z roll right)
 * that convert accurately into each bone's local quaternion space regardless of Blender roll.
 */
export function captureBindPose(bones, modelRoot = null) {
  const bind = {};
  const rootQuatInv = new THREE.Quaternion();
  if (modelRoot) {
    modelRoot.updateMatrixWorld(true);
    modelRoot.getWorldQuaternion(rootQuatInv).invert();
  }
  for (const [name, bone] of Object.entries(bones)) {
    bone.updateMatrixWorld(true);
    const parentWorldQuat = new THREE.Quaternion();
    if (bone.parent) {
      bone.parent.getWorldQuaternion(parentWorldQuat);
      if (modelRoot) parentWorldQuat.premultiply(rootQuatInv);
    }
    const worldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(worldQuat);
    if (modelRoot) worldQuat.premultiply(rootQuatInv);

    bind[name] = {
      localPos: bone.position.clone(),
      localQuat: bone.quaternion.clone(),
      parentWorldQuat,
      parentWorldQuatInv: parentWorldQuat.clone().invert(),
      worldQuat
    };
  }
  return bind;
}

/**
 * Converts character-space Euler delta (rx, ry, rz) into a bone's local quaternion.
 * Character space: +Z forward, +Y up, +X character-left.
 *   +rx: pitch forward (torso leans forward, knee bends back, arm swings back)
 *   -rx: pitch back (arm/thigh swings forward, elbow bends forward)
 *   +ry: yaw left
 *   +rz: roll right (tilt right / abduct right arm)
 */
export function charEulerToBoneQuat(bindInfo, rx = 0, ry = 0, rz = 0) {
  _euler.set(rx, ry, rz, 'XYZ');
  _qChar.setFromEuler(_euler);
  // localDelta = inv(parentWorld) * qChar * parentWorld
  _qTmp.copy(bindInfo.parentWorldQuatInv).multiply(_qChar).multiply(bindInfo.parentWorldQuat);
  return _qTmp.multiply(bindInfo.localQuat).clone();
}

/**
 * Helper to build a THREE.AnimationClip from a compact keyframe table.
 * keyframes: Array of { t: seconds, hipsOffset?: [x,y,z], bones: { BoneName: [rx, ry, rz] } }
 */
function buildClip(name, duration, bind, boneNames, keyframes) {
  const tracks = [];
  const times = keyframes.map((k) => k.t);

  // Hips position track (additive offset on top of bind localPos)
  const hasHipsOffset = keyframes.some((k) => k.hipsOffset);
  if (hasHipsOffset && bind.Hips) {
    const posValues = [];
    const base = bind.Hips.localPos;
    for (const kf of keyframes) {
      const off = kf.hipsOffset || [0, 0, 0];
      posValues.push(base.x + off[0], base.y + off[1], base.z + off[2]);
    }
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, posValues));
  }

  // Bone quaternion tracks
  for (const bName of boneNames) {
    if (!bind[bName]) continue;
    const quatValues = [];
    for (const kf of keyframes) {
      const rot = (kf.bones && kf.bones[bName]) || [0, 0, 0];
      const q = charEulerToBoneQuat(bind[bName], rot[0], rot[1], rot[2]);
      quatValues.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bName}.quaternion`, times, quatValues));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Generates the full library of skeletal AnimationClips for the rigged Explorer.
 */
export function buildExplorerAnimationClips(bones, modelRoot = null) {
  const bind = captureBindPose(bones, modelRoot);
  const allBones = [
    'Hips', 'Spine', 'Chest', 'Neck', 'Head',
    'LeftShoulder', 'LeftUpperArm', 'LeftForearm', 'LeftHand',
    'RightShoulder', 'RightUpperArm', 'RightForearm', 'RightHand',
    'LeftThigh', 'LeftShin', 'LeftFoot',
    'RightThigh', 'RightShin', 'RightFoot'
  ].filter((n) => Boolean(bind[n]));

  const clips = {};

  // ---------------------------------------------------------------------------
  // 1. IDLE (2.8s loop — relaxed breathing, subtle weight shift, natural arms & look)
  // ---------------------------------------------------------------------------
  clips.idle = buildClip('idle', 2.8, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, 0.0, 0],
      bones: {
        Hips: [0, 0, 0.02],
        Spine: [0.03, 0.02, -0.02],
        Chest: [0.02, 0.02, 0],
        Head: [-0.02, 0.08, 0],
        LeftUpperArm: [0.04, 0, 0.14],
        LeftForearm: [-0.24, 0, 0],
        RightUpperArm: [-0.02, 0, -0.14],
        RightForearm: [-0.20, 0, 0],
        LeftThigh: [-0.06, 0, 0.03],
        LeftShin: [0.10, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [0.04, 0, -0.03],
        RightShin: [0.06, 0, 0],
        RightFoot: [-0.10, 0, 0]
      }
    },
    {
      t: 0.7,
      hipsOffset: [0.01, 0.014, 0],
      bones: {
        Hips: [0, 0.02, 0.03],
        Spine: [0.01, 0.03, -0.02],
        Chest: [-0.01, 0.03, 0],
        Head: [-0.04, 0.12, 0.02],
        LeftUpperArm: [0.02, 0, 0.17],
        LeftForearm: [-0.28, 0, 0],
        RightUpperArm: [0.02, 0, -0.17],
        RightForearm: [-0.24, 0, 0],
        LeftThigh: [-0.04, 0, 0.03],
        LeftShin: [0.07, 0, 0],
        LeftFoot: [-0.03, 0, 0],
        RightThigh: [0.03, 0, -0.03],
        RightShin: [0.05, 0, 0],
        RightFoot: [-0.08, 0, 0]
      }
    },
    {
      t: 1.4,
      hipsOffset: [-0.008, -0.006, 0],
      bones: {
        Hips: [0, -0.02, -0.025],
        Spine: [0.04, -0.02, 0.02],
        Chest: [0.03, -0.03, 0],
        Head: [0.01, -0.09, -0.01],
        LeftUpperArm: [-0.02, 0, 0.13],
        LeftForearm: [-0.22, 0, 0],
        RightUpperArm: [0.04, 0, -0.13],
        RightForearm: [-0.26, 0, 0],
        LeftThigh: [-0.07, 0, 0.03],
        LeftShin: [0.12, 0, 0],
        LeftFoot: [-0.05, 0, 0],
        RightThigh: [0.05, 0, -0.03],
        RightShin: [0.08, 0, 0],
        RightFoot: [-0.13, 0, 0]
      }
    },
    {
      t: 2.1,
      hipsOffset: [0, 0.012, 0],
      bones: {
        Hips: [0, -0.01, -0.01],
        Spine: [0.01, -0.01, 0.01],
        Chest: [0.0, -0.01, 0],
        Head: [-0.03, -0.04, 0],
        LeftUpperArm: [0.03, 0, 0.16],
        LeftForearm: [-0.26, 0, 0],
        RightUpperArm: [0.0, 0, -0.16],
        RightForearm: [-0.22, 0, 0],
        LeftThigh: [-0.05, 0, 0.03],
        LeftShin: [0.08, 0, 0],
        LeftFoot: [-0.03, 0, 0],
        RightThigh: [0.03, 0, -0.03],
        RightShin: [0.05, 0, 0],
        RightFoot: [-0.08, 0, 0]
      }
    },
    {
      t: 2.8,
      hipsOffset: [0, 0.0, 0],
      bones: {
        Hips: [0, 0, 0.02],
        Spine: [0.03, 0.02, -0.02],
        Chest: [0.02, 0.02, 0],
        Head: [-0.02, 0.08, 0],
        LeftUpperArm: [0.04, 0, 0.14],
        LeftForearm: [-0.24, 0, 0],
        RightUpperArm: [-0.02, 0, -0.14],
        RightForearm: [-0.20, 0, 0],
        LeftThigh: [-0.06, 0, 0.03],
        LeftShin: [0.10, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [0.04, 0, -0.03],
        RightShin: [0.06, 0, 0],
        RightFoot: [-0.10, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 2. WALK (0.88s loop — upright grounded alternating stride, heel-toe, arm swing)
  // ---------------------------------------------------------------------------
  const wT = 0.88;
  clips.walk = buildClip('walk', wT, bind, allBones, [
    {
      // Contact: Left forward, Right back
      t: 0.0,
      hipsOffset: [0, -0.028, 0],
      bones: {
        Hips: [0.01, -0.10, -0.03],
        Spine: [0.02, 0.07, 0.02],
        Chest: [0.01, 0.09, 0.01],
        Head: [-0.03, -0.06, 0],
        LeftUpperArm: [0.42, 0, 0.12],
        LeftForearm: [-0.30, 0, 0],
        RightUpperArm: [-0.45, 0, -0.12],
        RightForearm: [-0.52, 0, 0],
        LeftThigh: [-0.52, 0, 0],
        LeftShin: [0.18, 0, 0],
        LeftFoot: [-0.14, 0, 0],
        RightThigh: [0.44, 0, 0],
        RightShin: [0.32, 0, 0],
        RightFoot: [0.22, 0, 0]
      }
    },
    {
      // Passing: Left planted, Right swinging forward
      t: wT * 0.25,
      hipsOffset: [0, 0.022, 0],
      bones: {
        Hips: [0.01, 0.0, 0.04],
        Spine: [0.02, 0.0, -0.03],
        Chest: [0.01, 0.0, -0.01],
        Head: [-0.03, 0, 0],
        LeftUpperArm: [0.04, 0, 0.13],
        LeftForearm: [-0.36, 0, 0],
        RightUpperArm: [-0.04, 0, -0.13],
        RightForearm: [-0.36, 0, 0],
        LeftThigh: [-0.06, 0, 0],
        LeftShin: [0.12, 0, 0],
        LeftFoot: [-0.06, 0, 0],
        RightThigh: [-0.22, 0, 0],
        RightShin: [0.82, 0, 0],
        RightFoot: [-0.12, 0, 0]
      }
    },
    {
      // Contact: Right forward, Left back
      t: wT * 0.5,
      hipsOffset: [0, -0.028, 0],
      bones: {
        Hips: [0.01, 0.10, 0.03],
        Spine: [0.02, -0.07, -0.02],
        Chest: [0.01, -0.09, -0.01],
        Head: [-0.03, 0.06, 0],
        LeftUpperArm: [-0.45, 0, 0.12],
        LeftForearm: [-0.52, 0, 0],
        RightUpperArm: [0.42, 0, -0.12],
        RightForearm: [-0.30, 0, 0],
        LeftThigh: [0.44, 0, 0],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [0.22, 0, 0],
        RightThigh: [-0.52, 0, 0],
        RightShin: [0.18, 0, 0],
        RightFoot: [-0.14, 0, 0]
      }
    },
    {
      // Passing: Right planted, Left swinging forward
      t: wT * 0.75,
      hipsOffset: [0, 0.022, 0],
      bones: {
        Hips: [0.01, 0.0, -0.04],
        Spine: [0.02, 0.0, 0.03],
        Chest: [0.01, 0.0, 0.01],
        Head: [-0.03, 0, 0],
        LeftUpperArm: [-0.04, 0, 0.13],
        LeftForearm: [-0.36, 0, 0],
        RightUpperArm: [0.04, 0, -0.13],
        RightForearm: [-0.36, 0, 0],
        LeftThigh: [-0.22, 0, 0],
        LeftShin: [0.82, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightThigh: [-0.06, 0, 0],
        RightShin: [0.12, 0, 0],
        RightFoot: [-0.06, 0, 0]
      }
    },
    {
      t: wT,
      hipsOffset: [0, -0.028, 0],
      bones: {
        Hips: [0.01, -0.10, -0.03],
        Spine: [0.02, 0.07, 0.02],
        Chest: [0.01, 0.09, 0.01],
        Head: [-0.03, -0.06, 0],
        LeftUpperArm: [0.42, 0, 0.12],
        LeftForearm: [-0.30, 0, 0],
        RightUpperArm: [-0.45, 0, -0.12],
        RightForearm: [-0.52, 0, 0],
        LeftThigh: [-0.52, 0, 0],
        LeftShin: [0.18, 0, 0],
        LeftFoot: [-0.14, 0, 0],
        RightThigh: [0.44, 0, 0],
        RightShin: [0.32, 0, 0],
        RightFoot: [0.22, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 3. RUN (0.62s loop — longer stride, subtle athletic lean, energetic arm pump)
  // ---------------------------------------------------------------------------
  const rT = 0.62;
  clips.run = buildClip('run', rT, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.045, 0],
      bones: {
        Hips: [0.03, -0.16, -0.05],
        Spine: [0.05, 0.12, 0.03],
        Chest: [0.04, 0.15, 0.02],
        Head: [-0.09, -0.10, 0],
        LeftUpperArm: [0.78, 0, 0.18],
        LeftForearm: [-0.95, 0, 0],
        RightUpperArm: [-0.82, 0, -0.18],
        RightForearm: [-1.25, 0, 0],
        LeftThigh: [-0.88, 0, 0],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightThigh: [0.72, 0, 0],
        RightShin: [0.78, 0, 0],
        RightFoot: [0.30, 0, 0]
      }
    },
    {
      t: rT * 0.25,
      hipsOffset: [0, 0.055, 0],
      bones: {
        Hips: [0.02, 0.0, 0.05],
        Spine: [0.04, 0.0, -0.04],
        Chest: [0.03, 0.0, -0.02],
        Head: [-0.07, 0, 0],
        LeftUpperArm: [0.05, 0, 0.20],
        LeftForearm: [-1.10, 0, 0],
        RightUpperArm: [-0.05, 0, -0.20],
        RightForearm: [-1.10, 0, 0],
        LeftThigh: [0.18, 0, 0],
        LeftShin: [0.22, 0, 0],
        LeftFoot: [0.25, 0, 0],
        RightThigh: [-0.52, 0, 0],
        RightShin: [1.32, 0, 0],
        RightFoot: [-0.08, 0, 0]
      }
    },
    {
      t: rT * 0.5,
      hipsOffset: [0, -0.045, 0],
      bones: {
        Hips: [0.03, 0.16, 0.05],
        Spine: [0.05, -0.12, -0.03],
        Chest: [0.04, -0.15, -0.02],
        Head: [-0.09, 0.10, 0],
        LeftUpperArm: [-0.82, 0, 0.18],
        LeftForearm: [-1.25, 0, 0],
        RightUpperArm: [0.78, 0, -0.18],
        RightForearm: [-0.95, 0, 0],
        LeftThigh: [0.72, 0, 0],
        LeftShin: [0.78, 0, 0],
        LeftFoot: [0.30, 0, 0],
        RightThigh: [-0.88, 0, 0],
        RightShin: [0.32, 0, 0],
        RightFoot: [-0.12, 0, 0]
      }
    },
    {
      t: rT * 0.75,
      hipsOffset: [0, 0.055, 0],
      bones: {
        Hips: [0.02, 0.0, -0.05],
        Spine: [0.04, 0.0, 0.04],
        Chest: [0.03, 0.0, 0.02],
        Head: [-0.07, 0, 0],
        LeftUpperArm: [-0.05, 0, 0.20],
        LeftForearm: [-1.10, 0, 0],
        RightUpperArm: [0.05, 0, -0.20],
        RightForearm: [-1.10, 0, 0],
        LeftThigh: [-0.52, 0, 0],
        LeftShin: [1.32, 0, 0],
        LeftFoot: [-0.08, 0, 0],
        RightThigh: [0.18, 0, 0],
        RightShin: [0.22, 0, 0],
        RightFoot: [0.25, 0, 0]
      }
    },
    {
      t: rT,
      hipsOffset: [0, -0.045, 0],
      bones: {
        Hips: [0.03, -0.16, -0.05],
        Spine: [0.05, 0.12, 0.03],
        Chest: [0.04, 0.15, 0.02],
        Head: [-0.09, -0.10, 0],
        LeftUpperArm: [0.78, 0, 0.18],
        LeftForearm: [-0.95, 0, 0],
        RightUpperArm: [-0.82, 0, -0.18],
        RightForearm: [-1.25, 0, 0],
        LeftThigh: [-0.88, 0, 0],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightThigh: [0.72, 0, 0],
        RightShin: [0.78, 0, 0],
        RightFoot: [0.30, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 4. SPRINT (0.46s loop — athletic forward lean, rapid stride, aggressive arm drive)
  // ---------------------------------------------------------------------------
  const sT = 0.46;
  clips.sprint = buildClip('sprint', sT, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.06, 0.02],
      bones: {
        Hips: [0.06, -0.22, -0.06],
        Spine: [0.08, 0.16, 0.04],
        Chest: [0.06, 0.20, 0.03],
        Head: [-0.15, -0.14, 0],
        LeftUpperArm: [1.05, 0, 0.22],
        LeftForearm: [-1.25, 0, 0],
        RightUpperArm: [-1.12, 0, -0.22],
        RightForearm: [-1.52, 0, 0],
        LeftThigh: [-1.15, 0, 0],
        LeftShin: [0.42, 0, 0],
        LeftFoot: [-0.10, 0, 0],
        RightThigh: [0.92, 0, 0],
        RightShin: [1.05, 0, 0],
        RightFoot: [0.38, 0, 0]
      }
    },
    {
      t: sT * 0.25,
      hipsOffset: [0, 0.072, 0.02],
      bones: {
        Hips: [0.05, 0.0, 0.06],
        Spine: [0.07, 0.0, -0.05],
        Chest: [0.05, 0.0, -0.03],
        Head: [-0.13, 0, 0],
        LeftUpperArm: [0.06, 0, 0.24],
        LeftForearm: [-1.35, 0, 0],
        RightUpperArm: [-0.06, 0, -0.24],
        RightForearm: [-1.35, 0, 0],
        LeftThigh: [0.28, 0, 0],
        LeftShin: [0.28, 0, 0],
        LeftFoot: [0.35, 0, 0],
        RightThigh: [-0.72, 0, 0],
        RightShin: [1.62, 0, 0],
        RightFoot: [-0.08, 0, 0]
      }
    },
    {
      t: sT * 0.5,
      hipsOffset: [0, -0.06, 0.02],
      bones: {
        Hips: [0.06, 0.22, 0.06],
        Spine: [0.08, -0.16, -0.04],
        Chest: [0.06, -0.20, -0.03],
        Head: [-0.15, 0.14, 0],
        LeftUpperArm: [-1.12, 0, 0.22],
        LeftForearm: [-1.52, 0, 0],
        RightUpperArm: [1.05, 0, -0.22],
        RightForearm: [-1.25, 0, 0],
        LeftThigh: [0.92, 0, 0],
        LeftShin: [1.05, 0, 0],
        LeftFoot: [0.38, 0, 0],
        RightThigh: [-1.15, 0, 0],
        RightShin: [0.42, 0, 0],
        RightFoot: [-0.10, 0, 0]
      }
    },
    {
      t: sT * 0.75,
      hipsOffset: [0, 0.072, 0.02],
      bones: {
        Hips: [0.05, 0.0, -0.06],
        Spine: [0.07, 0.0, 0.05],
        Chest: [0.05, 0.0, 0.03],
        Head: [-0.13, 0, 0],
        LeftUpperArm: [-0.06, 0, 0.24],
        LeftForearm: [-1.35, 0, 0],
        RightUpperArm: [0.06, 0, -0.24],
        RightForearm: [-1.35, 0, 0],
        LeftThigh: [-0.72, 0, 0],
        LeftShin: [1.62, 0, 0],
        LeftFoot: [-0.08, 0, 0],
        RightThigh: [0.28, 0, 0],
        RightShin: [0.28, 0, 0],
        RightFoot: [0.35, 0, 0]
      }
    },
    {
      t: sT,
      hipsOffset: [0, -0.06, 0.02],
      bones: {
        Hips: [0.06, -0.22, -0.06],
        Spine: [0.08, 0.16, 0.04],
        Chest: [0.06, 0.20, 0.03],
        Head: [-0.15, -0.14, 0],
        LeftUpperArm: [1.05, 0, 0.22],
        LeftForearm: [-1.25, 0, 0],
        RightUpperArm: [-1.12, 0, -0.22],
        RightForearm: [-1.52, 0, 0],
        LeftThigh: [-1.15, 0, 0],
        LeftShin: [0.42, 0, 0],
        LeftFoot: [-0.10, 0, 0],
        RightThigh: [0.92, 0, 0],
        RightShin: [1.05, 0, 0],
        RightFoot: [0.38, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 5. JUMP START (0.28s one-shot — knee-bend anticipation -> explosive push-off)
  // ---------------------------------------------------------------------------
  clips.jumpStart = buildClip('jumpStart', 0.28, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.14, -0.02],
      bones: {
        Hips: [0.10, 0, 0],
        Spine: [0.14, 0, 0],
        Chest: [0.10, 0, 0],
        Head: [-0.16, 0, 0],
        LeftUpperArm: [0.55, 0, 0.22],
        LeftForearm: [-0.65, 0, 0],
        RightUpperArm: [0.55, 0, -0.22],
        RightForearm: [-0.65, 0, 0],
        LeftThigh: [-0.62, 0, 0],
        LeftShin: [1.15, 0, 0],
        LeftFoot: [-0.45, 0, 0],
        RightThigh: [-0.58, 0, 0],
        RightShin: [1.10, 0, 0],
        RightFoot: [-0.42, 0, 0]
      }
    },
    {
      t: 0.12,
      hipsOffset: [0, 0.06, 0.02],
      bones: {
        Hips: [-0.04, 0.08, 0],
        Spine: [-0.04, 0.06, 0],
        Chest: [-0.04, 0.06, 0],
        Head: [-0.10, 0, 0],
        LeftUpperArm: [-0.85, 0, 0.30],
        LeftForearm: [-0.85, 0, 0],
        RightUpperArm: [-1.75, 0, -0.28],
        RightForearm: [-0.45, 0, 0],
        LeftThigh: [-0.95, 0, 0],
        LeftShin: [1.15, 0, 0],
        LeftFoot: [0.22, 0, 0],
        RightThigh: [0.35, 0, 0],
        RightShin: [0.20, 0, 0],
        RightFoot: [0.48, 0, 0]
      }
    },
    {
      t: 0.28,
      hipsOffset: [0, 0.04, 0],
      bones: {
        Hips: [0.04, 0.06, 0],
        Spine: [0.06, 0.04, 0],
        Chest: [0.04, 0.04, 0],
        Head: [-0.08, 0, 0],
        LeftUpperArm: [-0.72, 0, 0.36],
        LeftForearm: [-0.85, 0, 0],
        RightUpperArm: [-1.25, 0, -0.34],
        RightForearm: [-0.65, 0, 0],
        LeftThigh: [-0.82, 0, 0],
        LeftShin: [1.22, 0, 0],
        LeftFoot: [0.18, 0, 0],
        RightThigh: [-0.20, 0, 0],
        RightShin: [0.75, 0, 0],
        RightFoot: [0.25, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 6. JUMP LOOP (0.8s loop — athletic airborne tuck & balance)
  // ---------------------------------------------------------------------------
  clips.jumpLoop = buildClip('jumpLoop', 0.8, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, 0.02, 0],
      bones: {
        Hips: [0.05, 0.04, 0],
        Spine: [0.06, 0.04, 0],
        Chest: [0.05, 0.03, 0],
        Head: [-0.08, 0, 0],
        LeftUpperArm: [-0.78, 0, 0.42],
        LeftForearm: [-0.82, 0, 0],
        RightUpperArm: [-1.18, 0, -0.40],
        RightForearm: [-0.68, 0, 0],
        LeftThigh: [-0.80, 0, 0],
        LeftShin: [1.20, 0, 0],
        LeftFoot: [0.16, 0, 0],
        RightThigh: [-0.26, 0, 0],
        RightShin: [0.80, 0, 0],
        RightFoot: [0.22, 0, 0]
      }
    },
    {
      t: 0.4,
      hipsOffset: [0, 0.0, 0],
      bones: {
        Hips: [0.08, -0.02, 0],
        Spine: [0.08, -0.02, 0],
        Chest: [0.06, -0.02, 0],
        Head: [-0.04, 0, 0],
        LeftUpperArm: [-0.92, 0, 0.48],
        LeftForearm: [-0.75, 0, 0],
        RightUpperArm: [-1.05, 0, -0.46],
        RightForearm: [-0.76, 0, 0],
        LeftThigh: [-0.72, 0, 0],
        LeftShin: [1.12, 0, 0],
        LeftFoot: [0.18, 0, 0],
        RightThigh: [-0.36, 0, 0],
        RightShin: [0.92, 0, 0],
        RightFoot: [0.20, 0, 0]
      }
    },
    {
      t: 0.8,
      hipsOffset: [0, 0.02, 0],
      bones: {
        Hips: [0.05, 0.04, 0],
        Spine: [0.06, 0.04, 0],
        Chest: [0.05, 0.03, 0],
        Head: [-0.08, 0, 0],
        LeftUpperArm: [-0.78, 0, 0.42],
        LeftForearm: [-0.82, 0, 0],
        RightUpperArm: [-1.18, 0, -0.40],
        RightForearm: [-0.68, 0, 0],
        LeftThigh: [-0.80, 0, 0],
        LeftShin: [1.20, 0, 0],
        LeftFoot: [0.16, 0, 0],
        RightThigh: [-0.26, 0, 0],
        RightShin: [0.80, 0, 0],
        RightFoot: [0.22, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 7. LANDING (0.34s one-shot — knees bend, absorb impact, arms balance, recover)
  // ---------------------------------------------------------------------------
  clips.landing = buildClip('landing', 0.34, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.05, 0],
      bones: {
        Hips: [0.08, 0, 0],
        Spine: [0.10, 0, 0],
        Chest: [0.08, 0, 0],
        Head: [-0.10, 0, 0],
        LeftUpperArm: [-0.15, 0, 0.42],
        LeftForearm: [-0.55, 0, 0],
        RightUpperArm: [-0.15, 0, -0.42],
        RightForearm: [-0.55, 0, 0],
        LeftThigh: [-0.42, 0, 0],
        LeftShin: [0.84, 0, 0],
        LeftFoot: [-0.36, 0, 0],
        RightThigh: [-0.42, 0, 0],
        RightShin: [0.84, 0, 0],
        RightFoot: [-0.36, 0, 0]
      }
    },
    {
      t: 0.11,
      hipsOffset: [0, -0.24, -0.03],
      bones: {
        Hips: [0.14, 0, 0],
        Spine: [0.20, 0, 0],
        Chest: [0.16, 0, 0],
        Head: [-0.22, 0, 0],
        LeftUpperArm: [0.22, 0, 0.56],
        LeftForearm: [-0.72, 0, 0],
        RightUpperArm: [0.22, 0, -0.56],
        RightForearm: [-0.72, 0, 0],
        LeftThigh: [-0.78, 0, 0.05],
        LeftShin: [1.42, 0, 0],
        LeftFoot: [-0.54, 0, 0],
        RightThigh: [-0.74, 0, -0.05],
        RightShin: [1.38, 0, 0],
        RightFoot: [-0.52, 0, 0]
      }
    },
    {
      t: 0.34,
      hipsOffset: [0, 0.0, 0],
      bones: {
        Hips: [0.02, 0, 0],
        Spine: [0.03, 0, 0],
        Chest: [0.02, 0, 0],
        Head: [-0.02, 0, 0],
        LeftUpperArm: [0.04, 0, 0.15],
        LeftForearm: [-0.25, 0, 0],
        RightUpperArm: [0.04, 0, -0.15],
        RightForearm: [-0.25, 0, 0],
        LeftThigh: [-0.06, 0, 0],
        LeftShin: [0.10, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [-0.04, 0, 0],
        RightShin: [0.08, 0, 0],
        RightFoot: [-0.04, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 8. FALLING (0.72s loop — distinct gravity reaction, arms wide, legs pedaling)
  // ---------------------------------------------------------------------------
  const fT = 0.72;
  clips.falling = buildClip('falling', fT, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [-0.10, 0, 0.06],
        Spine: [-0.08, 0, -0.04],
        Chest: [-0.08, 0, -0.04],
        Head: [0.22, 0, 0],
        LeftUpperArm: [-1.95, 0, 0.72],
        LeftForearm: [-0.52, 0, 0],
        RightUpperArm: [-1.55, 0, -0.82],
        RightForearm: [-0.68, 0, 0],
        LeftThigh: [-0.62, 0, 0.08],
        LeftShin: [1.12, 0, 0],
        LeftFoot: [0.22, 0, 0],
        RightThigh: [-0.14, 0, -0.08],
        RightShin: [0.58, 0, 0],
        RightFoot: [0.30, 0, 0]
      }
    },
    {
      t: fT * 0.5,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [-0.10, 0, -0.06],
        Spine: [-0.08, 0, 0.04],
        Chest: [-0.08, 0, 0.04],
        Head: [0.26, 0, 0],
        LeftUpperArm: [-1.55, 0, 0.82],
        LeftForearm: [-0.68, 0, 0],
        RightUpperArm: [-1.95, 0, -0.72],
        RightForearm: [-0.52, 0, 0],
        LeftThigh: [-0.14, 0, 0.08],
        LeftShin: [0.58, 0, 0],
        LeftFoot: [0.30, 0, 0],
        RightThigh: [-0.62, 0, -0.08],
        RightShin: [1.12, 0, 0],
        RightFoot: [0.22, 0, 0]
      }
    },
    {
      t: fT,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [-0.10, 0, 0.06],
        Spine: [-0.08, 0, -0.04],
        Chest: [-0.08, 0, -0.04],
        Head: [0.22, 0, 0],
        LeftUpperArm: [-1.95, 0, 0.72],
        LeftForearm: [-0.52, 0, 0],
        RightUpperArm: [-1.55, 0, -0.82],
        RightForearm: [-0.68, 0, 0],
        LeftThigh: [-0.62, 0, 0.08],
        LeftShin: [1.12, 0, 0],
        LeftFoot: [0.22, 0, 0],
        RightThigh: [-0.14, 0, -0.08],
        RightShin: [0.58, 0, 0],
        RightFoot: [0.30, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 9. CLIMBING (0.68s loop — alternating arms & legs pulling up vertical face)
  // ---------------------------------------------------------------------------
  const clT = 0.68;
  clips.climbing = buildClip('climbing', clT, bind, allBones, [
    {
      // Left hand reaches high, Right leg drives up
      t: 0.0,
      hipsOffset: [0.02, -0.04, -0.04],
      bones: {
        Hips: [0.12, 0.08, -0.06],
        Spine: [0.10, -0.06, 0.05],
        Chest: [0.06, -0.08, 0.04],
        Head: [-0.42, 0, 0],
        LeftUpperArm: [-2.45, 0, 0.24],
        LeftForearm: [-0.45, 0, 0],
        RightUpperArm: [-1.25, 0, -0.32],
        RightForearm: [-1.25, 0, 0],
        LeftThigh: [-0.25, 0, 0.14],
        LeftShin: [0.42, 0, 0],
        LeftFoot: [-0.15, 0, 0],
        RightThigh: [-1.18, 0, -0.18],
        RightShin: [1.45, 0, 0],
        RightFoot: [-0.25, 0, 0]
      }
    },
    {
      // Right hand reaches high, Left leg drives up
      t: clT * 0.5,
      hipsOffset: [-0.02, -0.04, -0.04],
      bones: {
        Hips: [0.12, -0.08, 0.06],
        Spine: [0.10, 0.06, -0.05],
        Chest: [0.06, 0.08, -0.04],
        Head: [-0.42, 0, 0],
        LeftUpperArm: [-1.25, 0, 0.32],
        LeftForearm: [-1.25, 0, 0],
        RightUpperArm: [-2.45, 0, -0.24],
        RightForearm: [-0.45, 0, 0],
        LeftThigh: [-1.18, 0, 0.18],
        LeftShin: [1.45, 0, 0],
        LeftFoot: [-0.25, 0, 0],
        RightThigh: [-0.25, 0, -0.14],
        RightShin: [0.42, 0, 0],
        RightFoot: [-0.15, 0, 0]
      }
    },
    {
      t: clT,
      hipsOffset: [0.02, -0.04, -0.04],
      bones: {
        Hips: [0.12, 0.08, -0.06],
        Spine: [0.10, -0.06, 0.05],
        Chest: [0.06, -0.08, 0.04],
        Head: [-0.42, 0, 0],
        LeftUpperArm: [-2.45, 0, 0.24],
        LeftForearm: [-0.45, 0, 0],
        RightUpperArm: [-1.25, 0, -0.32],
        RightForearm: [-1.25, 0, 0],
        LeftThigh: [-0.25, 0, 0.14],
        LeftShin: [0.42, 0, 0],
        LeftFoot: [-0.15, 0, 0],
        RightThigh: [-1.18, 0, -0.18],
        RightShin: [1.45, 0, 0],
        RightFoot: [-0.25, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 10. MANTLING (0.52s one-shot — hands press ledge, chest over, step up cleanly)
  // ---------------------------------------------------------------------------
  clips.mantling = buildClip('mantling', 0.52, bind, allBones, [
    {
      // Hands planted on ledge, pulling chest up
      t: 0.0,
      hipsOffset: [0, -0.12, -0.06],
      bones: {
        Hips: [0.22, 0, 0],
        Spine: [0.22, 0, 0],
        Chest: [0.18, 0, 0],
        Head: [-0.36, 0, 0],
        LeftUpperArm: [-1.85, 0, 0.28],
        LeftForearm: [-1.15, 0, 0],
        RightUpperArm: [-1.85, 0, -0.28],
        RightForearm: [-1.15, 0, 0],
        LeftThigh: [-1.05, 0, 0.14],
        LeftShin: [1.45, 0, 0],
        LeftFoot: [-0.22, 0, 0],
        RightThigh: [-0.35, 0, -0.10],
        RightShin: [0.75, 0, 0],
        RightFoot: [0.15, 0, 0]
      }
    },
    {
      // Pressing down with palms, lead foot steps onto platform
      t: 0.26,
      hipsOffset: [0, -0.18, 0.02],
      bones: {
        Hips: [0.26, 0, 0],
        Spine: [0.28, 0, 0],
        Chest: [0.22, 0, 0],
        Head: [-0.38, 0, 0],
        LeftUpperArm: [-0.55, 0, 0.24],
        LeftForearm: [-0.55, 0, 0],
        RightUpperArm: [-0.55, 0, -0.24],
        RightForearm: [-0.55, 0, 0],
        LeftThigh: [-1.20, 0, 0.08],
        LeftShin: [1.55, 0, 0],
        LeftFoot: [-0.35, 0, 0],
        RightThigh: [-0.55, 0, -0.06],
        RightShin: [1.10, 0, 0],
        RightFoot: [-0.40, 0, 0]
      }
    },
    {
      // Rising smoothly to standing
      t: 0.52,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [0.04, 0, 0],
        Spine: [0.04, 0, 0],
        Chest: [0.03, 0, 0],
        Head: [-0.04, 0, 0],
        LeftUpperArm: [0.02, 0, 0.16],
        LeftForearm: [-0.28, 0, 0],
        RightUpperArm: [0.02, 0, -0.16],
        RightForearm: [-0.28, 0, 0],
        LeftThigh: [-0.08, 0, 0],
        LeftShin: [0.12, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [-0.06, 0, 0],
        RightShin: [0.10, 0, 0],
        RightFoot: [-0.04, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 11. CROUCH (2.2s loop — lowered center of gravity, balanced ready stance)
  // ---------------------------------------------------------------------------
  clips.crouch = buildClip('crouch', 2.2, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.26, -0.02],
      bones: {
        Hips: [0.10, 0, 0],
        Spine: [0.12, 0, 0],
        Chest: [0.08, 0, 0],
        Head: [-0.24, 0.04, 0],
        LeftUpperArm: [-0.22, 0, 0.24],
        LeftForearm: [-0.95, 0, 0],
        RightUpperArm: [-0.22, 0, -0.24],
        RightForearm: [-0.95, 0, 0],
        LeftThigh: [-0.95, 0, 0.08],
        LeftShin: [1.65, 0, 0],
        LeftFoot: [-0.68, 0, 0],
        RightThigh: [-0.88, 0, -0.08],
        RightShin: [1.56, 0, 0],
        RightFoot: [-0.66, 0, 0]
      }
    },
    {
      t: 1.1,
      hipsOffset: [0, -0.24, -0.02],
      bones: {
        Hips: [0.09, 0, 0],
        Spine: [0.10, 0, 0],
        Chest: [0.07, 0, 0],
        Head: [-0.20, -0.05, 0],
        LeftUpperArm: [-0.26, 0, 0.26],
        LeftForearm: [-0.98, 0, 0],
        RightUpperArm: [-0.26, 0, -0.26],
        RightForearm: [-0.98, 0, 0],
        LeftThigh: [-0.92, 0, 0.08],
        LeftShin: [1.60, 0, 0],
        LeftFoot: [-0.66, 0, 0],
        RightThigh: [-0.85, 0, -0.08],
        RightShin: [1.52, 0, 0],
        RightFoot: [-0.64, 0, 0]
      }
    },
    {
      t: 2.2,
      hipsOffset: [0, -0.26, -0.02],
      bones: {
        Hips: [0.10, 0, 0],
        Spine: [0.12, 0, 0],
        Chest: [0.08, 0, 0],
        Head: [-0.24, 0.04, 0],
        LeftUpperArm: [-0.22, 0, 0.24],
        LeftForearm: [-0.95, 0, 0],
        RightUpperArm: [-0.22, 0, -0.24],
        RightForearm: [-0.95, 0, 0],
        LeftThigh: [-0.95, 0, 0.08],
        LeftShin: [1.65, 0, 0],
        LeftFoot: [-0.68, 0, 0],
        RightThigh: [-0.88, 0, -0.08],
        RightShin: [1.56, 0, 0],
        RightFoot: [-0.66, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 12. CROUCH WALK (0.94s loop — low stealthy steps)
  // ---------------------------------------------------------------------------
  const cwT = 0.94;
  clips.crouchWalk = buildClip('crouchWalk', cwT, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.25, 0],
      bones: {
        Hips: [0.10, -0.10, -0.04],
        Spine: [0.12, 0.08, 0.03],
        Chest: [0.09, 0.08, 0.02],
        Head: [-0.26, -0.06, 0],
        LeftUpperArm: [0.12, 0, 0.26],
        LeftForearm: [-0.92, 0, 0],
        RightUpperArm: [-0.45, 0, -0.26],
        RightForearm: [-1.05, 0, 0],
        LeftThigh: [-1.12, 0, 0.06],
        LeftShin: [1.46, 0, 0],
        LeftFoot: [-0.34, 0, 0],
        RightThigh: [-0.52, 0, -0.06],
        RightShin: [1.42, 0, 0],
        RightFoot: [-0.52, 0, 0]
      }
    },
    {
      t: cwT * 0.5,
      hipsOffset: [0, -0.25, 0],
      bones: {
        Hips: [0.10, 0.10, 0.04],
        Spine: [0.12, -0.08, -0.03],
        Chest: [0.09, -0.08, -0.02],
        Head: [-0.26, 0.06, 0],
        LeftUpperArm: [-0.45, 0, 0.26],
        LeftForearm: [-1.05, 0, 0],
        RightUpperArm: [0.12, 0, -0.26],
        RightForearm: [-0.92, 0, 0],
        LeftThigh: [-0.52, 0, 0.06],
        LeftShin: [1.42, 0, 0],
        LeftFoot: [-0.52, 0, 0],
        RightThigh: [-1.12, 0, -0.06],
        RightShin: [1.46, 0, 0],
        RightFoot: [-0.34, 0, 0]
      }
    },
    {
      t: cwT,
      hipsOffset: [0, -0.25, 0],
      bones: {
        Hips: [0.10, -0.10, -0.04],
        Spine: [0.12, 0.08, 0.03],
        Chest: [0.09, 0.08, 0.02],
        Head: [-0.26, -0.06, 0],
        LeftUpperArm: [0.12, 0, 0.26],
        LeftForearm: [-0.92, 0, 0],
        RightUpperArm: [-0.45, 0, -0.26],
        RightForearm: [-1.05, 0, 0],
        LeftThigh: [-1.12, 0, 0.06],
        LeftShin: [1.46, 0, 0],
        LeftFoot: [-0.34, 0, 0],
        RightThigh: [-0.52, 0, -0.06],
        RightShin: [1.42, 0, 0],
        RightFoot: [-0.52, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 13. BALANCING (1.6s loop — narrow ledge balance with wide arms & gentle sway)
  // ---------------------------------------------------------------------------
  clips.balancing = buildClip('balancing', 1.6, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.03, 0],
      bones: {
        Hips: [0.06, 0, 0.06],
        Spine: [0.06, 0, -0.09],
        Chest: [0.04, 0, -0.08],
        Head: [0.08, 0, 0.08],
        LeftUpperArm: [-0.15, 0, 1.15],
        LeftForearm: [-0.28, 0, 0],
        RightUpperArm: [-0.15, 0, -1.35],
        RightForearm: [-0.24, 0, 0],
        LeftThigh: [-0.18, 0, 0.04],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.14, 0, 0],
        RightThigh: [-0.14, 0, -0.04],
        RightShin: [0.26, 0, 0],
        RightFoot: [-0.12, 0, 0]
      }
    },
    {
      t: 0.8,
      hipsOffset: [0, -0.03, 0],
      bones: {
        Hips: [0.06, 0, -0.06],
        Spine: [0.06, 0, 0.09],
        Chest: [0.04, 0, 0.08],
        Head: [0.08, 0, -0.08],
        LeftUpperArm: [-0.15, 0, 1.35],
        LeftForearm: [-0.24, 0, 0],
        RightUpperArm: [-0.15, 0, -1.15],
        RightForearm: [-0.28, 0, 0],
        LeftThigh: [-0.14, 0, 0.04],
        LeftShin: [0.26, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightThigh: [-0.18, 0, -0.04],
        RightShin: [0.32, 0, 0],
        RightFoot: [-0.14, 0, 0]
      }
    },
    {
      t: 1.6,
      hipsOffset: [0, -0.03, 0],
      bones: {
        Hips: [0.06, 0, 0.06],
        Spine: [0.06, 0, -0.09],
        Chest: [0.04, 0, -0.08],
        Head: [0.08, 0, 0.08],
        LeftUpperArm: [-0.15, 0, 1.15],
        LeftForearm: [-0.28, 0, 0],
        RightUpperArm: [-0.15, 0, -1.35],
        RightForearm: [-0.24, 0, 0],
        LeftThigh: [-0.18, 0, 0.04],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.14, 0, 0],
        RightThigh: [-0.14, 0, -0.04],
        RightShin: [0.26, 0, 0],
        RightFoot: [-0.12, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 14. GLIDE (1.2s loop — aerodynamic forward tilt gripping glider rig)
  // ---------------------------------------------------------------------------
  clips.glide = buildClip('glide', 1.2, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, 0.04, 0],
      bones: {
        Hips: [0.26, 0, 0],
        Spine: [0.16, 0, 0],
        Chest: [0.12, 0, 0],
        Head: [-0.42, 0, 0],
        LeftUpperArm: [-1.75, 0, 0.58],
        LeftForearm: [-0.38, 0, 0],
        RightUpperArm: [-1.75, 0, -0.58],
        RightForearm: [-0.38, 0, 0],
        LeftThigh: [0.28, 0, 0.05],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [0.42, 0, 0],
        RightThigh: [0.36, 0, -0.05],
        RightShin: [0.38, 0, 0],
        RightFoot: [0.42, 0, 0]
      }
    },
    {
      t: 0.6,
      hipsOffset: [0, 0.06, 0],
      bones: {
        Hips: [0.24, 0, 0],
        Spine: [0.15, 0, 0],
        Chest: [0.11, 0, 0],
        Head: [-0.38, 0, 0],
        LeftUpperArm: [-1.72, 0, 0.62],
        LeftForearm: [-0.35, 0, 0],
        RightUpperArm: [-1.72, 0, -0.62],
        RightForearm: [-0.35, 0, 0],
        LeftThigh: [0.36, 0, 0.05],
        LeftShin: [0.38, 0, 0],
        LeftFoot: [0.42, 0, 0],
        RightThigh: [0.28, 0, -0.05],
        RightShin: [0.32, 0, 0],
        RightFoot: [0.42, 0, 0]
      }
    },
    {
      t: 1.2,
      hipsOffset: [0, 0.04, 0],
      bones: {
        Hips: [0.26, 0, 0],
        Spine: [0.16, 0, 0],
        Chest: [0.12, 0, 0],
        Head: [-0.42, 0, 0],
        LeftUpperArm: [-1.75, 0, 0.58],
        LeftForearm: [-0.38, 0, 0],
        RightUpperArm: [-1.75, 0, -0.58],
        RightForearm: [-0.38, 0, 0],
        LeftThigh: [0.28, 0, 0.05],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [0.42, 0, 0],
        RightThigh: [0.36, 0, -0.05],
        RightShin: [0.38, 0, 0],
        RightFoot: [0.42, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 15. VICTORY (1.0s loop — joyful summit celebration)
  // ---------------------------------------------------------------------------
  clips.victory = buildClip('victory', 1.0, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [0, 0, 0],
        Spine: [-0.04, 0, 0],
        Chest: [-0.04, 0, 0],
        Head: [-0.10, 0, 0],
        LeftUpperArm: [-2.65, 0, 0.35],
        LeftForearm: [-0.32, 0, 0],
        RightUpperArm: [-2.45, 0, -0.35],
        RightForearm: [-0.36, 0, 0],
        LeftThigh: [-0.08, 0, 0],
        LeftShin: [0.14, 0, 0],
        RightThigh: [-0.08, 0, 0],
        RightShin: [0.14, 0, 0]
      }
    },
    {
      t: 0.5,
      hipsOffset: [0, 0.14, 0],
      bones: {
        Hips: [0, 0, 0],
        Spine: [-0.06, 0, 0],
        Chest: [-0.06, 0, 0],
        Head: [-0.14, 0, 0],
        LeftUpperArm: [-2.45, 0, 0.42],
        LeftForearm: [-0.36, 0, 0],
        RightUpperArm: [-2.75, 0, -0.42],
        RightForearm: [-0.28, 0, 0],
        LeftThigh: [-0.28, 0, 0],
        LeftShin: [0.54, 0, 0],
        RightThigh: [-0.28, 0, 0],
        RightShin: [0.54, 0, 0]
      }
    },
    {
      t: 1.0,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [0, 0, 0],
        Spine: [-0.04, 0, 0],
        Chest: [-0.04, 0, 0],
        Head: [-0.10, 0, 0],
        LeftUpperArm: [-2.65, 0, 0.35],
        LeftForearm: [-0.32, 0, 0],
        RightUpperArm: [-2.45, 0, -0.35],
        RightForearm: [-0.36, 0, 0],
        LeftThigh: [-0.08, 0, 0],
        LeftShin: [0.14, 0, 0],
        RightThigh: [-0.08, 0, 0],
        RightShin: [0.14, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 16. HARD LANDING (0.48s one-shot — deep impact absorb, arms brace, recover)
  // ---------------------------------------------------------------------------
  clips.hardLanding = buildClip('hardLanding', 0.48, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.08, 0],
      bones: {
        Hips: [0.14, 0, 0],
        Spine: [0.18, 0, 0],
        Chest: [0.14, 0, 0],
        Neck: [-0.08, 0, 0],
        Head: [-0.14, 0, 0],
        LeftShoulder: [0, 0, 0.08],
        RightShoulder: [0, 0, -0.08],
        LeftUpperArm: [-0.25, 0, 0.55],
        LeftForearm: [-0.65, 0, 0],
        RightUpperArm: [-0.25, 0, -0.55],
        RightForearm: [-0.65, 0, 0],
        LeftThigh: [-0.55, 0, 0.08],
        LeftShin: [1.08, 0, 0],
        LeftFoot: [-0.46, 0, 0],
        RightThigh: [-0.52, 0, -0.08],
        RightShin: [1.02, 0, 0],
        RightFoot: [-0.44, 0, 0]
      }
    },
    {
      t: 0.14,
      hipsOffset: [0, -0.34, -0.04],
      bones: {
        Hips: [0.24, 0.06, 0],
        Spine: [0.34, 0, 0],
        Chest: [0.26, 0, 0],
        Neck: [-0.14, 0, 0],
        Head: [-0.30, 0, 0],
        LeftShoulder: [0.10, 0, 0.14],
        RightShoulder: [0.10, 0, -0.14],
        LeftUpperArm: [-0.72, 0, 0.52],
        LeftForearm: [-0.58, 0, 0],
        LeftHand: [0.28, 0, 0],
        RightUpperArm: [0.35, 0, -0.78],
        RightForearm: [-0.82, 0, 0],
        RightHand: [0.20, 0, 0],
        LeftThigh: [-1.08, 0, 0.10],
        LeftShin: [1.82, 0, 0],
        LeftFoot: [-0.68, 0, 0],
        RightThigh: [-0.94, 0, -0.10],
        RightShin: [1.68, 0, 0],
        RightFoot: [-0.64, 0, 0]
      }
    },
    {
      t: 0.32,
      hipsOffset: [0, -0.14, -0.01],
      bones: {
        Hips: [0.12, 0, 0],
        Spine: [0.14, 0, 0],
        Chest: [0.10, 0, 0],
        Neck: [-0.05, 0, 0],
        Head: [-0.12, 0, 0],
        LeftUpperArm: [-0.15, 0, 0.32],
        LeftForearm: [-0.48, 0, 0],
        RightUpperArm: [0.10, 0, -0.32],
        RightForearm: [-0.48, 0, 0],
        LeftThigh: [-0.48, 0, 0.05],
        LeftShin: [0.88, 0, 0],
        LeftFoot: [-0.36, 0, 0],
        RightThigh: [-0.42, 0, -0.05],
        RightShin: [0.80, 0, 0],
        RightFoot: [-0.32, 0, 0]
      }
    },
    {
      t: 0.48,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [0.02, 0, 0],
        Spine: [0.03, 0, 0],
        Chest: [0.02, 0, 0],
        Head: [-0.02, 0, 0],
        LeftUpperArm: [0.04, 0, 0.15],
        LeftForearm: [-0.25, 0, 0],
        RightUpperArm: [0.04, 0, -0.15],
        RightForearm: [-0.25, 0, 0],
        LeftThigh: [-0.06, 0, 0],
        LeftShin: [0.10, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [-0.04, 0, 0],
        RightShin: [0.08, 0, 0],
        RightFoot: [-0.04, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 17. BRAKING (0.36s loop — leaning back against forward momentum, arms out)
  // ---------------------------------------------------------------------------
  clips.braking = buildClip('braking', 0.36, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.08, -0.04],
      bones: {
        Hips: [-0.14, 0.14, 0.04],
        Spine: [-0.12, -0.10, -0.04],
        Chest: [-0.10, -0.12, -0.03],
        Neck: [0.08, 0, 0],
        Head: [0.10, 0.08, 0],
        LeftShoulder: [0, 0, 0.12],
        RightShoulder: [0, 0, -0.12],
        LeftUpperArm: [0.35, 0, 0.65],
        LeftForearm: [-0.45, 0, 0],
        RightUpperArm: [-0.42, 0, -0.58],
        RightForearm: [-0.62, 0, 0],
        LeftThigh: [-0.64, 0, 0.06],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.22, 0, 0],
        RightThigh: [0.22, 0, -0.06],
        RightShin: [0.68, 0, 0],
        RightFoot: [-0.30, 0, 0]
      }
    },
    {
      t: 0.18,
      hipsOffset: [0, -0.10, -0.05],
      bones: {
        Hips: [-0.16, 0.10, 0.02],
        Spine: [-0.14, -0.08, -0.02],
        Chest: [-0.11, -0.08, -0.02],
        Neck: [0.09, 0, 0],
        Head: [0.12, 0.05, 0],
        LeftUpperArm: [0.42, 0, 0.72],
        LeftForearm: [-0.50, 0, 0],
        RightUpperArm: [-0.36, 0, -0.64],
        RightForearm: [-0.56, 0, 0],
        LeftThigh: [-0.68, 0, 0.06],
        LeftShin: [0.38, 0, 0],
        LeftFoot: [-0.24, 0, 0],
        RightThigh: [0.18, 0, -0.06],
        RightShin: [0.74, 0, 0],
        RightFoot: [-0.34, 0, 0]
      }
    },
    {
      t: 0.36,
      hipsOffset: [0, -0.08, -0.04],
      bones: {
        Hips: [-0.14, 0.14, 0.04],
        Spine: [-0.12, -0.10, -0.04],
        Chest: [-0.10, -0.12, -0.03],
        Neck: [0.08, 0, 0],
        Head: [0.10, 0.08, 0],
        LeftUpperArm: [0.35, 0, 0.65],
        LeftForearm: [-0.45, 0, 0],
        RightUpperArm: [-0.42, 0, -0.58],
        RightForearm: [-0.62, 0, 0],
        LeftThigh: [-0.64, 0, 0.06],
        LeftShin: [0.32, 0, 0],
        LeftFoot: [-0.22, 0, 0],
        RightThigh: [0.22, 0, -0.06],
        RightShin: [0.68, 0, 0],
        RightFoot: [-0.30, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 18. SLIDING (0.72s loop — low ice/slippery-surface surf balance)
  // ---------------------------------------------------------------------------
  clips.sliding = buildClip('sliding', 0.72, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.16, 0],
      bones: {
        Hips: [0.06, 0.24, 0.06],
        Spine: [0.08, -0.16, -0.06],
        Chest: [0.06, -0.14, -0.05],
        Head: [-0.08, 0.14, 0.04],
        LeftUpperArm: [-0.22, 0, 1.08],
        LeftForearm: [-0.34, 0, 0],
        RightUpperArm: [0.18, 0, -1.16],
        RightForearm: [-0.30, 0, 0],
        LeftThigh: [-0.62, 0, 0.14],
        LeftShin: [1.14, 0, 0],
        LeftFoot: [-0.48, 0, 0],
        RightThigh: [-0.44, 0, -0.14],
        RightShin: [0.96, 0, 0],
        RightFoot: [-0.46, 0, 0]
      }
    },
    {
      t: 0.36,
      hipsOffset: [0, -0.14, 0],
      bones: {
        Hips: [0.06, 0.18, -0.05],
        Spine: [0.08, -0.12, 0.05],
        Chest: [0.06, -0.10, 0.04],
        Head: [-0.08, 0.10, -0.04],
        LeftUpperArm: [0.14, 0, 1.18],
        LeftForearm: [-0.30, 0, 0],
        RightUpperArm: [-0.20, 0, -1.04],
        RightForearm: [-0.34, 0, 0],
        LeftThigh: [-0.52, 0, 0.14],
        LeftShin: [1.02, 0, 0],
        LeftFoot: [-0.46, 0, 0],
        RightThigh: [-0.56, 0, -0.14],
        RightShin: [1.08, 0, 0],
        RightFoot: [-0.48, 0, 0]
      }
    },
    {
      t: 0.72,
      hipsOffset: [0, -0.16, 0],
      bones: {
        Hips: [0.06, 0.24, 0.06],
        Spine: [0.08, -0.16, -0.06],
        Chest: [0.06, -0.14, -0.05],
        Head: [-0.08, 0.14, 0.04],
        LeftUpperArm: [-0.22, 0, 1.08],
        LeftForearm: [-0.34, 0, 0],
        RightUpperArm: [0.18, 0, -1.16],
        RightForearm: [-0.30, 0, 0],
        LeftThigh: [-0.62, 0, 0.14],
        LeftShin: [1.14, 0, 0],
        LeftFoot: [-0.48, 0, 0],
        RightThigh: [-0.44, 0, -0.14],
        RightShin: [0.96, 0, 0],
        RightFoot: [-0.46, 0, 0]
      }
    }
  ]);

  // ---------------------------------------------------------------------------
  // 19. RESPAWN (0.44s one-shot — steady materialize stance into ready posture)
  // ---------------------------------------------------------------------------
  clips.respawn = buildClip('respawn', 0.44, bind, allBones, [
    {
      t: 0.0,
      hipsOffset: [0, -0.14, 0],
      bones: {
        Hips: [0.08, 0, 0],
        Spine: [0.10, 0, 0],
        Chest: [0.06, 0, 0],
        Head: [-0.14, 0, 0],
        LeftUpperArm: [-0.35, 0, 0.36],
        LeftForearm: [-0.68, 0, 0],
        RightUpperArm: [-0.35, 0, -0.36],
        RightForearm: [-0.68, 0, 0],
        LeftThigh: [-0.52, 0, 0.06],
        LeftShin: [0.98, 0, 0],
        LeftFoot: [-0.42, 0, 0],
        RightThigh: [-0.48, 0, -0.06],
        RightShin: [0.94, 0, 0],
        RightFoot: [-0.40, 0, 0]
      }
    },
    {
      t: 0.44,
      hipsOffset: [0, 0, 0],
      bones: {
        Hips: [0, 0, 0],
        Spine: [0.02, 0, 0],
        Chest: [0.02, 0, 0],
        Head: [-0.02, 0, 0],
        LeftUpperArm: [0.04, 0, 0.14],
        LeftForearm: [-0.24, 0, 0],
        RightUpperArm: [-0.02, 0, -0.14],
        RightForearm: [-0.20, 0, 0],
        LeftThigh: [-0.06, 0, 0.03],
        LeftShin: [0.10, 0, 0],
        LeftFoot: [-0.04, 0, 0],
        RightThigh: [0.04, 0, -0.03],
        RightShin: [0.06, 0, 0],
        RightFoot: [-0.10, 0, 0]
      }
    }
  ]);

  return { clips, bind };
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.buildExplorerAnimationClips = buildExplorerAnimationClips;
window.Cloudbound.charEulerToBoneQuat = charEulerToBoneQuat;
