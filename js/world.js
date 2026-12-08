import * as THREE from 'three';

export const SUMMIT_HEIGHT = 480;

export const ZONES = [
  { id: 1, name: 'The Forgotten Ground', minY: 0, maxY: 60 },
  { id: 2, name: 'The Construction Climb', minY: 60, maxY: 120 },
  { id: 3, name: 'The Giant Object World', minY: 120, maxY: 180 },
  { id: 4, name: 'The Natural Heights', minY: 180, maxY: 240 },
  { id: 5, name: 'The Industrial Sky', minY: 240, maxY: 300 },
  { id: 6, name: 'The Floating Islands', minY: 300, maxY: 360 },
  { id: 7, name: 'Above the Clouds', minY: 360, maxY: 422 },
  { id: 8, name: 'The Final Summit', minY: 422, maxY: 495 }
];

export class WorldBuilder {
  constructor(gameScene, platformManager) {
    this.gameScene = gameScene;
    this.scene = gameScene.scene;
    this.pm = platformManager;
    this.checkpointDefs = [];
    this.summitPosition = new THREE.Vector3(0, SUMMIT_HEIGHT, 0);
    this.summitBeacon = null;
    this.summitRings = [];
    this.summitParticles = null;
    this.summitActivated = false;
  }

  build() {
    this._buildZone1ForgottenGround();
    this._buildZone2ConstructionClimb();
    this._buildZone3GiantObjectWorld();
    this._buildZone4NaturalHeights();
    this._buildZone5IndustrialSky();
    this._buildZone6FloatingIslands();
    this._buildZone7AboveTheClouds();
    this._buildZone8FinalSummit();
    this._buildSummitSanctuary();
    return {
      checkpoints: this.checkpointDefs,
      summitPosition: this.summitPosition
    };
  }

  _add(cfg) {
    return this.pm.addPlatform(cfg);
  }

  /**
   * Builds a clean ascending spiral segment from startY to endY with diverse
   * interactive platform elements (sliding blocks, ice blocks, glass blocks,
   * conveyors, rotating beams, bounce pads, unstable/breakable/temporary blocks,
   * wind tunnels, fans, and pendulums).
   */
  _addSpiralExtension(opts) {
    const {
      startY,
      endY,
      startAngle = 0,
      radius = 8.4,
      stepY = 2.1,
      angleStep = 0.56,
      baseStyle = 'concrete',
      elements = [],
      checkpoint = null
    } = opts;

    let y = startY;
    let angle = startAngle;
    let idx = 0;

    while (y < endY - 1.5) {
      const elem = elements[idx % elements.length] || 'static';
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const tangentX = -Math.sin(angle);
      const tangentZ = Math.cos(angle);
      const radialX = Math.cos(angle);
      const radialZ = Math.sin(angle);

      if (elem === 'sliding') {
        this._add({
          pos: [x, y, z],
          size: [3.6, 0.75, 3.4],
          style: 'sliding_block',
          type: 'sliding',
          params: {
            amp: [radialX * 2.6, 0, radialZ * 2.6],
            speed: 1.35 + (idx % 3) * 0.16,
            phase: idx * 0.9
          }
        });
      } else if (elem === 'sliding_diag') {
        this._add({
          pos: [x, y, z],
          size: [3.6, 0.75, 3.4],
          style: 'sliding_block',
          type: 'sliding',
          params: {
            amp: [tangentX * 2.4, 1.3, tangentZ * 2.4],
            speed: 1.25 + (idx % 2) * 0.18,
            phase: idx * 0.7
          }
        });
      } else if (elem === 'ice') {
        this._add({
          pos: [x, y, z],
          size: [4.2, 0.8, 3.8],
          style: 'ice',
          type: 'slippery',
          rotY: -angle
        });
      } else if (elem === 'ice_sliding') {
        this._add({
          pos: [x, y, z],
          size: [3.8, 0.75, 3.6],
          style: 'ice',
          type: 'sliding',
          slippery: true,
          params: {
            amp: [tangentX * 2.4, 0, tangentZ * 2.4],
            speed: 1.25,
            phase: idx * 0.8
          }
        });
      } else if (elem === 'glass') {
        this._add({
          pos: [x, y, z],
          size: [3.6, 0.6, 3.6],
          style: 'glass',
          type: 'glass',
          params: { delay: 0.95 }
        });
      } else if (elem === 'glass_solid') {
        this._add({
          pos: [x, y, z],
          size: [4.2, 0.65, 3.6],
          style: 'glass',
          type: 'static',
          rotY: -angle
        });
      } else if (elem === 'conveyor') {
        this._add({
          pos: [x, y, z],
          size: [4.6, 0.75, 3.4],
          style: 'conveyor',
          type: 'conveyor',
          rotY: -angle,
          params: { push: [tangentX * 3.8, 0, tangentZ * 3.8] }
        });
      } else if (elem === 'rotating') {
        this._add({
          pos: [x, y, z],
          size: [6.2, 0.7, 2.0],
          style: 'beam',
          type: 'rotating',
          params: { rotSpeed: (idx % 2 === 0 ? 0.72 : -0.78) }
        });
      } else if (elem === 'bounce') {
        this._add({
          pos: [x, y, z],
          size: [3.4, 0.75, 3.4],
          style: 'trampoline',
          type: 'bounce',
          bounceVelocity: 19.2
        });
        y += 2.6; // extra vertical gain from bounce launch
      } else if (elem === 'springboard') {
        this._add({
          pos: [x, y, z],
          size: [3.2, 0.7, 3.2],
          style: 'springboard',
          type: 'springboard',
          bounceVelocity: 20.2
        });
        y += 3.0;
      } else if (elem === 'unstable') {
        this._add({
          pos: [x, y, z],
          size: [3.4, 0.75, 3.4],
          style: baseStyle,
          type: 'unstable',
          params: { delay: 1.0 }
        });
      } else if (elem === 'breakable') {
        this._add({
          pos: [x, y, z],
          size: [3.4, 0.65, 3.4],
          style: baseStyle,
          type: 'breakable',
          params: { delay: 0.9 }
        });
      } else if (elem === 'temporary') {
        this._add({
          pos: [x, y, z],
          size: [3.6, 0.7, 3.6],
          style: 'summit_pad',
          type: 'temporary',
          params: { period: 5.2, phase: (idx % 3) * 1.0 }
        });
      } else if (elem === 'hidden') {
        this._add({
          pos: [x, y, z],
          size: [3.6, 0.7, 3.6],
          style: 'summit_pad',
          type: 'hidden'
        });
      } else if (elem === 'wind_tunnel') {
        this._add({
          pos: [x, y, z],
          size: [4.2, 0.9, 4.2],
          style: baseStyle
        });
        this.pm.addWindVolume({
          kind: 'wind_tunnel',
          pos: [x, y + 4.8, z],
          size: [4.8, 9.8, 4.8],
          force: [0, 35.5, 0]
        });
        y += 5.4;
      } else if (elem === 'fan_bridge') {
        this._add({
          pos: [x, y, z],
          size: [4.4, 0.85, 5.2],
          style: baseStyle
        });
        this.pm.addWindVolume({
          kind: 'fan',
          pos: [x, y + 1.8, z],
          size: [7.6, 3.2, 4.4],
          force: [idx % 2 === 0 ? -10.5 : 10.5, 0, 0]
        });
      } else if (elem === 'pendulum') {
        this._add({
          pos: [x, y, z],
          size: [5.4, 0.85, 3.8],
          style: baseStyle
        });
        this.pm.addPendulumHazard({
          pivot: [x, y + 6.8, z],
          length: 5.8,
          bobRadius: 1.0,
          axis: idx % 2 === 0 ? 'x' : 'z',
          speed: 1.75,
          maxAngle: 0.86,
          phase: idx * 0.7
        });
      } else if (elem === 'balloon') {
        this._add({
          pos: [x, y + 1.4, z],
          size: [4.0, 0.8, 4.0],
          style: 'balloon',
          type: 'balloon',
          color: idx % 2 === 0 ? 0xff6b57 : 0x39b8c7,
          params: { amp: [0, 2.8, 0], speed: 0.95, phase: idx * 0.8 }
        });
        y += 2.2;
      } else {
        this._add({
          pos: [x, y, z],
          size: [4.2, 0.95, 4.0],
          style: baseStyle,
          colorIdx: idx % 4
        });
      }

      y += stepY;
      angle += angleStep;
      idx++;
    }

    if (checkpoint) {
      const cx = Math.cos(angle) * (radius * 0.82);
      const cz = Math.sin(angle) * (radius * 0.82);
      this._add({
        pos: [cx, endY, cz],
        size: [5.8, 1.0, 5.8],
        style: checkpoint.style || baseStyle
      });
      this.checkpointDefs.push({
        id: checkpoint.id,
        name: checkpoint.name,
        pos: new THREE.Vector3(cx, endY + 0.55, cz)
      });
      return { angle: angle + angleStep, x: cx, z: cz };
    }
    return { angle, x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }

  // ZONE 1: The Forgotten Ground (0m -> 60m)
  _buildZone1ForgottenGround() {
    // Wide base junkyard ground
    this._add({ pos: [0, -1, 0], size: [44, 2, 44], style: 'ground', type: 'static' });

    // Decorative junkyard perimeter stacks (visual richness, clear opening sightline ahead)
    this._add({ pos: [-14, 1.5, -10], size: [6, 3, 2.8], style: 'container', colorIdx: 0 });
    this._add({ pos: [14, 1.5, -12], size: [6, 3, 2.8], style: 'container', colorIdx: 1 });
    this._add({ pos: [-13, 1.2, 10], size: [5, 2.4, 2.4], style: 'vehicle' });

    // Main climbing route: welcoming opening jumps introducing crates, containers, sliding & glass blocks
    this._add({ pos: [0, 0.8, -5.5], size: [3.6, 1.6, 3.6], style: 'crate' });
    this._add({ pos: [3.2, 2.2, -9.0], size: [2.8, 1.8, 2.8], style: 'barrel' });
    this._add({ pos: [6.4, 3.8, -11.5], size: [6.0, 2.6, 3.0], style: 'container', colorIdx: 0, rotY: 0.15 });
    this._add({ pos: [10.5, 5.6, -8.5], size: [3.2, 1.2, 3.2], style: 'crate' });
    this._add({ pos: [11.8, 7.3, -4.0], size: [5.4, 2.2, 2.8], style: 'vehicle', rotY: 1.4 });
    // Early introduction to a smooth sliding block!
    this._add({
      pos: [9.5, 9.2, 1.0],
      size: [3.6, 0.8, 3.4],
      style: 'sliding_block',
      type: 'sliding',
      params: { amp: [0, 0, 2.0], speed: 1.2, phase: 0 }
    });
    this._add({ pos: [5.5, 11.0, 4.2], size: [5.8, 2.4, 2.8], style: 'container', colorIdx: 2 });
    // First solid glass sky-pane
    this._add({ pos: [0.5, 12.8, 6.2], size: [3.6, 0.7, 3.6], style: 'glass', type: 'static' });
    this._add({ pos: [-4.2, 14.5, 5.2], size: [4.2, 1.0, 3.2], style: 'crate' });

    // Giant Trampoline shortcut / boost up to rooftop container
    this._add({ pos: [-8.2, 15.6, 2.0], size: [3.4, 0.8, 3.4], style: 'trampoline', type: 'bounce', bounceVelocity: 17.8 });
    this._add({ pos: [-9.5, 20.4, -3.0], size: [6.2, 2.4, 3.2], style: 'container', colorIdx: 3 });

    // Alternative steady step
    this._add({ pos: [-11.5, 17.5, -0.5], size: [2.8, 0.8, 2.8], style: 'crate' });

    this._add({ pos: [-6.0, 22.4, -7.2], size: [3.8, 0.9, 3.4], style: 'crate' });
    // Early ice block teaser
    this._add({ pos: [-1.5, 24.4, -9.2], size: [4.2, 0.9, 3.4], style: 'ice', type: 'slippery' });
    this._add({ pos: [3.2, 26.4, -8.0], size: [3.6, 0.9, 3.6], style: 'concrete' });

    // Checkpoint 1 platform (28m)
    this._add({ pos: [5.5, 28.0, -3.5], size: [5.6, 1.0, 5.6], style: 'concrete' });
    this.checkpointDefs.push({ id: 1, name: 'Scrapyard Overlook', pos: new THREE.Vector3(5.5, 28.5, -3.5) });

    // Upper Forgotten Ground extension (30m -> 58.5m) with sliding blocks, fragile glass, ice & conveyors
    this._addSpiralExtension({
      startY: 30.2,
      endY: 58.5,
      startAngle: -0.2,
      radius: 8.2,
      stepY: 2.05,
      angleStep: 0.56,
      baseStyle: 'crate',
      elements: ['static', 'sliding', 'glass_solid', 'ice', 'static', 'conveyor', 'glass', 'bounce', 'static', 'sliding', 'breakable'],
      checkpoint: { id: 2, name: 'Construction Base', style: 'concrete' }
    });

    this._buildJunkyardDecor();
  }

  _buildJunkyardDecor() {
    const mats = this.gameScene.materials;
    const decor = new THREE.Group();
    decor.name = 'JunkyardDecor';

    // 4 Corner industrial floodlight towers framing the junkyard
    const towerCoords = [
      [-19.5, -19.5, Math.PI * 0.25],
      [19.5, -19.5, -Math.PI * 0.25],
      [-19.5, 19.5, Math.PI * 0.75],
      [19.5, 19.5, -Math.PI * 0.75]
    ];
    for (const [tx, tz, rotY] of towerCoords) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      tower.rotation.y = rotY;

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.4), mats.concrete);
      base.position.y = 0.35;
      base.castShadow = true;
      base.receiveShadow = true;
      tower.add(base);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 9.2, 8), mats.metalDark || mats.metal);
      pole.position.y = 4.9;
      pole.castShadow = true;
      tower.add(pole);

      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.18), mats.metalYellow);
      crossBar.position.set(0, 9.3, 0.15);
      tower.add(crossBar);

      for (const lx of [-0.65, 0.65]) {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.32), mats.metalDark || mats.metal);
        housing.position.set(lx, 9.55, 0.25);
        housing.rotation.x = 0.35;
        tower.add(housing);

        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.08), mats.warmLamp || mats.gold);
        bulb.position.set(lx, 9.52, 0.42);
        bulb.rotation.x = 0.35;
        tower.add(bulb);
      }

      decor.add(tower);
    }

    // Stacked rubber tires along outer edges
    const tireGeo = new THREE.TorusGeometry(0.52, 0.22, 8, 16);
    const tireClusters = [
      [-8.5, -16.5, 3],
      [16.8, -5.5, 2],
      [-16.2, 2.5, 3],
      [12.5, 14.5, 2]
    ];
    for (const [x, z, count] of tireClusters) {
      for (let i = 0; i < count; i++) {
        const tire = new THREE.Mesh(tireGeo, mats.rubber || mats.metalDark);
        tire.rotation.x = Math.PI / 2;
        tire.position.set(x + (i % 2) * 0.08, 0.22 + i * 0.42, z - (i % 2) * 0.06);
        tire.castShadow = true;
        tire.receiveShadow = true;
        decor.add(tire);
      }
    }

    // Orange safety cones near launch pad & perimeter
    const coneBaseGeo = new THREE.BoxGeometry(0.52, 0.07, 0.52);
    const coneGeo = new THREE.ConeGeometry(0.2, 0.65, 10);
    const coneCoords = [
      [-4.2, -3.2],
      [4.5, -2.8],
      [-7.2, 5.2],
      [8.2, 7.8]
    ];
    for (const [cx, cz] of coneCoords) {
      const cBase = new THREE.Mesh(coneBaseGeo, mats.rubber || mats.metalDark);
      cBase.position.set(cx, 0.035, cz);
      cBase.receiveShadow = true;
      decor.add(cBase);

      const cone = new THREE.Mesh(coneGeo, mats.hazardOrange || mats.metalRed);
      cone.position.set(cx, 0.38, cz);
      cone.castShadow = true;
      decor.add(cone);
    }

    // Wooden industrial cable spools on the side of the yard
    const spoolCoords = [
      [-15.5, -3.5],
      [16.2, 6.2]
    ];
    for (const [sx, sz] of spoolCoords) {
      const spool = new THREE.Group();
      spool.position.set(sx, 0, sz);
      const f1 = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 16), mats.woodDark);
      f1.position.y = 0.07;
      f1.castShadow = true;
      f1.receiveShadow = true;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.1, 14), mats.wood);
      core.position.y = 0.65;
      core.castShadow = true;
      const f2 = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 16), mats.woodDark);
      f2.position.y = 1.24;
      f2.castShadow = true;
      f2.receiveShadow = true;
      spool.add(f1, core, f2);
      decor.add(spool);
    }

    // Leaning steel I-beam stack near back-right corner
    for (let i = 0; i < 3; i++) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 5.4), mats.metalYellow);
      girder.position.set(15.5 + i * 0.42, 0.18 + (i === 1 ? 0.3 : 0), 13.5);
      girder.rotation.y = 0.35;
      girder.castShadow = true;
      girder.receiveShadow = true;
      decor.add(girder);
    }

    this.scene.add(decor);
  }

  // ZONE 2: The Construction Climb (60m -> 120m)
  _buildZone2ConstructionClimb() {
    // Lower half (60m -> 88.5m)
    const mid = this._addSpiralExtension({
      startY: 60.5,
      endY: 88.5,
      startAngle: 0.4,
      radius: 8.5,
      stepY: 2.05,
      angleStep: 0.56,
      baseStyle: 'scaffold',
      elements: ['static', 'sliding', 'rotating', 'glass', 'conveyor', 'breakable', 'springboard', 'static', 'ice', 'sliding_diag'],
      checkpoint: { id: 3, name: 'Crane Deck', style: 'concrete' }
    });

    // Upper half (90m -> 118.5m)
    this._addSpiralExtension({
      startY: 90.6,
      endY: 118.5,
      startAngle: mid.angle,
      radius: 8.6,
      stepY: 2.1,
      angleStep: 0.57,
      baseStyle: 'concrete',
      elements: ['sliding', 'glass', 'static', 'pendulum', 'conveyor', 'rotating', 'bounce', 'ice_sliding', 'unstable', 'static'],
      checkpoint: { id: 4, name: 'Giant Attic', style: 'concrete' }
    });
  }

  // ZONE 3: The Giant Object World (120m -> 180m)
  _buildZone3GiantObjectWorld() {
    // Signature giant objects + sliding/glass/ice twists (120m -> 148.5m)
    this._add({ pos: [-6.5, 120.5, -5.0], size: [4.6, 1.0, 3.6], style: 'book', colorIdx: 0 });
    this._add({ pos: [-2.0, 122.5, -8.5], size: [5.2, 1.0, 4.0], style: 'book', colorIdx: 1 });
    this._add({ pos: [3.5, 124.5, -8.2], size: [5.8, 1.0, 4.8], style: 'table' });
    this._add({ pos: [8.4, 126.5, -4.5], size: [4.2, 0.9, 4.2], style: 'chair', rotY: -0.6 });
    this._add({ pos: [9.5, 128.5, 1.4], size: [6.2, 1.1, 1.4], style: 'pencil', rotY: Math.PI / 2 });
    this._add({ pos: [6.5, 130.4, 6.5], size: [4.6, 1.0, 3.8], style: 'book', colorIdx: 2 });
    // Fragile glass & sliding block combo
    this._add({ pos: [1.5, 132.3, 8.2], size: [3.6, 0.65, 3.6], style: 'glass', type: 'glass', params: { delay: 0.95 } });
    this._add({ pos: [-3.5, 134.2, 7.2], size: [3.6, 0.9, 3.6], style: 'mystery', type: 'mystery' });
    this._add({
      pos: [-7.8, 136.2, 3.8],
      size: [3.8, 0.8, 3.6],
      style: 'sliding_block',
      type: 'sliding',
      params: { amp: [0, 0, 2.5], speed: 1.35, phase: 0.4 }
    });
    this._add({ pos: [-9.2, 138.2, -1.8], size: [4.4, 1.0, 3.6], style: 'book', colorIdx: 3 });
    this._add({ pos: [-6.2, 139.8, -6.5], size: [3.6, 0.8, 3.6], style: 'trampoline', type: 'bounce', bounceVelocity: 18.8 });
    this._add({ pos: [-1.2, 144.8, -8.0], size: [5.0, 1.0, 4.2], style: 'book', colorIdx: 0 });
    this._add({ pos: [4.2, 146.6, -5.8], size: [4.4, 0.9, 4.4], style: 'chair' });

    this._add({ pos: [6.8, 148.5, -0.5], size: [5.8, 1.0, 5.8], style: 'table' });
    this.checkpointDefs.push({ id: 5, name: 'Playroom Gallery', pos: new THREE.Vector3(6.8, 149.0, -0.5) });

    // Upper Giant Object World (150m -> 178.5m)
    this._addSpiralExtension({
      startY: 150.6,
      endY: 178.5,
      startAngle: 0.2,
      radius: 8.5,
      stepY: 2.1,
      angleStep: 0.56,
      baseStyle: 'book',
      elements: ['static', 'glass', 'ice', 'sliding', 'conveyor', 'unstable', 'springboard', 'glass_solid', 'rotating', 'sliding_diag'],
      checkpoint: { id: 6, name: 'Highland Canopy', style: 'table' }
    });
  }

  // ZONE 4: The Natural Heights (180m -> 240m)
  _buildZone4NaturalHeights() {
    // Lower half (180m -> 208.5m) with glacial ice runs, bouncy mushrooms, sliding & glass blocks
    const mid = this._addSpiralExtension({
      startY: 180.6,
      endY: 208.5,
      startAngle: 0.9,
      radius: 8.6,
      stepY: 2.1,
      angleStep: 0.57,
      baseStyle: 'rock',
      elements: ['static', 'ice', 'bounce', 'ice_sliding', 'glass', 'static', 'sliding', 'unstable', 'wind_tunnel', 'static'],
      checkpoint: { id: 7, name: 'Glacier Ridge', style: 'island' }
    });

    // Upper half (210m -> 238.5m)
    this._addSpiralExtension({
      startY: 210.6,
      endY: 238.5,
      startAngle: mid.angle,
      radius: 8.6,
      stepY: 2.15,
      angleStep: 0.57,
      baseStyle: 'island',
      elements: ['ice', 'sliding_diag', 'glass', 'static', 'pendulum', 'bounce', 'ice_sliding', 'breakable', 'conveyor', 'static'],
      checkpoint: { id: 8, name: 'Sky Foundry', style: 'island' }
    });
  }

  // ZONE 5: The Industrial Sky (240m -> 300m)
  _buildZone5IndustrialSky() {
    // Lower half (240m -> 268.5m): conveyors, sliding blocks, fans, pendulums, rotating beams
    const mid = this._addSpiralExtension({
      startY: 240.6,
      endY: 268.5,
      startAngle: 1.4,
      radius: 8.7,
      stepY: 2.15,
      angleStep: 0.57,
      baseStyle: 'water_tank',
      elements: ['conveyor', 'sliding', 'pendulum', 'glass', 'fan_bridge', 'rotating', 'springboard', 'sliding_diag', 'unstable', 'static'],
      checkpoint: { id: 9, name: 'Turbine Deck', style: 'concrete' }
    });

    // Upper half (270m -> 298.5m)
    this._addSpiralExtension({
      startY: 270.6,
      endY: 298.5,
      startAngle: mid.angle,
      radius: 8.7,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'container',
      elements: ['sliding', 'conveyor', 'ice', 'glass', 'rotating', 'pendulum', 'wind_tunnel', 'sliding_diag', 'breakable', 'static'],
      checkpoint: { id: 10, name: 'Drifting Isles', style: 'concrete' }
    });
  }

  // ZONE 6: The Floating Islands (300m -> 360m)
  _buildZone6FloatingIslands() {
    // Lower half (300m -> 328.5m): collapsing glass & stone, hidden shimmer stones, sliding islands
    const mid = this._addSpiralExtension({
      startY: 300.6,
      endY: 328.5,
      startAngle: 2.0,
      radius: 8.6,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'island',
      elements: ['static', 'glass', 'breakable', 'hidden', 'sliding', 'ice_sliding', 'springboard', 'pendulum', 'glass', 'static'],
      checkpoint: { id: 11, name: 'Aether Arch', style: 'island' }
    });

    // Upper half (330m -> 358.5m)
    this._addSpiralExtension({
      startY: 330.6,
      endY: 358.5,
      startAngle: mid.angle,
      radius: 8.6,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'island',
      elements: ['sliding_diag', 'glass', 'hidden', 'conveyor', 'rotating', 'ice', 'bounce', 'temporary', 'pendulum', 'static'],
      checkpoint: { id: 12, name: 'Cloud Sea Gate', style: 'island' }
    });
  }

  // ZONE 7: Above the Clouds (360m -> 422m)
  _buildZone7AboveTheClouds() {
    // Lower half (360m -> 390m): hot-air balloons, icy sky-bridges, wind tunnels, fragile glass
    const mid = this._addSpiralExtension({
      startY: 360.6,
      endY: 390.0,
      startAngle: 2.6,
      radius: 8.7,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'cloud',
      elements: ['static', 'balloon', 'ice', 'glass', 'wind_tunnel', 'sliding', 'temporary', 'ice_sliding', 'fan_bridge', 'static'],
      checkpoint: { id: 13, name: 'Cirrus Bastion', style: 'cloud' }
    });

    // Upper half (392m -> 420m)
    this._addSpiralExtension({
      startY: 392.2,
      endY: 420.0,
      startAngle: mid.angle,
      radius: 8.6,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'cloud',
      elements: ['glass', 'sliding_diag', 'ice', 'balloon', 'temporary', 'rotating', 'wind_tunnel', 'glass', 'pendulum', 'static'],
      checkpoint: { id: 14, name: 'Stratosphere Spire', style: 'summit_pad' }
    });
  }

  // ZONE 8: The Final Summit (422m -> 480m)
  _buildZone8FinalSummit() {
    // Lower Summit Gauntlet (422m -> 450m)
    const mid = this._addSpiralExtension({
      startY: 422.2,
      endY: 450.0,
      startAngle: 3.1,
      radius: 8.4,
      stepY: 2.15,
      angleStep: 0.58,
      baseStyle: 'summit_pad',
      elements: ['sliding', 'glass', 'ice_sliding', 'rotating', 'unstable', 'conveyor', 'springboard', 'hidden', 'pendulum', 'static'],
      checkpoint: { id: 15, name: 'Celestial Threshold', style: 'summit_pad' }
    });

    // Final Summit Ascent (452m -> 478m) converging onto (0, 480, 0)
    this._addSpiralExtension({
      startY: 452.2,
      endY: 474.5,
      startAngle: mid.angle,
      radius: 7.4,
      stepY: 2.15,
      angleStep: 0.6,
      baseStyle: 'summit_pad',
      elements: ['glass', 'ice', 'sliding_diag', 'temporary', 'rotating', 'glass', 'bounce', 'sliding', 'static']
    });

    // Final golden approach steps onto the 480m Summit Sanctuary
    this._add({ pos: [5.4, 475.8, -3.5], size: [4.2, 0.9, 4.2], style: 'summit_pad' });
    this._add({ pos: [4.0, 477.6, -0.5], size: [4.0, 0.9, 4.0], style: 'glass', type: 'static' });

    // THE FINAL SUMMIT SANCTUARY PLATFORM (480m)
    this._add({ pos: [0, 479.4, 0], size: [12, 1.2, 12], style: 'summit_pad' });
    this.summitPosition.set(0, SUMMIT_HEIGHT, 0);
  }

  _buildSummitSanctuary() {
    const group = new THREE.Group();
    group.position.set(0, SUMMIT_HEIGHT, 0);

    const goldMat = this.gameScene.materials.gold;
    const glowMat = this.gameScene.materials.summitGlow;

    // 4 Corner ceremonial obelisks
    for (const sx of [-4.6, 4.6]) {
      for (const sz of [-4.6, 4.6]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 5.0, 8), goldMat);
        pillar.position.set(sx, 2.5, sz);
        pillar.castShadow = true;
        group.add(pillar);

        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), glowMat);
        orb.position.set(sx, 5.4, sz);
        group.add(orb);
      }
    }

    // Central crystalline summit beacon
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.1, 0.8, 12), goldMat);
    pedestal.position.y = 0.4;
    group.add(pedestal);

    this.summitBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(1.25, 0), glowMat);
    this.summitBeacon.position.y = 3.2;
    group.add(this.summitBeacon);

    // Two rotating halo rings
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 28), goldMat);
    ring1.position.y = 3.2;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.1, 8, 28), glowMat);
    ring2.position.y = 3.2;
    group.add(ring1, ring2);
    this.summitRings.push(ring1, ring2);

    // Tall sky-piercing golden victory spire beam (intensifies on win)
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe999,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.summitBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 110, 14, 1, true), beamMat);
    this.summitBeam.position.y = 55;
    group.add(this.summitBeam);

    this.scene.add(group);
  }

  activateSummit() {
    this.summitActivated = true;
    if (this.summitBeam) {
      this.summitBeam.material.opacity = 0.55;
      this.summitBeam.material.color.setHex(0x8ef7ff);
    }
  }

  resetSummit() {
    this.summitActivated = false;
    if (this.summitBeam) {
      this.summitBeam.material.opacity = 0.22;
      this.summitBeam.material.color.setHex(0xffe999);
    }
  }

  update(dt, elapsed) {
    if (this.summitBeacon) {
      this.summitBeacon.rotation.y += dt * (this.summitActivated ? 2.4 : 0.9);
      this.summitBeacon.position.y = 3.2 + Math.sin(elapsed * 2.2) * 0.28;
    }
    if (this.summitRings[0]) {
      this.summitRings[0].rotation.x = elapsed * 0.7;
      this.summitRings[0].rotation.y = elapsed * 0.5;
    }
    if (this.summitRings[1]) {
      this.summitRings[1].rotation.z = -elapsed * 0.6;
      this.summitRings[1].rotation.x = Math.PI * 0.35 + Math.sin(elapsed) * 0.25;
    }
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.SUMMIT_HEIGHT = SUMMIT_HEIGHT;
window.Cloudbound.ZONES = ZONES;
window.Cloudbound.WorldBuilder = WorldBuilder;
