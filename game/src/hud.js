// HUD and screens: tapes, compass, chart, objective, radio log, and the
// title / pause / debrief / wrecked overlays. Readable at contact-sheet
// size is the whole point — big numerals, plain labels, no clutter.

import { CONTROLS, MISSIONS, WORLD, clamp, compassName, headingDeg, wrapAngle } from "./config.js";
import { PLACES } from "./world.js";
import { currentRing, ringsDone } from "./state.js";

const INK = "#fdf6e3";
const AMBER = "#ffb02e";
const PANEL = "rgba(10,16,26,0.62)";
const PANEL_EDGE = "rgba(255,176,46,0.55)";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function bar(ctx, x, y, w, h, frac, color, label, value) {
  text(ctx, label, x, y - 5, 12, "#cfd8e6", "left", 800);
  text(ctx, value, x + w, y - 5, 12, INK, "right", 800);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawHud(ctx, state, W, H) {
  if (state.phase === "title") return;
  const hdg = headingDeg(state.heading);
  const ring = currentRing(state);

  // Objective banner, top centre: what, where, how far.
  let objective;
  if (state.onGround && !state.airborneOnce) {
    objective = "W throttle · ↑ at 65 kt · thread the gold rings";
  } else if (ring) {
    const dist = Math.round(Math.hypot(state.x - ring[0], state.y - ring[1], state.z - ring[2]));
    const bearing = headingDeg(Math.atan2(ring[0] - state.x, ring[2] - state.z));
    objective = `RING ${state.ringIndex + 1}/${state.mission.rings.length} · ${dist} m · steer ${String(Math.round(bearing)).padStart(3, "0")}°`;
  } else if (!state.touchdown) {
    const dist = Math.round(Math.hypot(state.x, state.z + 200));
    objective = `LAND RUNWAY 36 · ${dist} m · gear down, flaps, gentle sink`;
  } else {
    objective = "BRAKE TO A STOP ON THE STRIP";
  }
  const ow = Math.min(W * 0.72, 640);
  panel(ctx, W / 2 - ow / 2, 14, ow, 46);
  text(ctx, objective, W / 2, 44, Math.min(21, W / 46), INK, "center", 800);

  // Direction arrow to the objective, under the banner.
  const target = ring || [0, 40, -200];
  const rel = wrapAngle(Math.atan2(target[0] - state.x, target[2] - state.z) - state.heading);
  ctx.save();
  ctx.translate(W / 2, 88);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(10, 12);
  ctx.lineTo(0, 5);
  ctx.lineTo(-10, 12);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  ctx.restore();

  // Compass strip under the arrow.
  const cw = Math.min(W * 0.5, 520);
  panel(ctx, W / 2 - cw / 2, 112, cw, 34, 9);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(W / 2 - cw / 2, 112, cw, 34, 9);
  ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (d - (hdg % 15)) * (cw / 130);
    const label = deg % 45 === 0 ? compassName(deg) : String(deg).padStart(3, "0");
    text(ctx, label, x, 136, deg % 90 === 0 ? 17 : 13, deg % 90 === 0 ? AMBER : "#cfd8e6", "center", 800);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 112);
  ctx.lineTo(W / 2 + 7, 112);
  ctx.lineTo(W / 2, 122);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();

  // Left tape: speed. Right tape: altitude. Big numerals first.
  const tape = (x, title, value, unit, frac, warn) => {
    panel(ctx, x, H * 0.30, 118, 150);
    text(ctx, title, x + 59, H * 0.30 + 28, 13, "#cfd8e6", "center", 800);
    text(ctx, value, x + 59, H * 0.30 + 76, 40, warn ? "#ff6a55" : INK, "center", 900);
    text(ctx, unit, x + 59, H * 0.30 + 100, 13, "#cfd8e6", "center", 700);
    ctx.beginPath();
    ctx.roundRect(x + 14, H * 0.30 + 118, 90, 10, 5);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 14, H * 0.30 + 118, Math.max(10, 90 * clamp(frac, 0, 1)), 10, 5);
    ctx.fillStyle = warn ? "#ff5040" : AMBER;
    ctx.fill();
  };
  tape(16, "SPEED", String(Math.round(state.speed * 1.94)), "knots", state.speed / 130, state.stalled);
  tape(W - 134, "ALTITUDE", String(Math.round(state.y)), "metres", state.y / 900, false);
  text(ctx, `HDG ${String(Math.round(hdg)).padStart(3, "0")}° ${compassName(hdg)}`, W - 75, H * 0.30 + 176, 15, INK, "center", 800);
  text(ctx, `VS ${state.vy >= 0 ? "+" : ""}${state.vy.toFixed(1)} m/s`, W - 75, H * 0.30 + 198, 14, state.vy < -7 ? "#ff6a55" : "#cfd8e6", "center", 700);

  // Bottom-left: throttle, fuel, hull, configuration chips.
  // In the cockpit the lit gauges already say this — keep the glass clear.
  const bw = 228;
  const bx = 16;
  const by = H - 198;
  if (state.camera !== "cockpit") {
  panel(ctx, bx, by, bw, 152);
  bar(ctx, bx + 16, by + 34, bw - 32, 12, state.throttle, AMBER, "THROTTLE", `${Math.round(state.throttle * 100)}%`);
  bar(ctx, bx + 16, by + 74, bw - 32, 12, state.fuel / 100, state.fuel < 18 ? "#ff5040" : "#57c785", "FUEL", `${Math.round(state.fuel)}`);
  bar(ctx, bx + 16, by + 114, bw - 32, 12, state.hull / 100, state.hull < 40 ? "#ff5040" : "#5aa9e6", "HULL", `${Math.round(state.hull)}`);
  const chips = [
    ["GEAR", state.gear],
    ["FLAP", state.flaps],
    ["BRAKE", state.brake],
    [state.camera === "chase" ? "CHASE" : "COCKPIT", true],
  ];
  chips.forEach(([label, on], i) => {
    const x = bx + i * 57;
    ctx.beginPath();
    ctx.roundRect(x, by + 160, 52, 24, 7);
    ctx.fillStyle = on ? "rgba(255,176,46,0.88)" : "rgba(10,16,26,0.55)";
    ctx.fill();
    text(ctx, label, x + 26, by + 176, 11.5, on ? "#241600" : "#93a1b5", "center", 800);
  });

  // Bottom-right: score, combo, wind, clock.
  const sw = 228;
  const sx = W - sw - 16;
  panel(ctx, sx, by, sw, 152);
  text(ctx, "SCORE", sx + 16, by + 30, 12, "#cfd8e6", "left", 800);
  text(ctx, String(state.score), sx + sw - 16, by + 38, 30, AMBER, "right", 900);
  text(ctx, `Rings ${state.ringsHit}/${state.mission.rings.length} · clean ${state.cleanHits}`, sx + 16, by + 64, 15, INK, "left", 700);
  if (state.combo > 1) {
    text(ctx, `COMBO ×${state.combo}`, sx + 16, by + 90, 17, "#ffd76a", "left", 900);
  } else {
    text(ctx, state.inThermal ? "THERMAL LIFT ↑" : "Thread the dashed centre", sx + 16, by + 90, 14, state.inThermal ? "#7de8a8" : "#93a1b5", "left", 700);
  }
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  text(ctx, `Wind ${String(Math.round(state.windNow.from)).padStart(3, "0")}° / ${Math.round(state.windNow.knots)} kt`, sx + 16, by + 116, 14, "#cfd8e6", "left", 700);
  text(ctx, `${mins}:${String(secs).padStart(2, "0")}`, sx + sw - 16, by + 116, 16, INK, "right", 800);
  text(ctx, state.mission.name, sx + 16, by + 140, 13, AMBER, "left", 800);
  }

  drawChart(ctx, state, W, H);

  // Centre message + stall warning.
  if (state.clock < state.messageUntil && state.message) {
    const mw = Math.min(W * 0.8, 720);
    panel(ctx, W / 2 - mw / 2, H * 0.20, mw, 48);
    text(ctx, state.message, W / 2, H * 0.20 + 32, Math.min(22, W / 42), "#ffd76a", "center", 900);
  }
  if (state.stalled) {
    const flash = Math.sin(state.clock * 9) > -0.2;
    if (flash) text(ctx, "⚠ STALL — NOSE DOWN, ADD POWER", W / 2, H * 0.60, 26, "#ff5040", "center", 900);
  }

  // Radio log, bottom centre-left above the bars.
  const fresh = state.radio.filter((r) => state.clock < r.until);
  fresh.forEach((r, i) => {
    const y = H - 232 - (fresh.length - 1 - i) * 30;
    const label = `${r.who}: ${r.text}`;
    ctx.font = "600 14.5px system-ui, sans-serif";
    const w = Math.min(W * 0.62, ctx.measureText(label).width + 28);
    panel(ctx, 16, y - 21, w, 28, 8);
    text(ctx, label, 30, y - 2, 14.5, "#e8f0dc", "left", 600);
  });

  if (state.phase === "paused") drawPaused(ctx, W, H);
}

// Mini chart: islands, strip, rings, aircraft — north up.
function drawChart(ctx, state, W, H) {
  const size = Math.min(196, W * 0.2);
  const x = W - size - 16;
  const y = 16;
  panel(ctx, x, y, size, size + 26);
  text(ctx, "CHART · N↑", x + size / 2, y + 20, 12, "#cfd8e6", "center", 800);
  const scale = size / 7600;
  const px = (wx) => x + size / 2 + wx * scale;
  const py = (wz) => y + 26 + size / 2 - wz * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 26, size - 8, size - 8, 8);
  ctx.clip();
  ctx.fillStyle = "rgba(24,74,104,0.85)";
  ctx.fillRect(x, y + 26, size, size);
  // Island blobs from the place list scale.
  const blobs = [[0, 0, 1500], [1700, 1900, 1150], [-1900, 1500, 1050], [2400, -600, 900], [-2400, -900, 980], [700, 3400, 1250]];
  for (const [bx, bz, r] of blobs) {
    ctx.beginPath();
    ctx.arc(px(bx), py(bz), r * scale * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(96,156,88,0.9)";
    ctx.fill();
  }
  // Runway.
  ctx.fillStyle = "#f2ead8";
  ctx.fillRect(px(0) - 2, py(WORLD.runwayHalfLength), 4, WORLD.runwayHalfLength * 2 * scale);
  // Rings.
  state.mission.rings.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(px(ring[0]), py(ring[2]), i === state.ringIndex ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i < state.ringIndex ? "#57c785" : i === state.ringIndex ? AMBER : "rgba(255,214,120,0.55)";
    ctx.fill();
    if (i === state.ringIndex) {
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  });
  // Aircraft triangle.
  ctx.save();
  ctx.translate(px(state.x), py(state.z));
  ctx.rotate(state.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#b96a1e";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  const near = PLACES.reduce((best, p) => {
    const d = Math.hypot(state.x - p.x, state.z - p.z);
    return d < best.d ? { p, d } : best;
  }, { p: PLACES[0], d: Infinity });
  text(ctx, near.p.name, x + size / 2, y + size + 20, 11.5, "#cfd8e6", "center", 700);
}

function drawPaused(ctx, W, H) {
  ctx.fillStyle = "rgba(6,10,18,0.55)";
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 230, H / 2 - 130, 460, 260, 18);
  text(ctx, "PAUSED", W / 2, H / 2 - 72, 40, AMBER, "center", 900);
  CONTROLS.slice(0, 5).forEach(([key, what], i) => {
    text(ctx, key, W / 2 - 130, H / 2 - 24 + i * 30, 16, INK, "left", 800);
    text(ctx, what, W / 2 - 10, H / 2 - 24 + i * 30, 16, "#cfd8e6", "left", 600);
  });
  text(ctx, "P resume · R restart sortie", W / 2, H / 2 + 108, 15, "#93a1b5", "center", 700);
}

export function drawTitle(ctx, state, W, H) {
  // Title block top-left; the world and plane stay visible behind it.
  panel(ctx, 28, 28, Math.min(560, W * 0.52), 158, 18);
  text(ctx, "LANTERN ARCHIPELAGO", 52, 84, Math.min(44, W / 26), AMBER, "left", 900);
  text(ctx, "Festival air-mail over Ember Peak and Keeper's Light.", 52, 116, 16.5, INK, "left", 600);
  text(ctx, "Thread the gold rings. Mind stall, wind and fuel. Land on 36.", 52, 140, 16.5, "#cfd8e6", "left", 600);
  text(ctx, "Pick a sortie (1 · 2 · 3 or click), then ENTER to roll.", 52, 168, 15, "#ffd76a", "left", 800);

  const cardW = Math.min(400, (W - 96) / 3);
  const cardH = 196;
  const y = H - cardH - 92;
  MISSIONS.forEach((m, i) => {
    const x = 32 + i * (cardW + 16);
    const selected = i === state.missionIndex;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = selected ? "rgba(58,38,8,0.88)" : "rgba(10,16,26,0.72)";
    ctx.fill();
    ctx.strokeStyle = selected ? AMBER : "rgba(160,175,200,0.4)";
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    text(ctx, `${i + 1} · ${m.name.toUpperCase()}`, x + 18, y + 36, 17, selected ? AMBER : INK, "left", 900);
    wrapText(ctx, m.cargo + ".", x + 18, y + 64, cardW - 36, 15, "#ffd76a");
    wrapText(ctx, m.brief, x + 18, y + 104, cardW - 36, 14.5, "#dbe4f0");
    text(ctx, `Wind ${m.wind.from}°/${m.wind.knots}kt · ${m.rings.length} rings · par ${Math.floor(m.parSeconds / 60)}:${String(m.parSeconds % 60).padStart(2, "0")}`,
      x + 18, y + cardH - 18, 13.5, "#93a1b5", "left", 700);
  });

  const help = CONTROLS.map(([k, v]) => `${k} ${v}`).join("   ·   ");
  panel(ctx, 28, H - 66, W - 56, 44, 12);
  text(ctx, help, W / 2, H - 38, Math.min(15, W / 82), INK, "center", 700);
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = str.split(" ");
  let line = "";
  let yy = y;
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, "left", 600);
      line = word;
      yy += size + 5;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, x, yy, size, color, "left", 600);
  return yy;
}

export function drawDebrief(ctx, state, W, H) {
  ctx.fillStyle = "rgba(6,10,18,0.42)";
  ctx.fillRect(0, 0, W, H);
  const w = Math.min(560, W * 0.86);
  const rows = state.ledger.filter((r) => r.points !== 0);
  const h = 250 + rows.length * 34;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  const wrecked = state.phase === "wrecked";
  text(ctx, wrecked ? "SORTIE ENDED EARLY" : "DELIVERY COMPLETE", W / 2, y + 56, 32, wrecked ? "#ff8a70" : AMBER, "center", 900);
  text(ctx, wrecked ? state.crashReason : `${state.mission.cargo} — delivered.`,
    W / 2, y + 88, 15.5, INK, "center", 600);
  if (state.touchdown) {
    text(ctx, `Touchdown grade ${state.touchdown.grade}/100 · sink ${state.touchdown.sink.toFixed(1)} m/s`,
      W / 2, y + 114, 15, "#7de8a8", "center", 800);
  }
  rows.forEach((row, i) => {
    const ry = y + 156 + i * 34;
    text(ctx, row.label, x + 36, ry, 16, "#dbe4f0", "left", 600);
    text(ctx, `+${row.points}`, x + w - 36, ry, 16, INK, "right", 800);
  });
  const totalY = y + 156 + rows.length * 34 + 14;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.beginPath();
  ctx.moveTo(x + 36, totalY - 26);
  ctx.lineTo(x + w - 36, totalY - 26);
  ctx.stroke();
  text(ctx, "TOTAL", x + 36, totalY + 8, 19, INK, "left", 900);
  text(ctx, String(state.score), x + w - 36, totalY + 10, 30, AMBER, "right", 900);
  text(ctx, `Rings ${state.ringsHit}/${state.mission.rings.length} · clean ${state.cleanHits} · best combo ×${state.bestCombo} · hull ${Math.round(state.hull)}%`,
    W / 2, totalY + 44, 14.5, "#93a1b5", "center", 700);
  text(ctx, "ENTER fly again · 1/2/3 pick another sortie", W / 2, y + h - 24, 15, "#ffd76a", "center", 800);
}

export { ringsDone };
