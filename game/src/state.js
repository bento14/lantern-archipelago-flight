// state.js — flight state and the sortie state machine.
// One job: hold every value that changes while flying, and reset it cleanly.

import { FLIGHT, RUNWAY, sortieById } from "./config.js";
import { RING_COURSE, CARGO_PADS } from "./world.js";

// Phases: "menu" (sortie cards) -> "roll" (on runway, throttle up) ->
// "air" -> "debrief" (graded ledger) or "down" (crashed / ditched).
export function createGame() {
  return {
    phase: "menu",
    sortie: sortieById("dawn"),
    selected: 0,
    camera: "chase", // "chase" | "cockpit"
    mouseSteer: false,
    paused: false,
    time: 0, // seconds since the sortie began
    banner: "",
    bannerUntil: 0,
    radio: [],
    plane: freshPlane(),
    rings: [],
    pads: [],
    parcels: [], // falling cargo with parachutes
    score: 0,
    combo: 0,
    bestCombo: 0,
    ledger: [],
    landing: null,
    shake: 0,
    fireworks: [],
    message: "",
  };
}

export function freshPlane() {
  return {
    x: RUNWAY.x, z: RUNWAY.z + 40, y: 7,
    heading: RUNWAY.heading, pitch: 0, bank: 0,
    knots: 0, throttle: 0, verticalSpeed: 0,
    gearDown: true, flaps: 0, braking: false,
    fuel: 80, hull: 100, stalled: false,
    airborne: false, touchedDown: false,
    propAngle: 0, exhaust: [],
  };
}

// Lay out a sortie: rings to thread, pads to supply, fuel and wind set,
// plane lined up on runway 36 with the tower's clearance on the radio.
export function startSortie(game, sortie) {
  game.sortie = sortie;
  game.phase = "roll";
  game.time = 0;
  game.score = 0;
  game.combo = 0;
  game.bestCombo = 0;
  game.ledger = [];
  game.landing = null;
  game.parcels = [];
  game.fireworks = [];
  game.paused = false;
  game.plane = freshPlane();
  game.plane.fuel = sortie.fuel;
  game.rings = RING_COURSE.slice(0, sortie.rings).map((r, i) => ({
    ...r, index: i + 1, done: false, clean: false,
  }));
  game.pads = CARGO_PADS.slice(0, sortie.pads).map((p, i) => ({
    ...p, index: i + 1, supplied: false,
  }));
  game.radio = [
    { from: "TOWER", text: `${sortie.name}: cleared for take-off, runway 36, wind ${sortie.windFromDeg}° at ${sortie.windKnots} kt.` },
    { from: "POST", text: sortie.pads
      ? "Parcels aboard. Drop with X over each lit pad, thread the rings, come home."
      : "Lantern mail aboard. Thread every gold ring, then land and brake to a stop." },
  ];
  showBanner(game, "CLEARED FOR TAKE-OFF — RUNWAY 36", 3.2);
  return game;
}

export function showBanner(game, text, seconds = 2.4) {
  game.banner = text;
  game.bannerUntil = game.time + seconds;
}

export function radioCall(game, from, text) {
  game.radio.push({ from, text });
  if (game.radio.length > 3) game.radio.shift();
}

// The next thing the pilot is flying toward: first open ring, else first
// unsupplied pad, else home to runway 36.
export function currentObjective(game) {
  const ring = game.rings.find((r) => !r.done);
  if (ring) {
    return {
      kind: "ring", x: ring.x, z: ring.z, y: ring.y, index: ring.index,
      label: `Thread gold ring ${ring.index} of ${game.rings.length} — the dashed centre pays a combo`,
    };
  }
  const pad = game.pads.find((p) => !p.supplied);
  if (pad) {
    return {
      kind: "pad", x: pad.x, z: pad.z, y: 40, index: pad.index,
      label: `Drop a parcel (X) on the lit pad at ${pad.name}`,
    };
  }
  return {
    kind: "runway", x: RUNWAY.x, z: RUNWAY.z + 200, y: 10, index: 0,
    label: "All mail delivered — return and land on runway 36, gear down, brake to a stop",
  };
}

export function addLedger(game, label, points) {
  game.ledger.push({ label, points });
  game.score += points;
}

// Final grade from the ledger, hull and time against par.
export function gradeSortie(game) {
  const ringsDone = game.rings.filter((r) => r.done).length;
  const padsDone = game.pads.filter((p) => p.supplied).length;
  const complete = ringsDone === game.rings.length && padsDone === game.pads.length;
  const underPar = game.time <= game.sortie.parSeconds;
  let grade = "D";
  if (complete && game.plane.hull >= 92 && underPar) grade = "S";
  else if (complete && game.plane.hull >= 80) grade = "A";
  else if (complete) grade = "B";
  else if (ringsDone + padsDone >= 3) grade = "C";
  return { grade, complete, ringsDone, padsDone, underPar };
}

export { FLIGHT };
