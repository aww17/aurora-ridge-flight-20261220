// Aurora Ridge — shared tuning, palette and the three dawn sorties.

export const VIEW = { width: 1280, height: 720 };

export const PALETTE = {
  ink: '#0b1626',
  panel: 'rgba(8, 22, 38, 0.78)',
  panelEdge: 'rgba(150, 220, 255, 0.35)',
  glass: 'rgba(16, 42, 66, 0.62)',
  text: '#eef7ff',
  dim: '#a9c6dd',
  amber: '#ffb454',
  gold: '#ffd166',
  mint: '#5ef2c0',
  cyan: '#63d8ff',
  coral: '#ff7a6b',
  violet: '#9a8cff',
};

export const PLANE = {
  minSpeed: 16,
  cruiseSpeed: 70,
  boostSpeed: 90,
  stallSpeed: 25,
  maxPitch: 0.52,
  maxBank: 1.05,
  turnRate: 0.62,
  fuelBurn: 0.16,
  boostBurn: 0.55,
};

export const MISSIONS = [
  {
    id: 'rings',
    name: '1 · Dawn Rings',
    short: 'Thread 8 aurora rings down the valley, then land.',
    rings: 8,
    wind: 0,
    drop: false,
    fuel: 100,
    par: 150,
    brief: 'The valley lights are still on. Fly the ring line north and put her down on the strip.',
  },
  {
    id: 'rescue',
    name: '2 · Rescue Drop',
    short: '6 rings, then drop supplies on the village beacon.',
    rings: 6,
    wind: 2.5,
    drop: true,
    fuel: 92,
    par: 165,
    brief: 'Kestrel village is cut off by the slide. Rings first, crate on the beacon, then land.',
  },
  {
    id: 'storm',
    name: '3 · Storm Landing',
    short: '5 rings in gusting crosswind. Land her whole.',
    rings: 5,
    wind: 8,
    drop: false,
    fuel: 84,
    par: 150,
    brief: 'A front is coming over the ridge. Gusts will push you sideways — correct early, land soft.',
  },
];

export const CONTROLS = [
  ['A / D or ← →', 'bank and turn'],
  ['↑ / ↓', 'climb / descend'],
  ['W / S', 'throttle up / down'],
  ['Shift', 'boost (burns fuel)'],
  ['B', 'air brake'],
  ['G', 'landing gear'],
  ['Space', 'drop supply crate'],
  ['Mouse held', 'steer'],
  ['C', 'camera: chase / cockpit'],
  ['P', 'pause'],
  ['M', 'sound on / off'],
  ['R', 'restart sortie'],
];

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDeg(heading) {
  const d = Math.round((heading * 180 / Math.PI) % 360);
  return (d + 360) % 360;
}
