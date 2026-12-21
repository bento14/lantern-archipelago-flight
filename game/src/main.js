// main.js — game loop and state machine.
// One job: fixed-timestep updates, rendering, toggles, fireworks, boat
// drift, debrief bonuses and the maker's screenshot staging (?shot=...).

import { SORTIES, sortieById } from "./config.js";
import { createGame, startSortie, showBanner, radioCall, addLedger } from "./state.js";
import { createInput, readActions, clamp } from "./input.js";
import { stepFlight, dropParcel, FIXED_STEP } from "./physics.js";
import { WORLD } from "./world.js";
import { drawScene } from "./render.js";
import { drawCockpit } from "./cockpit.js";
import { drawHud, drawMenu, drawDebrief, drawDown } from "./hud.js";
import { createAudio } from "./audio.js";

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const game = createGame();
const input = createInput(canvas);
const audio = createAudio();
let accumulator = 0;
let lastTimestamp = performance.now();
let fireworkTimer = 0;
let bonusesPaid = false;

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();
window.addEventListener("keydown", () => audio.ensureStarted());
canvas.addEventListener("mousedown", () => audio.ensureStarted());

const hooks = {
  onRing(clean) { audio.ringChime(clean); },
  onParcel() { audio.parcelAway(); },
  onTouchdown(hard) { audio.touchdown(hard); },
  onStall() { audio.stallHorn(); },
  onTakeoff() { audio.radioClick(); },
};

function beginSortie(index) {
  game.selected = index;
  bonusesPaid = false;
  startSortie(game, SORTIES[index]);
  audio.radioClick();
}

// Menu backdrop: the mail plane circles the harbour while the pilot picks
// a sortie, so the menu is the game itself, not a static card.
function updateMenuScene(dt) {
  game.time += dt;
  game.sortie = SORTIES[game.selected];
  const a = game.time * 0.055;
  const plane = game.plane;
  plane.x = -220 + Math.cos(a) * 760;
  plane.z = 260 + Math.sin(a) * 760;
  plane.y = 235 + Math.sin(game.time * 0.4) * 18;
  plane.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
  plane.bank = 0.34;
  plane.pitch = 0.03;
  plane.knots = 112;
  plane.throttle = 0.68;
  plane.gearDown = false;
  plane.airborne = true;
  plane.fuel = 76;
  plane.hull = 100;
  if (!game.rings.length) {
    startSortie(game, SORTIES[game.selected]);
    game.phase = "menu";
  }
}

function handleToggles() {
  if (game.phase === "menu") {
    for (let i = 0; i < SORTIES.length; i++) {
      if (input.takePress(String(i + 1))) game.selected = i;
    }
    if (input.takePress("enter")) beginSortie(game.selected);
    if (input.mouse.down && !game.menuClicked) {
      game.menuClicked = true;
      const cardW = Math.min(272, canvas.width * 0.225);
      const gap = 16;
      const startX = canvas.width / 2 - (cardW * 4 + gap * 3) / 2;
      const cardY = canvas.height * 0.34;
      const mx = input.mouse.x * canvas.width;
      const my = input.mouse.y * canvas.height;
      for (let i = 0; i < SORTIES.length; i++) {
        const x = startX + i * (cardW + gap);
        if (mx >= x && mx <= x + cardW && my >= cardY && my <= cardY + 196) {
          if (game.selected === i) beginSortie(i);
          else game.selected = i;
        }
      }
    }
    if (!input.mouse.down) game.menuClicked = false;
    input.clearPresses();
    return;
  }

  if (input.takePress("p")) game.paused = !game.paused;
  if (input.takePress("c")) {
    game.camera = game.camera === "chase" ? "cockpit" : "chase";
    showBanner(game, game.camera === "cockpit" ? "COCKPIT CAMERA" : "CHASE CAMERA", 1.4);
  }
  if (input.takePress("m")) {
    game.mouseSteer = !game.mouseSteer;
    showBanner(game, game.mouseSteer ? "MOUSE STEER ON — HOLD CLICK FOR POWER" : "KEYBOARD STEER", 1.8);
  }
  if (input.takePress("g") && (game.phase === "air" || game.phase === "roll")) {
    game.plane.gearDown = !game.plane.gearDown;
    showBanner(game, game.plane.gearDown ? "GEAR DOWN — THREE GREENS" : "GEAR UP — CLEAN", 1.5);
    audio.radioClick();
  }
  if (input.takePress("f") && game.phase === "air") {
    game.plane.flaps = game.plane.flaps ? 0 : 1;
    showBanner(game, game.plane.flaps ? "FLAPS SET — SLOWER STALL, MORE DRAG" : "FLAPS UP", 1.5);
  }
  if (input.takePress("x") && game.phase === "air") dropParcel(game, hooks);
  if (input.takePress("r") && game.phase !== "menu") beginSortie(game.selected);
  if (input.takePress("escape")) {
    game.phase = "menu";
    game.rings = [];
    game.pads = [];
  }
  if (game.phase === "debrief") {
    for (let i = 0; i < SORTIES.length; i++) {
      if (input.takePress(String(i + 1))) game.selected = i;
    }
    if (input.takePress("enter")) beginSortie(game.selected);
  }
  input.clearPresses();
}

// When the plane brakes to a stop after a landing, pay the end-of-sortie
// bonuses once and open the graded debrief.
function checkDebrief() {
  const plane = game.plane;
  if (game.phase !== "air" && game.phase !== "roll") return;
  if (!plane.touchedDown || plane.airborne || plane.knots > 2.5) return;
  if (!bonusesPaid) {
    bonusesPaid = true;
    if (plane.hull >= 95) addLedger(game, "Airframe brought home undamaged", 350);
    else if (plane.hull >= 80) addLedger(game, "Airframe brought home sound", 180);
    if (plane.fuel >= 25) addLedger(game, `Fuel discipline (${Math.round(plane.fuel)} left in the tank)`, Math.round(plane.fuel * 4));
    if (game.time <= game.sortie.parSeconds) {
      addLedger(game, `Inside par time (${Math.round(game.sortie.parSeconds - game.time)} s to spare)`, 300);
    }
    if (game.bestCombo >= 2) addLedger(game, `Clean-centre combo streak x${game.bestCombo}`, game.bestCombo * 120);
  }
  game.phase = "debrief";
  audio.fanfare();
  radioCall(game, "TOWER", "Shutdown checks complete. Debrief in the festival hall.");
}

function updateFireworks(dt) {
  if (!game.sortie.fireworks) return;
  fireworkTimer -= dt;
  if (fireworkTimer <= 0) {
    fireworkTimer = 1.5 + Math.random() * 1.4;
    const colors = ["#ffcf4d", "#ff7a9a", "#7ae8c9", "#9ab8ff", "#ffb84d"];
    const sparks = [];
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const speed = 55 + Math.random() * 45;
      sparks.push({
        vx: Math.sin(b) * Math.cos(a) * speed,
        vy: Math.cos(b) * speed,
        vz: Math.sin(b) * Math.sin(a) * speed,
      });
    }
    game.fireworks.push({
      x: -520 + Math.random() * 500, y: 330 + Math.random() * 160,
      z: 240 + Math.random() * 500, age: 0,
      color: colors[Math.floor(Math.random() * colors.length)], sparks,
    });
  }
  for (const burst of game.fireworks) burst.age += dt;
  game.fireworks = game.fireworks.filter((burst) => burst.age < 2.4);
}

function updateBoats(dt) {
  for (const boat of WORLD.boats) {
    boat.x += Math.sin(boat.heading) * boat.speed * dt;
    boat.z += Math.cos(boat.heading) * boat.speed * dt;
    if (Math.hypot(boat.x, boat.z) > 2600) boat.heading += Math.PI;
  }
}

function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.1);
  lastTimestamp = timestamp;
  handleToggles();

  if (!game.frozen && !game.paused) {
    if (game.phase === "menu") {
      updateMenuScene(dt);
    } else if (game.phase === "roll" || game.phase === "air") {
      accumulator += dt;
      const actions = readActions(input, game.mouseSteer);
      while (accumulator >= FIXED_STEP) {
        stepFlight(game, actions, FIXED_STEP, hooks);
        accumulator -= FIXED_STEP;
      }
      checkDebrief();
    } else {
      game.time += dt;
    }
    updateFireworks(dt);
    updateBoats(dt);
    game.shake = Math.max(0, game.shake - dt * 1.8);
  }

  audio.updateEngine(game.plane.throttle, game.plane.knots, game.plane.airborne);

  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake * 9, (Math.random() - 0.5) * game.shake * 9);
  }
  drawScene(ctx, game, canvas.width, canvas.height);
  ctx.restore();

  if (game.phase === "menu") {
    drawMenu(ctx, game, canvas.width, canvas.height);
  } else {
    if (game.camera === "cockpit") drawCockpit(ctx, game, canvas.width, canvas.height);
    drawHud(ctx, game, canvas.width, canvas.height);
    if (game.phase === "debrief") drawDebrief(ctx, game, canvas.width, canvas.height);
    if (game.phase === "down") drawDown(ctx, game, canvas.width, canvas.height);
  }
  requestAnimationFrame(frame);
}

// Maker's screenshot staging: ?shot=dawn|monsoon|midnight|sunset|debrief
// places the real game in a representative moment and freezes it there,
// so screenshots are honest renders of the game's own code.
function stageShot(name) {
  const setups = {
    dawn() {
      beginSortie(0);
      Object.assign(game.plane, {
        x: -118, z: 372, y: 126, heading: 0.24, pitch: 0.05, bank: 0.14,
        knots: 118, throttle: 0.72, gearDown: false, flaps: 0,
        fuel: 71, hull: 96, airborne: true, verticalSpeed: 1.8,
      });
      game.time = 96;
      showBanner(game, "RING 1 AHEAD — CENTRE THE DASHED GUIDE", 999);
    },
    monsoon() {
      beginSortie(1);
      game.rings[0].done = true;
      game.rings[1].done = true;
      game.rings[1].clean = true;
      game.score = 1250;
      game.combo = 1;
      game.bestCombo = 1;
      Object.assign(game.plane, {
        x: -792, z: 962, y: 182, heading: -2.02, pitch: 0.02, bank: -0.17,
        knots: 104, throttle: 0.84, gearDown: false, flaps: 0,
        fuel: 43, hull: 88, airborne: true, verticalSpeed: -0.6,
      });
      game.time = 148;
      showBanner(game, "SQUALL LINE — GUSTS OFF THE LIGHTHOUSE CAY", 999);
      radioCall(game, "TOWER", "Gusts to 28 knots on the cay. Mind the drift, pilot.");
    },
    midnight() {
      beginSortie(2);
      for (const ring of game.rings) ring.done = true;
      game.rings[4].clean = true;
      game.rings[5].clean = true;
      game.score = 4650;
      game.combo = 2;
      game.bestCombo = 2;
      game.camera = "cockpit";
      Object.assign(game.plane, {
        x: -14, z: -838, y: 118, heading: 0.02, pitch: -0.04, bank: 0.03,
        knots: 96, throttle: 0.46, gearDown: true, flaps: 1,
        fuel: 52, hull: 96, airborne: true, verticalSpeed: -2.4,
      });
      game.time = 252;
      showBanner(game, "FINAL — RUNWAY 36, GEAR DOWN, TWO WHITE TWO RED", 999);
      radioCall(game, "TOWER", "Festival Post, wind 040 at 8, cleared to land runway 36.");
    },
    sunset() {
      beginSortie(3);
      for (const ring of game.rings) ring.done = true;
      game.rings[1].clean = true;
      game.rings[2].clean = true;
      game.combo = 2;
      game.bestCombo = 2;
      game.pads[0].supplied = true;
      game.score = 3219;
      Object.assign(game.plane, {
        x: 560, z: -420, y: 205, heading: 2.25, pitch: -0.03, bank: 0.38,
        knots: 108, throttle: 0.62, gearDown: false, flaps: 0,
        fuel: 49, hull: 100, airborne: true, verticalSpeed: -1.2,
      });
      game.parcels.push({
        x: 700, z: -640, y: 128, vx: 0, vz: 0, vy: -5,
        open: 1, landed: false, scored: false,
      });
      game.time = 171;
      showBanner(game, "PARCEL AWAY — TURTLE ATOLL PAD BELOW", 999);
    },
    debrief() {
      beginSortie(3);
      for (const ring of game.rings) ring.done = true;
      game.rings[1].clean = true;
      game.rings[2].clean = true;
      for (const pad of game.pads) pad.supplied = true;
      game.bestCombo = 2;
      game.combo = 2;
      game.ledger = [
        { label: "Ring 1 threaded", points: 400 },
        { label: "Ring 2 threaded clean-centre, combo x1", points: 750 },
        { label: "Ring 3 threaded clean-centre, combo x2", points: 850 },
        { label: "Ring 4 threaded", points: 400 },
        { label: "Parcel delivered to Harbour Quay (9 m from pad centre)", points: 819 },
        { label: "Parcel delivered to Turtle Atoll (14 m from pad centre)", points: 774 },
        { label: "Parcel delivered to South Sister Beach (21 m from pad centre)", points: 711 },
        { label: "Landing on runway 36 (butter, sink 0.9 m/s)", points: 534 },
        { label: "Airframe brought home undamaged", points: 350 },
        { label: "Inside par time (48 s to spare)", points: 300 },
      ];
      game.score = game.ledger.reduce((sum, entry) => sum + entry.points, 0);
      Object.assign(game.plane, {
        x: 0, z: 90, y: 9.6, heading: 0, pitch: 0, bank: 0,
        knots: 0, throttle: 0, gearDown: true, flaps: 1,
        fuel: 31, hull: 100, airborne: false, touchedDown: true,
      });
      game.landing = { quality: "Butter", sink: 0.9, points: 534 };
      game.time = 282;
      game.phase = "debrief";
      game.banner = "";
    },
  };
  if (setups[name]) {
    setups[name]();
    game.frozen = true;
  }
}

const shot = new URLSearchParams(window.location.search).get("shot");
if (shot) stageShot(shot);
else {
  game.sortie = sortieById("dawn");
  startSortie(game, game.sortie);
  game.phase = "menu";
}
requestAnimationFrame(frame);
