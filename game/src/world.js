// The valley itself: a river bending north between two ridges, Kestrel
// village on its east bank, and the grass-and-asphalt strip at the far end.
// Everything is a pure function of position, so the terrain the renderer
// draws is exactly the terrain the flight model collides with.

import { clamp, smoothstep } from './config.js';

export const RUNWAY = {
  x: 0,
  zStart: 2350,
  zEnd: 3150,
  width: 52,
  elevation: 46,
  heading: 0, // due north, +z
};

export const VILLAGE = { x: 330, z: 1480, radius: 190 };
export const DROP_TARGET = { x: 300, z: 1560, radius: 85 };

/** Deterministic 0..1 hash of a pair of integers, for trees, houses, stars. */
export function hash2(a, b) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Where the river runs at a given z: a lazy S-bend down the valley floor. */
export function riverX(z) {
  return 170 * Math.sin(z * 0.00105) + 70 * Math.sin(z * 0.0027 + 1.7);
}

function ridgeNoise(x, z) {
  return (
    0.55 * Math.sin(x * 0.0042 + z * 0.0016) +
    0.35 * Math.sin(x * 0.0091 - z * 0.0038 + 2.1) +
    0.28 * Math.sin((x + z) * 0.0057 + 0.6) +
    0.18 * Math.sin(x * 0.021 + z * 0.013)
  );
}

/**
 * Ground height in metres at (x, z). The valley floor sits near 40 m, the
 * ridges climb past 700 m, and the ground is ironed flat under the runway
 * and softened around the village so both read as places people built.
 */
export function terrainHeight(x, z) {
  const fromRiver = Math.abs(x - riverX(z));
  const wall = smoothstep(230, 1420, fromRiver);
  let h = 38 + wall * wall * 700 + wall * 150 * ridgeNoise(x, z);
  h += 14 * Math.sin(z * 0.004 + x * 0.002) * (1 - wall);
  h += smoothstep(3400, 5200, z) * 420; // the headwall closing the valley
  h += smoothstep(-900, -2600, z) * 300;

  const runwayFlat = smoothstep(320, 90, Math.abs(x - RUNWAY.x)) *
    smoothstep(RUNWAY.zStart - 520, RUNWAY.zStart - 60, z) *
    smoothstep(RUNWAY.zEnd + 520, RUNWAY.zEnd + 60, z);
  h = h * (1 - runwayFlat) + RUNWAY.elevation * runwayFlat;

  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  const villageFlat = smoothstep(VILLAGE.radius + 160, VILLAGE.radius * 0.4, dv);
  h = h * (1 - villageFlat * 0.75) + 52 * villageFlat * 0.75;
  return h;
}

export function isRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 &&
    z >= RUNWAY.zStart && z <= RUNWAY.zEnd;
}

/**
 * The ring line for a sortie: rings strung along the river bend, swinging
 * from bank to bank and rising and falling so throttle and pitch both matter.
 * The last ring lines the pilot up south of the runway threshold.
 */
export function makeRings(count) {
  const rings = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 1 : i / (count - 1);
    const z = 120 + t * 1580;
    const swing = Math.sin(t * Math.PI * 2.35 + 0.4) * 270 * (1 - t * 0.55);
    const x = riverX(z) * 0.55 + swing;
    const y = 262 + Math.sin(t * Math.PI * 3.1) * 72 + t * 30;
    rings.push({ x, y, z, radius: 46, taken: false, index: i });
  }
  rings.push({
    x: RUNWAY.x, y: 150, z: RUNWAY.zStart - 420,
    radius: 52, taken: false, index: count, final: true,
  });
  return rings;
}

/** Houses of Kestrel village, fixed by hash so every visit sees the same roofs. */
export function villageHouses() {
  const houses = [];
  for (let i = 0; i < 46; i += 1) {
    const a = hash2(i, 71) * Math.PI * 2;
    const r = 24 + hash2(i, 72) * (VILLAGE.radius - 30);
    const x = VILLAGE.x + Math.cos(a) * r;
    const z = VILLAGE.z + Math.sin(a) * r * 0.82;
    houses.push({
      x, z,
      y: terrainHeight(x, z),
      w: 13 + hash2(i, 73) * 12,
      d: 11 + hash2(i, 74) * 10,
      h: 8 + hash2(i, 75) * 7,
      rot: hash2(i, 76) * Math.PI,
      warm: hash2(i, 77),
    });
  }
  return houses;
}

/** A pine at a grid cell, or null where the slope, river or runway forbids it. */
export function pineAt(cellX, cellZ) {
  const r = hash2(cellX, cellZ);
  if (r > 0.62) return null;
  const x = cellX * 55 + hash2(cellX, cellZ + 900) * 44;
  const z = cellZ * 55 + hash2(cellX + 900, cellZ) * 44;
  if (isRunway(x, z)) return null;
  if (Math.abs(x - riverX(z)) < 46) return null;
  const y = terrainHeight(x, z);
  if (y > 560 || y < 34) return null;
  const slope = Math.abs(terrainHeight(x + 18, z) - y);
  if (slope > 16) return null;
  return { x, y, z, size: 13 + r * 17, tone: hash2(cellX, cellZ + 300) };
}

export function clampToValley(state) {
  state.x = clamp(state.x, -2600, 2600);
  state.z = clamp(state.z, -1800, 4600);
}
