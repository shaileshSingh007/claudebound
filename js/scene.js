import * as THREE from 'three';

export const ZONE_ATMOSPHERES = [
  { name: 'The Forgotten Ground', minY: 0, maxY: 60, zenith: 0x3476d6, horizon: 0xf6c98e, fog: 0xdcb992, sun: 0xffe6ba, fogNear: 52, fogFar: 240 },
  { name: 'The Construction Climb', minY: 60, maxY: 120, zenith: 0x2669c9, horizon: 0xb4dcf7, fog: 0xaad2ec, sun: 0xfff4d9, fogNear: 55, fogFar: 255 },
  { name: 'The Giant Object World', minY: 120, maxY: 180, zenith: 0x247cd9, horizon: 0xa2e6ff, fog: 0x9cdaf5, sun: 0xffffff, fogNear: 60, fogFar: 265 },
  { name: 'The Natural Heights', minY: 180, maxY: 240, zenith: 0x1b748a, horizon: 0xade8d2, fog: 0x9ed8c6, sun: 0xf7ffdb, fogNear: 60, fogFar: 275 },
  { name: 'The Industrial Sky', minY: 240, maxY: 300, zenith: 0x45457a, horizon: 0xf5a26e, fog: 0xdc9272, sun: 0xffc78f, fogNear: 65, fogFar: 285 },
  { name: 'The Floating Islands', minY: 300, maxY: 360, zenith: 0x2d3578, horizon: 0xc996db, fog: 0xa18ac9, sun: 0xffdbf2, fogNear: 70, fogFar: 300 },
  { name: 'Above the Clouds', minY: 360, maxY: 422, zenith: 0x163b8c, horizon: 0xe6f6ff, fog: 0xcce6ff, sun: 0xfff9e8, fogNear: 75, fogFar: 330 },
  { name: 'The Final Summit', minY: 422, maxY: 495, zenith: 0x0d1a4a, horizon: 0xffdc91, fog: 0xcab69e, sun: 0xfff3c4, fogNear: 85, fogFar: 380 }
];

function createSoftParticleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 248, 224, 0.72)');
  grad.addColorStop(0.7, 'rgba(255, 232, 180, 0.22)');
  grad.addColorStop(1, 'rgba(255, 232, 180, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  // Warm-to-cool stylized sky hemisphere + bright sun bounce for crisp PBR highlights
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 zenith = vec3(0.30, 0.56, 0.92);
        vec3 horizon = vec3(0.98, 0.86, 0.68);
        vec3 ground = vec3(0.45, 0.39, 0.34);
        vec3 col = y >= 0.0
          ? mix(horizon, zenith, pow(y, 0.6))
          : mix(horizon * 0.75, ground, pow(-y, 0.5));
        vec3 sunDir = normalize(vec3(0.55, 0.68, 0.42));
        float sunAmt = max(dot(vDir, sunDir), 0.0);
        col += vec3(1.4, 1.25, 0.95) * pow(sunAmt, 24.0);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const envRT = pmrem.fromScene(envScene, 0.04);
  skyGeo.dispose();
  skyMat.dispose();
  pmrem.dispose();
  return envRT;
}

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xdcb992, 52, 230);

    // Lightweight procedural sky/sun IBL environment for stylized PBR reflections & shadow fill
    this._envRT = createProceduralEnvMap(this.renderer);
    this.scene.environment = this._envRT.texture;
    this.scene.environmentIntensity = 0.62;

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.15,
      580
    );

    this.textures = this._loadTextures();
    this.materials = this._createSharedMaterials();
    this._setupLighting();
    this._setupSkyDome();
    this._setupHorizonBackdrop();
    this._setupAmbientCloudsAndMotes();

    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();
    this._curZenith = new THREE.Color(ZONE_ATMOSPHERES[0].zenith);
    this._curHorizon = new THREE.Color(ZONE_ATMOSPHERES[0].horizon);
    this._curFog = new THREE.Color(ZONE_ATMOSPHERES[0].fog);
    this._curSun = new THREE.Color(ZONE_ATMOSPHERES[0].sun);

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this.contextLost = false;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.resize();
    });
  }

  _loadTextures() {
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy() || 4, 8);

    const loadMap = (path, isColor, repeatX = 1, repeatY = 1) => {
      const tex = loader.load(path);
      if (isColor) {
        tex.colorSpace = THREE.SRGBColorSpace;
      }
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = maxAniso;
      return tex;
    };

    const loadPBRSet = (baseName, rx = 1, ry = 1) => ({
      map: loadMap(`assets/textures/${baseName}.png`, true, rx, ry),
      normalMap: loadMap(`assets/textures/${baseName}_normal.png`, false, rx, ry),
      roughnessMap: loadMap(`assets/textures/${baseName}_roughness.png`, false, rx, ry)
    });

    return {
      wood: loadPBRSet('wood', 1, 1),
      metal: loadPBRSet('metal', 1, 1),
      concrete: loadPBRSet('concrete', 1, 1),
      concreteGround: loadPBRSet('concrete', 10, 10),
      stone: loadPBRSet('stone', 1, 1)
    };
  }

  _createSharedMaterials() {
    const t = this.textures;
    const normalSoft = new THREE.Vector2(0.75, 0.75);
    const normalCrisp = new THREE.Vector2(1.05, 1.05);

    return {
      wood: new THREE.MeshStandardMaterial({
        map: t.wood.map,
        normalMap: t.wood.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.wood.roughnessMap,
        roughness: 0.82,
        metalness: 0.04
      }),
      woodDark: new THREE.MeshStandardMaterial({
        map: t.wood.map,
        normalMap: t.wood.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.wood.roughnessMap,
        color: 0xc49566,
        roughness: 0.85,
        metalness: 0.05
      }),
      metal: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.metal.roughnessMap,
        color: 0xd0dce8,
        roughness: 0.46,
        metalness: 0.42
      }),
      metalDark: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalSoft,
        color: 0x5c6978,
        roughness: 0.52,
        metalness: 0.45
      }),
      // Vibrant sunlit painted weathered metals (albedo boosted to compensate for metal.png steel base)
      metalRed: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.metal.roughnessMap,
        color: 0xff8c78,
        roughness: 0.48,
        metalness: 0.28
      }),
      metalBlue: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.metal.roughnessMap,
        color: 0x6ec0ff,
        roughness: 0.46,
        metalness: 0.28
      }),
      metalYellow: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.metal.roughnessMap,
        color: 0xffdc64,
        roughness: 0.44,
        metalness: 0.25
      }),
      metalGreen: new THREE.MeshStandardMaterial({
        map: t.metal.map,
        normalMap: t.metal.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.metal.roughnessMap,
        color: 0x74db9c,
        roughness: 0.48,
        metalness: 0.28
      }),
      concrete: new THREE.MeshStandardMaterial({
        map: t.concrete.map,
        normalMap: t.concrete.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.concrete.roughnessMap,
        roughness: 0.88,
        metalness: 0.04
      }),
      concreteGround: new THREE.MeshStandardMaterial({
        map: t.concreteGround.map,
        normalMap: t.concreteGround.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.concreteGround.roughnessMap,
        color: 0xe6e0d5,
        roughness: 0.9,
        metalness: 0.04
      }),
      stone: new THREE.MeshStandardMaterial({
        map: t.stone.map,
        normalMap: t.stone.normalMap,
        normalScale: normalCrisp,
        roughnessMap: t.stone.roughnessMap,
        roughness: 0.86,
        metalness: 0.05
      }),
      grass: new THREE.MeshStandardMaterial({ color: 0x5eb357, roughness: 0.88, metalness: 0.02 }),
      ice: new THREE.MeshStandardMaterial({
        color: 0xa4f2ff,
        roughness: 0.1,
        metalness: 0.22,
        emissive: 0x1c5e75,
        emissiveIntensity: 0.28
      }),
      bounce: new THREE.MeshStandardMaterial({
        color: 0xff5a7a,
        roughness: 0.32,
        metalness: 0.12,
        emissive: 0x7a162d,
        emissiveIntensity: 0.32
      }),
      spring: new THREE.MeshStandardMaterial({
        color: 0x36eb9f,
        roughness: 0.28,
        metalness: 0.25,
        emissive: 0x136e49,
        emissiveIntensity: 0.38
      }),
      unstable: new THREE.MeshStandardMaterial({
        map: t.wood.map,
        normalMap: t.wood.normalMap,
        normalScale: normalSoft,
        color: 0xffab57,
        roughness: 0.72,
        metalness: 0.08
      }),
      breakable: new THREE.MeshStandardMaterial({
        map: t.concrete.map,
        normalMap: t.concrete.normalMap,
        normalScale: normalCrisp,
        color: 0xd99277,
        roughness: 0.88,
        metalness: 0.03
      }),
      gold: new THREE.MeshStandardMaterial({
        color: 0xffd25c,
        roughness: 0.28,
        metalness: 0.58,
        emissive: 0x704e08,
        emissiveIntensity: 0.28
      }),
      summitGlow: new THREE.MeshStandardMaterial({
        color: 0x94f8ff,
        roughness: 0.18,
        metalness: 0.25,
        emissive: 0x38d8eb,
        emissiveIntensity: 0.82
      }),
      cloud: new THREE.MeshStandardMaterial({
        color: 0xf9fcff,
        roughness: 0.94,
        metalness: 0.0,
        emissive: 0x324661,
        emissiveIntensity: 0.14
      }),
      glassDark: new THREE.MeshStandardMaterial({
        color: 0x26485e,
        roughness: 0.12,
        metalness: 0.72
      }),
      glass: new THREE.MeshStandardMaterial({
        color: 0xc8f4ff,
        roughness: 0.06,
        metalness: 0.18,
        emissive: 0x1a5670,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.48
      }),
      glassFrame: new THREE.MeshStandardMaterial({
        color: 0xe6f7ff,
        roughness: 0.22,
        metalness: 0.65
      }),
      slidingAccent: new THREE.MeshStandardMaterial({
        color: 0x38e8ff,
        roughness: 0.24,
        metalness: 0.35,
        emissive: 0x1482a0,
        emissiveIntensity: 0.55
      }),
      conveyorBelt: new THREE.MeshStandardMaterial({
        color: 0x252d3a,
        roughness: 0.78,
        metalness: 0.25
      }),
      warmLamp: new THREE.MeshStandardMaterial({
        color: 0xfff3c4,
        emissive: 0xffcc66,
        emissiveIntensity: 1.4,
        roughness: 0.2
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: 0x24272c,
        roughness: 0.92,
        metalness: 0.04
      }),
      hazardOrange: new THREE.MeshStandardMaterial({
        color: 0xf26422,
        roughness: 0.5,
        metalness: 0.06
      })
    };
  }

  _setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x9c8670, 1.45);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe8c2, 2.65);
    this.sunLight.position.set(28, 45, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool sky rim fill from opposite side so character and platform edges stay crisp
    this.rimLight = new THREE.DirectionalLight(0xa3d2ff, 0.85);
    this.rimLight.position.set(-24, 20, -26);
    this.scene.add(this.rimLight);
  }

  _setupSkyDome() {
    const geo = new THREE.SphereGeometry(460, 28, 18);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(ZONE_ATMOSPHERES[0].zenith) },
        bottomColor: { value: new THREE.Color(ZONE_ATMOSPHERES[0].horizon) },
        sunColor: { value: new THREE.Color(ZONE_ATMOSPHERES[0].sun) },
        sunDir: { value: new THREE.Vector3(28, 42, 22).normalize() },
        starStrength: { value: 0.0 },
        time: { value: 0.0 }
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        uniform float starStrength;
        uniform float time;
        varying vec3 vDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.92 + 0.08, 0.0, 1.0);
          vec3 col = mix(bottomColor, topColor, pow(h, 0.58));

          // Soft atmospheric horizon mist glow
          float horizonBand = exp(-abs(d.y) * 7.5);
          col = mix(col, bottomColor * 1.12, horizonBand * 0.45);

          // Glowing sun disc & golden atmospheric halo
          float sunDot = max(dot(d, normalize(sunDir)), 0.0);
          float sunHalo = pow(sunDot, 7.0) * 0.32 + pow(sunDot, 48.0) * 0.55;
          float sunDisc = smoothstep(0.9965, 0.9988, sunDot);
          col += sunColor * (sunHalo + sunDisc * 1.35);

          // Subtle twinkling high-altitude stars
          if (starStrength > 0.01 && d.y > 0.15) {
            vec3 cell = floor(d * 190.0);
            float n = hash(cell);
            if (n > 0.993) {
              float twinkle = 0.65 + 0.35 * sin(time * 2.4 + n * 120.0);
              col += vec3(0.95, 0.97, 1.0) * starStrength * twinkle * smoothstep(0.15, 0.55, d.y);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDome);
  }

  _setupHorizonBackdrop() {
    // Distant stylized layered mountain ridges & flat-topped mesas around the horizon
    const group = new THREE.Group();
    const farRidgeMat = new THREE.MeshStandardMaterial({
      color: 0xb59c8b,
      roughness: 0.98,
      metalness: 0.0
    });
    const nearMesaMat = new THREE.MeshStandardMaterial({
      color: 0x917c6e,
      roughness: 0.96,
      metalness: 0.02
    });

    // Outer rolling mountain silhouettes (wide, gentle slopes)
    const ridgeCount = 26;
    for (let i = 0; i < ridgeCount; i++) {
      const a = (i / ridgeCount) * Math.PI * 2 + (i % 3) * 0.09;
      const dist = 175 + (i % 4) * 28;
      const height = 22 + (i % 5) * 9;
      const topR = 10 + (i % 4) * 6;
      const botR = 32 + (i % 5) * 10;

      const mesa = new THREE.Mesh(
        new THREE.CylinderGeometry(topR, botR, height, 7),
        i % 2 === 0 ? farRidgeMat : nearMesaMat
      );
      mesa.position.set(Math.cos(a) * dist, -18 + height * 0.45, Math.sin(a) * dist);
      mesa.rotation.y = i * 0.85;
      mesa.scale.set(1.55, 1.0, 0.95);
      group.add(mesa);
    }

    // Subtle sea-of-mist disc far below so looking down feels dramatic
    const mistDisc = new THREE.Mesh(
      new THREE.CircleGeometry(340, 32),
      new THREE.MeshBasicMaterial({
        color: 0xdcc0a0,
        transparent: true,
        opacity: 0.58
      })
    );
    mistDisc.rotation.x = -Math.PI / 2;
    mistDisc.position.y = -22;
    group.add(mistDisc);
    this.mistDisc = mistDisc;

    this.scene.add(group);
  }

  _setupAmbientCloudsAndMotes() {
    this.cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf2,
      roughness: 0.94,
      metalness: 0.0,
      emissive: 0x455873,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.86
    });
    const puffGeo = new THREE.SphereGeometry(1, 12, 10);

    // Distributed stylized cloud rings at mid and high altitudes up to 480m
    this.clouds = [];
    for (let i = 0; i < 72; i++) {
      const cluster = new THREE.Group();
      const angle = (i / 72) * Math.PI * 2 + (i % 5) * 0.35;
      const layerY = 38 + (i % 14) * 32 + Math.sin(i * 1.7) * 7;
      const radius = i > 42 ? 28 + (i % 6) * 14 : 46 + (i % 5) * 18;

      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(puffGeo, cloudMat);
        const s = 3.6 + ((i + p) % 4) * 1.65;
        mesh.scale.set(s * 1.55, s * 0.62, s * 1.18);
        mesh.position.set((p - 1) * s * 0.82, (p % 2) * 0.95, ((p * 3) % 3 - 1) * 1.35);
        cluster.add(mesh);
      }

      cluster.position.set(Math.cos(angle) * radius, layerY, Math.sin(angle) * radius);
      this.cloudGroup.add(cluster);
      this.clouds.push({
        group: cluster,
        angle,
        radius,
        speed: 0.011 + (i % 5) * 0.0045,
        baseY: layerY
      });
    }
    this.scene.add(this.cloudGroup);

    // Soft glowing sunlit dust/wind motes around the player (circular sprite instead of raw squares!)
    const moteCount = 190;
    const positions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 52;
      positions[i * 3 + 1] = Math.random() * 42;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 52;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const moteTex = createSoftParticleTexture();
    const moteMat = new THREE.PointsMaterial({
      color: 0xfff5d4,
      map: moteTex,
      size: 0.42,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.motes);
  }

  setQuality(level) {
    const dpr = window.devicePixelRatio || 1;
    if (level === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1));
      this.sunLight.castShadow = false;
      this.motes.visible = false;
    } else if (level === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.motes.visible = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.motes.visible = true;
    }
    this.resize();
  }

  updateAtmosphere(playerPos, elapsed, dt) {
    // Keep sky dome and shadow frustum centered on player
    this.skyDome.position.set(playerPos.x, playerPos.y, playerPos.z);
    this.sunLight.position.set(playerPos.x + 28, playerPos.y + 42, playerPos.z + 22);
    this.sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z);
    this.sunLight.target.updateMatrixWorld();

    // Smoothly blend sky & fog across the 8 altitude zones
    const y = Math.max(0, playerPos.y);
    let idx = 0;
    for (let i = 0; i < ZONE_ATMOSPHERES.length; i++) {
      if (y >= ZONE_ATMOSPHERES[i].minY) idx = i;
    }
    const curr = ZONE_ATMOSPHERES[idx];
    const next = ZONE_ATMOSPHERES[Math.min(idx + 1, ZONE_ATMOSPHERES.length - 1)];
    const span = Math.max(1, curr.maxY - curr.minY);
    const blend = THREE.MathUtils.clamp((y - curr.minY) / span, 0, 1);

    this._tmpColorA.setHex(curr.zenith);
    this._tmpColorB.setHex(next.zenith);
    this._tmpColorA.lerp(this._tmpColorB, blend);
    this._curZenith.lerp(this._tmpColorA, Math.min(1, dt * 2.5));

    this._tmpColorA.setHex(curr.horizon);
    this._tmpColorB.setHex(next.horizon);
    this._tmpColorA.lerp(this._tmpColorB, blend);
    this._curHorizon.lerp(this._tmpColorA, Math.min(1, dt * 2.5));

    this._tmpColorA.setHex(curr.fog);
    this._tmpColorB.setHex(next.fog);
    this._tmpColorA.lerp(this._tmpColorB, blend);
    this._curFog.lerp(this._tmpColorA, Math.min(1, dt * 2.5));

    this._tmpColorA.setHex(curr.sun);
    this._tmpColorB.setHex(next.sun);
    this._tmpColorA.lerp(this._tmpColorB, blend);
    this._curSun.lerp(this._tmpColorA, Math.min(1, dt * 2.5));

    const u = this.skyDome.material.uniforms;
    u.topColor.value.copy(this._curZenith);
    u.bottomColor.value.copy(this._curHorizon);
    u.sunColor.value.copy(this._curSun);
    u.starStrength.value = THREE.MathUtils.clamp((y - 250) / 180, 0, 1);
    u.time.value = elapsed;

    this.scene.fog.color.copy(this._curFog);
    this.scene.fog.near = THREE.MathUtils.lerp(curr.fogNear, next.fogNear, blend);
    this.scene.fog.far = THREE.MathUtils.lerp(curr.fogFar, next.fogFar, blend);
    this.sunLight.color.copy(this._curSun);
    if (this.mistDisc) {
      this.mistDisc.material.color.copy(this._curFog);
    }

    // Drift ambient clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.angle += c.speed * dt;
      c.group.position.x = Math.cos(c.angle) * c.radius;
      c.group.position.z = Math.sin(c.angle) * c.radius;
      c.group.position.y = c.baseY + Math.sin(elapsed * 0.4 + i) * 0.85;
    }

    // Float ambient motes near player
    this.motes.position.set(playerPos.x, Math.max(0, playerPos.y - 12), playerPos.z);
    this.motes.rotation.y = elapsed * 0.035;
  }

  resize() {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  render() {
    if (this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.ZONE_ATMOSPHERES = ZONE_ATMOSPHERES;
window.Cloudbound.GameScene = GameScene;
