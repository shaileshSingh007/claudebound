import * as THREE from 'three';

let nextPlatformId = 1;

export class PlatformManager {
  constructor(gameScene) {
    this.gameScene = gameScene;
    this.scene = gameScene.scene;
    this.mats = gameScene.materials;
    this.platforms = [];
    this.volumes = []; // wind tunnels, fans
    this.hazards = []; // swinging pendulums
  }

  /**
   * Adds a collidable platform with rich stylized 3D geometry.
   * All colliders are analytical world-space boxes (or rotated boxes) derived from position & size.
   */
  addPlatform(config) {
    const id = nextPlatformId++;
    const size = config.size || [4, 0.8, 4];
    const pos = config.pos || [0, 0, 0];
    const type = config.type || 'static';
    const style = config.style || 'crate';

    const group = new THREE.Group();
    group.position.set(pos[0], pos[1], pos[2]);
    if (config.rotY) group.rotation.y = config.rotY;

    const visual = this._buildVisual(style, size, config);
    group.add(visual);
    this.scene.add(group);

    const platform = {
      id,
      type,
      style,
      group,
      visual,
      basePos: new THREE.Vector3(pos[0], pos[1], pos[2]),
      position: group.position,
      prevPos: new THREE.Vector3(pos[0], pos[1], pos[2]),
      deltaPos: new THREE.Vector3(),
      halfSize: new THREE.Vector3(size[0] * 0.5, size[1] * 0.5, size[2] * 0.5),
      size: new THREE.Vector3(size[0], size[1], size[2]),
      rotY: config.rotY || 0,
      prevRotY: config.rotY || 0,
      deltaRotY: 0,
      solid: true,
      slippery: type === 'slippery' || style === 'ice' || !!config.slippery,
      bounceVelocity: config.bounceVelocity || (type === 'bounce' ? 18.5 : type === 'springboard' ? 21.5 : 0),
      conveyorVel: new THREE.Vector3(...(config.params?.push || [0, 0, 0])),
      // Special state
      params: config.params || {},
      stateTimer: 0,
      triggered: false,
      broken: false,
      respawnTimer: 0,
      hiddenAlpha: type === 'hidden' ? 0.08 : 1.0,
      bounceAnim: 0,
      mysteryUsed: false
    };

    if (type === 'hidden') {
      this._setGroupOpacity(group, 0.12);
    }

    this.platforms.push(platform);
    return platform;
  }

  addWindVolume(config) {
    const pos = config.pos || [0, 0, 0];
    const size = config.size || [4, 10, 4];
    const force = new THREE.Vector3(...(config.force || [0, 26, 0]));
    const kind = config.kind || 'wind_tunnel';

    const group = new THREE.Group();
    group.position.set(pos[0], pos[1], pos[2]);

    const streaks = [];
    const streakMat = new THREE.MeshBasicMaterial({
      color: kind === 'fan' ? 0xd8f3ff : 0x9ef7ff,
      transparent: true,
      opacity: 0.45
    });

    if (kind === 'fan') {
      // Industrial fan housing + spinning blades
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 1.7, 0.8, 16),
        this.mats.metalRed
      );
      housing.rotation.z = Math.PI / 2;
      housing.position.x = force.x >= 0 ? -size[0] * 0.45 : size[0] * 0.45;
      group.add(housing);

      const hub = new THREE.Group();
      hub.position.copy(housing.position);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.7, 0.36), this.mats.metalYellow);
        blade.rotation.x = (i * Math.PI) / 4;
        hub.add(blade);
      }
      group.add(hub);
      group.userData.fanHub = hub;

      for (let i = 0; i < 8; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.07), streakMat);
        s.position.set((Math.random() - 0.5) * size[0], (Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 2.2);
        group.add(s);
        streaks.push(s);
      }
    } else {
      // Vertical updraft wind tunnel
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(size[0] * 0.46, 0.14, 8, 20),
        this.mats.summitGlow
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -size[1] * 0.48;
      group.add(ring);

      for (let i = 0; i < 12; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), streakMat);
        const a = (i / 12) * Math.PI * 2;
        const r = size[0] * 0.34;
        s.position.set(Math.cos(a) * r, (Math.random() - 0.5) * size[1], Math.sin(a) * r);
        group.add(s);
        streaks.push(s);
      }
    }

    this.scene.add(group);
    const vol = {
      kind,
      group,
      streaks,
      position: group.position,
      halfSize: new THREE.Vector3(size[0] * 0.5, size[1] * 0.5, size[2] * 0.5),
      force
    };
    this.volumes.push(vol);
    return vol;
  }

  addPendulumHazard(config) {
    const pivotPos = new THREE.Vector3(...config.pivot);
    const length = config.length || 6.5;
    const bobRadius = config.bobRadius || 1.15;
    const group = new THREE.Group();
    group.position.copy(pivotPos);

    const anchor = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 1.2), this.mats.metalYellow);
    group.add(anchor);

    const arm = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, length, 8), this.mats.metal);
    rod.position.y = -length * 0.5;
    arm.add(rod);

    const bob = new THREE.Mesh(new THREE.SphereGeometry(bobRadius, 14, 12), this.mats.metalRed);
    bob.position.y = -length;
    bob.castShadow = true;
    arm.add(bob);

    const band = new THREE.Mesh(new THREE.TorusGeometry(bobRadius * 0.96, 0.12, 8, 16), this.mats.metalYellow);
    band.position.y = -length;
    arm.add(band);

    group.add(arm);
    this.scene.add(group);

    const hazard = {
      group,
      arm,
      bob,
      pivotPos,
      length,
      bobRadius,
      axis: config.axis || 'z',
      speed: config.speed || 1.6,
      maxAngle: config.maxAngle || 0.95,
      phase: config.phase || 0,
      worldBobPos: new THREE.Vector3()
    };
    this.hazards.push(hazard);
    return hazard;
  }

  _buildVisual(style, size, config) {
    const [w, h, d] = size;
    const g = new THREE.Group();

    const makeBox = (bw, bh, bd, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    if (style === 'ground') {
      const m = makeBox(w, h, d, this.mats.concreteGround || this.mats.concrete);
      g.add(m);

      // Painted perimeter safety curb around the junkyard slab
      const curbH = 0.16;
      const curbT = 0.55;
      const topY = h * 0.5 + curbH * 0.5 - 0.02;
      g.add(makeBox(w, curbH, curbT, this.mats.metalYellow, 0, topY, -d * 0.5 + curbT * 0.5));
      g.add(makeBox(w, curbH, curbT, this.mats.metalYellow, 0, topY, d * 0.5 - curbT * 0.5));
      g.add(makeBox(curbT, curbH, d - curbT * 2, this.mats.metalYellow, -w * 0.5 + curbT * 0.5, topY, 0));
      g.add(makeBox(curbT, curbH, d - curbT * 2, this.mats.metalYellow, w * 0.5 - curbT * 0.5, topY, 0));

      // Subtle base-camp launch pad ring at origin
      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(1.75, 2.05, 28),
        this.mats.metalYellow
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.y = h * 0.5 + 0.015;
      padRing.receiveShadow = true;
      g.add(padRing);

      // Forward directional chevron pointing toward the first crate (-Z)
      const chev = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 3), this.mats.summitGlow);
      chev.rotation.x = -Math.PI / 2;
      chev.scale.set(1, 1, 0.08);
      chev.position.set(0, h * 0.5 + 0.02, -2.65);
      g.add(chev);
      return g;
    }

    if (style === 'container') {
      const colorMats = [this.mats.metalRed, this.mats.metalBlue, this.mats.metalGreen, this.mats.metalYellow];
      const mat = colorMats[(config.colorIdx || 0) % colorMats.length];
      g.add(makeBox(w - 0.06, h - 0.06, d - 0.06, mat));

      // Heavy steel top/bottom roof rails
      g.add(makeBox(w + 0.04, 0.16, d + 0.04, this.mats.metalDark || this.mats.metal, 0, h * 0.5 - 0.06, 0));
      g.add(makeBox(w + 0.04, 0.16, d + 0.04, this.mats.metalDark || this.mats.metal, 0, -h * 0.5 + 0.06, 0));

      // Corner casting posts
      for (const cx of [-w * 0.5 + 0.12, w * 0.5 - 0.12]) {
        for (const cz of [-d * 0.5 + 0.12, d * 0.5 - 0.12]) {
          g.add(makeBox(0.28, h + 0.06, 0.28, this.mats.metal, cx, 0, cz));
        }
      }

      // Corrugated ribs along sides (cleanly proud of wall to avoid z-fighting)
      const ribCount = Math.max(4, Math.floor(w / 0.95));
      for (let i = 0; i < ribCount; i++) {
        const rx = -w * 0.40 + (i / Math.max(1, ribCount - 1)) * w * 0.80;
        g.add(makeBox(0.14, h * 0.80, d + 0.10, mat, rx, 0, 0));
      }

      // Bright stripe accent band along lower side
      g.add(makeBox(w * 0.88, 0.14, d + 0.12, this.mats.metalYellow, 0, -h * 0.28, 0));
      return g;
    }

    if (style === 'crate') {
      g.add(makeBox(w * 0.96, h * 0.96, d * 0.96, this.mats.wood));
      // Layered timber top & bottom frame trim
      const t = 0.16;
      g.add(makeBox(w + 0.04, t, d + 0.04, this.mats.woodDark, 0, h * 0.5 - t * 0.45, 0));
      g.add(makeBox(w + 0.04, t, d + 0.04, this.mats.woodDark, 0, -h * 0.5 + t * 0.45, 0));

      // Vertical corner timber posts + steel corner brackets
      for (const cx of [-w * 0.5 + 0.08, w * 0.5 - 0.08]) {
        for (const cz of [-d * 0.5 + 0.08, d * 0.5 - 0.08]) {
          g.add(makeBox(0.2, h, 0.2, this.mats.woodDark, cx, 0, cz));
          g.add(makeBox(0.24, 0.18, 0.24, this.mats.metalDark || this.mats.metal, cx, h * 0.5 - 0.08, cz));
        }
      }
      // Subtle diagonal brace across front/back faces
      const braceLen = Math.hypot(w * 0.78, h * 0.65);
      const braceAngle = Math.atan2(h * 0.65, w * 0.78);
      for (const sz of [-d * 0.49, d * 0.49]) {
        const brace = makeBox(braceLen, 0.12, 0.06, this.mats.woodDark, 0, 0, sz);
        brace.rotation.z = braceAngle;
        g.add(brace);
      }
      return g;
    }

    if (style === 'barrel') {
      const r = Math.min(w, d) * 0.5;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, h, 18), this.mats.metalRed);
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Rolled top & bottom rims
      for (const ry of [-h * 0.48, h * 0.48]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.96, 0.065, 8, 20), this.mats.metal);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = ry;
        g.add(rim);
      }
      // Reinforcement hoops + center warning stripe
      for (const ry of [-h * 0.22, h * 0.22]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.11, 18), this.mats.metal);
        hoop.position.y = ry;
        g.add(hoop);
      }
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.975, r * 0.975, h * 0.22, 18), this.mats.metalYellow);
      g.add(band);

      // Top lid cap bung
      const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10), this.mats.metalDark || this.mats.metal);
      bung.position.set(r * 0.42, h * 0.5 + 0.02, 0);
      g.add(bung);
      return g;
    }

    if (style === 'vehicle') {
      // Stylized abandoned utility van/truck with windshield, headlights, bumper & roof rack
      g.add(makeBox(w, h * 0.52, d, this.mats.metalBlue, 0, -h * 0.22, 0));
      g.add(makeBox(w * 0.66, h * 0.48, d * 0.92, this.mats.metalYellow, -w * 0.08, h * 0.26, 0));

      // Reflective windshield & side windows
      g.add(makeBox(0.12, h * 0.34, d * 0.78, this.mats.glassDark || this.mats.metalDark, w * 0.26, h * 0.24, 0));
      g.add(makeBox(w * 0.46, h * 0.26, d * 0.95, this.mats.glassDark || this.mats.metalDark, -w * 0.08, h * 0.26, 0));

      // Front & rear bumpers + warm headlights
      g.add(makeBox(0.24, h * 0.16, d * 1.04, this.mats.metalDark || this.mats.metal, w * 0.52, -h * 0.34, 0));
      g.add(makeBox(0.2, h * 0.16, d * 1.04, this.mats.metalDark || this.mats.metal, -w * 0.51, -h * 0.34, 0));
      for (const hz of [-d * 0.32, d * 0.32]) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 10), this.mats.warmLamp || this.mats.gold);
        lamp.rotation.z = Math.PI / 2;
        lamp.position.set(w * 0.51, -h * 0.14, hz);
        g.add(lamp);
      }

      // Roof cargo rack bars
      for (const rz of [-d * 0.38, d * 0.38]) {
        g.add(makeBox(w * 0.6, 0.08, 0.08, this.mats.metalDark || this.mats.metal, -w * 0.08, h * 0.52, rz));
      }

      // Wheels with metallic hubcaps
      const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.32, 14);
      const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.35, 10);
      const wheelMat = this.mats.rubber || new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 });
      for (const wx of [-w * 0.34, w * 0.34]) {
        for (const wz of [-d * 0.48, d * 0.48]) {
          const wh = new THREE.Mesh(wheelGeo, wheelMat);
          wh.rotation.x = Math.PI / 2;
          wh.position.set(wx, -h * 0.45, wz);
          wh.castShadow = true;
          g.add(wh);

          const hub = new THREE.Mesh(hubGeo, this.mats.metal);
          hub.rotation.x = Math.PI / 2;
          hub.position.set(wx, -h * 0.45, wz);
          g.add(hub);
        }
      }
      return g;
    }

    if (style === 'scaffold') {
      g.add(makeBox(w, h, d, this.mats.wood));
      // Steel scaffold rail supports underneath
      g.add(makeBox(w + 0.12, 0.14, 0.14, this.mats.metalYellow, 0, -h * 0.5, d * 0.46));
      g.add(makeBox(w + 0.12, 0.14, 0.14, this.mats.metalYellow, 0, -h * 0.5, -d * 0.46));
      return g;
    }

    if (style === 'beam') {
      g.add(makeBox(w, h, d, this.mats.metalYellow));
      g.add(makeBox(w, h * 0.28, d + 0.22, this.mats.metal, 0, h * 0.36, 0));
      g.add(makeBox(w, h * 0.28, d + 0.22, this.mats.metal, 0, -h * 0.36, 0));
      return g;
    }

    if (style === 'concrete') {
      g.add(makeBox(w, h, d, this.mats.concrete));
      g.add(makeBox(w * 0.92, 0.08, d * 0.92, this.mats.metalYellow, 0, h * 0.5 + 0.02, 0));
      return g;
    }

    if (style === 'table' || style === 'chair') {
      g.add(makeBox(w, h, d, this.mats.woodDark));
      // Giant wooden legs hanging down
      const legH = style === 'chair' ? 3.2 : 4.2;
      for (const lx of [-w * 0.4, w * 0.4]) {
        for (const lz of [-d * 0.4, d * 0.4]) {
          g.add(makeBox(0.38, legH, 0.38, this.mats.wood, lx, -h * 0.5 - legH * 0.5, lz));
        }
      }
      if (style === 'chair') {
        g.add(makeBox(w, 3.6, 0.36, this.mats.wood, 0, 1.8, -d * 0.46));
      }
      return g;
    }

    if (style === 'book') {
      const colors = [0xc94236, 0x2e6db4, 0x3b8c59, 0x8a4baf];
      const coverMat = new THREE.MeshStandardMaterial({
        color: colors[(config.colorIdx || 0) % colors.length],
        roughness: 0.6
      });
      const pageMat = new THREE.MeshStandardMaterial({ color: 0xf7f1df, roughness: 0.9 });
      g.add(makeBox(w, h * 0.2, d, coverMat, 0, h * 0.4, 0));
      g.add(makeBox(w, h * 0.2, d, coverMat, 0, -h * 0.4, 0));
      g.add(makeBox(w * 0.94, h * 0.64, d * 0.94, pageMat, 0.08, 0, 0));
      g.add(makeBox(0.24, h, d, coverMat, -w * 0.48, 0, 0));
      return g;
    }

    if (style === 'pencil') {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(h * 0.55, h * 0.55, w * 0.82, 6),
        this.mats.metalYellow
      );
      body.rotation.z = Math.PI / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(h * 0.55, w * 0.18, 6),
        this.mats.wood
      );
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = w * 0.5;
      g.add(tip);
      const eraser = new THREE.Mesh(
        new THREE.CylinderGeometry(h * 0.54, h * 0.54, w * 0.1, 10),
        this.mats.bounce
      );
      eraser.rotation.z = Math.PI / 2;
      eraser.position.x = -w * 0.46;
      g.add(eraser);
      return g;
    }

    if (style === 'mushroom') {
      const r = Math.max(w, d) * 0.52;
      const capMat = new THREE.MeshStandardMaterial({
        color: config.type === 'bounce' ? 0xe84359 : 0xd9483b,
        roughness: 0.55,
        emissive: config.type === 'bounce' ? 0x4a0c18 : 0x240805,
        emissiveIntensity: 0.25
      });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 14), capMat);
      cap.castShadow = true;
      cap.receiveShadow = true;
      g.add(cap);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0xf4e8d1, roughness: 0.85 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.38, 3.0, 10), stemMat);
      stem.position.y = -h * 0.5 - 1.5;
      g.add(stem);
      // Cream spots on top
      const spotGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 8);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spot = new THREE.Mesh(spotGeo, stemMat);
        spot.position.set(Math.cos(a) * r * 0.48, h * 0.5 + 0.02, Math.sin(a) * r * 0.48);
        g.add(spot);
      }
      return g;
    }

    if (style === 'rock' || style === 'island') {
      g.add(makeBox(w, h, d, this.mats.stone));
      if (style === 'island') {
        g.add(makeBox(w * 1.02, 0.28, d * 1.02, this.mats.grass, 0, h * 0.5, 0));
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(Math.min(w, d) * 0.48, Math.min(w, d) * 0.8, 7),
          this.mats.stone
        );
        cone.rotation.x = Math.PI;
        cone.position.y = -h * 0.5 - Math.min(w, d) * 0.38;
        g.add(cone);
      }
      return g;
    }

    if (style === 'water_tank') {
      const r = Math.min(w, d) * 0.5;
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), this.mats.metal);
      tank.castShadow = true;
      tank.receiveShadow = true;
      g.add(tank);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 16), this.mats.metalYellow);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = h * 0.48;
      g.add(rim);
      return g;
    }

    if (style === 'trampoline') {
      const r = Math.min(w, d) * 0.5;
      const frame = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.15, r + 0.2, h, 18), this.mats.metalYellow);
      frame.castShadow = true;
      frame.receiveShadow = true;
      g.add(frame);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.88, h + 0.08, 18), this.mats.bounce);
      g.add(pad);
      return g;
    }

    if (style === 'springboard') {
      g.add(makeBox(w, h * 0.5, d, this.mats.spring, 0, h * 0.25, 0));
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.8, 10), this.mats.metalYellow);
      coil.position.y = -h * 0.35;
      g.add(coil);
      return g;
    }

    if (style === 'ice') {
      // Frosted crystalline ice block with bright glacial trim
      g.add(makeBox(w, h, d, this.mats.ice));
      const frostMat = this.mats.glassFrame || this.mats.cloud;
      g.add(makeBox(w + 0.06, 0.1, d + 0.06, frostMat, 0, h * 0.5 - 0.04, 0));
      for (const cx of [-w * 0.44, w * 0.44]) {
        for (const cz of [-d * 0.44, d * 0.44]) {
          g.add(makeBox(0.24, h * 0.92, 0.24, frostMat, cx, 0, cz));
        }
      }
      return g;
    }

    if (style === 'glass') {
      // Translucent tempered glass block with sleek metallic frame & diagonal glint
      const pane = makeBox(w - 0.12, h - 0.08, d - 0.12, this.mats.glass || this.mats.ice);
      pane.castShadow = false;
      pane.userData.baseOpacity = 0.48;
      g.add(pane);

      const frameMat = this.mats.glassFrame || this.mats.metal;
      const ft = 0.12;
      g.add(makeBox(w, ft, ft, frameMat, 0, h * 0.5 - ft * 0.5, -d * 0.5 + ft * 0.5));
      g.add(makeBox(w, ft, ft, frameMat, 0, h * 0.5 - ft * 0.5, d * 0.5 - ft * 0.5));
      g.add(makeBox(ft, ft, d, frameMat, -w * 0.5 + ft * 0.5, h * 0.5 - ft * 0.5, 0));
      g.add(makeBox(ft, ft, d, frameMat, w * 0.5 - ft * 0.5, h * 0.5 - ft * 0.5, 0));

      g.add(makeBox(w, ft, ft, frameMat, 0, -h * 0.5 + ft * 0.5, -d * 0.5 + ft * 0.5));
      g.add(makeBox(w, ft, ft, frameMat, 0, -h * 0.5 + ft * 0.5, d * 0.5 - ft * 0.5));
      g.add(makeBox(ft, ft, d, frameMat, -w * 0.5 + ft * 0.5, -h * 0.5 + ft * 0.5, 0));
      g.add(makeBox(ft, ft, d, frameMat, w * 0.5 - ft * 0.5, -h * 0.5 + ft * 0.5, 0));
      return g;
    }

    if (style === 'sliding_block') {
      // Mechanical sliding block with glowing cyan guide rails
      g.add(makeBox(w, h, d, this.mats.metalDark || this.mats.metal));
      const accent = this.mats.slidingAccent || this.mats.summitGlow;
      g.add(makeBox(w + 0.08, 0.14, 0.18, accent, 0, 0, d * 0.5));
      g.add(makeBox(w + 0.08, 0.14, 0.18, accent, 0, 0, -d * 0.5));
      g.add(makeBox(0.18, 0.14, d + 0.08, accent, w * 0.5, 0, 0));
      g.add(makeBox(0.18, 0.14, d + 0.08, accent, -w * 0.5, 0, 0));
      // Top grip plate with directional stripe
      g.add(makeBox(w * 0.84, 0.08, d * 0.84, this.mats.metal, 0, h * 0.5 + 0.02, 0));
      g.add(makeBox(w * 0.55, 0.09, 0.24, this.mats.metalYellow, 0, h * 0.5 + 0.03, 0));
      return g;
    }

    if (style === 'conveyor') {
      // Motorized conveyor deck with golden directional bars
      g.add(makeBox(w, h, d, this.mats.conveyorBelt || this.mats.metalDark));
      g.add(makeBox(w + 0.1, h * 0.72, 0.16, this.mats.hazardOrange || this.mats.metalYellow, 0, 0, d * 0.5));
      g.add(makeBox(w + 0.1, h * 0.72, 0.16, this.mats.hazardOrange || this.mats.metalYellow, 0, 0, -d * 0.5));
      const stripeCount = Math.max(3, Math.floor(Math.max(w, d) / 1.1));
      const alongX = w >= d;
      for (let i = 0; i < stripeCount; i++) {
        const frac = -0.36 + (i / Math.max(1, stripeCount - 1)) * 0.72;
        if (alongX) {
          g.add(makeBox(0.22, 0.06, d * 0.74, this.mats.metalYellow, frac * w, h * 0.5 + 0.02, 0));
        } else {
          g.add(makeBox(w * 0.74, 0.06, 0.22, this.mats.metalYellow, 0, h * 0.5 + 0.02, frac * d));
        }
      }
      return g;
    }

    if (style === 'balloon') {
      // Basket platform + giant colorful hot-air balloon canopy above
      g.add(makeBox(w, h, d, this.mats.wood));
      const balloonMat = new THREE.MeshStandardMaterial({
        color: config.color || 0xff6f4c,
        roughness: 0.65
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 12), balloonMat);
      bulb.position.y = 6.2;
      bulb.scale.set(1, 1.2, 1);
      g.add(bulb);
      for (const rx of [-w * 0.38, w * 0.38]) {
        for (const rz of [-d * 0.38, d * 0.38]) {
          const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.2, 5), this.mats.woodDark);
          rope.position.set(rx, 2.2, rz);
          g.add(rope);
        }
      }
      return g;
    }

    if (style === 'cloud') {
      g.add(makeBox(w, h, d, this.mats.cloud));
      const puffGeo = new THREE.SphereGeometry(Math.min(w, d) * 0.36, 10, 8);
      for (const px of [-w * 0.3, 0, w * 0.3]) {
        const p = new THREE.Mesh(puffGeo, this.mats.cloud);
        p.scale.set(1.2, 0.6, 1.2);
        p.position.set(px, -h * 0.3, 0);
        g.add(p);
      }
      return g;
    }

    if (style === 'summit_pad') {
      g.add(makeBox(w, h, d, this.mats.gold));
      g.add(makeBox(w * 0.86, 0.1, d * 0.86, this.mats.summitGlow, 0, h * 0.5 + 0.03, 0));
      return g;
    }

    if (style === 'mystery') {
      const mMat = new THREE.MeshStandardMaterial({
        color: 0xa45ee5,
        emissive: 0x4b1d78,
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.3
      });
      g.add(makeBox(w, h, d, mMat));
      g.add(makeBox(w * 0.55, 0.1, d * 0.55, this.mats.gold, 0, h * 0.5 + 0.04, 0));
      return g;
    }

    // Fallback stylized platform
    const mat = config.type === 'unstable'
      ? this.mats.unstable
      : config.type === 'breakable'
        ? this.mats.breakable
        : config.type === 'hidden'
          ? this.mats.summitGlow
          : this.mats.concrete;
    g.add(makeBox(w, h, d, mat));
    return g;
  }

  _setGroupOpacity(group, opacityFactor) {
    group.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        if (!obj.userData.clonedMat) {
          obj.material = obj.material.clone();
          obj.userData.clonedMat = true;
          if (typeof obj.userData.baseOpacity !== 'number') {
            obj.userData.baseOpacity = obj.material.transparent ? obj.material.opacity : 1.0;
          }
        }
        const finalOpacity = obj.userData.baseOpacity * opacityFactor;
        obj.material.transparent = finalOpacity < 0.99;
        obj.material.opacity = finalOpacity;
      }
    });
  }

  resetDynamicPlatforms() {
    for (const p of this.platforms) {
      p.position.copy(p.basePos);
      p.prevPos.copy(p.basePos);
      p.deltaPos.set(0, 0, 0);
      p.solid = true;
      p.triggered = false;
      p.broken = false;
      p.stateTimer = 0;
      p.respawnTimer = 0;
      p.mysteryUsed = false;
      p.group.visible = true;
      if (p.type === 'hidden') {
        this._setGroupOpacity(p.group, 0.12);
      } else {
        this._setGroupOpacity(p.group, 1.0);
      }
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.PlatformManager = PlatformManager;
