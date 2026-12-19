import * as THREE from 'three';
import type { AnimalSpecies, HorseCoat, HousePlacement } from './types';
import type { ProceduralTextures } from './textures';

export interface AnimatedRig {
  group: THREE.Group;
  legs?: THREE.Object3D[];
  leftWing?: THREE.Object3D;
  rightWing?: THREE.Object3D;
  tail?: THREE.Object3D;
  head?: THREE.Object3D;
  neck?: THREE.Object3D;
  cape?: THREE.Object3D;
  weaponPivot?: THREE.Object3D;
  swordMesh?: THREE.Object3D;
  bowMesh?: THREE.Object3D;
  spearMesh?: THREE.Object3D;
  saddleGroup?: THREE.Group;
  riderAnchor?: THREE.Object3D;
  auraMesh?: THREE.Mesh;
}

// Helper for crisp shadow-enabled meshes
function m(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

export function createContactShadow(textures: ProceduralTextures, radius = 1.1): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.45,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.04;
  return mesh;
}

// ============================================================
// PLAYER WARRIOR (Composite ~22 parts with weapon switching)
// ============================================================
export function buildPlayerModel(): AnimatedRig {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xbec6d0, metalness: 0.85, roughness: 0.25 });
  const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x3a404a, metalness: 0.72, roughness: 0.38 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c3820, metalness: 0.08, roughness: 0.78 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x9b2226, metalness: 0.05, roughness: 0.82, side: THREE.DoubleSide });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a982, metalness: 0.02, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8a845, metalness: 0.88, roughness: 0.26 });

  const legs: THREE.Object3D[] = [];
  // Articulated legs
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.16, 0.78, 0);
    legPivot.add(m(new THREE.CylinderGeometry(0.11, 0.095, 0.46, 8), darkIronMat, 0, -0.22, 0));
    legPivot.add(m(new THREE.CylinderGeometry(0.095, 0.09, 0.3, 8), leatherMat, 0, -0.56, 0));
    legPivot.add(m(new THREE.BoxGeometry(0.17, 0.12, 0.28), leatherMat, 0, -0.72, 0.05));
    group.add(legPivot);
    legs.push(legPivot);
  }

  // Tunic skirt
  group.add(m(new THREE.CylinderGeometry(0.28, 0.36, 0.42, 10), crimsonMat, 0, 0.78, 0));
  // Belt with gold buckle
  group.add(m(new THREE.CylinderGeometry(0.295, 0.295, 0.11, 10), leatherMat, 0, 0.92, 0));
  group.add(m(new THREE.BoxGeometry(0.12, 0.1, 0.06), goldMat, 0, 0.92, 0.29));

  // Armored chestplate
  const torso = m(new THREE.CylinderGeometry(0.32, 0.25, 0.56, 10), steelMat, 0, 1.24, 0);
  torso.scale.set(1.06, 1, 0.76);
  group.add(torso);
  // Leather chest strap
  group.add(m(new THREE.BoxGeometry(0.62, 0.08, 0.42), leatherMat, 0, 1.26, 0, 0, 0, 0.65));

  // Shoulder pauldrons
  for (const side of [-1, 1]) {
    const p = m(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), steelMat, side * 0.35, 1.44, 0, 0, 0, -side * 0.3);
    p.scale.set(1.1, 0.9, 1.0);
    group.add(p);
    group.add(m(new THREE.BoxGeometry(0.19, 0.05, 0.22), goldMat, side * 0.38, 1.38, 0, 0, 0, -side * 0.3));
  }

  // Head & helmet
  const head = new THREE.Group();
  head.position.set(0, 1.68, 0);
  head.add(m(new THREE.SphereGeometry(0.2, 12, 10), skinMat, 0, 0.04, 0));
  // Helmet dome
  head.add(m(new THREE.SphereGeometry(0.225, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), steelMat, 0, 0.09, -0.01));
  // Helmet brim / cheek guard
  head.add(m(new THREE.CylinderGeometry(0.23, 0.235, 0.08, 12), darkIronMat, 0, 0.06, 0));
  head.add(m(new THREE.BoxGeometry(0.05, 0.16, 0.06), steelMat, 0, 0.02, 0.21));
  // Red flowing crest plume
  head.add(m(new THREE.BoxGeometry(0.07, 0.2, 0.32), crimsonMat, 0, 0.33, -0.06, -0.25, 0, 0));
  head.add(m(new THREE.ConeGeometry(0.09, 0.28, 7), crimsonMat, 0, 0.24, -0.28, -1.9, 0, 0));
  group.add(head);

  // Flowing Cape
  const cape = new THREE.Group();
  cape.position.set(0, 1.48, -0.2);
  const capeGeo = new THREE.PlaneGeometry(0.62, 1.12, 4, 6);
  capeGeo.translate(0, -0.56, 0);
  cape.add(m(capeGeo, crimsonMat, 0, 0, 0, 0.18, 0, 0));
  group.add(cape);

  // Left arm + Round Shield
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.38, 1.38, 0);
  leftArm.rotation.x = -0.35;
  leftArm.add(m(new THREE.CylinderGeometry(0.09, 0.08, 0.48, 8), darkIronMat, 0, -0.22, 0));
  const shield = new THREE.Group();
  shield.position.set(-0.14, -0.32, 0.16);
  shield.rotation.y = -Math.PI / 2.2;
  shield.add(m(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16), leatherMat, 0, 0, 0, Math.PI / 2, 0, 0));
  shield.add(m(new THREE.TorusGeometry(0.35, 0.032, 6, 18), steelMat, 0, 0, 0.01));
  shield.add(m(new THREE.SphereGeometry(0.11, 10, 8), goldMat, 0, 0, 0.03));
  leftArm.add(shield);
  group.add(leftArm);

  // Right arm + Switchable Weapon Pivot
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.38, 1.38, 0.05);
  weaponPivot.add(m(new THREE.CylinderGeometry(0.09, 0.08, 0.48, 8), darkIronMat, 0, -0.22, 0));

  // Sword
  const swordMesh = new THREE.Group();
  swordMesh.position.set(0, -0.44, 0.1);
  swordMesh.rotation.x = Math.PI * 0.38;
  swordMesh.add(m(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 6), leatherMat, 0, 0, 0));
  swordMesh.add(m(new THREE.SphereGeometry(0.048, 8, 8), goldMat, 0, -0.13, 0));
  swordMesh.add(m(new THREE.BoxGeometry(0.28, 0.045, 0.06), goldMat, 0, 0.12, 0));
  const blade = m(new THREE.BoxGeometry(0.085, 0.96, 0.025), steelMat, 0, 0.62, 0);
  swordMesh.add(blade);
  swordMesh.add(m(new THREE.ConeGeometry(0.055, 0.18, 4), steelMat, 0, 1.18, 0, 0, Math.PI / 4, 0));
  weaponPivot.add(swordMesh);

  // Bow
  const bowMesh = new THREE.Group();
  bowMesh.position.set(0.04, -0.35, 0.25);
  bowMesh.rotation.z = 0.12;
  bowMesh.add(m(new THREE.TorusGeometry(0.45, 0.032, 7, 16, Math.PI * 1.15), leatherMat, -0.18, 0, 0, 0, Math.PI / 2, -Math.PI * 0.57));
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xefe7d6 });
  bowMesh.add(m(new THREE.CylinderGeometry(0.008, 0.008, 0.86, 4), stringMat, -0.18, 0, -0.02, 0, 0, 0, false));
  bowMesh.visible = false;
  weaponPivot.add(bowMesh);

  // Fire Spear (Lance de Feu)
  const spearMesh = new THREE.Group();
  spearMesh.position.set(0, -0.38, 0.12);
  spearMesh.rotation.x = Math.PI * 0.36;
  spearMesh.add(m(new THREE.CylinderGeometry(0.03, 0.032, 1.95, 7), leatherMat, 0, 0.45, 0));
  const fireTipMat = new THREE.MeshStandardMaterial({
    color: 0xffa030,
    emissive: 0xff5a10,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.3,
  });
  spearMesh.add(m(new THREE.ConeGeometry(0.085, 0.36, 6), fireTipMat, 0, 1.52, 0));
  spearMesh.visible = false;
  weaponPivot.add(spearMesh);

  group.add(weaponPivot);

  return { group, legs, head, cape, weaponPivot, swordMesh, bowMesh, spearMesh };
}

// ============================================================
// VILLAGE GUARD ALLY
// ============================================================
export function buildGuardModel(): AnimatedRig {
  const rig = buildPlayerModel();
  // Swap crimson for mountain blue heraldry
  rig.group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.color && mat.color.getHex() === 0x9b2226) {
        mesh.material = new THREE.MeshStandardMaterial({ color: 0x264e70, roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide });
      }
    }
  });
  return rig;
}

// ============================================================
// WILD HORSE (4 Coats + Toggleable Saddle when Caught/Tamed)
// ============================================================
const HORSE_COAT_COLORS: Record<HorseCoat, { body: number; mane: number; leg: number }> = {
  bai: { body: 0x7c4a26, mane: 0x1d140e, leg: 0x281b12 },
  alezan: { body: 0xa65c29, mane: 0xd49a58, leg: 0x6b3b1a },
  noir: { body: 0x1d1d22, mane: 0x0e0e12, leg: 0x141418 },
  gris: { body: 0xbcbab5, mane: 0x5c5b59, leg: 0x75736e },
};

export function buildHorseModel(coat: HorseCoat): AnimatedRig {
  const group = new THREE.Group();
  const palette = HORSE_COAT_COLORS[coat];
  const coatMat = new THREE.MeshStandardMaterial({ color: palette.body, roughness: 0.68, metalness: 0.04 });
  const maneMat = new THREE.MeshStandardMaterial({ color: palette.mane, roughness: 0.88, metalness: 0.02 });
  const lowerLegMat = new THREE.MeshStandardMaterial({ color: palette.leg, roughness: 0.72, metalness: 0.04 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.42, metalness: 0.15 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: 0.1, metalness: 0.4 });
  const muzzleMat = new THREE.MeshStandardMaterial({ color: 0x3b2d26, roughness: 0.82 });

  // Muscular barrel body
  const body = m(new THREE.CapsuleGeometry(0.42, 1.05, 8, 12), coatMat, 0, 1.28, 0, Math.PI / 2, 0, 0);
  body.scale.set(0.95, 1.02, 1.0);
  group.add(body);
  // Chest & haunches for athletic horse silhouette
  group.add(m(new THREE.SphereGeometry(0.44, 10, 8), coatMat, 0, 1.32, 0.52));
  group.add(m(new THREE.SphereGeometry(0.46, 10, 8), coatMat, 0, 1.3, -0.58));

  // Neck pivot
  const neck = new THREE.Group();
  neck.position.set(0, 1.48, 0.78);
  neck.rotation.x = -0.58;
  neck.add(m(new THREE.CylinderGeometry(0.18, 0.27, 0.86, 10), coatMat, 0, 0.35, 0));
  // Flowing mane ridge
  for (let i = 0; i < 4; i++) {
    neck.add(m(new THREE.BoxGeometry(0.11, 0.22, 0.18), maneMat, 0, 0.1 + i * 0.2, -0.22, -0.15, 0, 0));
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0.04);
  head.rotation.x = 1.15;
  head.add(m(new THREE.BoxGeometry(0.26, 0.28, 0.44), coatMat, 0, 0, 0.12));
  head.add(m(new THREE.CylinderGeometry(0.095, 0.12, 0.28, 8), muzzleMat, 0, -0.02, 0.42, Math.PI / 2, 0, 0));
  // Ears
  for (const s of [-1, 1]) {
    head.add(m(new THREE.ConeGeometry(0.055, 0.18, 5), coatMat, s * 0.09, 0.21, -0.04, -0.2, 0, -s * 0.2));
    head.add(m(new THREE.SphereGeometry(0.036, 7, 7), eyeMat, s * 0.135, 0.05, 0.16));
  }
  // Forelock
  head.add(m(new THREE.ConeGeometry(0.08, 0.24, 6), maneMat, 0, 0.17, 0.04, 0.7, 0, 0));
  neck.add(head);
  group.add(neck);

  // Flowing Tail
  const tail = new THREE.Group();
  tail.position.set(0, 1.48, -0.96);
  tail.add(m(new THREE.ConeGeometry(0.13, 0.88, 7), maneMat, 0, -0.38, -0.12, 0.32, 0, 0));
  group.add(tail);

  // 4 Articulated legs
  const legs: THREE.Object3D[] = [];
  const legPos = [
    [-0.26, 1.12, 0.62],
    [0.26, 1.12, 0.62],
    [-0.27, 1.12, -0.68],
    [0.27, 1.12, -0.68],
  ];
  for (const [lx, ly, lz] of legPos) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, ly, lz);
    legPivot.add(m(new THREE.CylinderGeometry(0.105, 0.075, 0.54, 8), coatMat, 0, -0.25, 0));
    legPivot.add(m(new THREE.CylinderGeometry(0.072, 0.058, 0.5, 8), lowerLegMat, 0, -0.74, 0));
    legPivot.add(m(new THREE.CylinderGeometry(0.072, 0.086, 0.14, 8), hoofMat, 0, -1.04, 0.02));
    group.add(legPivot);
    legs.push(legPivot);
  }

  // Saddle & Bridle (hidden until player catches and tames the wild horse!)
  const saddleGroup = new THREE.Group();
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x8f2424, roughness: 0.9 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: 0x422514, roughness: 0.65, metalness: 0.1 });
  const stirrupMat = new THREE.MeshStandardMaterial({ color: 0xcfa44e, roughness: 0.3, metalness: 0.85 });
  saddleGroup.add(m(new THREE.BoxGeometry(0.92, 0.14, 0.84), blanketMat, 0, 1.66, -0.05));
  saddleGroup.add(m(new THREE.BoxGeometry(0.76, 0.16, 0.62), saddleMat, 0, 1.74, -0.04));
  saddleGroup.add(m(new THREE.BoxGeometry(0.56, 0.14, 0.12), saddleMat, 0, 1.84, 0.24));
  saddleGroup.add(m(new THREE.BoxGeometry(0.56, 0.14, 0.12), saddleMat, 0, 1.84, -0.32));
  for (const s of [-1, 1]) {
    saddleGroup.add(m(new THREE.BoxGeometry(0.03, 0.52, 0.06), saddleMat, s * 0.44, 1.44, -0.02));
    saddleGroup.add(m(new THREE.TorusGeometry(0.08, 0.018, 6, 10), stirrupMat, s * 0.45, 1.15, -0.02, 0, Math.PI / 2, 0));
  }
  saddleGroup.visible = false;
  group.add(saddleGroup);

  const riderAnchor = new THREE.Object3D();
  riderAnchor.position.set(0, 1.54, -0.04);
  group.add(riderAnchor);

  return { group, legs, neck, head, tail, saddleGroup, riderAnchor };
}

// ============================================================
// WITCH ON BROOMSTICK (Night Raider + Boss Queen)
// ============================================================
export function buildWitchModel(isBoss = false): AnimatedRig {
  const group = new THREE.Group();
  const scale = isBoss ? 1.45 : 1.0;

  const cloakMat = new THREE.MeshStandardMaterial({ color: isBoss ? 0x1d0f2a : 0x1b1724, roughness: 0.9, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x7c9470, roughness: 0.72, metalness: 0.02 });
  const hatBandMat = new THREE.MeshStandardMaterial({
    color: isBoss ? 0xff4080 : 0x9b4dff,
    emissive: isBoss ? 0xc01050 : 0x6a1bb8,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: isBoss ? 0xff4d6d : 0x7cff50 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4f3520, roughness: 0.9 });
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xbfa155, roughness: 0.95 });

  // Broomstick
  group.add(m(new THREE.CylinderGeometry(0.045, 0.036, 2.55, 7), woodMat, 0, 0.52, 0.05, Math.PI / 2 + 0.08, 0, 0));
  group.add(m(new THREE.ConeGeometry(0.24, 0.85, 8), strawMat, 0, 0.44, -1.35, -Math.PI / 2 + 0.08, 0, 0));
  group.add(m(new THREE.TorusGeometry(0.075, 0.022, 6, 10), hatBandMat, 0, 0.48, -0.95));

  // Tattered Robe & Body seated on broom
  group.add(m(new THREE.ConeGeometry(0.46, 1.15, 9), cloakMat, 0, 1.04, -0.05, -0.15, 0, 0));
  group.add(m(new THREE.CylinderGeometry(0.18, 0.24, 0.52, 8), cloakMat, 0, 1.25, 0.08, 0.2, 0, 0));

  // Flowing dark shawl behind
  const cape = new THREE.Group();
  cape.position.set(0, 1.45, -0.1);
  cape.add(m(new THREE.ConeGeometry(0.36, 1.05, 6), cloakMat, 0, -0.25, -0.45, -1.25, 0, 0));
  group.add(cape);

  // Head + glowing eyes + nose
  const head = new THREE.Group();
  head.position.set(0, 1.66, 0.16);
  head.add(m(new THREE.SphereGeometry(0.2, 10, 8), skinMat, 0, 0, 0));
  head.add(m(new THREE.ConeGeometry(0.04, 0.15, 5), skinMat, 0, -0.02, 0.22, Math.PI / 2, 0, 0));
  head.add(m(new THREE.SphereGeometry(0.032, 6, 6), eyeMat, -0.07, 0.03, 0.17, 0, 0, 0, false));
  head.add(m(new THREE.SphereGeometry(0.032, 6, 6), eyeMat, 0.07, 0.03, 0.17, 0, 0, 0, false));

  // Iconic crooked pointed witch hat
  head.add(m(new THREE.CylinderGeometry(0.48, 0.5, 0.045, 14), cloakMat, 0, 0.16, 0, -0.12, 0, 0));
  head.add(m(new THREE.CylinderGeometry(0.21, 0.23, 0.08, 12), hatBandMat, 0, 0.21, -0.01, -0.12, 0, 0));
  head.add(m(new THREE.ConeGeometry(0.22, 0.62, 10), cloakMat, 0, 0.5, -0.06, -0.25, 0, 0));
  head.add(m(new THREE.ConeGeometry(0.09, 0.34, 8), cloakMat, 0, 0.78, -0.24, -0.95, 0, 0));
  group.add(head);

  // Glowing magic wand orb in right hand
  const orbMat = new THREE.MeshBasicMaterial({ color: isBoss ? 0xff40a0 : 0x7eff5c });
  group.add(m(new THREE.SphereGeometry(isBoss ? 0.18 : 0.11, 10, 8), orbMat, 0.36, 1.38, 0.42, 0, 0, 0, false));

  // Ethereal halo ring underneath
  const auraMat = new THREE.MeshBasicMaterial({
    color: isBoss ? 0xff2b85 : 0x8f3aff,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const auraMesh = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 20), auraMat);
  auraMesh.rotation.x = Math.PI / 2;
  auraMesh.position.y = 0.25;
  group.add(auraMesh);

  group.scale.setScalar(scale);
  return { group, head, cape, auraMesh };
}

// ============================================================
// LIVING ECOSYSTEM — 15 DISTINCT COMPOSITE ANIMAL MODELS
// ============================================================
export function buildAnimalModel(species: AnimalSpecies): AnimatedRig {
  const group = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  let tail: THREE.Object3D | undefined;
  let head: THREE.Object3D | undefined;
  let leftWing: THREE.Object3D | undefined;
  let rightWing: THREE.Object3D | undefined;

  const add4Legs = (
    lx: number,
    lzF: number,
    lzB: number,
    legY: number,
    rTop: number,
    rBot: number,
    h: number,
    mat: THREE.Material,
  ) => {
    const coords = [
      [-lx, legY, lzF],
      [lx, legY, lzF],
      [-lx, legY, lzB],
      [lx, legY, lzB],
    ];
    for (const [x, y, z] of coords) {
      const p = new THREE.Group();
      p.position.set(x, y, z);
      p.add(m(new THREE.CylinderGeometry(rTop, rBot, h, 7), mat, 0, -h * 0.5, 0));
      group.add(p);
      legs.push(p);
    }
  };

  switch (species) {
    case 'mouton': {
      const woolMat = new THREE.MeshStandardMaterial({ color: 0xf0ebe1, roughness: 0.96, metalness: 0 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x35312d, roughness: 0.85 });
      group.add(m(new THREE.SphereGeometry(0.42, 10, 8), woolMat, 0, 0.72, 0));
      group.add(m(new THREE.SphereGeometry(0.36, 9, 8), woolMat, 0, 0.74, 0.28));
      group.add(m(new THREE.SphereGeometry(0.37, 9, 8), woolMat, 0, 0.71, -0.28));
      group.add(m(new THREE.SphereGeometry(0.28, 8, 7), woolMat, 0.24, 0.76, 0.02));
      group.add(m(new THREE.SphereGeometry(0.28, 8, 7), woolMat, -0.24, 0.76, 0.02));
      head = new THREE.Group();
      head.position.set(0, 0.82, 0.56);
      head.add(m(new THREE.BoxGeometry(0.26, 0.24, 0.34), darkMat, 0, 0, 0.1));
      head.add(m(new THREE.SphereGeometry(0.14, 7, 7), woolMat, 0, 0.13, -0.02));
      head.add(m(new THREE.BoxGeometry(0.14, 0.06, 0.08), darkMat, -0.17, 0.05, 0.02, 0, 0, 0.4));
      head.add(m(new THREE.BoxGeometry(0.14, 0.06, 0.08), darkMat, 0.17, 0.05, 0.02, 0, 0, -0.4));
      group.add(head);
      tail = m(new THREE.SphereGeometry(0.12, 7, 7), woolMat, 0, 0.7, -0.62);
      group.add(tail);
      add4Legs(0.2, 0.28, -0.28, 0.46, 0.065, 0.055, 0.46, darkMat);
      break;
    }

    case 'chien': {
      const furMat = new THREE.MeshStandardMaterial({ color: 0xb57c47, roughness: 0.84 });
      const chestMat = new THREE.MeshStandardMaterial({ color: 0xe6d3b3, roughness: 0.86 });
      const collarMat = new THREE.MeshStandardMaterial({ color: 0xc2272d, roughness: 0.5, metalness: 0.15 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.65 });
      group.add(m(new THREE.CapsuleGeometry(0.2, 0.55, 7, 9), furMat, 0, 0.54, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.SphereGeometry(0.21, 8, 7), chestMat, 0, 0.52, 0.26));
      group.add(m(new THREE.TorusGeometry(0.16, 0.032, 6, 12), collarMat, 0, 0.66, 0.34, Math.PI / 2.4, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 0.76, 0.42);
      head.add(m(new THREE.BoxGeometry(0.24, 0.23, 0.26), furMat, 0, 0, 0));
      head.add(m(new THREE.BoxGeometry(0.14, 0.11, 0.18), darkMat, 0, -0.04, 0.19));
      head.add(m(new THREE.ConeGeometry(0.06, 0.16, 5), darkMat, -0.09, 0.17, -0.02, 0, 0, 0.15));
      head.add(m(new THREE.ConeGeometry(0.06, 0.16, 5), darkMat, 0.09, 0.17, -0.02, 0, 0, -0.15));
      group.add(head);
      tail = new THREE.Group();
      tail.position.set(0, 0.62, -0.38);
      tail.add(m(new THREE.CylinderGeometry(0.03, 0.055, 0.36, 6), furMat, 0, 0.14, -0.12, -0.65, 0, 0));
      group.add(tail);
      add4Legs(0.13, 0.24, -0.24, 0.42, 0.055, 0.042, 0.42, furMat);
      break;
    }

    case 'rat': {
      const grayMat = new THREE.MeshStandardMaterial({ color: 0x5d5752, roughness: 0.85 });
      const pinkMat = new THREE.MeshStandardMaterial({ color: 0xc98c8f, roughness: 0.65 });
      group.add(m(new THREE.CapsuleGeometry(0.11, 0.24, 6, 8), grayMat, 0, 0.14, 0, Math.PI / 2, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 0.16, 0.22);
      head.add(m(new THREE.ConeGeometry(0.095, 0.22, 7), grayMat, 0, -0.01, 0.08, Math.PI / 2, 0, 0));
      head.add(m(new THREE.SphereGeometry(0.032, 6, 6), pinkMat, 0, -0.01, 0.19));
      head.add(m(new THREE.CircleGeometry(0.048, 7), pinkMat, -0.075, 0.08, -0.02));
      head.add(m(new THREE.CircleGeometry(0.048, 7), pinkMat, 0.075, 0.08, -0.02));
      group.add(head);
      tail = new THREE.Group();
      tail.position.set(0, 0.11, -0.2);
      tail.add(m(new THREE.CylinderGeometry(0.01, 0.025, 0.48, 5), pinkMat, 0, 0.02, -0.22, Math.PI / 2 - 0.15, 0, 0));
      group.add(tail);
      add4Legs(0.08, 0.1, -0.1, 0.08, 0.024, 0.018, 0.08, pinkMat);
      break;
    }

    case 'lion': {
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xc99642, roughness: 0.72 });
      const maneMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.92 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x291a0d, roughness: 0.75 });
      group.add(m(new THREE.CapsuleGeometry(0.38, 1.0, 8, 10), goldMat, 0, 0.96, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.SphereGeometry(0.38, 10, 8), goldMat, 0, 0.98, 0.44));
      // Majestic layered mane
      group.add(m(new THREE.SphereGeometry(0.49, 10, 9), maneMat, 0, 1.08, 0.62));
      group.add(m(new THREE.CylinderGeometry(0.44, 0.36, 0.48, 10), maneMat, 0, 0.98, 0.56, Math.PI / 2.2, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 1.12, 0.88);
      head.add(m(new THREE.BoxGeometry(0.38, 0.34, 0.36), goldMat, 0, 0, 0));
      head.add(m(new THREE.BoxGeometry(0.24, 0.16, 0.2), goldMat, 0, -0.08, 0.22));
      head.add(m(new THREE.BoxGeometry(0.1, 0.07, 0.06), darkMat, 0, -0.03, 0.32));
      head.add(m(new THREE.SphereGeometry(0.08, 7, 7), goldMat, -0.18, 0.18, -0.05));
      head.add(m(new THREE.SphereGeometry(0.08, 7, 7), goldMat, 0.18, 0.18, -0.05));
      group.add(head);
      tail = new THREE.Group();
      tail.position.set(0, 1.0, -0.82);
      tail.add(m(new THREE.CylinderGeometry(0.038, 0.05, 0.82, 6), goldMat, 0, -0.18, -0.34, -1.08, 0, 0));
      tail.add(m(new THREE.SphereGeometry(0.095, 7, 7), maneMat, 0, -0.38, -0.7));
      group.add(tail);
      add4Legs(0.24, 0.46, -0.48, 0.78, 0.125, 0.095, 0.78, goldMat);
      break;
    }

    case 'cerf': {
      const coatMat = new THREE.MeshStandardMaterial({ color: 0x8b5d3b, roughness: 0.78 });
      const bellyMat = new THREE.MeshStandardMaterial({ color: 0xded3c1, roughness: 0.86 });
      const antlerMat = new THREE.MeshStandardMaterial({ color: 0xcbbca1, roughness: 0.65 });
      group.add(m(new THREE.CapsuleGeometry(0.28, 0.82, 8, 10), coatMat, 0, 1.06, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.CylinderGeometry(0.12, 0.18, 0.66, 8), coatMat, 0, 1.38, 0.48, 0.35, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 1.72, 0.64);
      head.add(m(new THREE.BoxGeometry(0.2, 0.2, 0.34), coatMat, 0, 0, 0.08));
      // Branching antlers
      for (const s of [-1, 1]) {
        head.add(m(new THREE.CylinderGeometry(0.018, 0.028, 0.56, 5), antlerMat, s * 0.16, 0.3, -0.02, -0.2, 0, -s * 0.42));
        head.add(m(new THREE.CylinderGeometry(0.014, 0.02, 0.28, 5), antlerMat, s * 0.27, 0.46, 0.06, 0.4, 0, -s * 0.2));
        head.add(m(new THREE.CylinderGeometry(0.014, 0.018, 0.24, 5), antlerMat, s * 0.19, 0.36, -0.1, -0.6, 0, -s * 0.6));
      }
      group.add(head);
      tail = m(new THREE.ConeGeometry(0.09, 0.24, 6), bellyMat, 0, 1.12, -0.66, -0.8, 0, 0);
      group.add(tail);
      add4Legs(0.17, 0.38, -0.38, 0.92, 0.06, 0.04, 0.92, coatMat);
      break;
    }

    case 'loup': {
      const furMat = new THREE.MeshStandardMaterial({ color: 0x62676f, roughness: 0.85 });
      const bellyMat = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.88 });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb830 });
      group.add(m(new THREE.CapsuleGeometry(0.23, 0.72, 7, 9), furMat, 0, 0.64, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.SphereGeometry(0.25, 8, 7), bellyMat, 0, 0.62, 0.32));
      head = new THREE.Group();
      head.position.set(0, 0.84, 0.52);
      head.add(m(new THREE.BoxGeometry(0.25, 0.22, 0.26), furMat, 0, 0, 0));
      head.add(m(new THREE.BoxGeometry(0.13, 0.11, 0.22), furMat, 0, -0.04, 0.2));
      head.add(m(new THREE.ConeGeometry(0.055, 0.15, 5), furMat, -0.09, 0.16, -0.02));
      head.add(m(new THREE.ConeGeometry(0.055, 0.15, 5), furMat, 0.09, 0.16, -0.02));
      head.add(m(new THREE.SphereGeometry(0.026, 5, 5), eyeMat, -0.08, 0.04, 0.13, 0, 0, 0, false));
      head.add(m(new THREE.SphereGeometry(0.026, 5, 5), eyeMat, 0.08, 0.04, 0.13, 0, 0, 0, false));
      group.add(head);
      tail = new THREE.Group();
      tail.position.set(0, 0.68, -0.5);
      tail.add(m(new THREE.ConeGeometry(0.095, 0.55, 7), furMat, 0, -0.08, -0.24, -1.2, 0, 0));
      group.add(tail);
      add4Legs(0.15, 0.31, -0.32, 0.52, 0.06, 0.044, 0.52, furMat);
      break;
    }

    case 'ours': {
      const furMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.94 });
      const snoutMat = new THREE.MeshStandardMaterial({ color: 0x694c37, roughness: 0.88 });
      group.add(m(new THREE.SphereGeometry(0.56, 10, 9), furMat, 0, 0.94, 0.25));
      group.add(m(new THREE.SphereGeometry(0.52, 10, 9), furMat, 0, 0.88, -0.35));
      head = new THREE.Group();
      head.position.set(0, 1.08, 0.84);
      head.add(m(new THREE.SphereGeometry(0.28, 9, 8), furMat, 0, 0, 0));
      head.add(m(new THREE.BoxGeometry(0.18, 0.15, 0.22), snoutMat, 0, -0.06, 0.22));
      head.add(m(new THREE.SphereGeometry(0.085, 7, 7), furMat, -0.2, 0.22, -0.05));
      head.add(m(new THREE.SphereGeometry(0.085, 7, 7), furMat, 0.2, 0.22, -0.05));
      group.add(head);
      add4Legs(0.32, 0.42, -0.44, 0.62, 0.16, 0.14, 0.62, furMat);
      break;
    }

    case 'renard': {
      const foxMat = new THREE.MeshStandardMaterial({ color: 0xc95f24, roughness: 0.8 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.88 });
      group.add(m(new THREE.CapsuleGeometry(0.17, 0.48, 7, 8), foxMat, 0, 0.44, 0, Math.PI / 2, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 0.58, 0.36);
      head.add(m(new THREE.BoxGeometry(0.22, 0.19, 0.22), foxMat, 0, 0, 0));
      head.add(m(new THREE.ConeGeometry(0.085, 0.22, 6), foxMat, 0, -0.02, 0.19, Math.PI / 2, 0, 0));
      head.add(m(new THREE.ConeGeometry(0.06, 0.17, 5), foxMat, -0.085, 0.16, -0.02));
      head.add(m(new THREE.ConeGeometry(0.06, 0.17, 5), foxMat, 0.085, 0.16, -0.02));
      group.add(head);
      tail = new THREE.Group();
      tail.position.set(0, 0.46, -0.34);
      tail.add(m(new THREE.CapsuleGeometry(0.095, 0.32, 6, 7), foxMat, 0, 0.04, -0.22, Math.PI / 2.2, 0, 0));
      tail.add(m(new THREE.SphereGeometry(0.095, 7, 7), whiteMat, 0, 0.09, -0.44));
      group.add(tail);
      add4Legs(0.11, 0.2, -0.2, 0.34, 0.042, 0.032, 0.34, foxMat);
      break;
    }

    case 'lapin': {
      const furMat = new THREE.MeshStandardMaterial({ color: 0xbfb3a3, roughness: 0.9 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.95 });
      group.add(m(new THREE.SphereGeometry(0.18, 8, 7), furMat, 0, 0.2, -0.04));
      group.add(m(new THREE.SphereGeometry(0.13, 8, 7), furMat, 0, 0.26, 0.12));
      head = new THREE.Group();
      head.position.set(0, 0.36, 0.18);
      head.add(m(new THREE.SphereGeometry(0.11, 8, 7), furMat, 0, 0, 0));
      head.add(m(new THREE.CapsuleGeometry(0.025, 0.18, 4, 6), furMat, -0.045, 0.18, -0.03, -0.22, 0, 0.12));
      head.add(m(new THREE.CapsuleGeometry(0.025, 0.18, 4, 6), furMat, 0.045, 0.18, -0.03, -0.22, 0, -0.12));
      group.add(head);
      tail = m(new THREE.SphereGeometry(0.065, 6, 6), whiteMat, 0, 0.19, -0.23);
      group.add(tail);
      add4Legs(0.09, 0.08, -0.1, 0.11, 0.035, 0.028, 0.11, furMat);
      break;
    }

    case 'sanglier': {
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x453930, roughness: 0.92 });
      const tuskMat = new THREE.MeshStandardMaterial({ color: 0xefe6d1, roughness: 0.35 });
      group.add(m(new THREE.CapsuleGeometry(0.32, 0.62, 8, 9), darkMat, 0, 0.56, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.BoxGeometry(0.09, 0.14, 0.72), darkMat, 0, 0.84, 0));
      head = new THREE.Group();
      head.position.set(0, 0.58, 0.5);
      head.add(m(new THREE.BoxGeometry(0.28, 0.28, 0.34), darkMat, 0, 0, 0.05));
      head.add(m(new THREE.ConeGeometry(0.038, 0.2, 6), tuskMat, -0.13, -0.06, 0.22, 0.6, 0, 0.5));
      head.add(m(new THREE.ConeGeometry(0.038, 0.2, 6), tuskMat, 0.13, -0.06, 0.22, 0.6, 0, -0.5));
      group.add(head);
      add4Legs(0.18, 0.24, -0.26, 0.34, 0.068, 0.05, 0.34, darkMat);
      break;
    }

    case 'vache': {
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.86 });
      const spotMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.88 });
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.48 });
      group.add(m(new THREE.BoxGeometry(0.76, 0.66, 1.32), whiteMat, 0, 1.0, 0));
      group.add(m(new THREE.BoxGeometry(0.78, 0.32, 0.42), spotMat, 0, 1.08, 0.22));
      group.add(m(new THREE.BoxGeometry(0.78, 0.26, 0.36), spotMat, 0, 0.96, -0.35));
      head = new THREE.Group();
      head.position.set(0, 1.18, 0.78);
      head.add(m(new THREE.BoxGeometry(0.36, 0.36, 0.44), whiteMat, 0, 0, 0.12));
      head.add(m(new THREE.BoxGeometry(0.28, 0.2, 0.16), new THREE.MeshStandardMaterial({ color: 0xd9a7a0, roughness: 0.75 }), 0, -0.08, 0.34));
      head.add(m(new THREE.ConeGeometry(0.04, 0.2, 6), hornMat, -0.18, 0.2, 0, 0, 0, 0.6));
      head.add(m(new THREE.ConeGeometry(0.04, 0.2, 6), hornMat, 0.18, 0.2, 0, 0, 0, -0.6));
      group.add(head);
      tail = m(new THREE.CylinderGeometry(0.025, 0.035, 0.56, 5), spotMat, 0, 0.92, -0.7, 0.25, 0, 0);
      group.add(tail);
      add4Legs(0.26, 0.46, -0.46, 0.72, 0.095, 0.078, 0.72, whiteMat);
      break;
    }

    case 'chevre': {
      const goatMat = new THREE.MeshStandardMaterial({ color: 0xded9d0, roughness: 0.88 });
      const hornMat = new THREE.MeshStandardMaterial({ color: 0x4b433b, roughness: 0.55 });
      group.add(m(new THREE.CapsuleGeometry(0.22, 0.54, 7, 8), goatMat, 0, 0.68, 0, Math.PI / 2, 0, 0));
      head = new THREE.Group();
      head.position.set(0, 0.96, 0.38);
      head.add(m(new THREE.BoxGeometry(0.2, 0.2, 0.28), goatMat, 0, 0, 0.08));
      head.add(m(new THREE.ConeGeometry(0.045, 0.18, 5), goatMat, 0, -0.16, 0.14, 0.2, 0, 0)); // beard
      head.add(m(new THREE.CylinderGeometry(0.018, 0.035, 0.3, 6), hornMat, -0.07, 0.2, -0.06, -0.85, 0, 0.18));
      head.add(m(new THREE.CylinderGeometry(0.018, 0.035, 0.3, 6), hornMat, 0.07, 0.2, -0.06, -0.85, 0, -0.18));
      group.add(head);
      add4Legs(0.14, 0.24, -0.24, 0.54, 0.048, 0.038, 0.54, hornMat);
      break;
    }

    case 'aigle': {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b2616, roughness: 0.82 });
      const headMat = new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.85 });
      const beakMat = new THREE.MeshStandardMaterial({ color: 0xe6a82e, roughness: 0.4 });
      group.add(m(new THREE.CapsuleGeometry(0.18, 0.46, 6, 8), bodyMat, 0, 0, 0, Math.PI / 2, 0, 0));
      group.add(m(new THREE.SphereGeometry(0.14, 8, 7), headMat, 0, 0.06, 0.34));
      group.add(m(new THREE.ConeGeometry(0.055, 0.18, 5), beakMat, 0, 0.02, 0.5, Math.PI / 2 + 0.25, 0, 0));
      // Wide soaring wings
      leftWing = new THREE.Group();
      leftWing.position.set(-0.14, 0.06, 0);
      leftWing.add(m(new THREE.BoxGeometry(1.18, 0.045, 0.42), bodyMat, -0.58, 0, 0));
      leftWing.add(m(new THREE.BoxGeometry(0.42, 0.035, 0.26), bodyMat, -1.26, 0, -0.06, 0, 0.25, 0));
      group.add(leftWing);
      rightWing = new THREE.Group();
      rightWing.position.set(0.14, 0.06, 0);
      rightWing.add(m(new THREE.BoxGeometry(1.18, 0.045, 0.42), bodyMat, 0.58, 0, 0));
      rightWing.add(m(new THREE.BoxGeometry(0.42, 0.035, 0.26), bodyMat, 1.26, 0, -0.06, 0, -0.25, 0));
      group.add(rightWing);
      tail = m(new THREE.BoxGeometry(0.36, 0.04, 0.38), headMat, 0, 0.02, -0.45);
      group.add(tail);
      break;
    }

    case 'oiseau': {
      const birdMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.72 });
      const bellyMat = new THREE.MeshStandardMaterial({ color: 0x8ea4bd, roughness: 0.78 });
      group.add(m(new THREE.SphereGeometry(0.13, 7, 6), birdMat, 0, 0, 0));
      group.add(m(new THREE.SphereGeometry(0.1, 6, 6), bellyMat, 0, -0.03, 0.04));
      leftWing = new THREE.Group();
      leftWing.add(m(new THREE.BoxGeometry(0.42, 0.025, 0.18), birdMat, -0.22, 0.02, 0));
      group.add(leftWing);
      rightWing = new THREE.Group();
      rightWing.add(m(new THREE.BoxGeometry(0.42, 0.025, 0.18), birdMat, 0.22, 0.02, 0));
      group.add(rightWing);
      break;
    }

    case 'poisson': {
      const fishMat = new THREE.MeshStandardMaterial({ color: 0x4ca3c9, roughness: 0.22, metalness: 0.55 });
      const finMat = new THREE.MeshStandardMaterial({ color: 0xd98f4a, roughness: 0.5, side: THREE.DoubleSide });
      const body = m(new THREE.SphereGeometry(0.24, 10, 8), fishMat, 0, 0, 0);
      body.scale.set(0.46, 0.78, 1.85);
      group.add(body);
      group.add(m(new THREE.ConeGeometry(0.16, 0.28, 4), finMat, 0, 0.18, -0.04, -0.4, 0, 0));
      tail = new THREE.Group();
      tail.position.set(0, 0, -0.38);
      tail.add(m(new THREE.ConeGeometry(0.2, 0.34, 4), finMat, 0, 0, -0.14, Math.PI / 2, 0, 0));
      tail.children[0].scale.set(0.2, 1, 1);
      group.add(tail);
      break;
    }
  }

  return { group, legs, head, tail, leftWing, rightWing };
}

// ============================================================
// ALPINE HOUSES, CHALETS, BARN & WATCHTOWER
// ============================================================
export function buildHouseModel(
  spec: HousePlacement,
  textures: ProceduralTextures,
  windowEmissiveMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    bumpMap: textures.stoneBump,
    bumpScale: 0.12,
    roughness: 0.88,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlanks,
    bumpMap: textures.woodBump,
    bumpScale: 0.09,
    roughness: 0.82,
    metalness: 0.03,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofSlate,
    bumpMap: textures.roofBump,
    bumpScale: 0.14,
    roughness: 0.72,
    metalness: 0.08,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plasterWall,
    roughness: 0.92,
    metalness: 0.01,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: 0x3b2618,
    roughness: 0.86,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f36,
    metalness: 0.75,
    roughness: 0.38,
  });

  if (spec.variant === 'tower') {
    // Fortified Stone Watchtower
    group.add(m(new THREE.BoxGeometry(5.2, 3.6, 5.2), stoneMat, 0, -0.4, 0)); // Deep plinth
    group.add(m(new THREE.BoxGeometry(4.4, 7.6, 4.4), stoneMat, 0, 5.0, 0));
    // Timber overhanging watch deck
    group.add(m(new THREE.BoxGeometry(5.4, 0.45, 5.4), darkTimberMat, 0, 9.0, 0));
    for (const sx of [-2.4, 2.4]) {
      for (const sz of [-2.4, 2.4]) {
        group.add(m(new THREE.CylinderGeometry(0.18, 0.18, 2.8, 6), darkTimberMat, sx, 10.6, sz));
      }
    }
    // Parapet rails
    group.add(m(new THREE.BoxGeometry(5.2, 0.85, 0.2), woodMat, 0, 9.65, 2.5));
    group.add(m(new THREE.BoxGeometry(5.2, 0.85, 0.2), woodMat, 0, 9.65, -2.5));
    group.add(m(new THREE.BoxGeometry(0.2, 0.85, 5.2), woodMat, 2.5, 9.65, 0));
    group.add(m(new THREE.BoxGeometry(0.2, 0.85, 5.2), woodMat, -2.5, 9.65, 0));
    // Pointed slate pyramid roof
    group.add(m(new THREE.ConeGeometry(4.4, 3.8, 4), roofMat, 0, 13.7, 0, 0, Math.PI / 4, 0));
    // Door & glowing watch windows
    group.add(m(new THREE.BoxGeometry(1.3, 2.2, 0.25), darkTimberMat, 0, 2.3, 2.22));
    group.add(m(new THREE.BoxGeometry(0.95, 1.15, 0.18), windowEmissiveMat, 0, 6.2, 2.22));
    group.add(m(new THREE.BoxGeometry(0.95, 1.15, 0.18), windowEmissiveMat, 0, 6.2, -2.22));
    group.add(m(new THREE.BoxGeometry(0.18, 1.15, 0.95), windowEmissiveMat, 2.22, 6.2, 0));
    group.add(m(new THREE.BoxGeometry(0.18, 1.15, 0.95), windowEmissiveMat, -2.22, 6.2, 0));
    // Banner flag
    group.add(m(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 5), ironMat, 0, 16.4, 0));
    group.add(m(new THREE.BoxGeometry(1.4, 0.85, 0.06), new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.8 }), 0.72, 16.9, 0));
    group.scale.setScalar(spec.scale);
    return group;
  }

  const w = spec.variant === 'barn' ? 8.2 : 6.4;
  const d = spec.variant === 'barn' ? 6.0 : 5.2;
  const wallH = spec.variant === 'barn' ? 4.2 : 3.4;

  // Deep stone foundation plinth so slopes never reveal gaps
  group.add(m(new THREE.BoxGeometry(w + 0.5, 2.6, d + 0.5), stoneMat, 0, -0.5, 0));

  // Main ground story
  const bodyMat = spec.variant === 'stone' ? stoneMat : spec.variant === 'barn' ? woodMat : plasterMat;
  group.add(m(new THREE.BoxGeometry(w, wallH, d), bodyMat, 0, 0.8 + wallH * 0.5, 0));

  // Corner timber framing beams
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(m(new THREE.BoxGeometry(0.32, wallH + 0.1, 0.32), darkTimberMat, sx * (w * 0.5 - 0.02), 0.8 + wallH * 0.5, sz * (d * 0.5 - 0.02)));
    }
  }
  // Horizontal timber belt beam
  group.add(m(new THREE.BoxGeometry(w + 0.16, 0.24, d + 0.16), darkTimberMat, 0, 0.8 + wallH - 0.12, 0));

  // Gable pitched roof using extruded triangle
  const roofH = spec.variant === 'barn' ? 3.2 : 2.9;
  const overhang = 0.85;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-(d * 0.5 + overhang), 0);
  roofShape.lineTo(0, roofH);
  roofShape.lineTo(d * 0.5 + overhang, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: w + overhang * 2,
    bevelEnabled: false,
  });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-(w * 0.5 + overhang), 0.8 + wallH - 0.25, 0);
  group.add(m(roofGeo, roofMat, 0, 0, 0));

  // Ridge beam
  group.add(m(new THREE.BoxGeometry(w + overhang * 2 + 0.2, 0.24, 0.24), darkTimberMat, 0, 0.8 + wallH + roofH - 0.22, 0));

  // Stone Chimney
  group.add(m(new THREE.BoxGeometry(0.95, roofH + 2.1, 0.95), stoneMat, w * 0.28, 0.8 + wallH + roofH * 0.45, -d * 0.2));
  group.add(m(new THREE.BoxGeometry(1.18, 0.22, 1.18), stoneMat, w * 0.28, 0.8 + wallH + roofH + 0.48, -d * 0.2));

  // Front wooden door with stoop & awning
  group.add(m(new THREE.BoxGeometry(1.32, 2.25, 0.22), darkTimberMat, 0, 1.9, d * 0.5 + 0.05));
  group.add(m(new THREE.BoxGeometry(1.9, 0.35, 1.1), stoneMat, 0, 0.65, d * 0.5 + 0.5));
  group.add(m(new THREE.BoxGeometry(1.85, 0.14, 0.95), woodMat, 0, 3.15, d * 0.5 + 0.4, 0.28, 0, 0));
  // Door iron handle
  group.add(m(new THREE.SphereGeometry(0.08, 7, 7), ironMat, 0.42, 1.85, d * 0.5 + 0.2));

  // Glowing windows (front, back, sides)
  const winPositions = [
    { x: -w * 0.3, y: 2.3, z: d * 0.5 + 0.06, ry: 0 },
    { x: w * 0.3, y: 2.3, z: d * 0.5 + 0.06, ry: 0 },
    { x: -w * 0.28, y: 2.3, z: -(d * 0.5 + 0.06), ry: Math.PI },
    { x: w * 0.28, y: 2.3, z: -(d * 0.5 + 0.06), ry: Math.PI },
    { x: w * 0.5 + 0.06, y: 2.3, z: 0, ry: Math.PI / 2 },
    { x: -(w * 0.5 + 0.06), y: 2.3, z: 0, ry: -Math.PI / 2 },
  ];
  for (const wp of winPositions) {
    const frame = new THREE.Group();
    frame.position.set(wp.x, wp.y, wp.z);
    frame.rotation.y = wp.ry;
    frame.add(m(new THREE.BoxGeometry(1.12, 1.05, 0.12), darkTimberMat, 0, 0, 0));
    frame.add(m(new THREE.BoxGeometry(0.92, 0.85, 0.15), windowEmissiveMat, 0, 0, 0.01, 0, 0, 0, false));
    frame.add(m(new THREE.BoxGeometry(0.08, 0.9, 0.18), darkTimberMat, 0, 0, 0.02));
    frame.add(m(new THREE.BoxGeometry(0.96, 0.08, 0.18), darkTimberMat, 0, 0, 0.02));
    group.add(frame);
  }

  group.scale.setScalar(spec.scale);
  return group;
}
