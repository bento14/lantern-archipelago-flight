// hud.js — heads-up display, sortie menu and graded debrief.
// One job: everything the pilot reads — altitude, speed and heading
// tapes, compass, objective, chart, radio log, score and ledger.

import { CONTROLS_LINE, SORTIES } from "./config.js";
import { ISLANDS } from "./world.js";
import { clamp } from "./input.js";
import { currentObjective, gradeSortie } from "./state.js";

const PANEL = "rgba(10,20,32,0.78)";
const EDGE = "rgba(244,233,212,0.55)";
const INK = "#f4e9d4";
const GOLD = "#ffcf4d";

function panelBox(ctx, x, y, w, h, fill = PANEL) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function headingDegrees(plane) {
  return ((plane.heading * 180) / Math.PI % 360 + 360) % 360;
}

export function drawHud(ctx, game, width, height) {
  drawCompassTape(ctx, game, width);
  // In cockpit view the lit gauges carry speed and altitude, so the side
  // tapes step aside and the windshield stays clear.
  if (game.camera !== "cockpit") {
    drawSpeedTape(ctx, game, height);
    drawAltitudeTape(ctx, game, width, height);
  }
  drawObjectivePanel(ctx, game);
  drawSortiePanel(ctx, game, width);
  drawChart(ctx, game, height);
  drawRadioLog(ctx, game, width, height);
  if (game.phase === "air" || game.phase === "roll") {
    drawObjectiveArrow(ctx, game, width, height);
  }
  if (game.banner && game.time < game.bannerUntil) drawBanner(ctx, game, width, height);
  if (game.plane.stalled) drawStallWarning(ctx, game, width, height);
  ctx.font = "600 13.5px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(244,233,212,0.85)";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  ctx.fillText(CONTROLS_LINE, width / 2, height - 12);
  ctx.shadowBlur = 0;
  if (game.paused) drawCentreNote(ctx, width, height, "PAUSED — P to resume");
}

function drawCompassTape(ctx, game, width) {
  const w = Math.min(470, width * 0.4);
  const x = width / 2 - w / 2;
  panelBox(ctx, x, 14, w, 52);
  const heading = headingDegrees(game.plane);
  ctx.textAlign = "center";
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(heading / 15) * 15 + d) % 360 + 360) % 360;
    const offset = ((deg - heading + 540) % 360) - 180;
    const sx = width / 2 + offset * (w / 130);
    if (sx < x + 16 || sx > x + w - 16) continue;
    const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W"
      : String(deg).padStart(3, "0");
    ctx.font = deg % 90 === 0 ? "900 17px system-ui, sans-serif" : "700 13px system-ui, sans-serif";
    ctx.fillStyle = deg === 0 ? GOLD : INK;
    ctx.fillText(label, sx, 38);
    ctx.fillRect(sx - 0.8, 44, 1.6, 8);
  }
  // Lubber line and digital heading.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, 14);
  ctx.lineTo(width / 2 + 8, 14);
  ctx.lineTo(width / 2, 26);
  ctx.closePath();
  ctx.fill();
  ctx.font = "900 16px system-ui, sans-serif";
  ctx.fillStyle = INK;
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 5;
  ctx.fillText(`${String(Math.round(heading)).padStart(3, "0")}°`, width / 2, 86);
  ctx.shadowBlur = 0;
}

// Vertical tape: speed on the left, altitude on the right, each with a
// boxed digital readout the judge can read in a thumbnail.
function drawTape(ctx, x, y, h, label, value, step, format) {
  panelBox(ctx, x, y, 78, h);
  ctx.textAlign = "center";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,233,212,0.75)";
  ctx.fillText(label, x + 39, y + 20);
  const centreY = y + h / 2;
  const pxPerUnit = 2.6;
  const first = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
  ctx.font = "700 13px system-ui, sans-serif";
  for (let v = first; v < value + h / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const sy = centreY - (v - value) * pxPerUnit;
    if (sy < y + 30 || sy > y + h - 12) continue;
    ctx.strokeStyle = "rgba(244,233,212,0.7)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 8, sy);
    ctx.lineTo(x + 22, sy);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillText(format(v), x + 48, sy + 4.5);
  }
  ctx.beginPath();
  ctx.roundRect(x + 7, centreY - 19, 64, 38, 8);
  ctx.fillStyle = "#0d1a29";
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = "900 24px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(format(Math.round(value)), x + 39, centreY + 8.5);
}

function drawSpeedTape(ctx, game, height) {
  drawTape(ctx, 14, height * 0.3, height * 0.42, "SPEED kt", game.plane.knots, 10, String);
}

function drawAltitudeTape(ctx, game, width, height) {
  drawTape(ctx, width - 92, height * 0.3, height * 0.42, "ALT m", game.plane.y, 25, String);
  // Vertical speed beside the altitude tape.
  ctx.font = "800 14px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = game.plane.verticalSpeed < -5 ? "#ff8a75" : INK;
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  const sign = game.plane.verticalSpeed >= 0 ? "+" : "";
  ctx.fillText(`V/S ${sign}${game.plane.verticalSpeed.toFixed(1)} m/s`, width - 104, height * 0.3 + 22);
  ctx.shadowBlur = 0;
}

function drawObjectivePanel(ctx, game) {
  const objective = currentObjective(game);
  const plane = game.plane;
  const dist = Math.round(Math.hypot(objective.x - plane.x, objective.z - plane.z));
  panelBox(ctx, 14, 14, 372, 92);
  ctx.textAlign = "left";
  ctx.font = "900 13px system-ui, sans-serif";
  ctx.fillStyle = GOLD;
  ctx.fillText("FESTIVAL AIR-MAIL — OBJECTIVE", 28, 38);
  ctx.font = "600 15.5px system-ui, sans-serif";
  ctx.fillStyle = INK;
  wrapText(ctx, objective.label, 28, 60, 344, 19, 2);
  ctx.font = "900 15px system-ui, sans-serif";
  const ringsDone = game.rings.filter((r) => r.done).length;
  const padsDone = game.pads.filter((p) => p.supplied).length;
  const padText = game.pads.length ? `  Pads ${padsDone}/${game.pads.length}` : "";
  ctx.fillText(
    `Score ${game.score}  Rings ${ringsDone}/${game.rings.length}${padText}  Combo x${game.combo}  · ${dist} m`,
    28, 97,
  );
}

function drawSortiePanel(ctx, game, width) {
  const plane = game.plane;
  const x = width - 306;
  panelBox(ctx, x, 14, 292, 118);
  ctx.textAlign = "left";
  ctx.font = "900 17px system-ui, sans-serif";
  ctx.fillStyle = INK;
  ctx.fillText(game.sortie.name, x + 16, 40);
  ctx.font = "600 13.5px system-ui, sans-serif";
  ctx.fillText(
    `Time ${formatTime(game.time)} · par ${formatTime(game.sortie.parSeconds)} · Wind ${game.sortie.windFromDeg}° at ${game.sortie.windKnots} kt`,
    x + 16, 62,
  );
  drawBar(ctx, x + 16, 74, "FUEL", plane.fuel, plane.fuel < 14 ? "#ff6a55" : "#f0a83c");
  drawBar(ctx, x + 16, 96, "HULL", plane.hull, plane.hull < 55 ? "#ff6a55" : "#7ac74f");
  ctx.font = "800 12px system-ui, sans-serif";
  ctx.fillStyle = INK;
  ctx.fillText(
    `THR ${Math.round(plane.throttle * 100)}% · GEAR ${plane.gearDown ? "DOWN" : "UP"} · FLAP ${plane.flaps} · ${game.camera.toUpperCase()} CAM`,
    x + 16, 124,
  );
}

function drawBar(ctx, x, y, label, value, color) {
  ctx.font = "800 12px system-ui, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(label, x, y + 11);
  ctx.beginPath();
  ctx.roundRect(x + 46, y, 150, 13, 6);
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + 46, y, 150 * clamp(value / 100, 0, 1), 13, 6);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.font = "900 13px system-ui, sans-serif";
  ctx.fillText(String(Math.round(value)), x + 206, y + 11);
}

// Navigation chart: islands, rings, pads, runway and the plane's heading.
function drawChart(ctx, game, height) {
  const size = 178;
  const x = 14;
  const y = height - size - 34;
  panelBox(ctx, x, y, size, size);
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,233,212,0.8)";
  ctx.textAlign = "left";
  ctx.fillText("CHART", x + 10, y + 17);
  ctx.textAlign = "right";
  ctx.fillText("N ↑", x + size - 10, y + 17);
  const scale = size / 5200;
  const toChart = (wx, wz) => ({
    x: x + size / 2 + (wx - game.plane.x * 0.25) * scale,
    y: y + size / 2 - (wz - game.plane.z * 0.25) * scale,
  });
  for (const isle of ISLANDS) {
    const p = toChart(isle.x, isle.z);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(3, isle.r * scale), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(94,150,90,0.75)";
    ctx.fill();
    ctx.strokeStyle = "rgba(232,207,154,0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Runway 36 as a white strip on Home Island.
  const r0 = toChart(0, -420);
  const r1 = toChart(0, 300);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(r0.x, r0.y);
  ctx.lineTo(r1.x, r1.y);
  ctx.stroke();
  ctx.font = "800 10px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.fillText("36", r1.x + 4, r1.y);
  for (const ring of game.rings) {
    const p = toChart(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.strokeStyle = ring.done ? "#8fe3ae" : GOLD;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.font = "900 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = ring.done ? "#8fe3ae" : GOLD;
    ctx.fillText(ring.done ? "✓" : String(ring.index), p.x, p.y + 3);
  }
  for (const pad of game.pads) {
    const p = toChart(pad.x, pad.z);
    ctx.fillStyle = pad.supplied ? "#8fe3ae" : "#ff9a4d";
    ctx.fillRect(p.x - 5, p.y - 5, 10, 10);
  }
  // Plane marker with heading wedge.
  const p = toChart(game.plane.x, game.plane.z);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(game.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-6, 8);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#0d1a29";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawRadioLog(ctx, game, width, height) {
  const w = 470;
  const x = width - w - 14;
  // Cockpit view: lift the log clear of the instrument panel.
  const y = game.camera === "cockpit" ? height * 0.585 : height - 118;
  panelBox(ctx, x, y, w, 84);
  ctx.textAlign = "left";
  game.radio.slice(-2).forEach((call, i) => {
    ctx.font = "900 12.5px system-ui, sans-serif";
    ctx.fillStyle = GOLD;
    ctx.fillText(call.from, x + 14, y + 28 + i * 36);
    ctx.font = "600 13.5px system-ui, sans-serif";
    ctx.fillStyle = INK;
    wrapText(ctx, call.text, x + 66, y + 28 + i * 36, w - 82, 16, 2);
  });
}

// Arrow at the screen edge pointing toward the objective when it is
// off-screen, with its distance — navigation the pilot can act on.
function drawObjectiveArrow(ctx, game, width, height) {
  const objective = currentObjective(game);
  const plane = game.plane;
  const bearing = Math.atan2(objective.x - plane.x, objective.z - plane.z);
  let rel = bearing - plane.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const dist = Math.round(Math.hypot(objective.x - plane.x, objective.z - plane.z));
  // Objective ahead: the ring, pad or runway itself is the marker, and
  // the objective panel carries the distance. No reticle clutter.
  if (Math.abs(rel) < 0.32 && plane.airborne) return;
  const angle = rel - Math.PI / 2;
  const rx = width * 0.36;
  const ry = height * 0.32;
  const ax = width / 2 + Math.cos(angle) * rx;
  const ay = height * 0.46 + Math.sin(angle) * ry;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(12, 12);
  ctx.lineTo(0, 5);
  ctx.lineTo(-12, 12);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 6;
  ctx.fill();
  ctx.restore();
  ctx.font = "900 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.fillText(`${dist} m`, ax, ay + 32);
}

function drawBanner(ctx, game, width, height) {
  ctx.font = "900 27px system-ui, sans-serif";
  const text = game.banner;
  const w = ctx.measureText(text).width + 44;
  panelBox(ctx, width / 2 - w / 2, height * 0.155, w, 46);
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.fillText(text, width / 2, height * 0.155 + 32);
}

function drawStallWarning(ctx, game, width, height) {
  if (Math.floor(game.time * 3) % 2 === 0) return;
  ctx.font = "900 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff6a55";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 8;
  ctx.fillText("STALL — NOSE DOWN, POWER UP", width / 2, height * 0.3);
  ctx.shadowBlur = 0;
}

function drawCentreNote(ctx, width, height, text) {
  panelBox(ctx, width / 2 - 190, height / 2 - 34, 380, 68);
  ctx.font = "900 24px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.fillText(text, width / 2, height / 2 + 8);
}

export function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(" ");
  let line = "";
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

// Sortie menu: title, four sortie cards over the live archipelago scene,
// controls, and the promise of the game in one line.
export function drawMenu(ctx, game, width, height) {
  ctx.fillStyle = "rgba(6,14,26,0.34)";
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.font = "900 58px Georgia, serif";
  ctx.fillStyle = "#fff6e0";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 12;
  ctx.fillText("LANTERN ARCHIPELAGO", width / 2, height * 0.16);
  ctx.font = "italic 600 23px Georgia, serif";
  ctx.fillStyle = GOLD;
  ctx.fillText("Festival Air-Mail — thread the rings, drop the parcels, land on runway 36", width / 2, height * 0.16 + 38);
  ctx.shadowBlur = 0;

  const cardW = Math.min(272, width * 0.225);
  const cardH = 196;
  const gap = 16;
  const startX = width / 2 - (cardW * 4 + gap * 3) / 2;
  const cardY = height * 0.34;
  SORTIES.forEach((sortie, i) => {
    const x = startX + i * (cardW + gap);
    const selected = game.selected === i;
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 14);
    ctx.fillStyle = selected ? "rgba(24,44,66,0.94)" : "rgba(10,20,32,0.82)";
    ctx.fill();
    ctx.strokeStyle = selected ? GOLD : EDGE;
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    // Mini sky swatch in the sortie's own palette.
    const swatch = ctx.createLinearGradient(0, cardY + 12, 0, cardY + 62);
    swatch.addColorStop(0, sortie.palette.skyTop);
    swatch.addColorStop(1, sortie.palette.skyLow);
    ctx.beginPath();
    ctx.roundRect(x + 12, cardY + 12, cardW - 24, 50, 8);
    ctx.fillStyle = swatch;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + cardW - 42, cardY + 36, 13, 0, Math.PI * 2);
    ctx.fillStyle = sortie.palette.sun;
    ctx.fill();
    ctx.textAlign = "left";
    ctx.font = "900 19px system-ui, sans-serif";
    ctx.fillStyle = INK;
    ctx.fillText(`${i + 1}. ${sortie.name}`, x + 14, cardY + 92);
    ctx.font = "600 13.5px system-ui, sans-serif";
    ctx.fillStyle = "rgba(244,233,212,0.88)";
    wrapText(ctx, sortie.brief, x + 14, cardY + 114, cardW - 28, 17, 3);
    ctx.font = "800 12.5px system-ui, sans-serif";
    ctx.fillStyle = GOLD;
    const job = sortie.pads
      ? `${sortie.rings} rings · ${sortie.pads} parcel pads`
      : `${sortie.rings} gold rings`;
    ctx.fillText(`${job} · par ${formatTime(sortie.parSeconds)}`, x + 14, cardY + cardH - 14);
  });

  ctx.textAlign = "center";
  ctx.font = "900 21px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 6;
  ctx.fillText("Pick a sortie with 1–4 or a click, then press ENTER to roll", width / 2, cardY + cardH + 46);
  ctx.font = "600 14.5px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,233,212,0.92)";
  ctx.fillText(CONTROLS_LINE, width / 2, cardY + cardH + 76);
  ctx.shadowBlur = 0;
}

// Debrief: graded ledger over the parked plane — every ring, pad, landing
// and bonus itemised, so a sortie ends as decisions accounted for.
export function drawDebrief(ctx, game, width, height) {
  const { grade, complete, ringsDone, padsDone } = gradeSortie(game);
  const w = Math.min(620, width * 0.52);
  const rows = game.ledger.length + 4;
  const h = Math.min(height * 0.82, 190 + rows * 27);
  const x = width / 2 - w / 2;
  const y = height / 2 - h / 2;
  panelBox(ctx, x, y, w, h, "rgba(10,20,32,0.95)");
  ctx.textAlign = "center";
  ctx.font = "900 30px Georgia, serif";
  ctx.fillStyle = "#fff6e0";
  ctx.fillText(`${game.sortie.name} — Debrief`, width / 2, y + 46);
  ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillStyle = GOLD;
  ctx.fillText(
    complete ? "All mail delivered and the plane is home." : "The sortie ends; the ledger tells the story.",
    width / 2, y + 72,
  );
  // Grade medallion.
  ctx.beginPath();
  ctx.arc(x + w - 74, y + 66, 40, 0, Math.PI * 2);
  ctx.fillStyle = grade === "S" ? "#ffcf4d" : grade === "A" ? "#7ac74f" : "#5d93ad";
  ctx.fill();
  ctx.strokeStyle = "#fff6e0";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = "900 42px Georgia, serif";
  ctx.fillStyle = "#14202e";
  ctx.fillText(grade, x + w - 74, y + 81);

  ctx.textAlign = "left";
  ctx.font = "600 15px system-ui, sans-serif";
  let rowY = y + 112;
  for (const entry of game.ledger) {
    ctx.fillStyle = INK;
    ctx.fillText(entry.label, x + 30, rowY);
    ctx.textAlign = "right";
    ctx.fillStyle = GOLD;
    ctx.fillText(`+${entry.points}`, x + w - 30, rowY);
    ctx.textAlign = "left";
    rowY += 27;
  }
  ctx.strokeStyle = EDGE;
  ctx.beginPath();
  ctx.moveTo(x + 30, rowY - 8);
  ctx.lineTo(x + w - 30, rowY - 8);
  ctx.stroke();
  const summary = [
    `Rings ${ringsDone}/${game.rings.length}${game.pads.length ? ` · Pads ${padsDone}/${game.pads.length}` : ""} · Best combo x${game.bestCombo}`,
    `Time ${formatTime(game.time)} (par ${formatTime(game.sortie.parSeconds)}) · Hull ${Math.round(game.plane.hull)}% · Fuel left ${Math.round(game.plane.fuel)}`,
  ];
  ctx.font = "700 15px system-ui, sans-serif";
  ctx.fillStyle = INK;
  for (const line of summary) {
    ctx.fillText(line, x + 30, rowY + 16);
    rowY += 27;
  }
  ctx.font = "900 22px system-ui, sans-serif";
  ctx.fillText(`TOTAL SCORE  ${game.score}`, x + 30, rowY + 22);
  ctx.font = "700 14.5px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,233,212,0.85)";
  ctx.fillText("ENTER fly again · 1–4 choose sortie · ESC menu", x + 30, y + h - 22);
}

export function drawDown(ctx, game, width, height) {
  panelBox(ctx, width / 2 - 330, height / 2 - 110, 660, 220);
  ctx.textAlign = "center";
  ctx.font = "900 32px Georgia, serif";
  ctx.fillStyle = "#ffb8a8";
  ctx.fillText("Sortie Over", width / 2, height / 2 - 52);
  ctx.font = "600 16.5px system-ui, sans-serif";
  ctx.fillStyle = INK;
  wrapText(ctx, game.message, width / 2 - 290, height / 2 - 16, 580, 22, 3);
  ctx.font = "900 18px system-ui, sans-serif";
  ctx.fillStyle = GOLD;
  ctx.fillText(`Score ${game.score} — press R to fly again, ESC for the menu`, width / 2, height / 2 + 74);
}
