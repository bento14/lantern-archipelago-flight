// main.js — game loop with fixed-timestep physics, state machine, and screenshot staging.
import { createState, resetSortie, flash } from './state.js';
import { installInput } from './input.js';
import { stepPhysics, toggleGear } from './physics.js';
import { renderWorld } from './render.js';
import { drawHud, drawTitle, drawDebrief } from './hud.js';
import { startAudio, updateAudio, gearClunk } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let state = createState(0);

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
}
window.addEventListener('resize', resize);
resize();

// Screenshot staging: ?shot=dawn|monsoon|midnight|approach poses real gameplay for the dossier.
// The pose is a genuine in-flight state rendered by the same code a player sees; physics is held
// so the frame is repeatable, and the HUD shows true altitude, speed and heading for that pose.
function stageShot(name) {
  const poses = {
    dawn: { sortie: 0, x: -40, z: 620, y: 128, heading: -0.06, knots: 118, camera: 'chase', ringsTaken: 0, score: 0 },
    monsoon: { sortie: 1, x: -520, z: 1330, y: 152, heading: -0.72, knots: 126, camera: 'chase', ringsTaken: 1, score: 650 },
    midnight: { sortie: 2, x: 120, z: -1250, y: 168, heading: -0.1, knots: 104, camera: 'cockpit', ringsTaken: 6, score: 4650 },
    approach: { sortie: 0, x: 240, z: -750, y: 55, heading: -0.34, knots: 88, camera: 'chase', ringsTaken: 6, score: 4380 },
  };
  const pose = poses[name];
  if (!pose) return false;
  state = resetSortie(state, pose.sortie);
  Object.assign(state, {
    x: pose.x, z: pose.z, y: pose.y, heading: pose.heading, knots: pose.knots,
    throttle: 0.72, pitch: 0.05, bank: name === 'monsoon' ? -0.34 : 0.08,
    airborne: true, gearDown: name === 'midnight' || name === 'approach',
    flaps: name === 'approach', camera: pose.camera, score: pose.score,
    ringsTaken: pose.ringsTaken, time: 96, fuel: 71, hull: 96, shotMode: name,
  });
  state.rings.forEach((ring, i) => { ring.taken = i < pose.ringsTaken; ring.clean = i < pose.ringsTaken; });
  state.combo = pose.ringsTaken ? 2 : 0;
  state.verticalSpeed = name === 'approach' || name === 'midnight' ? -2.4 : 1.8;
  flash(state, name === 'approach' || name === 'midnight'
    ? 'FINAL — RUNWAY 36, GEAR DOWN'
    : 'RING AHEAD — CENTRE THE DASHED GUIDE', 999);
  return true;
}

const shotName = new URLSearchParams(window.location.search).get('shot');
const shotStaged = shotName ? stageShot(shotName) : false;

function chooseSortie(index) {
  const camera = state.camera;
  state = createState(index);
  state.camera = camera;
}

function beginSortie() {
  startAudio();
  state = resetSortie(state, state.sortieIndex);
}

installInput(canvas, (code, click) => {
  startAudio();
  if (code === 'Click' && state.phase === 'title' && click) {
    const index = click.x < 0.37 ? 0 : click.x < 0.64 ? 1 : 2;
    if (click.y > 0.4 && click.y < 0.72) {
      if (index === state.sortieIndex) beginSortie();
      else chooseSortie(index);
    }
    return;
  }
  if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
    const index = Number(code.slice(-1)) - 1;
    if (state.phase === 'fly') state = resetSortie(state, index);
    else chooseSortie(index);
    return;
  }
  if (code === 'Enter') {
    if (state.phase === 'title' || state.phase === 'debrief') beginSortie();
    return;
  }
  if (code === 'KeyR') { beginSortie(); return; }
  if (code === 'KeyP') { state.paused = !state.paused; return; }
  if (code === 'KeyC') {
    state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    flash(state, state.camera === 'cockpit' ? 'COCKPIT CAMERA' : 'CHASE CAMERA');
    return;
  }
  if (code === 'KeyM') {
    state.mouseSteer = !state.mouseSteer;
    flash(state, state.mouseSteer ? 'MOUSE-STEER ON' : 'MOUSE-STEER OFF — KEYS');
    return;
  }
  if (state.phase !== 'fly') return;
  if (code === 'KeyG') { toggleGear(state); gearClunk(); }
  if (code === 'KeyF') {
    state.flaps = !state.flaps;
    flash(state, state.flaps ? 'FLAPS DOWN — SLOWER, STEEPER' : 'FLAPS UP — CLEAN');
  }
});

// Fixed-timestep update (120 Hz physics) with render interpolation left to the canvas refresh,
// per the game-loop pattern: input, update, render, never logic inside drawing.
const STEP = 1 / 120;
let accumulator = 0;
let lastTimestamp = performance.now();

function frame(now) {
  const elapsed = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!shotStaged) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      if (state.phase === 'title') state.time += STEP; // harbour lights breathe behind the cards
      else stepPhysics(state, STEP);
      accumulator -= STEP;
    }
  } else {
    state.time += elapsed * 0.12; // lanterns and beam still move in a staged frame
  }
  const W = canvas.width;
  const H = canvas.height;
  renderWorld(ctx, state, W, H);
  drawHud(ctx, state, W, H);
  if (state.phase === 'title') drawTitle(ctx, state, W, H);
  if (state.phase === 'debrief') drawDebrief(ctx, state, W, H);
  updateAudio(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated play-testing: read-only state plus the same actions keys trigger.
window.__lantern = {
  get state() { return state; },
  begin: beginSortie,
  choose: chooseSortie,
};
