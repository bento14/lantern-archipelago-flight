// hud.js — tapes, compass, chart, objective, radio log, title cards and the score debrief.
import { SORTIES, PALETTE, clamp, headingDeg, compassName } from './config.js';
import { ISLANDS, LIGHTHOUSE, VOLCANO } from './world.js';
import { objectiveText, nextRing } from './state.js';
import { project } from './render.js';

function panel(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function tape(ctx, x, y, h, value, step, label, unit, dangerBelow) {
  panel(ctx, x, y, 74, h);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y + 30, 74, h - 30, 10);
  ctx.clip();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const midY = y + h / 2;
  const base = Math.round(value / step) * step;
  for (let i = -6; i <= 6; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const ty = midY - (v - value) * (h / (step * 7));
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? PALETTE.bad : 'rgba(255,244,214,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 6, ty);
    ctx.lineTo(x + 20, ty);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,244,214,0.9)';
    ctx.fillText(String(v), x + 24, ty + 4);
  }
  ctx.restore();
  // Current value readout in the middle of the tape.
  ctx.fillStyle = '#10202e';
  ctx.beginPath();
  ctx.roundRect(x + 8, midY - 17, 58, 34, 6);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.stroke();
  ctx.fillStyle = '#fff4d6';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + 37, midY + 7);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,244,214,0.85)';
  ctx.fillText(`${label} ${unit}`, x + 37, y + 16);
}

function compassStrip(ctx, state, W) {
  const w = Math.min(520, W * 0.44);
  const x = W / 2 - w / 2;
  panel(ctx, x, 14, w, 44);
  const hdg = headingDeg(state.heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, 14, w, 44, 10);
  ctx.clip();
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const offset = ((deg - hdg + 540) % 360) - 180;
    const tx = W / 2 + offset * (w / 130);
    const cardinal = deg % 90 === 0;
    ctx.fillStyle = cardinal ? PALETTE.gold : 'rgba(255,244,214,0.85)';
    ctx.fillText(cardinal ? compassName(deg) : String(deg).padStart(3, '0'), tx, 34);
    ctx.fillRect(tx - 1, 42, 2, cardinal ? 10 : 6);
  }
  ctx.restore();
  ctx.beginPath(); // lubber line
  ctx.moveTo(W / 2 - 8, 14);
  ctx.lineTo(W / 2 + 8, 14);
  ctx.lineTo(W / 2, 26);
  ctx.closePath();
  ctx.fillStyle = PALETTE.saffron;
  ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff4d6';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}° ${compassName(hdg)}`, W / 2, 76);
}

function chart(ctx, state, W, H) {
  const size = 168;
  const x = 16;
  const y = H - size - 34;
  panel(ctx, x, y, size, size);
  const range = 3600;
  const toChart = (wx, wz) => [
    x + size / 2 + (wx / range) * (size / 2),
    y + size / 2 - (wz / range) * (size / 2),
  ];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 10);
  ctx.clip();
  ctx.fillStyle = 'rgba(16,64,86,0.85)';
  ctx.fillRect(x, y, size, size);
  for (const isle of ISLANDS) {
    const [cx, cy] = toChart(isle.x, isle.z);
    ctx.beginPath();
    ctx.arc(cx, cy, (isle.r / range) * (size / 2), 0, Math.PI * 2);
    ctx.fillStyle = '#3f7d4e';
    ctx.fill();
    ctx.strokeStyle = '#e8cf9a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  const [lhx, lhy] = toChart(LIGHTHOUSE.x, LIGHTHOUSE.z);
  ctx.fillStyle = '#ff6b5e';
  ctx.fillRect(lhx - 2.5, lhy - 2.5, 5, 5);
  const [vx, vy] = toChart(VOLCANO.x, VOLCANO.z);
  ctx.beginPath();
  ctx.moveTo(vx - 6, vy + 5); ctx.lineTo(vx, vy - 7); ctx.lineTo(vx + 6, vy + 5);
  ctx.closePath();
  ctx.fillStyle = '#c96a3b';
  ctx.fill();
  // Runway strip at the origin.
  const [rx, ry] = toChart(0, 0);
  ctx.fillStyle = '#e8e4d8';
  ctx.fillRect(rx - 2, ry - 12, 4, 24);
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = '#fff4d6';
  ctx.textAlign = 'left';
  ctx.fillText('36', rx + 5, ry - 8);
  state.rings.forEach((ring) => {
    const [cx, cy] = toChart(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(cx, cy, ring.taken ? 3.4 : 5.2, 0, Math.PI * 2);
    ctx.strokeStyle = ring.taken ? '#7be495' : PALETTE.gold;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (!ring.taken) {
      ctx.fillStyle = '#fff4d6';
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(ring.index + 1), cx, cy + 3);
    }
  });
  // Aircraft arrow.
  const [px, py] = toChart(state.x, state.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#10202e';
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,244,214,0.9)';
  ctx.fillText('CHART', x + 10, y + 17);
  ctx.fillText('N ↑', x + size - 36, y + 17);
}

function statusBars(ctx, state, W) {
  const w = 238;
  const x = W - w - 16;
  panel(ctx, x, 14, w, 128);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff4d6';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(state.sortie.name, x + 14, 40);
  ctx.font = '600 12.5px system-ui, sans-serif';
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  ctx.fillText(`Time ${mins}:${String(secs).padStart(2, '0')} · par ${Math.floor(state.sortie.parSeconds / 60)}:${String(state.sortie.parSeconds % 60).padStart(2, '0')}`, x + 14, 60);
  ctx.fillText(`Wind ${state.sortie.wind.from}° at ${Math.round(state.windKnots)} kt`, x + 14, 78);
  const bar = (label, value, y, colour) => {
    ctx.fillStyle = 'rgba(255,244,214,0.9)';
    ctx.font = '700 11.5px system-ui, sans-serif';
    ctx.fillText(label, x + 14, y + 11);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.roundRect(x + 62, y, 118, 12, 5); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(x + 62, y, 118 * clamp(value / 100, 0, 1), 12, 5); ctx.fill();
    ctx.fillStyle = '#fff4d6';
    ctx.fillText(String(Math.round(value)), x + 188, y + 11);
  };
  bar('FUEL', state.fuel, 88, state.fuel < 18 ? PALETTE.bad : PALETTE.saffron);
  bar('HULL', state.hull, 108, state.hull < 45 ? PALETTE.bad : PALETTE.good);
  // Throttle quadrant readout.
  ctx.fillStyle = 'rgba(255,244,214,0.9)';
  ctx.font = '700 11.5px system-ui, sans-serif';
  ctx.fillText(`THR ${Math.round(state.throttle * 100)}% · ${state.gearDown ? 'GEAR ↓' : 'GEAR ↑'} · ${state.flaps ? 'FLAPS' : 'CLEAN'}`, x + 14, 136);
}

function objectiveCard(ctx, state) {
  panel(ctx, 16, 14, 342, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('FESTIVAL AIR-MAIL — OBJECTIVE', 30, 38);
  ctx.fillStyle = '#fff4d6';
  ctx.font = '600 14.5px system-ui, sans-serif';
  wrapText(ctx, objectiveText(state), 30, 60, 316, 19, 2);
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`Score ${state.score}   Rings ${state.ringsTaken}/${state.rings.length}   Combo ×${state.combo}`, 30, 100);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines += 1;
      line = word;
      if (lines >= maxLines) return;
    } else {
      line = trial;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function radioLog(ctx, state, W, H) {
  const w = 452;
  const x = W - w - 16;
  // In the cockpit the panel owns the bottom of the screen, so radio rides above it.
  const y = state.camera === 'cockpit' ? H * 0.55 : H - 118;
  panel(ctx, x, y, w, 84);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 84, 10);
  ctx.clip();
  ctx.textAlign = 'left';
  ctx.font = '600 12.5px system-ui, sans-serif';
  state.radio.slice(-3).forEach((entry, i) => {
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(entry.from, x + 14, y + 26 + i * 22);
    ctx.fillStyle = 'rgba(255,244,214,0.94)';
    let text = entry.text;
    while (ctx.measureText(text).width > w - 92 && text.length > 8) text = text.slice(0, -2);
    if (text !== entry.text) text = `${text.trimEnd()}…`;
    ctx.fillText(text, x + 74, y + 26 + i * 22);
  });
  ctx.restore();
}

function targetArrow(ctx, state, W, H) {
  const ring = nextRing(state);
  const target = ring || { x: 0, y: 60, z: -310 };
  const p = project(state, W, H, target.x, target.y, target.z);
  const cx = W / 2;
  const cy = H * 0.44;
  // Flight-path reticle.
  ctx.strokeStyle = 'rgba(255,244,214,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  const onScreen = p && p.x > 70 && p.x < W - 70 && p.y > 90 && p.y < H - 130;
  if (onScreen) return;
  const bearing = Math.atan2(target.x - state.x, target.z - state.z);
  let rel = bearing - state.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const ax = cx + Math.sin(rel) * 120;
  const ay = cy - Math.cos(rel) * 74;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -18); ctx.lineTo(12, 10); ctx.lineTo(0, 3); ctx.lineTo(-12, 10);
  ctx.closePath();
  ctx.fillStyle = ring ? PALETTE.gold : PALETTE.good;
  ctx.fill();
  ctx.restore();
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff4d6';
  const dist = Math.round(Math.hypot(target.x - state.x, target.z - state.z));
  ctx.fillText(ring ? `RING ${ring.index + 1} · ${dist} m` : `RUNWAY 36 · ${dist} m`, ax, ay + 30);
}

export function drawHud(ctx, state, W, H) {
  if (state.phase === 'title') return;
  objectiveCard(ctx, state);
  statusBars(ctx, state, W);
  compassStrip(ctx, state, W);
  tape(ctx, 16, H * 0.3, H * 0.36, state.knots, 10, 'SPEED', 'kt', 52);
  tape(ctx, W - 90, H * 0.3, H * 0.36, state.y, 25, 'ALT', 'm', null);
  chart(ctx, state, W, H);
  radioLog(ctx, state, W, H);
  targetArrow(ctx, state, W, H);
  // Vertical speed and warnings near the reticle.
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff4d6';
  ctx.fillText(`V/S ${state.verticalSpeed >= 0 ? '+' : ''}${state.verticalSpeed.toFixed(1)} m/s`, W / 2 + 52, H * 0.44 + 5);
  if (state.stalled) {
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.bad;
    ctx.fillText('STALL — NOSE DOWN, POWER ON', W / 2, H * 0.3);
  } else if (state.airborne && state.y < 55 && !state.gearDown) {
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.warn;
    ctx.fillText('GEAR UP — PRESS G BEFORE LANDING', W / 2, H * 0.3);
  }
  if (state.message && state.time < state.messageUntil) {
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,24,36,0.55)';
    const w = ctx.measureText(state.message).width + 44;
    ctx.beginPath();
    ctx.roundRect(W / 2 - w / 2, H * 0.185, w, 48, 12);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(state.message, W / 2, H * 0.185 + 34);
  }
  if (state.paused) {
    ctx.fillStyle = 'rgba(6,14,24,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4d6';
    ctx.fillText('PAUSED — P to resume', W / 2, H / 2);
  }
}

export function drawTitle(ctx, state, W, H) {
  ctx.fillStyle = 'rgba(7,17,30,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = '900 58px Georgia, serif';
  ctx.fillText('Lantern Archipelago', W / 2, H * 0.16);
  ctx.fillStyle = '#fff4d6';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('FESTIVAL AIR-MAIL', W / 2, H * 0.16 + 38);
  ctx.font = '600 16.5px system-ui, sans-serif';
  ctx.fillText('Fly the mail plane over harbour, lighthouse and volcano. Thread six gold rings, mind stall, fuel and hull, land on runway 36.', W / 2, H * 0.16 + 70);
  const cardW = Math.min(360, W * 0.29);
  const cardH = 196;
  const gap = 22;
  const startX = W / 2 - (cardW * 3 + gap * 2) / 2;
  SORTIES.forEach((sortie, i) => {
    const x = startX + i * (cardW + gap);
    const y = H * 0.42;
    const selected = i === state.sortieIndex;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = selected ? 'rgba(20,52,72,0.94)' : 'rgba(10,24,36,0.82)';
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.gold : 'rgba(255,220,150,0.4)';
    ctx.lineWidth = selected ? 3.4 : 1.6;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(`SORTIE ${i + 1} — PRESS ${i + 1}`, x + 20, y + 34);
    ctx.fillStyle = '#fff4d6';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillText(sortie.name, x + 20, y + 66);
    ctx.font = '600 14.5px system-ui, sans-serif';
    wrapText(ctx, sortie.brief, x + 20, y + 94, cardW - 40, 20, 3);
    ctx.font = '700 13.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,244,214,0.88)';
    ctx.fillText(`Wind ${sortie.wind.from}°/${sortie.wind.knots} kt · Fuel ${sortie.fuel} · Par ${Math.floor(sortie.parSeconds / 60)}:${String(sortie.parSeconds % 60).padStart(2, '0')}`, x + 20, y + cardH - 22);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.fillText('Press ENTER to roll — rotate at 65 knots', W / 2, H * 0.42 + cardH + 52);
  ctx.font = '600 15.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,244,214,0.92)';
  ctx.fillText('W/S throttle · ↑/↓ pitch · A/D bank · G gear · F flaps · B brake · C chase/cockpit · M mouse-steer · P pause · R restart', W / 2, H * 0.42 + cardH + 84);
}

export function drawDebrief(ctx, state, W, H) {
  ctx.fillStyle = 'rgba(7,17,30,0.52)';
  ctx.fillRect(0, 0, W, H);
  const w = 560;
  const rows = state.ledger.length;
  const h = 210 + rows * 30;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = '900 34px Georgia, serif';
  ctx.fillText('Sortie Debrief', W / 2, y + 52);
  ctx.fillStyle = '#fff4d6';
  ctx.font = '700 16px system-ui, sans-serif';
  const t = state.touchdown;
  ctx.fillText(
    t ? `${state.sortie.name} · landing ${t.grade} · sink ${t.sink.toFixed(1)} m/s · ${Math.round(t.knots)} kt`
      : state.sortie.name,
    W / 2, y + 82,
  );
  ctx.textAlign = 'left';
  ctx.font = '600 16.5px system-ui, sans-serif';
  state.ledger.forEach((entry, i) => {
    const ry = y + 122 + i * 30;
    ctx.fillStyle = 'rgba(255,244,214,0.94)';
    ctx.fillText(entry.label, x + 42, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`+${entry.points}`, x + w - 42, ry);
    ctx.textAlign = 'left';
  });
  const totalY = y + 122 + rows * 30 + 12;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath();
  ctx.moveTo(x + 42, totalY - 22);
  ctx.lineTo(x + w - 42, totalY - 22);
  ctx.stroke();
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('TOTAL', x + 42, totalY + 8);
  ctx.textAlign = 'right';
  ctx.fillText(String(state.score), x + w - 42, totalY + 8);
  ctx.textAlign = 'center';
  ctx.font = '700 15.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,244,214,0.92)';
  ctx.fillText('ENTER fly again · 1/2/3 choose another sortie · R restart', W / 2, y + h - 24);
}
