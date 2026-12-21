// physics.js — fixed-timestep flight model.
// One job: throttle, pitch, bank, stall, wind, thermals, fuel, ground
// roll, touchdown grading and parcel ballistics. Skill rule: logic runs
// at a fixed rate, rendering interpolates by simply drawing the result.

import { FLIGHT, RUNWAY } from "./config.js";
import { groundHeightAt, isOverRunway, THERMALS } from "./world.js";
import { clamp, lerp } from "./input.js";
import { addLedger, radioCall, showBanner } from "./state.js";

export const FIXED_STEP = 1 / 60;
const KNOTS_TO_MS = 0.5144;

// Wind vector (m/s the air moves toward) plus monsoon gusts.
export function windVector(sortie, time) {
  const from = (sortie.windFromDeg * Math.PI) / 180;
  const gust = sortie.gustKnots
    ? Math.sin(time * 0.9) * sortie.gustKnots * 0.6 + Math.sin(time * 2.7) * sortie.gustKnots * 0.4
    : 0;
  const speed = Math.max(0, (sortie.windKnots + gust) * KNOTS_TO_MS);
  return { x: -Math.sin(from) * speed, z: -Math.cos(from) * speed, gustKnots: gust };
}

export function stallSpeed(plane) {
  return FLIGHT.stallKnots - plane.flaps * FLIGHT.flapStallRelief;
}

// One fixed step of flight. Events (ring threaded, touchdown, crash) are
// reported through the hooks object so main.js can chime and score.
export function stepFlight(game, actions, dt, hooks) {
  const plane = game.plane;
  const sortie = game.sortie;
  game.time += dt;

  // Throttle lever: W winds it up, S brings it back.
  if (actions.throttleUp) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (actions.throttleDown) plane.throttle = clamp(plane.throttle - dt * 0.7, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.braking = actions.brake;
  plane.propAngle += dt * (4 + plane.throttle * 46);

  // Pitch and bank answer more slowly at low speed, briskly at cruise.
  const authority = clamp(plane.knots / 95, 0.25, 1.15);
  const targetPitch = actions.pitchAxis * 0.42 * authority;
  plane.pitch = lerp(plane.pitch, targetPitch, 1 - Math.exp(-dt * 2.6));
  const targetBank = actions.bankAxis * 0.95 * authority;
  plane.bank = lerp(plane.bank, targetBank, 1 - Math.exp(-dt * 2.2));

  // Airspeed: engine pulls toward a throttle-set speed; drag from gear,
  // flaps and climbing bleeds it; diving feeds it back.
  const gearDrag = plane.gearDown ? 9 : 0;
  const flapDrag = plane.flaps * 12;
  const targetKnots =
    plane.throttle * FLIGHT.maxKnots - gearDrag - flapDrag - plane.pitch * 95;
  const accel = plane.airborne ? 0.16 : 0.3;
  plane.knots = clamp(
    plane.knots + (targetKnots - plane.knots) * accel * dt * 3.2,
    0, FLIGHT.maxKnots + 30,
  );
  if (plane.braking && !plane.airborne) {
    plane.knots = Math.max(0, plane.knots - dt * 26);
  }

  // Stall: below the wing's speed the nose drops and the airframe buffets.
  const wasStalled = plane.stalled;
  plane.stalled = plane.airborne && plane.knots < stallSpeed(plane);
  if (plane.stalled) {
    plane.pitch = lerp(plane.pitch, -0.38, 1 - Math.exp(-dt * 1.8));
    game.shake = Math.max(game.shake, 0.5);
    if (!wasStalled) hooks.onStall();
  }

  // Turn: banked lift swings the nose; coordinated, no rudder needed.
  if (plane.airborne) {
    plane.heading += Math.tan(plane.bank) * (9.81 / Math.max(28, plane.knots * KNOTS_TO_MS)) * dt * 2.4;
  } else if (plane.knots > 4) {
    plane.heading += actions.bankAxis * dt * 0.22; // nosewheel steering
  }

  // Vertical speed from pitch and airspeed, minus sink, plus thermals.
  const speedMs = plane.knots * KNOTS_TO_MS;
  let lift = Math.sin(plane.pitch) * speedMs;
  if (plane.airborne) lift -= FLIGHT.gravitySink * clamp(95 / Math.max(40, plane.knots), 0.6, 2.1);
  if (plane.stalled) lift -= 6.5;
  for (const thermal of THERMALS) {
    if (Math.hypot(plane.x - thermal.x, plane.z - thermal.z) < thermal.r && plane.airborne) {
      lift += FLIGHT.thermalLift;
      if (!plane.inThermal) {
        plane.inThermal = true;
        radioCall(game, "POST", "Thermal! Free lift off the warm slope — climb on it.");
      }
    } else if (plane.inThermal && Math.hypot(plane.x - thermal.x, plane.z - thermal.z) >= thermal.r) {
      plane.inThermal = false;
    }
  }
  plane.verticalSpeed = lerp(plane.verticalSpeed, plane.airborne ? lift : 0, 1 - Math.exp(-dt * 2.4));

  // Move through the air, then let the wind move the air.
  const wind = windVector(sortie, game.time);
  plane.x += (Math.sin(plane.heading) * speedMs + (plane.airborne ? wind.x : 0)) * dt;
  plane.z += (Math.cos(plane.heading) * speedMs + (plane.airborne ? wind.z : 0)) * dt;
  plane.y += plane.verticalSpeed * dt;

  // Fuel burns with throttle; an empty tank means a glider and a decision.
  plane.fuel = Math.max(0, plane.fuel - plane.throttle * FLIGHT.fuelBurnPerSecond * dt * 3.2);
  if (plane.fuel > 0 && plane.fuel < 12 && !plane.fuelWarned) {
    plane.fuelWarned = true;
    radioCall(game, "TOWER", "Fuel is low. Bring her home, pilot.");
    showBanner(game, "LOW FUEL — RETURN TO RUNWAY 36", 2.6);
  }

  const ground = groundHeightAt(plane.x, plane.z);
  const floorY = Math.max(ground, 0) + 3.2;

  // Rotation: at flying speed with the nose up, the wheels leave runway 36.
  if (!plane.airborne) {
    plane.y = floorY;
    if (plane.knots >= FLIGHT.rotateKnots && plane.pitch > 0.05) {
      plane.airborne = true;
      game.phase = "air";
      showBanner(game, "AIRBORNE — GEAR UP WITH G, FOLLOW THE GOLD RINGS", 2.8);
      radioCall(game, "TOWER", "Airborne. Wind is yours; the rings are lit.");
      hooks.onTakeoff();
    }
  } else if (plane.y <= floorY) {
    touchDown(game, floorY, hooks);
  }
  plane.y = Math.min(plane.y, 900);

  stepParcels(game, dt, hooks);
  checkRings(game, hooks);
}

// Touchdown: grade the arrival by sink rate, place and configuration.
function touchDown(game, floorY, hooks) {
  const plane = game.plane;
  const sink = -plane.verticalSpeed;
  const onRunway = isOverRunway(plane.x, plane.z);
  const overWater = groundHeightAt(plane.x, plane.z) <= 0.5 && !onRunway;
  plane.y = floorY;
  plane.airborne = false;
  plane.touchedDown = true;

  if (!plane.gearDown) {
    plane.hull -= 34;
    plane.knots *= 0.45;
    showBanner(game, "BELLY LANDING — GEAR WAS UP", 3);
    radioCall(game, "TOWER", "Sparks on the strip! Gear, pilot, gear.");
    hooks.onTouchdown(true);
    return;
  }
  if (overWater) {
    plane.hull -= 55;
    plane.knots = 0;
    game.phase = "down";
    game.message = "Ditched in the lagoon. The mail is wet, the pilot is swimming, the ferry is coming.";
    hooks.onTouchdown(true);
    return;
  }
  if (sink > 7.5) {
    plane.hull -= 60;
    plane.knots *= 0.3;
    showBanner(game, "HEAVY ARRIVAL — HULL DAMAGED", 3);
    hooks.onTouchdown(true);
  } else if (sink > 4.2) {
    plane.hull -= 16;
    showBanner(game, "FIRM TOUCHDOWN", 2.2);
    hooks.onTouchdown(true);
  } else {
    showBanner(game, onRunway ? "GREASED IT — BRAKE TO A STOP" : "TOUCHDOWN OFF THE STRIP", 2.4);
    hooks.onTouchdown(false);
  }

  // First proper landing on the strip is scored once, by sink rate.
  if (onRunway && !game.landing) {
    const quality = sink < 1.2 ? "Butter" : sink < 2.6 ? "Smooth" : sink < 4.2 ? "Firm" : "Heavy";
    const points = Math.max(80, Math.round(620 - sink * 95));
    game.landing = { quality, sink, points };
    addLedger(game, `Landing on runway 36 (${quality.toLowerCase()}, sink ${sink.toFixed(1)} m/s)`, points);
    radioCall(game, "TOWER", `${quality} arrival on 36. Brake to a stop for the debrief.`);
  }
  if (plane.hull <= 0) {
    plane.hull = 0;
    game.phase = "down";
    game.message = "The airframe gave up. The festival will send a boat and a stern letter.";
  }
}

// Ring check: crossing the ring's plane within its radius threads it;
// within the dashed centre pays the clean-centre combo.
function checkRings(game, hooks) {
  const plane = game.plane;
  if (!plane.airborne) return;
  for (const ring of game.rings) {
    if (ring.done) continue;
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dz = plane.z - ring.z;
    const along = dx * Math.sin(ring.heading) + dz * Math.cos(ring.heading);
    const across = Math.hypot(dx * Math.cos(ring.heading) - dz * Math.sin(ring.heading), dy);
    const wasAlong = ring.lastAlong ?? along;
    ring.lastAlong = along;
    if (Math.sign(along) !== Math.sign(wasAlong) && across <= FLIGHT.ringRadius) {
      ring.done = true;
      ring.clean = across <= FLIGHT.cleanCentreRadius;
      game.combo = ring.clean ? game.combo + 1 : 0;
      game.bestCombo = Math.max(game.bestCombo, game.combo);
      const points = 400 + (ring.clean ? 250 + game.combo * 100 : 0);
      addLedger(
        game,
        `Ring ${ring.index} threaded${ring.clean ? ` clean-centre, combo x${game.combo}` : ""}`,
        points,
      );
      showBanner(
        game,
        ring.clean ? `CLEAN CENTRE — COMBO x${game.combo}` : `RING ${ring.index} THREADED`,
        2.2,
      );
      hooks.onRing(ring.clean);
    }
  }
}

// Drop a parcel: it leaves with the plane's velocity, the parachute opens,
// and it drifts with the wind toward wherever the pilot aimed it.
export function dropParcel(game, hooks) {
  const plane = game.plane;
  if (!plane.airborne || game.parcels.length >= 6) return false;
  const speedMs = plane.knots * KNOTS_TO_MS;
  game.parcels.push({
    x: plane.x, z: plane.z, y: plane.y - 4,
    vx: Math.sin(plane.heading) * speedMs * 0.85,
    vz: Math.cos(plane.heading) * speedMs * 0.85,
    vy: -2, open: 0, landed: false, scored: false,
  });
  showBanner(game, "PARCEL AWAY — WATCH THE CHUTE DRIFT", 2);
  hooks.onParcel();
  return true;
}

function stepParcels(game, dt, hooks) {
  const wind = windVector(game.sortie, game.time);
  for (const parcel of game.parcels) {
    if (parcel.landed) continue;
    parcel.open = Math.min(1, parcel.open + dt * 1.6);
    parcel.vx = lerp(parcel.vx, wind.x, dt * parcel.open * 0.8);
    parcel.vz = lerp(parcel.vz, wind.z, dt * parcel.open * 0.8);
    parcel.vy = lerp(parcel.vy, -7 + parcel.open * 2.5, dt * 1.4);
    parcel.x += parcel.vx * dt;
    parcel.z += parcel.vz * dt;
    parcel.y += parcel.vy * dt;
    const ground = Math.max(groundHeightAt(parcel.x, parcel.z), 0);
    if (parcel.y <= ground + 2) {
      parcel.y = ground + 2;
      parcel.landed = true;
      const pad = game.pads.find(
        (p) => !p.supplied && Math.hypot(parcel.x - p.x, parcel.z - p.z) <= FLIGHT.padRadius,
      );
      if (pad) {
        pad.supplied = true;
        parcel.scored = true;
        const dist = Math.round(Math.hypot(parcel.x - pad.x, parcel.z - pad.z));
        const points = Math.max(300, 900 - dist * 9);
        addLedger(game, `Parcel delivered to ${pad.name} (${dist} m from pad centre)`, points);
        showBanner(game, `DELIVERED — ${pad.name.toUpperCase()}`, 2.4);
        radioCall(game, "POST", `${pad.name} has its parcel. The lanterns say thank you.`);
        hooks.onRing(true);
      } else {
        showBanner(game, "PARCEL DOWN OFF THE PAD — DROP ANOTHER", 2.4);
        radioCall(game, "POST", "That one missed the pad. Circle round and drop again.");
      }
    }
  }
}

export { RUNWAY };
