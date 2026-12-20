// The archipelago itself: deterministic islands, a harbour town, a
// lighthouse, festival lanterns and the home strip. Pure data + height
// queries; render.js turns it into pixels.

import { WORLD } from "./config.js";

// Small seeded PRNG so every visitor flies the same islands.
export function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Island blobs: centre, radius, peak height, tint seed. The home island
// is flattened around the runway by heightAt().
export const ISLANDS = [
  { x: 0, z: 0, r: 1500, h: 120, tint: 0.0 },        // home / harbour island
  { x: 1700, z: 1900, r: 1150, h: 430, tint: 0.4 },  // volcano cone, NE
  { x: -1900, z: 1500, r: 1050, h: 360, tint: 0.7 }, // lighthouse island, NW
  { x: 2400, z: -600, r: 900, h: 250, tint: 0.2 },
  { x: -2400, z: -900, r: 980, h: 300, tint: 0.55 },
  { x: 700, z: 3400, r: 1250, h: 390, tint: 0.85 },
  { x: -900, z: -2600, r: 1100, h: 210, tint: 0.3 },
  { x: 3100, z: 1500, r: 760, h: 190, tint: 0.6 },
  { x: -3300, z: 600, r: 820, h: 230, tint: 0.15 },
  { x: 200, z: -3900, r: 900, h: 170, tint: 0.45 },
];

export function heightAt(x, z) {
  let h = -14; // seabed
  for (const isl of ISLANDS) {
    const dx = x - isl.x;
    const dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 2.6) continue;
    // Smooth cone with a shoulder, so coasts shelve instead of cliffing.
    const bump = isl.h * Math.exp(-d2 * 1.55) + isl.h * 0.22 * Math.exp(-d2 * 5.5);
    if (bump - 14 > h) h = bump - 14;
  }
  // Flatten the airfield plateau around the strip and apron.
  const ax = Math.abs(x);
  const az = Math.abs(z);
  if (ax < 420 && az < 900) {
    const fx = 1 - Math.max(0, ax - 120) / 300;
    const fz = 1 - Math.max(0, az - 560) / 340;
    const flat = Math.max(0, Math.min(fx, fz));
    h = h * (1 - flat) + 6 * flat;
  }
  return h;
}

export function isWater(x, z) {
  return heightAt(x, z) < 1.5;
}

// Scattered set dressing, generated once: pines on slopes, houses in the
// harbour town east of the strip, festival lanterns along the quay.
function scatter() {
  const rng = makeRng(20261220);
  const trees = [];
  const houses = [];
  const lanterns = [];
  const boats = [];

  for (let i = 0; i < 2600 && trees.length < 900; i++) {
    const isl = ISLANDS[Math.floor(rng() * ISLANDS.length)];
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * d;
    const z = isl.z + Math.sin(a) * d;
    const h = heightAt(x, z);
    if (h < 9 || h > 300) continue;
    if (Math.abs(x) < 90 && Math.abs(z) < 620) continue; // keep the strip clear
    trees.push({ x, z, h, s: 0.75 + rng() * 0.9, lean: rng() * 0.14 - 0.07 });
  }

  // Harbour town: two streets of gabled houses east of the runway.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 11; i++) {
      const x = 190 + row * 95 + (rng() - 0.5) * 26;
      const z = -420 + i * 82 + (rng() - 0.5) * 30;
      const h = heightAt(x, z);
      if (h < 3) continue;
      houses.push({
        x, z, h,
        w: 26 + rng() * 16,
        tall: 17 + rng() * 15,
        rot: (rng() - 0.5) * 0.5,
        hue: rng(),
      });
    }
  }
  // A second village on the lighthouse island.
  for (let i = 0; i < 14; i++) {
    const x = -1900 + 260 + (rng() - 0.5) * 420;
    const z = 1500 - 180 + (rng() - 0.5) * 420;
    const h = heightAt(x, z);
    if (h < 3 || h > 120) continue;
    houses.push({ x, z, h, w: 24 + rng() * 14, tall: 15 + rng() * 12, rot: rng() * 3, hue: rng() });
  }

  // Festival lanterns: strings along the quay and the town streets.
  for (let i = 0; i < 46; i++) {
    const x = 150 + (i % 3) * 95;
    const z = -470 + Math.floor(i / 3) * 62;
    lanterns.push({ x, z, h: heightAt(x, z) + 15, phase: rng() * 6.28, warm: rng() });
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const x = 330 + Math.cos(a) * 210;
    const z = 60 + Math.sin(a) * 300;
    lanterns.push({ x, z, h: heightAt(x, z) + 17, phase: rng() * 6.28, warm: rng() });
  }

  // Fishing boats riding at anchor in the harbour bay.
  for (let i = 0; i < 16; i++) {
    const x = 620 + rng() * 700;
    const z = -650 + rng() * 1300;
    if (!isWater(x, z)) continue;
    boats.push({ x, z, rot: rng() * 6.28, hue: rng(), bob: rng() * 6.28 });
  }

  return { trees, houses, lanterns, boats };
}

export const DRESSING = scatter();

export const LIGHTHOUSE = { x: -2350, z: 1980 };
LIGHTHOUSE.h = heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);

export const VOLCANO = { x: 1700, z: 1900 };
VOLCANO.h = heightAt(VOLCANO.x, VOLCANO.z);

// Named places for the chart/minimap and radio flavour.
export const PLACES = [
  { name: "Lantern Field (36)", x: 0, z: 0 },
  { name: "Harbour Town", x: 300, z: -60 },
  { name: "Ember Peak", x: VOLCANO.x, z: VOLCANO.z },
  { name: "Keeper's Light", x: LIGHTHOUSE.x, z: LIGHTHOUSE.z },
  { name: "Turtle Bay", x: 2400, z: -600 },
  { name: "Gull Rock", x: -2400, z: -900 },
];

export function onRunway(x, z) {
  return Math.abs(x) <= WORLD.runwayHalfWidth && Math.abs(z) <= WORLD.runwayHalfLength;
}
