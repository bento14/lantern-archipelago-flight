// state.js — one sortie's mutable state and the score ledger the debrief reads.
import { SORTIES, WORLD } from './config.js';
import { makeRings, makeTown, makeLanterns, makePalms } from './world.js';

export function createState(sortieIndex) {
  const sortie = SORTIES[sortieIndex];
  return {
    phase: 'title', // title -> fly -> debrief
    sortieIndex,
    sortie,
    time: 0,
    // Aircraft, starting lined up on runway 36 facing north.
    x: 0, z: -WORLD.runway.length / 2 + 70, y: 2,
    heading: 0, pitch: 0, bank: 0,
    knots: 0, verticalSpeed: 0, throttle: 0,
    gearDown: true, flaps: false, braking: false,
    airborne: false, stalled: false, crashed: false, landed: false,
    fuel: sortie.fuel, hull: 100,
    rings: makeRings(sortie),
    ringsTaken: 0, combo: 0, bestCombo: 0,
    score: 0, ledger: [],
    camera: 'chase', mouseSteer: false, paused: false,
    windKnots: sortie.wind.knots, gustPhase: 0,
    touchdown: null, message: '', messageUntil: 0,
    radio: [
      { from: 'TOWER', text: `${sortie.name}: cleared for take-off, runway 36.` },
      { from: 'POST', text: 'Lantern mail aboard. Thread the gold rings, then come home.' },
    ],
    town: makeTown(),
    lanterns: makeLanterns(),
    palms: makePalms(),
    rainDrops: [],
    shotMode: null,
  };
}

export function resetSortie(state, sortieIndex) {
  const fresh = createState(sortieIndex);
  fresh.phase = 'fly';
  fresh.camera = state.camera;
  return fresh;
}

export function addLedger(state, label, points) {
  state.ledger.push({ label, points });
  state.score += points;
}

export function radio(state, from, text) {
  state.radio.push({ from, text });
  if (state.radio.length > 4) state.radio.shift();
}

export function flash(state, text, seconds = 2.4) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

export function nextRing(state) {
  return state.rings.find((r) => !r.taken) || null;
}

export function objectiveText(state) {
  if (state.crashed) return 'Aircraft down — press R to fly the sortie again';
  if (state.landed) return 'Stopped on runway 36 — debrief below';
  const ring = nextRing(state);
  if (!state.airborne && state.ringsTaken === 0) return 'Throttle up (W), rotate at 65 kt, climb to ring 1';
  if (ring) return `Thread gold ring ${ring.index + 1} of ${state.rings.length} — dashed centre pays a combo`;
  return 'All mail delivered — return and land on runway 36, gear down, brake to a stop';
}
