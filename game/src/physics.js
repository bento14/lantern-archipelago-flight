// Flight model: a friendly arcade sim with real decisions in it —
// throttle vs. stall, bank vs. turn, gear/flaps vs. drag, crosswind
// vs. the centreline, and a graded touchdown at the end.

import { PLANE, WORLD, clamp, wrapAngle } from "./config.js";
import { heightAt, onRunway } from "./world.js";
import { award, currentRing, radio, ringsDone, say } from "./state.js";

export function stepFlight(state, input, dt) {
  const m = state.mission;
  state.clock += dt;
  state.propAngle += dt * (6 + state.throttle * 46);

  // Living wind: base flow plus a slow gust breathing.
  state.gustPhase += dt * 0.35;
  const gust = Math.sin(state.gustPhase) * 0.6 + Math.sin(state.gustPhase * 2.7) * 0.4;
  state.windNow.knots = Math.max(0, m.wind.knots + gust * m.wind.gust);
  state.windNow.from = m.wind.from + Math.sin(state.gustPhase * 0.6) * 14;

  if (state.phase !== "flying") return;
  state.time += dt;

  // --- Controls -------------------------------------------------------
  if (input.throttleUp) state.throttle = clamp(state.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) state.throttle = clamp(state.throttle - dt * 0.7, 0, 1);
  state.brake = input.brake;

  const pitchTarget = input.pitch * PLANE.maxPitch;
  const bankTarget = input.bank * PLANE.maxBank;
  const authority = clamp(state.speed / 55, 0.25, 1);
  state.pitch += (pitchTarget - state.pitch) * Math.min(1, dt * 3.2 * authority + dt);
  state.bank += (bankTarget - state.bank) * Math.min(1, dt * 2.6);

  // --- Speed: thrust, drag, gravity along the flight path -------------
  const dragGear = state.gear ? 7 : 0;
  const dragFlaps = state.flaps ? 11 : 0;
  const dragBrake = state.brake && state.onGround ? 26 : state.brake ? 9 : 0;
  const thrust = state.throttle * 34 * (state.fuel > 0 ? 1 : 0);
  const drag = 0.0016 * state.speed * state.speed + dragGear * 0.12 + dragFlaps * 0.12;
  const slope = -Math.sin(state.pitch) * 9.8;
  state.speed = clamp(state.speed + (thrust - drag + slope - dragBrake * 0.35) * dt, 0, 150);
  if (state.onGround && state.speed > 0 && state.throttle < 0.05) {
    state.speed = Math.max(0, state.speed - dt * 7); // rolling friction
  }

  state.fuel = Math.max(0, state.fuel - PLANE.fuelBurn * state.throttle * dt);
  if (state.fuel === 0 && !state.fuelWarned) {
    state.fuelWarned = true;
    radio(state, "Tower", "Lantern One, tanks dry — glide her home, wind is your friend.");
    say(state, "FUEL EMPTY — GLIDE TO RUNWAY 36", 5);
  }

  // --- Heading from bank, position from heading/pitch -----------------
  if (!state.onGround) {
    state.heading = wrapAngle(state.heading + Math.sin(state.bank) * PLANE.turnRate * dt * authority);
  } else if (state.speed > 4) {
    state.heading = wrapAngle(state.heading + input.bank * dt * 0.12); // nosewheel
  }

  const liftSpeed = state.flaps ? PLANE.stallSpeed - 6 : PLANE.stallSpeed;
  state.stalled = !state.onGround && state.speed < liftSpeed;
  let climb = Math.sin(state.pitch) * state.speed * 0.92;
  if (state.stalled) climb -= (liftSpeed - state.speed) * 0.55;
  if (state.flaps && !state.onGround) climb += 1.6;

  // Thermals over sun-warmed slopes: invisible, but the vario sings.
  const groundHere = heightAt(state.x, state.z);
  state.inThermal =
    !state.onGround && state.y - groundHere < 260 && groundHere > 120 && m.rain < 0.4;
  if (state.inThermal) climb += 4.5;

  state.vy = state.onGround ? 0 : climb;
  const groundSpeed = Math.cos(state.pitch) * state.speed;

  // Wind drift: the air mass moves, so the ground track crab-angles.
  const windRad = ((state.windNow.from + 180) * Math.PI) / 180;
  const windMs = state.windNow.knots * 0.514;
  const windX = state.onGround ? 0 : Math.sin(windRad) * windMs;
  const windZ = state.onGround ? 0 : Math.cos(windRad) * windMs;

  state.x += (Math.sin(state.heading) * groundSpeed + windX) * dt;
  state.z += (Math.cos(state.heading) * groundSpeed + windZ) * dt;
  if (!state.onGround) state.y += state.vy * dt;
  if (state.y > WORLD.ceiling) {
    state.y = WORLD.ceiling;
    say(state, "SERVICE CEILING — SHE WILL NOT CLIMB FURTHER", 2.4);
  }

  // --- Ground contact ---------------------------------------------------
  const ground = Math.max(heightAt(state.x, state.z), 0);
  const gearHeight = state.gear ? 2.2 : 0.8;

  if (state.onGround) {
    state.y = ground + gearHeight;
    const canLift = state.speed >= (state.flaps ? PLANE.rotateSpeed - 6 : PLANE.rotateSpeed);
    if (canLift && state.pitch > 0.06) {
      state.onGround = false;
      state.airborneOnce = true;
      state.y += 1.5;
      radio(state, "Tower", "Lantern One airborne. Rings are lit, good hunting.");
      say(state, "AIRBORNE — THREAD THE GOLD RINGS", 3.4);
    }
    if (!onRunway(state.x, state.z) && state.speed > 18 && ground < 3) {
      // Rolling off the strip into the rough at speed hurts.
      state.hull = Math.max(0, state.hull - dt * 9);
      state.shake = Math.max(state.shake, 0.5);
      say(state, "ROUGH GROUND — GET BACK ON THE STRIP", 2);
    }
  } else if (state.y <= ground + gearHeight) {
    state.y = ground + gearHeight;
    touchDown(state, ground);
  }

  // Contrail puffs for the chase view.
  if (!state.onGround && state.speed > 40) {
    state.contrail.push({ x: state.x, y: state.y - 1, z: state.z, age: 0 });
    if (state.contrail.length > 90) state.contrail.shift();
  }
  for (const puff of state.contrail) puff.age += dt;
  state.contrail = state.contrail.filter((p) => p.age < 2.6);
  state.shake = Math.max(0, state.shake - dt * 1.8);

  checkRing(state);
  checkCourseEnd(state);
}

function touchDown(state, ground) {
  const sink = -state.vy;
  const onStrip = onRunway(state.x, state.z);
  const headingErr = Math.abs(wrapAngle(state.heading - WORLD.runwayHeading));
  const headingErrBack = Math.abs(wrapAngle(state.heading - Math.PI));
  const aligned = Math.min(headingErr, headingErrBack) < 0.35;

  if (ground < 1.5 && !onStrip) {
    return wreck(state, "Ditched in the bay. The lanterns are damp, the pilot is fine.");
  }
  if (!state.gear && state.speed > 30) {
    return wreck(state, "Belly landing at speed — she dug in and slewed off.");
  }
  if (sink > 9) {
    return wreck(state, "Arrived like a dropped piano. The airframe objects.");
  }
  if (!onStrip && state.speed > 42) {
    return wreck(state, "Touched down in the rough too fast and ground-looped.");
  }

  state.onGround = true;
  const hard = sink > 4.5;
  if (hard) {
    state.hull = Math.max(0, state.hull - (sink - 4.5) * 7);
    state.shake = 0.9;
    say(state, "HARD TOUCHDOWN — HULL STRAINED", 3);
  } else if (state.airborneOnce && state.speed > 20) {
    say(state, onStrip ? "TOUCHDOWN ON 36" : "TOUCHDOWN — OFF STRIP", 2.6);
  }

  // Grade the landing once she is slow, back at the field, course done.
  if (onStrip && aligned && state.airborneOnce && ringsDone(state) && !state.touchdown) {
    const centre = Math.max(0, 1 - Math.abs(state.x) / WORLD.runwayHalfWidth);
    const gentle = clamp(1 - sink / 7, 0, 1);
    const slow = clamp(1 - Math.max(0, state.speed - 38) / 50, 0, 1);
    const grade = Math.round((centre * 0.35 + gentle * 0.4 + slow * 0.25) * 100);
    state.touchdown = { grade, sink, centre, speed: state.speed };
    award(state, "Landing on 36", 150 + grade * 3);
    radio(state, "Tower", `Lantern One, touchdown graded ${grade}. Brake to a stop, please.`);
  }
}

function checkRing(state) {
  const ring = currentRing(state);
  if (!ring || state.onGround) return;
  const dx = state.x - ring[0];
  const dy = state.y - ring[1];
  const dz = state.z - ring[2];
  const dist = Math.hypot(dx, dy, dz);
  if (dist > WORLD.ringRadius) return;

  const clean = dist <= WORLD.cleanRadius;
  state.ringIndex += 1;
  state.ringsHit += 1;
  if (clean) {
    state.cleanHits += 1;
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const bonus = 60 * state.combo;
    award(state, "Clean-centre combo", bonus);
    say(state, `CLEAN CENTRE ×${state.combo}  +${bonus}`, 2.6);
  } else {
    state.combo = 0;
    say(state, `RING ${state.ringsHit} THREADED`, 2.4);
  }
  award(state, "Gold rings", 200);
  if (ringsDone(state)) {
    radio(state, "Tower", "All rings threaded, Lantern One. Runway 36 is lit and waiting.");
    say(state, "COURSE COMPLETE — LAND ON RUNWAY 36", 4.5);
  } else if (state.ringsHit === Math.ceil(state.mission.rings.length / 2)) {
    radio(state, "Mira (co-pilot)", "Halfway. Fuel and hull look honest, keep her smooth.");
  }
}

function checkCourseEnd(state) {
  if (state.hull <= 0) {
    return wreck(state, "The airframe gave up. She settles into the grass, undignified but whole-ish.");
  }
  // Sortie complete: course done, on the strip, rolled to a stop.
  if (
    ringsDone(state) && state.onGround && state.touchdown &&
    state.speed < 2.5 && state.airborneOnce
  ) {
    const par = state.mission.parSeconds;
    if (state.time < par) award(state, "Beat the par time", Math.round((par - state.time) * 2));
    award(state, "Fuel remaining", Math.round(state.fuel * 2));
    award(state, "Hull intact", Math.round(state.hull * 1.5));
    state.phase = "debrief";
    radio(state, "Tower", "Shutdown approved. The festival owes you a lantern.");
  }
  // Stopped off-strip with the course unfinished: let them taxi/retry.
  if (state.onGround && state.speed < 1 && state.airborneOnce && !ringsDone(state) && state.fuel <= 0) {
    wreck(state, "Out of fuel and out of runway. A long walk back to the harbour.");
  }
}

function wreck(state, reason) {
  if (state.phase === "wrecked") return;
  state.phase = "wrecked";
  state.crashReason = reason;
  state.shake = 1.2;
  state.throttle = 0;
  award(state, "Rings before the mishap", 0); // ledger keeps the story honest
}
