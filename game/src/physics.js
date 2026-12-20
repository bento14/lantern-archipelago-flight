// physics.js — fixed-timestep flight model: throttle, stall, wind drift, thermals, landing grade.
import { WORLD, SCORE, clamp, lerp, wrapAngle } from './config.js';
import { terrainHeight, onRunway, thermalLiftAt } from './world.js';
import { input, controlTargets } from './input.js';
import { addLedger, radio, flash, nextRing } from './state.js';
import { ringChime, stallHorn, touchdownThump, crashSound } from './audio.js';

const KNOTS_TO_MS = 0.5144;
let stallHornAt = 0;

export function stepPhysics(state, dt) {
  if (state.phase !== 'fly' || state.paused || state.crashed) return;
  state.time += dt;
  state.gustPhase += dt;

  // Gusting crosswind: the monsoon sortie breathes, the others merely lean.
  const w = state.sortie.wind;
  state.windKnots = w.knots + Math.sin(state.gustPhase * 0.7) * w.gust
    + Math.sin(state.gustPhase * 2.3) * w.gust * 0.4;

  if (input.throttleUp) state.throttle = clamp(state.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) state.throttle = clamp(state.throttle - dt * 0.7, 0, 1);
  state.braking = input.brake;

  const targets = controlTargets(state);
  const authority = clamp(state.knots / 70, 0.25, 1);
  state.pitch = lerp(state.pitch, targets.pitch * authority, 1 - Math.exp(-dt * 3.2));
  state.bank = lerp(state.bank, targets.bank * authority, 1 - Math.exp(-dt * 2.6));

  const stallSpeed = WORLD.stallKnots - (state.flaps ? 9 : 0);
  state.stalled = state.airborne && state.knots < stallSpeed;
  if (state.stalled) {
    state.pitch = lerp(state.pitch, -0.34, 1 - Math.exp(-dt * 2.2));
    if (state.time - stallHornAt > 0.9) { stallHorn(); stallHornAt = state.time; }
  }

  // Energy: throttle pushes, drag and climbing bleed, diving pays back.
  const drag = 0.16 + (state.gearDown ? 0.05 : 0) + (state.flaps ? 0.07 : 0);
  const targetKnots = state.throttle * WORLD.maxKnots * (1 - drag * 0.35);
  const accel = (targetKnots - state.knots) * 0.16 - Math.sin(state.pitch) * 26;
  state.knots = clamp(state.knots + accel * dt, 0, 215);

  if (state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - dt * (0.25 + state.throttle * 1.05));
    if (state.fuel === 0) { radio(state, 'POST', 'Fuel dry — glide her home, pilot.'); flash(state, 'FUEL EMPTY — GLIDE HOME'); }
  } else {
    state.throttle = 0;
  }

  const groundHere = Math.max(terrainHeight(state.x, state.z), onRunway(state.x, state.z) ? 0 : -2);
  const speedMs = state.knots * KNOTS_TO_MS;

  if (!state.airborne) {
    // Ground roll: steering with bank keys, brake bites, rotate only with flying speed.
    state.heading += state.bank * dt * clamp(state.knots / 40, 0, 1) * 0.35;
    if (state.braking) state.knots = Math.max(0, state.knots - dt * 34);
    if (state.knots < 2 && state.throttle < 0.05) state.knots = 0;
    state.y = Math.max(2, groundHere + 2);
    state.verticalSpeed = 0;
    if (state.knots >= WORLD.rotateKnots - (state.flaps ? 7 : 0) && state.pitch > 0.10) {
      state.airborne = true;
      state.y += 1;
      radio(state, 'TOWER', 'Airborne. Wind favours the rings — good hunting.');
      flash(state, 'AIRBORNE — GEAR UP (G) WHEN READY');
    }
    if (state.landed && state.knots === 0 && state.phase === 'fly') finishSortie(state);
  } else {
    // Bank turns the nose; coordinated turn rate grows with bank, shrinks with speed.
    state.heading = wrapAngle(state.heading + (Math.tan(state.bank) * 9.81) / Math.max(speedMs, 18) * dt);
    const lift = thermalLiftAt(state.x, state.z);
    state.verticalSpeed = Math.sin(state.pitch) * speedMs + lift - (state.stalled ? 6.5 : 0);
    state.y += state.verticalSpeed * dt;
    if (state.y > WORLD.ceiling) { state.y = WORLD.ceiling; flash(state, 'SERVICE CEILING — THE POST FLIES LOWER'); }
  }

  // Move through the air, then let the wind push the ground track sideways.
  const windFromRad = (w.from * Math.PI) / 180;
  const windMs = state.windKnots * KNOTS_TO_MS;
  state.x += (Math.sin(state.heading) * speedMs - Math.sin(windFromRad) * windMs * (state.airborne ? 1 : 0.15)) * dt;
  state.z += (Math.cos(state.heading) * speedMs - Math.cos(windFromRad) * windMs * (state.airborne ? 1 : 0.15)) * dt;

  if (state.airborne) {
    checkRings(state);
    checkGroundContact(state, groundHere);
  }
}

function checkRings(state) {
  const ring = nextRing(state);
  if (!ring) return;
  const dist = Math.hypot(state.x - ring.x, state.y - ring.y, state.z - ring.z);
  if (dist > ring.radius) return;
  ring.taken = true;
  ring.clean = dist <= ring.radius * WORLD.cleanCentre;
  state.ringsTaken += 1;
  if (ring.clean) {
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
  } else {
    state.combo = 0;
  }
  const points = SCORE.ring + (ring.clean ? SCORE.cleanCentreBonus + state.combo * SCORE.comboStep : 0);
  addLedger(state, `Ring ${ring.index + 1}${ring.clean ? ' clean centre' : ''}`, points);
  ringChime(ring.clean, state.combo);
  flash(state, ring.clean ? `CLEAN CENTRE ×${state.combo}  +${points}` : `RING ${ring.index + 1}  +${points}`);
  radio(state, 'POST', state.ringsTaken === state.rings.length
    ? 'Every parcel through. Bring her home to runway 36.'
    : `Ring ${ring.index + 1} threaded${ring.clean ? ' dead centre' : ''}. ${state.rings.length - state.ringsTaken} to go.`);
}

function checkGroundContact(state, groundHere) {
  const floor = Math.max(groundHere, 0) + 2;
  if (state.y > floor) return;
  const sink = -state.verticalSpeed;
  const overRunway = onRunway(state.x, state.z);
  const overWater = terrainHeight(state.x, state.z) <= 0.5 && !overRunway;

  if (overWater || sink > 7.5 || Math.abs(state.bank) > 0.55 || (!state.gearDown && sink > 2.2)) {
    state.crashed = true;
    state.hull = Math.max(0, state.hull - (overWater ? 85 : 65));
    state.y = floor;
    crashSound();
    flash(state, overWater ? 'DITCHED IN THE LAGOON' : 'HEAVY ARRIVAL — HULL BREACHED', 4);
    radio(state, 'TOWER', 'Rescue launch away. Press R and fly it again, pilot.');
    return;
  }

  // A landing: grade it by sink, speed, centreline and whether the gear was down.
  state.airborne = false;
  state.landed = true;
  state.y = floor;
  state.pitch = 0;
  state.bank = 0;
  const centreline = Math.abs(state.x);
  const gentle = sink < 1.6;
  const fast = state.knots > 92;
  let grade = 'Firm';
  let points = SCORE.landingBase;
  if (!state.gearDown) { grade = 'Belly landing'; points = 180; state.hull -= 34; }
  else if (gentle && centreline < 7 && !fast) { grade = 'Silk'; points = SCORE.landingBase + 650; }
  else if (sink < 3.2 && centreline < 13) { grade = 'Good'; points = SCORE.landingBase + 320; }
  else if (sink >= 5) { grade = 'Hard'; points = 420; state.hull -= 18; }
  if (!overRunway) { grade += ' (off-runway)'; points = Math.round(points * 0.45); }
  state.touchdown = { grade, sink, knots: state.knots, centreline, overRunway };
  addLedger(state, `Landing — ${grade}`, points);
  touchdownThump(sink >= 5 || !state.gearDown);
  flash(state, `TOUCHDOWN: ${grade.toUpperCase()} — BRAKE (B) TO A STOP`);
  radio(state, 'TOWER', `${grade} arrival on ${overRunway ? 'runway 36' : 'the grass'}. Brake to a stop for debrief.`);
}

function finishSortie(state) {
  state.phase = 'debrief';
  const fuelPoints = Math.round(state.fuel * SCORE.fuelBonusPerUnit);
  const hullPoints = Math.round(state.hull * SCORE.hullBonusPerUnit);
  const timePoints = Math.max(0, Math.round((state.sortie.parSeconds - state.time) * SCORE.timeBonusPerSecond));
  if (fuelPoints) addLedger(state, 'Fuel remaining', fuelPoints);
  if (hullPoints) addLedger(state, 'Hull intact', hullPoints);
  if (timePoints) addLedger(state, 'Under par time', timePoints);
  radio(state, 'TOWER', `Sortie complete. Score ${state.score}. The lanterns approve.`);
}

export function toggleGear(state) {
  if (!state.airborne && state.gearDown) { flash(state, 'GEAR STAYS DOWN ON THE GROUND'); return; }
  state.gearDown = !state.gearDown;
  flash(state, state.gearDown ? 'GEAR DOWN — THREE GREENS' : 'GEAR UP — CLEAN AIRFRAME');
}
