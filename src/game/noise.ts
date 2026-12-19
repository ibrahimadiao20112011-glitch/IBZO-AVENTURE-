import type { HousePlacement } from './types';

export const WORLD_SIZE = 440;
export const PLAY_RADIUS = 148;
export const WATER_LEVEL = 0.0;

// Lake basin center offset slightly toward (-10, 12) for organic composition
export const LAKE_CENTER_X = -10;
export const LAKE_CENTER_Z = 14;
export const LAKE_RADIUS_X = 36;
export const LAKE_RADIUS_Z = 27;

// Village plateau northeast/east overlooking the lake
export const VILLAGE_CENTER_X = 38;
export const VILLAGE_CENTER_Z = -18;

// Deterministic hash for seeded noise
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, y * freq) * 2 - 1);
    maxAmp += amp;
    freq *= 2.02;
    amp *= 0.48;
  }
  return value / maxAmp;
}

export function ridgedFbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, y * freq) * 2 - 1);
    value += amp * n * n;
    maxAmp += amp;
    freq *= 2.1;
    amp *= 0.48;
  }
  return value / maxAmp;
}

// Organic lake distance (< 1 is underwater)
export function getLakeFactor(x: number, z: number): number {
  const dx = (x - LAKE_CENTER_X) / LAKE_RADIUS_X;
  const dz = (z - LAKE_CENTER_Z) / LAKE_RADIUS_Z;
  const wobble = fbm(x * 0.045 + 3.1, z * 0.045 - 1.7, 3) * 0.24;
  return Math.sqrt(dx * dx + dz * dz) + wobble;
}

export function isInLake(x: number, z: number): boolean {
  return getTerrainHeight(x, z) < WATER_LEVEL - 0.12;
}

// Core terrain height function used across physics, placement, water & shading
export function getTerrainHeight(x: number, z: number): number {
  const distFromCenter = Math.sqrt(x * x + z * z);

  // Rolling valley hills base
  const hills = fbm(x * 0.014 + 1.2, z * 0.014 - 2.3, 4) * 5.2;
  const micro = fbm(x * 0.065, z * 0.065, 3) * 0.9;
  let h = 4.2 + hills + micro;

  // Dramatic alpine mountain ring starting around radius 85 and towering beyond 135
  const mountainMask = smoothstep(68, 175, distFromCenter);
  const ridges = ridgedFbm(x * 0.016 + 7.4, z * 0.016 + 3.2, 5);
  const peaks = ridgedFbm(x * 0.0085 - 2.1, z * 0.0085 + 5.7, 4);
  h += mountainMask * (ridges * 38 + peaks * 28 + 14);

  // Iconic dramatic backdrop peaks behind the village (north-west / north / east)
  const peakCenters = [
    { x: -72, z: -88, r: 58, amp: 36 },
    { x: 18, z: -102, r: 62, amp: 42 },
    { x: 105, z: -72, r: 55, amp: 34 },
    { x: -118, z: 18, r: 58, amp: 32 },
    { x: -65, z: 108, r: 55, amp: 29 },
    { x: 88, z: 98, r: 60, amp: 31 },
  ];
  for (let i = 0; i < peakCenters.length; i++) {
    const p = peakCenters[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r) {
      const falloff = 1 - d / p.r;
      const ridgeDetail = 0.65 + 0.55 * ridgedFbm(x * 0.03 + i, z * 0.03 - i, 3);
      h += Math.pow(falloff, 1.8) * p.amp * ridgeDetail;
    }
  }

  // Smooth village terrace so houses sit solidly and look grounded
  const dv = Math.hypot(x - VILLAGE_CENTER_X, z - VILLAGE_CENTER_Z);
  const villageFlat = 1 - smoothstep(18, 42, dv);
  h = h * (1 - villageFlat * 0.78) + 6.4 * (villageFlat * 0.78);

  // Second small hamlet meadow on the southwest shore of the lake for wild horses & sheep
  const dm = Math.hypot(x - (-48), z - (-12));
  const meadowFlat = 1 - smoothstep(14, 34, dm);
  h = h * (1 - meadowFlat * 0.65) + 5.8 * (meadowFlat * 0.65);

  // Smooth beach & carved lake basin
  const lakeF = getLakeFactor(x, z);
  if (lakeF < 1.38) {
    const shoreBlend = smoothstep(1.38, 0.92, lakeF);
    const basinDepth = smoothstep(1.02, 0.35, lakeF);
    const targetShore = 0.8 + micro * 0.25;
    h = h * (1 - shoreBlend) + targetShore * shoreBlend;
    h -= basinDepth * 6.8;
  }

  // Gentle slope near north-east edge of lake for wooden dock
  const dockDist = Math.hypot(x - 18, z - 2);
  if (dockDist < 12) {
    const df = 1 - smoothstep(4, 12, dockDist);
    h = h * (1 - df * 0.4) + 1.2 * (df * 0.4);
  }

  return h;
}

// Compute unit surface normal numerically
export function getTerrainNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 0.8;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  return { nx: nx / len, ny: ny / len, nz: nz / len };
}

// Curated village layout: cottages, barn, watchtower facing central campfire & lake
export const VILLAGE_HOUSES: HousePlacement[] = [
  { x: 34, z: -12, rotY: -2.15, scale: 1.05, variant: 'chalet', radius: 4.9 },
  { x: 46, z: -17, rotY: -2.6, scale: 0.96, variant: 'stone', radius: 4.6 },
  { x: 30, z: -28, rotY: 0.45, scale: 1.0, variant: 'chalet', radius: 4.8 },
  { x: 49, z: -30, rotY: -0.55, scale: 1.15, variant: 'barn', radius: 5.5 },
  { x: 56, z: -6, rotY: -1.9, scale: 0.92, variant: 'stone', radius: 4.5 },
  // Lakeside fisherman cottage
  { x: 24, z: 22, rotY: -2.4, scale: 0.95, variant: 'chalet', radius: 4.5 },
  // Western mountain outpost house & watchtower
  { x: -46, z: -10, rotY: 1.15, scale: 1.02, variant: 'stone', radius: 4.7 },
  { x: -56, z: -22, rotY: 0.65, scale: 0.96, variant: 'chalet', radius: 4.6 },
  // Fortified Watchtower overlooking the valley & pass
  { x: 18, z: -42, rotY: 0.25, scale: 1.15, variant: 'tower', radius: 4.2 },
];

export const CAMPFIRE_POSITIONS = [
  { x: 37, z: -20 }, // Main village square
  { x: 18, z: 12 }, // Lakeside camp
  { x: -40, z: -14 }, // Western meadow camp
];

export function isNearHouse(x: number, z: number, extraPadding = 0): boolean {
  for (let i = 0; i < VILLAGE_HOUSES.length; i++) {
    const h = VILLAGE_HOUSES[i];
    if (Math.hypot(x - h.x, z - h.z) < h.radius + extraPadding) return true;
  }
  return false;
}
