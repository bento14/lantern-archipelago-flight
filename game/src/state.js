// Flight state and the sortie state machine:
// title -> flying -> (paused) -> debrief | wrecked. One mutable object,
// created fresh per sortie so restart is just "make a new one".

import { MISSIONS, PLANE, WORLD } from "./config.js";

export function newSortie(missionIndex) {
  const mission = MISSIONS[missionIndex];
  return {
    phase: "title", // title | flying | paused | debrief | wrecked
    missionIndex,
    mission,
    time: 0,          // seconds since takeoff roll began
    clock: 0,         // wall clock for animation, always ticking
    // Aircraft, metres / m-per-second / radians. Heading 0 = north.
    x: 0,
    y: 8,
    z: -WORLD.runwayHalfLength + 60,
    heading: 0,
    pitch: 0,
    bank: 0,
    speed: 0,
    vy: 0,
    throttle: 0,
    gear: true,
    flaps: false,
    brake: false,
    onGround: true,
    airborneOnce: false,
    camera: "chase", // chase | cockpit
    mouseSteer: false,
    fuel: PLANE.fuelCapacity,
    hull: 100,
    stalled: false,
    inThermal: false,
    // Course progress.
    ringIndex: 0,
    ringsHit: 0,
    cleanHits: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    ledger: [],       // {label, points} rows for the debrief
    message: "",
    messageUntil: 0,
    radio: [],        // {who, text, until}
    windNow: { from: mission.wind.from, knots: mission.wind.knots },
    gustPhase: Math.random() * 100,
    touchdown: null,  // graded landing report
    crashReason: "",
    shake: 0,
    propAngle: 0,
    contrail: [],
  };
}

export function say(state, text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.clock + seconds;
}

export function radio(state, who, text) {
  state.radio.push({ who, text, until: state.clock + 6.5 });
  if (state.radio.length > 4) state.radio.shift();
}

export function award(state, label, points) {
  state.score += points;
  const row = state.ledger.find((r) => r.label === label);
  if (row) row.points += points;
  else state.ledger.push({ label, points });
}

export function currentRing(state) {
  return state.mission.rings[state.ringIndex] || null;
}

export function ringsDone(state) {
  return state.ringIndex >= state.mission.rings.length;
}
