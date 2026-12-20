// Lantern Archipelago — boot, fixed-timestep loop, screen flow and the
// screenshot staging hooks (?shot=cover|monsoon|cockpit|final|title).
// Physics steps at a fixed 60 Hz; rendering interpolates by simply
// drawing the latest state each animation frame.

import { makeAudio } from "./audio.js";
import { drawDebrief, drawHud, drawTitle } from "./hud.js";
import { makeInput } from "./input.js";
import { stepFlight } from "./physics.js";
import { drawScene } from "./render.js";
import { newSortie, radio, say } from "./state.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const status = document.getElementById("status");
const audio = makeAudio();

let W = 1280;
let H = 800;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

let state = newSortie(0);
let lastRingIndex = 0;
let lastPhase = state.phase;

function startSortie(missionIndex) {
  state = newSortie(missionIndex);
  state.phase = "flying";
  lastRingIndex = 0;
  lastPhase = state.phase;
  audio.start();
  radio(state, "Tower", `Lantern One, cleared for takeoff runway 36. ${state.mission.cargo}.`);
  say(state, "W FOR THROTTLE — ROTATE AT 65 KT", 4);
  announce(`${state.mission.name}. On runway 36, throttle with W, rotate with the up arrow.`);
}

function pickMission(i) {
  if (state.phase === "flying") return;
  const keepPhase = state.phase;
  state = newSortie(i);
  state.phase = keepPhase === "debrief" || keepPhase === "wrecked" ? "title" : keepPhase;
  announce(`${state.mission.name} selected. Press Enter to fly.`);
}

function announce(msg) {
  status.textContent = msg;
}

const input = makeInput({
  gear() {
    if (state.phase !== "flying") return;
    if (state.onGround && state.gear) {
      say(state, "GEAR STAYS DOWN ON THE GROUND", 2);
      return;
    }
    state.gear = !state.gear;
    say(state, state.gear ? "GEAR DOWN — THREE GREENS" : "GEAR UP", 1.8);
  },
  flaps() {
    if (state.phase !== "flying") return;
    state.flaps = !state.flaps;
    say(state, state.flaps ? "FLAPS DOWN — SLOWER, DRAGGIER" : "FLAPS UP", 1.8);
  },
  camera() {
    state.camera = state.camera === "chase" ? "cockpit" : "chase";
    say(state, state.camera === "chase" ? "CHASE CAMERA" : "COCKPIT — INSTRUMENTS LIT", 1.8);
  },
  mouseSteer() {
    state.mouseSteer = !state.mouseSteer;
    say(state, state.mouseSteer ? "MOUSE STEER ON" : "MOUSE STEER OFF", 1.8);
  },
  pause() {
    if (state.phase === "flying") state.phase = "paused";
    else if (state.phase === "paused") state.phase = "flying";
  },
  restart() {
    startSortie(state.missionIndex);
  },
  confirm() {
    if (state.phase === "title" || state.phase === "debrief" || state.phase === "wrecked") {
      startSortie(state.missionIndex);
    }
  },
  mission1: () => pickMission(0),
  mission2: () => pickMission(1),
  mission3: () => pickMission(2),
});

// Clicking a sortie card selects it; clicking again launches.
canvas.addEventListener("click", (e) => {
  audio.start();
  if (state.phase !== "title") return;
  const cardW = Math.min(400, (W - 96) / 3);
  const cardH = 196;
  const y = H - cardH - 92;
  if (e.clientY < y || e.clientY > y + cardH) return;
  for (let i = 0; i < 3; i++) {
    const x = 32 + i * (cardW + 16);
    if (e.clientX >= x && e.clientX <= x + cardW) {
      if (state.missionIndex === i) startSortie(i);
      else pickMission(i);
    }
  }
});

// --- Screenshot staging -------------------------------------------------
// Deterministic mid-sortie poses so the cover shots show real gameplay:
// ring ahead, HUD lit, terrain recognisable. Same code paths as play.
function stage(name) {
  const poses = {
    cover: {
      mission: 0, x: 315, y: 288, z: 1642, heading: 1.15, ringIndex: 1,
      speed: 74, throttle: 0.82, camera: "chase", score: 380, combo: 1,
      cleanHits: 1, ringsHit: 1, time: 64, fuel: 84,
      message: "CLEAN CENTRE ×1  +60 — RING 2 AHEAD",
    },
    monsoon: {
      mission: 1, x: -1597, y: 508, z: 1702, heading: -2.36, ringIndex: 2,
      speed: 68, throttle: 0.9, camera: "chase", score: 520, combo: 0,
      cleanHits: 1, ringsHit: 2, time: 118, fuel: 66,
      message: "GUSTING CROSSWIND — CRAB INTO IT",
    },
    cockpit: {
      mission: 2, x: 26, y: 196, z: -1520, heading: 0.02, ringIndex: 6,
      speed: 44, throttle: 0.34, camera: "cockpit", score: 1980, combo: 3,
      cleanHits: 4, ringsHit: 6, time: 204, fuel: 41, gear: true, flaps: true,
      message: "COURSE COMPLETE — LAND ON RUNWAY 36",
    },
    final: {
      mission: 0, x: 96, y: 172, z: -1060, heading: -0.07, ringIndex: 6,
      speed: 46, throttle: 0.38, camera: "chase", score: 1760, combo: 2,
      cleanHits: 3, ringsHit: 6, time: 188, fuel: 47, gear: true, flaps: true,
      message: "FINAL 36 — GEAR DOWN, FLAPS SET",
    },
  };
  const pose = poses[name];
  if (!pose) return false;
  state = newSortie(pose.mission);
  Object.assign(state, {
    phase: "flying",
    x: pose.x, y: pose.y, z: pose.z, heading: pose.heading,
    pitch: 0.02, bank: name === "cover" ? 0.16 : name === "monsoon" ? -0.22 : 0.03,
    speed: pose.speed, throttle: pose.throttle, camera: pose.camera,
    ringIndex: pose.ringIndex, ringsHit: pose.ringsHit,
    cleanHits: pose.cleanHits, combo: pose.combo, bestCombo: pose.combo,
    score: pose.score, time: pose.time, fuel: pose.fuel,
    gear: pose.gear ?? false, flaps: pose.flaps ?? false,
    onGround: false, airborneOnce: true, clock: 40,
  });
  state.ledger = [
    { label: "Gold rings", points: pose.ringsHit * 200 },
    { label: "Clean-centre combo", points: pose.cleanHits * 90 },
  ];
  say(state, pose.message, 9999);
  radio(state, "Tower", name === "cockpit"
    ? "Lantern One, wind calm, runway 36 lit. Cleared to land."
    : "Lantern One, ring ahead, centreline is yours.");
  lastRingIndex = state.ringIndex;
  return true;
}

const params = new URLSearchParams(window.location.search);
const shot = params.get("shot");
if (shot && shot !== "title") stage(shot);

// --- Main loop ----------------------------------------------------------
const STEP = 1 / 60;
let accumulator = 0;
let lastNow = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastNow) / 1000;
  lastNow = now;
  if (dt > 0.25) dt = 0.25; // tab-switch hiccup: slow down, never jump

  if (state.phase === "title") {
    // Slow orbit of the parked plane and harbour for the title backdrop.
    state.clock += dt;
    state.heading = Math.sin(state.clock * 0.07) * 0.5;
    state.x = 0;
    state.y = 9;
    state.z = -260;
    state.propAngle += dt * 3;
  } else if (state.phase === "flying") {
    accumulator += dt;
    const actions = input.read(state);
    while (accumulator >= STEP) {
      stepFlight(state, actions, STEP);
      accumulator -= STEP;
    }
  } else {
    state.clock += dt;
  }

  if (state.ringIndex > lastRingIndex) {
    audio.chime(state.combo > 0);
    lastRingIndex = state.ringIndex;
  }
  if (state.phase === "wrecked" && lastPhase !== "wrecked") audio.thud();
  lastPhase = state.phase;
  audio.update(state);

  drawScene(ctx, state, W, H);
  if (state.phase === "title") drawTitle(ctx, state, W, H);
  else drawHud(ctx, state, W, H);
  if (state.phase === "debrief" || state.phase === "wrecked") {
    drawDebrief(ctx, state, W, H);
  }
}
requestAnimationFrame(frame);

// Playtest / screenshot handle (read-mostly; staging is the same code
// the ?shot= parameter runs).
window.__lantern = {
  get state() { return state; },
  stage,
  startSortie,
  input,
};
announce("Lantern Archipelago. Pick a sortie with 1, 2 or 3, press Enter to fly.");
