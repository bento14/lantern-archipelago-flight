// world.js — the archipelago itself: islands, harbour town, lighthouse,
// volcano, runway furniture, boats, balloons, thermals and the ring course.
// One job: describe where everything is. Rendering lives in render.js.

import { RUNWAY } from "./config.js";

// Deterministic scatter so every pilot flies over the same islands.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// x = metres east, z = metres north, h = peak height, r = shore radius.
export const ISLANDS = [
  { name: "Home Island", x: 0, z: 0, r: 980, h: 46, town: true },
  { name: "Lighthouse Cay", x: -1150, z: 780, r: 330, h: 38, lighthouse: true },
  { name: "Volcano Isle", x: 1350, z: 1250, r: 620, h: 210, volcano: true },
  { name: "Palm Cay", x: -720, z: -1050, r: 380, h: 30 },
  { name: "Turtle Atoll", x: 900, z: -780, r: 460, h: 24 },
  { name: "North Sister", x: -260, z: 1750, r: 540, h: 72 },
  { name: "South Sister", x: 420, z: -1850, r: 500, h: 58 },
  { name: "Far Lantern Rock", x: -1900, z: -260, r: 300, h: 44 },
  { name: "East Shoal", x: 2050, z: 120, r: 360, h: 20 },
];

// Smooth island height at a point: a raised dome with a sandy rim.
export function groundHeightAt(x, z) {
  let best = 0;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z) / isle.r;
    if (d < 1) {
      const dome = Math.cos(d * Math.PI * 0.5);
      best = Math.max(best, isle.h * dome * dome);
    }
  }
  // The airfield terrace is graded flat so runway 36 sits level.
  const nearField = Math.hypot(x - RUNWAY.x, z - (RUNWAY.z + RUNWAY.length / 2));
  if (nearField < 620) best = Math.min(best, 6 + nearField / 90);
  return best;
}

export function isOverRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 6 &&
    z >= RUNWAY.z - 10 &&
    z <= RUNWAY.z + RUNWAY.length + 10
  );
}

// Harbour town: rows of gabled houses climbing from the quay, west of the
// runway, plus a church tower and the festival hall with its lantern roof.
export function buildTown() {
  const rnd = seededRandom(20261220);
  const houses = [];
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 9; i++) {
      const x = -560 + i * 52 + (rnd() - 0.5) * 18;
      const z = -260 + row * 78 + (rnd() - 0.5) * 22;
      if (Math.abs(x) < 90) continue; // keep the runway clear
      houses.push({
        x, z, w: 26 + rnd() * 14, d: 22 + rnd() * 10,
        h: 14 + rnd() * 16 + row * 2,
        roof: ["#b4503c", "#c96a45", "#9c4636", "#d08150"][Math.floor(rnd() * 4)],
        wall: ["#f2e3c2", "#e8d3ac", "#f6ecd8", "#dfc49a"][Math.floor(rnd() * 4)],
        lit: rnd(),
      });
    }
  }
  houses.push({ x: -470, z: 120, w: 30, d: 30, h: 62, roof: "#7a4a68", wall: "#efe0c4", lit: 0.9, tower: true });
  houses.push({ x: -330, z: 190, w: 84, d: 44, h: 30, roof: "#2e7d74", wall: "#f6ecd8", lit: 1, hall: true });
  return houses;
}

// Palm and pine trees scattered on the green parts of every island.
export function buildTrees() {
  const rnd = seededRandom(777);
  const trees = [];
  for (const isle of ISLANDS) {
    const count = Math.floor(isle.r / 9);
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * isle.r * 0.86;
      const x = isle.x + Math.cos(a) * d;
      const z = isle.z + Math.sin(a) * d;
      if (isOverRunway(x, z) || Math.abs(x) < 80) continue;
      const y = groundHeightAt(x, z);
      if (y < 3) continue;
      trees.push({ x, z, y, s: 9 + rnd() * 9, palm: rnd() < 0.55, lean: (rnd() - 0.5) * 0.5 });
    }
  }
  return trees;
}

// Fishing boats and a mail ferry, each trailing a wake; they drift slowly.
export function buildBoats() {
  return [
    { x: -820, z: 240, heading: 0.7, speed: 4, hull: "#b4503c", sail: true },
    { x: 640, z: 420, heading: -1.9, speed: 3, hull: "#2e7d74", sail: true },
    { x: -420, z: -760, heading: 2.6, speed: 5, hull: "#e0a83c", sail: false },
    { x: 1180, z: -320, heading: 3.4, speed: 3.4, hull: "#7a4a68", sail: true },
    { x: 180, z: 1080, heading: -0.4, speed: 4.4, hull: "#f2e3c2", sail: false },
  ];
}

// Festival hot-air balloons holding station over the harbour and the cays.
export function buildBalloons() {
  return [
    { x: -520, z: 620, y: 300, r: 34, stripes: ["#c65d63", "#f2b879"] },
    { x: 760, z: 900, y: 360, r: 40, stripes: ["#2e7d74", "#f6ecd8"] },
    { x: -980, z: -520, y: 270, r: 30, stripes: ["#e0a83c", "#b4503c"] },
    { x: 420, z: -1250, y: 330, r: 36, stripes: ["#4a4a86", "#f2b879"] },
  ];
}

// Thermal columns over sun-warmed slopes: marked by spiralling seed fluff.
export const THERMALS = [
  { x: 1350, z: 1250, r: 260 },
  { x: -260, z: 1750, r: 220 },
  { x: 420, z: -1850, r: 200 },
];

// The ring course: a circuit out over the water and home to runway 36.
// Each sortie flies the first N rings; headings face the pilot's approach.
export const RING_COURSE = [
  { x: 60, z: 760, y: 150, heading: 0 },
  { x: -560, z: 1240, y: 190, heading: -0.9 },
  { x: -1180, z: 760, y: 165, heading: -2.2 },
  { x: -860, z: -160, y: 205, heading: 2.9 },
  { x: 240, z: -640, y: 175, heading: 1.2 },
  { x: 760, z: 180, y: 150, heading: 2.4 },
];

// Cargo pads for the sunset drop: lit circles on the quay, the atoll and
// the south sister's beach, each with a ring of lanterns.
export const CARGO_PADS = [
  { x: -430, z: -60, name: "Harbour Quay" },
  { x: 900, z: -780, name: "Turtle Atoll" },
  { x: 420, z: -1850, name: "South Sister Beach" },
];

// Clouds: billboard puffs at altitude, drifting with the sortie wind.
export function buildClouds() {
  const rnd = seededRandom(4242);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 5200,
      z: (rnd() - 0.5) * 5200,
      y: 340 + rnd() * 260,
      s: 90 + rnd() * 190,
      puffs: 3 + Math.floor(rnd() * 4),
      seed: rnd() * 10,
    });
  }
  return clouds;
}

// Stars for the midnight sortie, fixed on the sky dome.
export function buildStars() {
  const rnd = seededRandom(99);
  const stars = [];
  for (let i = 0; i < 220; i++) {
    stars.push({ az: rnd() * Math.PI * 2, el: 0.08 + rnd() * 1.2, tw: rnd() * 6.28 });
  }
  return stars;
}

export const WORLD = {
  houses: buildTown(),
  trees: buildTrees(),
  boats: buildBoats(),
  balloons: buildBalloons(),
  clouds: buildClouds(),
  stars: buildStars(),
};
