// cockpit.js — the lit instrument panel for cockpit view (C toggles).
// One job: six round gauges, annunciators and the windshield frame, so
// instruments read as flown, not drawn.

import { clamp } from "./input.js";
import { stallSpeed } from "./physics.js";

// One round gauge: bezel, tick marks, needle, digital readout, label.
export function drawGauge(ctx, x, y, r, label, valueText, fraction, warn) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#10161e";
  ctx.fill();
  ctx.strokeStyle = warn ? "#ff6a55" : "#c8a86a";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r - 5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
  // Ticks from -225 degrees to +45, the classic steam-gauge sweep.
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r - 13 : r - 9;
    ctx.strokeStyle = "rgba(244,233,212,0.75)";
    ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * (r - 5), y + Math.sin(a) * (r - 5));
    ctx.stroke();
  }
  const needleAngle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = warn ? "#ff6a55" : "#ffd98a";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(needleAngle) * r * 0.18, y - Math.sin(needleAngle) * r * 0.18);
  ctx.lineTo(x + Math.cos(needleAngle) * (r - 12), y + Math.sin(needleAngle) * (r - 12));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = "#e8dcc0";
  ctx.fill();
  ctx.textAlign = "center";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,233,212,0.72)";
  ctx.fillText(label, x, y - r * 0.42);
  ctx.font = "900 19px system-ui, sans-serif";
  ctx.fillStyle = warn ? "#ff8a75" : "#f4e9d4";
  ctx.fillText(valueText, x, y + r * 0.62);
}

// Annunciator lamp: STALL, GEAR, FLAP, FUEL and friends.
export function drawAnnunciator(ctx, x, y, label, state) {
  const colors = {
    off: ["#232c36", "rgba(244,233,212,0.4)"],
    green: ["#1e6b3a", "#b8ffc9"],
    amber: ["#8a5a14", "#ffe2a8"],
    red: ["#8a2418", "#ffc4b8"],
  };
  const [bg, fg] = colors[state] || colors.off;
  ctx.beginPath();
  ctx.roundRect(x - 34, y - 13, 68, 26, 6);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.stroke();
  ctx.font = "900 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = fg;
  ctx.fillText(label, x, y + 5);
}

// Full cockpit: windshield pillars, glareshield, panel, control yoke.
export function drawCockpit(ctx, game, width, height) {
  const plane = game.plane;
  const panelY = height * 0.735;

  // Windshield frame pillars and centre post.
  ctx.fillStyle = "#1b2530";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.3);
  ctx.lineTo(width * 0.085, panelY);
  ctx.lineTo(width * 0.13, height);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, height);
  ctx.lineTo(width, height * 0.3);
  ctx.lineTo(width * 0.915, panelY);
  ctx.lineTo(width * 0.87, height);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(width / 2 - 3, height * 0.06, 6, panelY - height * 0.06);

  // Glareshield and panel body.
  const panel = ctx.createLinearGradient(0, panelY, 0, height);
  panel.addColorStop(0, "#2a3542");
  panel.addColorStop(0.12, "#1d2733");
  panel.addColorStop(1, "#121a23");
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(width * 0.06, height);
  ctx.lineTo(width * 0.1, panelY + 16);
  ctx.quadraticCurveTo(width / 2, panelY - 26, width * 0.9, panelY + 16);
  ctx.lineTo(width * 0.94, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(200,168,106,0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Six gauges across the panel.
  const gaugeY = panelY + height * 0.105;
  const r = Math.min(56, width * 0.045);
  const startX = width / 2 - r * 5.6;
  const stepX = r * 2.24;
  const headingDeg = ((plane.heading * 180) / Math.PI % 360 + 360) % 360;
  drawGauge(ctx, startX, gaugeY, r, "KNOTS", String(Math.round(plane.knots)),
    plane.knots / 180, plane.knots < stallSpeed(plane) + 6 && plane.airborne);
  drawGauge(ctx, startX + stepX, gaugeY, r, "ATTITUDE",
    `${Math.round(plane.pitch * 57.3)}°`, 0.5 + plane.pitch * 1.1, plane.stalled);
  drawGauge(ctx, startX + stepX * 2, gaugeY, r, "ALT m", String(Math.round(plane.y)),
    plane.y / 700, false);
  drawGauge(ctx, startX + stepX * 3, gaugeY, r, "HDG", String(Math.round(headingDeg)).padStart(3, "0"),
    headingDeg / 360, false);
  drawGauge(ctx, startX + stepX * 4, gaugeY, r, "V/S m/s", plane.verticalSpeed.toFixed(1),
    0.5 + plane.verticalSpeed / 24, plane.verticalSpeed < -6);
  drawGauge(ctx, startX + stepX * 5, gaugeY, r, "FUEL", String(Math.round(plane.fuel)),
    plane.fuel / 100, plane.fuel < 14);

  // Annunciators under the gauges.
  const lampY = gaugeY + r + 26;
  drawAnnunciator(ctx, width / 2 - 190, lampY, "STALL", plane.stalled ? "red" : "off");
  drawAnnunciator(ctx, width / 2 - 95, lampY, plane.gearDown ? "GEAR ▼" : "GEAR ▲",
    plane.gearDown ? "green" : "off");
  drawAnnunciator(ctx, width / 2, lampY, plane.flaps ? `FLAP ${plane.flaps}` : "FLAP",
    plane.flaps ? "amber" : "off");
  drawAnnunciator(ctx, width / 2 + 95, lampY, "FUEL", plane.fuel < 14 ? "red" : "off");
  drawAnnunciator(ctx, width / 2 + 190, lampY, "HULL", plane.hull < 55 ? "amber" : "off");

  // Yoke, turning with bank, pushing with pitch.
  ctx.save();
  ctx.translate(width / 2, height * 0.985);
  ctx.rotate(plane.bank * 0.7);
  ctx.translate(0, plane.pitch * 26);
  ctx.strokeStyle = "#0d1218";
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(0, 0, 58, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-58, -14);
  ctx.lineTo(58, -14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -12, 15, 0, Math.PI * 2);
  ctx.fillStyle = "#1f7a72";
  ctx.fill();
  ctx.restore();

  // Flight-path marker on the windshield.
  const fx = width / 2 + plane.bank * -60;
  const fy = height * 0.44 - plane.pitch * height * 0.5;
  ctx.strokeStyle = "rgba(140,255,190,0.95)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(fx, fy, 17, 0, Math.PI * 2);
  ctx.moveTo(fx - 42, fy);
  ctx.lineTo(fx - 17, fy);
  ctx.moveTo(fx + 17, fy);
  ctx.lineTo(fx + 42, fy);
  ctx.moveTo(fx, fy - 17);
  ctx.lineTo(fx, fy - 30);
  ctx.stroke();
}
