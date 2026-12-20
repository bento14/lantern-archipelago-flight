// config.js — sortie definitions, flight constants and palette for Lantern Archipelago.
export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: 0, heading: 0, length: 620, width: 34, name: '36' },
  ringRadius: 46,
  cleanCentre: 0.38,
  stallKnots: 52,
  rotateKnots: 65,
  maxKnots: 168,
  ceiling: 620,
};

export const SORTIES = [
  {
    id: 'dawn',
    name: 'Dawn Lantern Run',
    brief: 'First light over the harbour. Six gold rings, gentle sea breeze, land back on 36.',
    skyTop: '#2e5f8a', skyMid: '#e8906f', skyLow: '#ffd9a0',
    sea: '#1d5f74', seaFar: '#7fb3b0', land: '#3f7d4e', landDark: '#2b5a38',
    sand: '#e8cf9a', sun: { x: 0.78, y: 0.34, r: 44, colour: '#fff3c4' },
    wind: { from: 300, knots: 6, gust: 2 }, rain: 0, stars: 0, townLights: 0.35,
    fuel: 100, parSeconds: 300, ringAlt: [120, 165, 210, 150, 240, 130],
  },
  {
    id: 'monsoon',
    name: 'Monsoon Parcel',
    brief: 'Rain squalls and a gusting crosswind. Keep speed on, mind the drift, deliver dry.',
    skyTop: '#243447', skyMid: '#4a6076', skyLow: '#8fa5ad',
    sea: '#173e4f', seaFar: '#4d7180', land: '#2e5f42', landDark: '#1f4530',
    sand: '#c9b183', sun: { x: 0.2, y: 0.2, r: 30, colour: '#dfe8ea' },
    wind: { from: 250, knots: 17, gust: 9 }, rain: 1, stars: 0, townLights: 0.7,
    fuel: 88, parSeconds: 330, ringAlt: [100, 140, 185, 125, 205, 110],
  },
  {
    id: 'midnight',
    name: 'Midnight Festival Post',
    brief: 'Stars, lit windows, lanterns on the water. Fly the rings by glow, land by the PAPI.',
    skyTop: '#060d24', skyMid: '#12264d', skyLow: '#2b4a73',
    sea: '#0a2c44', seaFar: '#1d4a66', land: '#173d2c', landDark: '#0f2c20',
    sand: '#8d7c5c', sun: { x: 0.82, y: 0.16, r: 26, colour: '#f4f1de' },
    wind: { from: 40, knots: 8, gust: 3 }, rain: 0, stars: 1, townLights: 1,
    fuel: 94, parSeconds: 315, ringAlt: [135, 180, 225, 160, 255, 145],
  },
];

export const PALETTE = {
  saffron: '#f2a541', teal: '#14707c', tealDark: '#0d4d57', cream: '#fff4d6',
  gold: '#ffcf4d', ink: '#10202e', panel: 'rgba(10,24,36,0.72)',
  panelEdge: 'rgba(255,220,150,0.55)', good: '#7be495', warn: '#ffb454', bad: '#ff6b5e',
};

export const SCORE = {
  ring: 400, cleanCentreBonus: 250, comboStep: 60,
  landingBase: 900, fuelBonusPerUnit: 6, hullBonusPerUnit: 5, timeBonusPerSecond: 3,
};

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDeg(rad) {
  const d = (rad * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
}
export function compassName(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(deg / 45) % 8];
}
// Deterministic pseudo-random so every sortie layout is stable between runs.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
