import * as THREE from 'three';
import {
  CAMPFIRE_POSITIONS,
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_RADIUS_X,
  LAKE_RADIUS_Z,
  VILLAGE_HOUSES,
  WATER_LEVEL,
  WORLD_SIZE,
  fbm,
  getTerrainHeight,
  getTerrainNormal,
  isNearHouse,
  smoothstep,
} from './noise';
import type { ProceduralTextures } from './textures';
import { buildHouseModel } from './models';

export interface CampfireObj {
  x: number;
  y: number;
  z: number;
  light: THREE.PointLight;
  flames: THREE.Mesh[];
}

export interface TreeObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface WorldRefs {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  waterMat: THREE.ShaderMaterial;
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  starPoints: THREE.Points;
  windowEmissiveMat: THREE.MeshStandardMaterial;
  campfires: CampfireObj[];
  treeObstacles: TreeObstacle[];
  rowboat: THREE.Group;
  ambientParticles: THREE.Points;
  ambientMat: THREE.PointsMaterial;
  dispose: () => void;
}

export function buildWorld(textures: ProceduralTextures, isSoftwareGl: boolean): WorldRefs {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // ============================================================
  // 1. HIGH-RESOLUTION VERTEX-COLORED ALPINE TERRAIN
  // ============================================================
  const segs = 160;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  const cSand = new THREE.Color(0xb8a37d);
  const cWetSand = new THREE.Color(0x6d614d);
  const cGrassLow = new THREE.Color(0x4b7734);
  const cGrassHigh = new THREE.Color(0x63893b);
  const cForest = new THREE.Color(0x365228);
  const cRock = new THREE.Color(0x6a6a6c);
  const cDarkRock = new THREE.Color(0x46484d);
  const cSnow = new THREE.Color(0xedf2f7);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const { ny } = getTerrainNormal(x, z);
    const slope = 1 - ny;
    const n = fbm(x * 0.055, z * 0.055, 3) * 0.5 + 0.5;

    if (y < WATER_LEVEL - 0.8) {
      cTmp.copy(cWetSand).lerp(cDarkRock, 0.35);
    } else if (y < WATER_LEVEL + 1.25) {
      cTmp.copy(cSand).lerp(cGrassLow, smoothstep(WATER_LEVEL + 0.25, WATER_LEVEL + 1.25, y));
    } else {
      // Base alpine meadow / forest variation
      cTmp.copy(cGrassLow).lerp(cGrassHigh, n);
      if (y > 9 && n < 0.52) {
        cTmp.lerp(cForest, 0.45);
      }

      // Exposed granite cliff rock on steeper slopes
      const rockMask = smoothstep(0.18, 0.42, slope) + smoothstep(22, 36, y) * 0.55;
      const clampedRock = Math.min(1, rockMask);
      if (clampedRock > 0) {
        const rockTone = cRock.clone().lerp(cDarkRock, n * 0.65);
        cTmp.lerp(rockTone, clampedRock);
      }

      // Snow-capped majestic mountain peaks above y = 26 (more snow on gentler slopes)
      const snowStart = 25 + (slope * 18) + (n - 0.5) * 6;
      const snowMask = smoothstep(snowStart, snowStart + 9, y);
      if (snowMask > 0) {
        cTmp.lerp(cSnow, snowMask * 0.96);
      }
    }

    // Dirt path near village center
    const dVillage = Math.hypot(x - 37, z - (-20));
    if (dVillage < 11 && y > WATER_LEVEL + 1.0) {
      const pf = (1 - smoothstep(4, 11, dVillage)) * 0.55;
      cTmp.lerp(cSand, pf);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  disposables.push(terrainGeo);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    bumpMap: textures.terrainBump,
    bumpScale: 0.22,
    roughness: 0.92,
    metalness: 0.02,
  });
  disposables.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // ============================================================
  // 2. ANIMATED SHIMMERING LAKE WATER (CUSTOM GLSL SHADER)
  // ============================================================
  const waterGeo = new THREE.PlaneGeometry(LAKE_RADIUS_X * 3.1, LAKE_RADIUS_Z * 3.1, 72, 72);
  waterGeo.rotateX(-Math.PI / 2);
  disposables.push(waterGeo);

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uSkyColor: { value: new THREE.Color(0x6da6d9) },
      uDeepColor: { value: new THREE.Color(0x0c3c5c) },
      uShallowColor: { value: new THREE.Color(0x288fa6) },
      uFogColor: { value: new THREE.Color(0x9bc0dd) },
      uFogDensity: { value: 0.0042 },
      uLightColor: { value: new THREE.Color(0xfff0d4) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.28 + uTime * 1.35) * 0.12;
        float w2 = cos(p.z * 0.34 - uTime * 1.05) * 0.1;
        float w3 = sin((p.x + p.z) * 0.52 + uTime * 1.9) * 0.05;
        p.y += w1 + w2 + w3;

        float dx = cos(p.x * 0.28 + uTime * 1.35) * 0.28 * 0.12 + cos((p.x + p.z) * 0.52 + uTime * 1.9) * 0.52 * 0.05;
        float dz = -sin(p.z * 0.34 - uTime * 1.05) * 0.34 * 0.1 + cos((p.x + p.z) * 0.52 + uTime * 1.9) * 0.52 * 0.05;
        vNormalW = normalize(vec3(-dx, 1.0, -dz));

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uLightColor;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        // Add subtle procedural ripple normal shimmer
        float r1 = sin(vWorldPos.x * 1.9 + uTime * 2.2) * cos(vWorldPos.z * 1.7 - uTime * 1.8) * 0.06;
        vec3 n = normalize(vNormalW + vec3(r1, 0.0, r1 * 0.8));

        float fresnel = pow(1.0 - max(0.0, dot(viewDir, n)), 3.2);
        vec3 reflDir = reflect(-viewDir, n);
        float spec = pow(max(0.0, dot(reflDir, uSunDir)), 96.0) * 1.65;

        // Radial hint for shallow edges vs deep center
        float dx = (vWorldPos.x - (${LAKE_CENTER_X.toFixed(1)})) / (${LAKE_RADIUS_X.toFixed(1)});
        float dz = (vWorldPos.z - (${LAKE_CENTER_Z.toFixed(1)})) / (${LAKE_RADIUS_Z.toFixed(1)});
        float edge = smoothstep(0.3, 1.02, length(vec2(dx, dz)));

        vec3 base = mix(uDeepColor, uShallowColor, edge * 0.68);
        vec3 color = mix(base, uSkyColor, fresnel * 0.72) + uLightColor * spec;

        // Gentle shore foam shimmer
        float foam = smoothstep(0.84, 0.99, edge) * (0.45 + 0.35 * sin(uTime * 2.4 + vWorldPos.x * 0.6));
        color = mix(color, vec3(0.9, 0.95, 1.0), foam * 0.45);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        color = mix(color, uFogColor, clamp(fogF, 0.0, 1.0));

        float alpha = mix(0.86, 0.56, edge * 0.55);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  disposables.push(waterMat);

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(LAKE_CENTER_X, WATER_LEVEL, LAKE_CENTER_Z);
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  // ============================================================
  // 3. DYNAMIC SKY DOME WITH SUN, MOON & ATMOSPHERIC GRADIENT
  // ============================================================
  const skyGeo = new THREE.SphereGeometry(280, 32, 20);
  disposables.push(skyGeo);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x2d6aa6) },
      uHorizonColor: { value: new THREE.Color(0xa6cbe6) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.65, 0.35).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.4, -0.65, -0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1c9) },
      uNightFactor: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));

        // Sun glow & disk
        float sunDot = max(0.0, dot(vDir, normalize(uSunDir)));
        col += uSunColor * pow(sunDot, 12.0) * 0.35 * (1.0 - uNightFactor);
        col += uSunColor * smoothstep(0.9965, 0.9992, sunDot) * 1.6 * (1.0 - uNightFactor);

        // Moon glow & disk
        float moonDot = max(0.0, dot(vDir, normalize(uMoonDir)));
        col += vec3(0.55, 0.72, 1.0) * pow(moonDot, 18.0) * 0.35 * uNightFactor;
        col += vec3(0.92, 0.95, 1.0) * smoothstep(0.997, 0.999, moonDot) * 1.35 * uNightFactor;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyMat);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // Starfield visible at dusk/night
  const starCount = 650;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.88 + 0.08);
    const r = 250;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 2.6,
    transparent: true,
    opacity: 0,
    sizeAttenuation: true,
    map: textures.glowSprite,
    depthWrite: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  group.add(starPoints);
  disposables.push(starGeo, starMat);

  // ============================================================
  // 4. VILLAGE HOUSES, CHALETS, BARN & WATCHTOWER
  // ============================================================
  const windowEmissiveMat = new THREE.MeshStandardMaterial({
    color: 0x3b4858,
    emissive: 0xffb347,
    emissiveIntensity: 0.15,
    roughness: 0.2,
    metalness: 0.4,
  });
  disposables.push(windowEmissiveMat);

  for (const spec of VILLAGE_HOUSES) {
    const hMesh = buildHouseModel(spec, textures, windowEmissiveMat);
    const y = getTerrainHeight(spec.x, spec.z);
    hMesh.position.set(spec.x, y, spec.z);
    hMesh.rotation.y = spec.rotY;
    group.add(hMesh);
  }

  // Split-rail wooden fences around the village pasture
  const fenceMat = new THREE.MeshStandardMaterial({ map: textures.woodPlanks, roughness: 0.88 });
  disposables.push(fenceMat);
  const fencePts = [
    [25, -18], [26, -24], [28, -32],
    [52, -12], [58, -15], [60, -24],
  ];
  for (let i = 0; i < fencePts.length; i += 2) {
    const [x1, z1] = fencePts[i];
    const [x2, z2] = fencePts[i + 1];
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const fx = x1 + ((x2 - x1) * s) / steps;
      const fz = z1 + ((z2 - z1) * s) / steps;
      const fy = getTerrainHeight(fx, fz);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.45, 6), fenceMat);
      post.position.set(fx, fy + 0.65, fz);
      post.castShadow = true;
      group.add(post);
      if (s < steps) {
        const nx = x1 + ((x2 - x1) * (s + 1)) / steps;
        const nz = z1 + ((z2 - z1) * (s + 1)) / steps;
        const ny = getTerrainHeight(nx, nz);
        const len = Math.hypot(nx - fx, nz - fz);
        const ang = Math.atan2(nx - fx, nz - fz);
        for (const ry of [0.55, 1.05]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, len), fenceMat);
          rail.position.set((fx + nx) * 0.5, (fy + ny) * 0.5 + ry, (fz + nz) * 0.5);
          rail.rotation.y = ang;
          rail.castShadow = true;
          group.add(rail);
        }
      }
    }
  }

  // Wooden Dock extending into the Lake + Bobbing Rowboat
  const dockGroup = new THREE.Group();
  const dockX = 19;
  const dockZ = 4;
  dockGroup.position.set(dockX, WATER_LEVEL + 0.55, dockZ);
  dockGroup.rotation.y = -0.35;
  for (let i = 0; i < 8; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.72), fenceMat);
    plank.position.set(-i * 0.85, 0, 0);
    plank.rotation.y = Math.PI / 2;
    plank.castShadow = true;
    plank.receiveShadow = true;
    dockGroup.add(plank);
  }
  for (let i = 0; i < 4; i++) {
    for (const s of [-1.1, 1.1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 6), fenceMat);
      p.position.set(-i * 2.1, -1.0, s);
      p.castShadow = true;
      dockGroup.add(p);
    }
  }
  group.add(dockGroup);

  const rowboat = new THREE.Group();
  const boatMat = new THREE.MeshStandardMaterial({ color: 0x6c4327, roughness: 0.78 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 3.1), boatMat);
  hull.position.y = 0.12;
  hull.castShadow = true;
  rowboat.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.2, 4), boatMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 1, 0.42);
  bow.position.set(0, 0.2, 2.0);
  rowboat.add(bow);
  rowboat.position.set(11.5, WATER_LEVEL + 0.05, 8.5);
  rowboat.rotation.y = 0.65;
  group.add(rowboat);

  // ============================================================
  // 5. CAMPFIRES WITH FLICKERING FLAMES & WARM POINT LIGHTS
  // ============================================================
  const campfires: CampfireObj[] = [];
  const fireStoneMat = new THREE.MeshStandardMaterial({ color: 0x55524e, roughness: 0.92 });
  const logMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.9 });
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xff6a14, transparent: true, opacity: 0.9 });
  const flameInnerMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  disposables.push(fireStoneMat, logMat, flameOuterMat, flameInnerMat);

  for (const cp of CAMPFIRE_POSITIONS) {
    const cy = getTerrainHeight(cp.x, cp.z);
    const cf = new THREE.Group();
    cf.position.set(cp.x, cy, cp.z);

    // Ring of hearth stones
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), fireStoneMat);
      st.position.set(Math.cos(a) * 0.95, 0.14, Math.sin(a) * 0.95);
      st.scale.set(1.1, 0.72, 1.0);
      st.castShadow = true;
      cf.add(st);
    }
    // Crossed logs
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.4, 6), logMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i / 3) * Math.PI;
      log.position.y = 0.22;
      cf.add(log);
    }
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const fm = new THREE.Mesh(
        new THREE.ConeGeometry(i === 2 ? 0.24 : 0.42 - i * 0.08, i === 2 ? 0.95 : 1.25 - i * 0.15, 7),
        i === 2 ? flameInnerMat : flameOuterMat,
      );
      fm.position.set((i - 1) * 0.12, 0.75 + i * 0.05, (i % 2) * 0.08);
      cf.add(fm);
      flames.push(fm);
    }

    const light = new THREE.PointLight(0xff8e36, 14, 24, 1.6);
    light.position.set(0, 1.9, 0);
    cf.add(light);

    group.add(cf);
    campfires.push({ x: cp.x, y: cy, z: cp.z, light, flames });
  }

  // ============================================================
  // 6. INSTANCED LUSH PINE FOREST, DECIDUOUS TREES, ROCKS & GRASS
  // ============================================================
  const treeObstacles: TreeObstacle[] = [];
  const pinePositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
  const oakPositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];

  for (let i = 0; i < 290; i++) {
    const angle = Math.random() * Math.PI * 2;
    const rad = 18 + Math.pow(Math.random(), 0.72) * 118;
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const y = getTerrainHeight(x, z);
    const { ny } = getTerrainNormal(x, z);

    if (y < WATER_LEVEL + 1.15 || y > 26 || ny < 0.78) continue;
    if (isNearHouse(x, z, 5.2)) continue;
    // Keep village square & main lakeside clearing open
    if (Math.hypot(x - 37, z - (-20)) < 14) continue;
    if (Math.hypot(x - 16, z - 8) < 10) continue;

    // Slight spacing check
    let tooClose = false;
    for (let j = 0; j < treeObstacles.length; j++) {
      if (Math.hypot(x - treeObstacles[j].x, z - treeObstacles[j].z) < 4.3) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const s = 0.8 + Math.random() * 0.72;
    const rot = Math.random() * Math.PI * 2;
    treeObstacles.push({ x, z, radius: 0.75 * s });
    if (y > 9 || Math.random() < 0.68) {
      pinePositions.push({ x, y, z, s, rot });
    } else {
      oakPositions.push({ x, y, z, s, rot });
    }
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Instanced Pine Trunks & 3-Tier Needle Canopies
  const pineCount = pinePositions.length;
  const trunkMat = new THREE.MeshStandardMaterial({ map: textures.bark, roughness: 0.92 });
  const pineNeedleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.02 });
  const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 4.2, 7);
  const pineTier1Geo = new THREE.ConeGeometry(2.6, 4.4, 8);
  const pineTier2Geo = new THREE.ConeGeometry(2.05, 3.8, 8);
  const pineTier3Geo = new THREE.ConeGeometry(1.38, 3.1, 7);
  disposables.push(trunkMat, pineNeedleMat, pineTrunkGeo, pineTier1Geo, pineTier2Geo, pineTier3Geo);

  const pTrunks = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, pineCount);
  const pT1 = new THREE.InstancedMesh(pineTier1Geo, pineNeedleMat, pineCount);
  const pT2 = new THREE.InstancedMesh(pineTier2Geo, pineNeedleMat, pineCount);
  const pT3 = new THREE.InstancedMesh(pineTier3Geo, pineNeedleMat, pineCount);
  pTrunks.castShadow = !isSoftwareGl;
  pT1.castShadow = !isSoftwareGl;
  pT2.castShadow = !isSoftwareGl;
  pT3.castShadow = !isSoftwareGl;
  pT1.receiveShadow = true;
  pT2.receiveShadow = true;

  for (let i = 0; i < pineCount; i++) {
    const p = pinePositions[i];
    dummy.position.set(p.x, p.y + 1.9 * p.s, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    const gShift = 0.88 + Math.random() * 0.28;
    tint.setRGB(0.14 * gShift, 0.34 * gShift, 0.16 * gShift);

    dummy.position.set(p.x, p.y + 3.8 * p.s, p.z);
    dummy.updateMatrix();
    pT1.setMatrixAt(i, dummy.matrix);
    pT1.setColorAt(i, tint);

    dummy.position.set(p.x, p.y + 5.8 * p.s, p.z);
    dummy.rotation.y = p.rot + 0.5;
    dummy.updateMatrix();
    pT2.setMatrixAt(i, dummy.matrix);
    pT2.setColorAt(i, tint.clone().multiplyScalar(1.08));

    dummy.position.set(p.x, p.y + 7.5 * p.s, p.z);
    dummy.rotation.y = p.rot + 1.1;
    dummy.updateMatrix();
    pT3.setMatrixAt(i, dummy.matrix);
    pT3.setColorAt(i, tint.clone().multiplyScalar(1.16));
  }
  pTrunks.computeBoundingSphere();
  pT1.computeBoundingSphere();
  pT2.computeBoundingSphere();
  pT3.computeBoundingSphere();
  group.add(pTrunks, pT1, pT2, pT3);

  // Instanced Deciduous Oaks (branching canopy puffs)
  const oakCount = oakPositions.length;
  const oakLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const oakTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 3.6, 8);
  const oakCrownGeo = new THREE.DodecahedronGeometry(2.15, 1);
  disposables.push(oakLeafMat, oakTrunkGeo, oakCrownGeo);

  const oTrunks = new THREE.InstancedMesh(oakTrunkGeo, trunkMat, oakCount);
  const oCrownA = new THREE.InstancedMesh(oakCrownGeo, oakLeafMat, oakCount);
  const oCrownB = new THREE.InstancedMesh(oakCrownGeo, oakLeafMat, oakCount);
  oTrunks.castShadow = !isSoftwareGl;
  oCrownA.castShadow = !isSoftwareGl;
  oCrownA.receiveShadow = true;

  for (let i = 0; i < oakCount; i++) {
    const p = oakPositions[i];
    dummy.position.set(p.x, p.y + 1.7 * p.s, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    oTrunks.setMatrixAt(i, dummy.matrix);

    const autumn = Math.random() < 0.2;
    if (autumn) {
      tint.setRGB(0.68 + Math.random() * 0.14, 0.42 + Math.random() * 0.12, 0.14);
    } else {
      const v = 0.85 + Math.random() * 0.28;
      tint.setRGB(0.24 * v, 0.48 * v, 0.17 * v);
    }
    dummy.position.set(p.x, p.y + 4.4 * p.s, p.z);
    dummy.scale.set(p.s * 1.15, p.s * 0.9, p.s * 1.05);
    dummy.updateMatrix();
    oCrownA.setMatrixAt(i, dummy.matrix);
    oCrownA.setColorAt(i, tint);

    dummy.position.set(p.x + Math.cos(p.rot) * 1.15 * p.s, p.y + 3.8 * p.s, p.z + Math.sin(p.rot) * 1.15 * p.s);
    dummy.scale.setScalar(p.s * 0.72);
    dummy.updateMatrix();
    oCrownB.setMatrixAt(i, dummy.matrix);
    oCrownB.setColorAt(i, tint.clone().multiplyScalar(1.06));
  }
  oTrunks.computeBoundingSphere();
  oCrownA.computeBoundingSphere();
  oCrownB.computeBoundingSphere();
  group.add(oTrunks, oCrownA, oCrownB);

  // Instanced Granite Boulders
  const rockCount = 95;
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = !isSoftwareGl;
  rocks.receiveShadow = true;
  disposables.push(rockGeo, rockMat);

  for (let i = 0; i < rockCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 22 + Math.random() * 112;
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    const ry = getTerrainHeight(rx, rz);
    if (isNearHouse(rx, rz, 4.5) || ry < WATER_LEVEL - 0.3) {
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      continue;
    }
    const sx = 0.7 + Math.random() * 1.85;
    const sy = 0.55 + Math.random() * 1.25;
    const sz = 0.7 + Math.random() * 1.7;
    dummy.position.set(rx, ry + sy * 0.25, rz);
    dummy.rotation.set(Math.random(), Math.random() * 3, Math.random());
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const rv = 0.36 + Math.random() * 0.22;
    tint.setRGB(rv, rv * 0.99, rv * 0.97);
    rocks.setColorAt(i, tint);
  }
  rocks.computeBoundingSphere();
  group.add(rocks);

  // Instanced Lakeside Reeds & Alpine Meadow Grass Tufts
  const grassCount = 380;
  const grassGeo = new THREE.ConeGeometry(0.18, 0.95, 4);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  disposables.push(grassGeo, grassMat);

  for (let i = 0; i < grassCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 8 + Math.random() * 88;
    const gx = Math.cos(ang) * rad;
    const gz = Math.sin(ang) * rad;
    const gy = getTerrainHeight(gx, gz);
    if (gy < WATER_LEVEL + 0.05 || gy > 14 || isNearHouse(gx, gz, 2.5)) {
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      continue;
    }
    const sc = 0.75 + Math.random() * 0.85;
    dummy.position.set(gx, gy + 0.38 * sc, gz);
    dummy.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * Math.PI, (Math.random() - 0.5) * 0.2);
    dummy.scale.set(sc, sc * (gy < WATER_LEVEL + 1.0 ? 1.65 : 1.0), sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    if (Math.random() < 0.14) {
      // Wildflower accents
      tint.setHex(Math.random() < 0.5 ? 0xf2d14b : 0xd6e6f5);
    } else if (gy < WATER_LEVEL + 1.0) {
      tint.setHex(0x6e8538);
    } else {
      tint.setRGB(0.28 + Math.random() * 0.12, 0.5 + Math.random() * 0.16, 0.18 + Math.random() * 0.08);
    }
    grassMesh.setColorAt(i, tint);
  }
  grassMesh.computeBoundingSphere();
  group.add(grassMesh);

  // ============================================================
  // 7. AMBIENT ATMOSPHERIC PARTICLES (Pollen by Day / Fireflies by Night)
  // ============================================================
  const pCount = 190;
  const pArr = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    const px = (Math.random() - 0.5) * 160;
    const pz = (Math.random() - 0.5) * 160;
    pArr[i * 3] = px;
    pArr[i * 3 + 1] = Math.max(WATER_LEVEL + 0.8, getTerrainHeight(px, pz) + 0.8 + Math.random() * 9);
    pArr[i * 3 + 2] = pz;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const ambientMat = new THREE.PointsMaterial({
    color: 0xffefad,
    size: 0.72,
    map: textures.glowSprite,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ambientParticles = new THREE.Points(pGeo, ambientMat);
  group.add(ambientParticles);
  disposables.push(pGeo, ambientMat);

  return {
    group,
    waterMesh,
    waterMat,
    skyMesh,
    skyMat,
    starPoints,
    windowEmissiveMat,
    campfires,
    treeObstacles,
    rowboat,
    ambientParticles,
    ambientMat,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
