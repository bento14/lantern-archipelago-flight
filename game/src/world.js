// world.js — the archipelago itself: islands, harbour town, lighthouse, volcano, runway, rings.
import { WORLD, seeded } from './config.js';

// Island centres in metres: x east, z north. The runway island sits at the origin.
export const ISLANDS = [
  { x: 0, z: 0, r: 780, peak: 46, name: 'Home Island', seed: 11 },
  { x: -1500, z: 1300, r: 640, peak: 150, name: 'Harbour Isle', seed: 23 },
  { x: 1450, z: 1750, r: 560, peak: 210, name: 'Volcano Isle', seed: 37 },
  { x: 2100, z: -500, r: 520, peak: 95, name: 'Palm Cay', seed: 41 },
  { x: -1950, z: -750, r: 600, peak: 120, name: 'Lantern Reef', seed: 53 },
  { x: 350, z: 2850, r: 700, peak: 130, name: 'North Shoal', seed: 67 },
  { x: -600, z: -2300, r: 540, peak: 80, name: 'South Atoll', seed: 71 },
  { x: 2850, z: 950, r: 430, peak: 70, name: 'Gull Rock', seed: 83 },
];

export const LIGHTHOUSE = { x: -1180, z: 980, height: 74 };
export const VOLCANO = { x: 1450, z: 1750, height: 210 };
export const TOWN = { x: -1500, z: 1240 };

// Ring circuit: a tour of the archipelago that starts north of the runway and comes home.
const RING_SPOTS = [
  { x: 60, z: 980 }, { x: -880, z: 1560 }, { x: -1620, z: 760 },
  { x: -1050, z: -420 }, { x: 780, z: -980 }, { x: 1520, z: 420 },
];

export function makeRings(sortie) {
  return RING_SPOTS.map((spot, i) => ({
    x: spot.x, z: spot.z, y: sortie.ringAlt[i],
    radius: WORLD.ringRadius, taken: false, clean: false, index: i,
  }));
}

// Smooth island height field; flat near the runway so take-off and landing read honestly.
export function terrainHeight(x, z) {
  let h = 0;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z);
    if (d < isle.r) {
      const t = 1 - d / isle.r;
      h = Math.max(h, isle.peak * t * t * (3 - 2 * t));
    }
  }
  const runwayBlend = Math.hypot(x / 260, z / 520);
  if (runwayBlend < 1) h *= runwayBlend * runwayBlend;
  return h;
}

export function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 + 6 && Math.abs(z - r.z) <= r.length / 2;
}

// Harbour town: a deterministic grid of houses with roofs and lit windows.
export function makeTown() {
  const rand = seeded(90210);
  const houses = [];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 11; col++) {
      if (rand() < 0.18) continue;
      houses.push({
        x: TOWN.x - 260 + col * 52 + (rand() - 0.5) * 16,
        z: TOWN.z - 150 + row * 48 + (rand() - 0.5) * 14,
        w: 26 + rand() * 18, d: 24 + rand() * 16, h: 16 + rand() * 30,
        hue: rand(), litSeed: rand(),
      });
    }
  }
  return houses;
}

// Festival lanterns bobbing on the water and strung over the harbour.
export function makeLanterns() {
  const rand = seeded(4242);
  const lanterns = [];
  for (let i = 0; i < 90; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 500 + rand() * 2600;
    lanterns.push({
      x: Math.sin(angle) * dist, z: Math.cos(angle) * dist,
      y: 2 + rand() * 5, phase: rand() * Math.PI * 2, warm: rand(),
    });
  }
  for (let i = 0; i < 26; i++) {
    lanterns.push({
      x: TOWN.x - 300 + i * 24, z: TOWN.z + 210 + Math.sin(i * 0.7) * 18,
      y: 34 + Math.sin(i * 0.9) * 6, phase: i * 0.6, warm: 0.8,
    });
  }
  return lanterns;
}

// Thermals: rising columns over sun-warmed slopes that reward route choice.
export const THERMALS = [
  { x: 900, z: 1200, r: 190, lift: 3.4 },
  { x: -1250, z: 250, r: 170, lift: 2.8 },
  { x: 350, z: -1450, r: 200, lift: 3.1 },
];

export function thermalLiftAt(x, z) {
  let lift = 0;
  for (const t of THERMALS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r) lift = Math.max(lift, t.lift * (1 - d / t.r));
  }
  return lift;
}

// Palm clusters and rocks as cheap recognisable terrain dressing.
export function makePalms() {
  const rand = seeded(777);
  const palms = [];
  for (const isle of ISLANDS) {
    const count = Math.floor(isle.r / 46);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const d = isle.r * (0.45 + rand() * 0.48);
      const x = isle.x + Math.sin(a) * d;
      const z = isle.z + Math.cos(a) * d;
      if (onRunway(x, z)) continue;
      palms.push({ x, z, h: 13 + rand() * 9, lean: (rand() - 0.5) * 0.5, phase: rand() * 6 });
    }
  }
  return palms;
}
