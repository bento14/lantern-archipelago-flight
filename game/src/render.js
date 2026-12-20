// render.js — pseudo-3D canvas renderer: sky, sea, islands, town, runway, rings, aircraft.
import { WORLD, PALETTE, clamp, lerp, seeded } from './config.js';
import { ISLANDS, LIGHTHOUSE, VOLCANO, TOWN, THERMALS, terrainHeight } from './world.js';

export function cameraOf(state) {
  if (state.camera === 'cockpit') return { x: state.x, y: state.y + 2.2, z: state.z };
  const back = 30;
  return {
    x: state.x - Math.sin(state.heading) * back,
    y: state.y + 9,
    z: state.z - Math.cos(state.heading) * back,
  };
}

// Project a world point; returns null behind the camera. Roll rotates the world around the horizon.
export function project(state, W, H, x, y, z, clampNear = false) {
  const cam = cameraOf(state);
  const dx = x - cam.x;
  const dz = z - cam.z;
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);
  let fwd = dx * sinH + dz * cosH;
  const right = dx * cosH - dz * sinH;
  if (fwd < 5) {
    if (!clampNear) return null;
    fwd = 5;
  }
  const focal = H * 1.02;
  const horizon = H * 0.46 + state.pitch * focal * 0.62;
  let sx = W / 2 + (right / fwd) * focal;
  let sy = horizon - ((y - cam.y) / fwd) * focal;
  const roll = -state.bank * 0.82;
  const rx = sx - W / 2;
  const ry = sy - horizon;
  sx = W / 2 + rx * Math.cos(roll) - ry * Math.sin(roll);
  sy = horizon + rx * Math.sin(roll) + ry * Math.cos(roll);
  return { x: sx, y: sy, fwd, scale: focal / fwd, horizon };
}

function polygon(ctx, points, fill) {
  if (points.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, state, W, H) {
  const s = state.sortie;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  grad.addColorStop(0, s.skyTop);
  grad.addColorStop(0.55, s.skyMid);
  grad.addColorStop(1, s.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (s.stars) {
    const rand = seeded(31337);
    ctx.fillStyle = 'rgba(255,255,240,0.9)';
    for (let i = 0; i < 190; i++) {
      const x = rand() * W;
      const y = rand() * H * 0.5;
      ctx.globalAlpha = 0.35 + rand() * 0.65;
      ctx.fillRect(x, y, rand() < 0.12 ? 2.4 : 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
  }
  // Sun or moon with a soft halo, fixed to the sortie's hour.
  const sx = s.sun.x * W;
  const sy = s.sun.y * H;
  const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, s.sun.r * 4.2);
  halo.addColorStop(0, 'rgba(255,240,200,0.55)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sx - s.sun.r * 4.2, sy - s.sun.r * 4.2, s.sun.r * 8.4, s.sun.r * 8.4);
  ctx.beginPath();
  ctx.arc(sx, sy, s.sun.r, 0, Math.PI * 2);
  ctx.fillStyle = s.sun.colour;
  ctx.fill();
  if (s.stars) { // crescent shadow for the festival moon
    ctx.beginPath();
    ctx.arc(sx + s.sun.r * 0.42, sy - s.sun.r * 0.2, s.sun.r * 0.86, 0, Math.PI * 2);
    ctx.fillStyle = s.skyTop;
    ctx.fill();
  }
  // Drifting cloud banks, darker and lower in the monsoon.
  const rand = seeded(60606);
  for (let i = 0; i < 11; i++) {
    const cx = ((rand() * 1.3 + state.time * 0.002 * (state.sortie.rain ? 3 : 1)) % 1.3 - 0.15) * W;
    const cy = (0.04 + rand() * 0.2) * H;
    const cw = (56 + rand() * 104) * (state.sortie.rain ? 1.5 : 1);
    ctx.fillStyle = state.sortie.rain ? 'rgba(38,52,66,0.66)' : 'rgba(255,244,226,0.34)';
    for (let puff = 0; puff < 5; puff++) {
      ctx.beginPath();
      ctx.ellipse(cx + (puff - 2) * cw * 0.22, cy + Math.sin(puff * 1.7) * 7, cw * 0.3, cw * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSea(ctx, state, W, H) {
  const s = state.sortie;
  const horizon = H * 0.46 + state.pitch * H * 0.63;
  const grad = ctx.createLinearGradient(0, horizon - 30, 0, H);
  grad.addColorStop(0, s.seaFar);
  grad.addColorStop(0.25, s.sea);
  grad.addColorStop(1, '#08222f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, Math.max(0, horizon - 26), W, H);
  // Sun glitter path and moving wave flecks.
  const rand = seeded(1212);
  ctx.strokeStyle = 'rgba(255,238,196,0.35)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 70; i++) {
    const t = rand();
    const y = horizon + 14 + t * t * (H - horizon);
    const spread = 30 + t * 340;
    const x = s.sun.x * W + (rand() - 0.5) * spread + Math.sin(state.time * 1.4 + i) * 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 12 + rand() * 34 * t, y);
    ctx.stroke();
  }
}

function drawIsland(ctx, state, W, H, isle) {
  const ring = (radiusScale, lift) => {
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + isle.seed) * 0.10 + Math.cos(a * 5 + isle.seed * 2) * 0.06;
      const x = isle.x + Math.sin(a) * isle.r * radiusScale * wobble;
      const z = isle.z + Math.cos(a) * isle.r * radiusScale * wobble;
      const y = Math.max(1.5, terrainHeight(x, z)) + lift;
      const p = project(state, W, H, x, y, z, true);
      pts.push(p);
    }
    return pts;
  };
  polygon(ctx, ring(1.0, 0), state.sortie.sand);
  polygon(ctx, ring(0.88, isle.peak * 0.16), state.sortie.land);
  polygon(ctx, ring(0.58, isle.peak * 0.48), state.sortie.landDark);
  // Field patches, tree clumps and contour shading so low islands read as terrain, not blobs.
  const texture = seeded(isle.seed * 1000 + 17);
  for (let i = 0; i < 46; i++) {
    const a = texture() * Math.PI * 2;
    const d = isle.r * Math.sqrt(texture()) * 0.8;
    const x = isle.x + Math.sin(a) * d;
    const z = isle.z + Math.cos(a) * d;
    if (Math.abs(x) < 70 && Math.abs(z) < 380) continue; // keep the runway strip clear
    const p = project(state, W, H, x, terrainHeight(x, z) + 2, z);
    if (!p || p.fwd > 3600) continue;
    const r = clamp((14 + texture() * 30) * p.scale, 1.5, 26);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.42, texture() * 0.8 - 0.4, 0, Math.PI * 2);
    ctx.fillStyle = texture() < 0.5 ? 'rgba(24,74,42,0.5)' : 'rgba(126,168,84,0.42)';
    ctx.fill();
  }
  const peak = project(state, W, H, isle.x, isle.peak + 4, isle.z);
  const baseL = project(state, W, H, isle.x - isle.r * 0.34, isle.peak * 0.4, isle.z);
  const baseR = project(state, W, H, isle.x + isle.r * 0.34, isle.peak * 0.4, isle.z);
  if (peak && baseL && baseR && peak.fwd < 5200) {
    polygon(ctx, [baseL, peak, baseR], 'rgba(20,60,40,0.55)');
  }
}

function drawTown(ctx, state, W, H) {
  const houses = [...state.town]
    .map((h) => ({ h, p: project(state, W, H, h.x, terrainHeight(h.x, h.z), h.z) }))
    .filter((e) => e.p && e.p.fwd < 4200)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { h, p } of houses) {
    const w = Math.max(2, h.w * p.scale);
    const wallH = Math.max(2, h.h * p.scale);
    const wall = ['#e8dcc4', '#d9b48f', '#b7c9c2', '#e3c9b8'][Math.floor(h.hue * 4) % 4];
    ctx.fillStyle = state.sortie.stars ? '#5a6274' : wall;
    ctx.fillRect(p.x - w / 2, p.y - wallH, w, wallH);
    ctx.beginPath(); // terracotta roof
    ctx.moveTo(p.x - w * 0.62, p.y - wallH);
    ctx.lineTo(p.x, p.y - wallH - w * 0.34);
    ctx.lineTo(p.x + w * 0.62, p.y - wallH);
    ctx.closePath();
    ctx.fillStyle = '#a34a32';
    ctx.fill();
    if (w > 9 && state.sortie.townLights > 0.2) {
      ctx.fillStyle = `rgba(255,205,110,${0.35 + state.sortie.townLights * 0.6})`;
      const cols = Math.max(1, Math.floor(w / 11));
      const rows = Math.max(1, Math.floor(wallH / 13));
      for (let cx = 0; cx < cols; cx++) {
        for (let cy = 0; cy < rows; cy++) {
          if ((cx * 7 + cy * 13 + Math.floor(h.litSeed * 20)) % 3 === 0) continue;
          ctx.fillRect(p.x - w / 2 + 3 + cx * 11, p.y - wallH + 4 + cy * 13, 4.5, 6);
        }
      }
    }
  }
  // Harbour pier with moored boats.
  const pierA = project(state, W, H, TOWN.x - 320, 3, TOWN.z + 300);
  const pierB = project(state, W, H, TOWN.x + 320, 3, TOWN.z + 340);
  if (pierA && pierB) {
    ctx.strokeStyle = '#6b4a33';
    ctx.lineWidth = Math.max(2, 7 * pierA.scale);
    ctx.beginPath(); ctx.moveTo(pierA.x, pierA.y); ctx.lineTo(pierB.x, pierB.y); ctx.stroke();
  }
}

function drawLighthouse(ctx, state, W, H) {
  const baseY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const base = project(state, W, H, LIGHTHOUSE.x, baseY, LIGHTHOUSE.z);
  if (!base || base.fwd > 5200) return;
  const top = project(state, W, H, LIGHTHOUSE.x, baseY + LIGHTHOUSE.height, LIGHTHOUSE.z);
  const wBase = Math.max(3, 15 * base.scale);
  const wTop = Math.max(2, 9 * base.scale);
  for (let i = 0; i < 5; i++) {
    const t0 = i / 5;
    const t1 = (i + 1) / 5;
    const y0 = lerp(base.y, top.y, t0);
    const y1 = lerp(base.y, top.y, t1);
    const wa = lerp(wBase, wTop, t0);
    const wb = lerp(wBase, wTop, t1);
    polygon(ctx, [
      { x: base.x - wa / 2, y: y0 }, { x: base.x + wa / 2, y: y0 },
      { x: top.x + wb / 2, y: y1 }, { x: top.x - wb / 2, y: y1 },
    ], i % 2 ? '#c33d2e' : '#f3ead8');
  }
  ctx.fillStyle = '#22303c';
  ctx.fillRect(top.x - wTop * 0.7, top.y - Math.max(4, 9 * base.scale), wTop * 1.4, Math.max(4, 9 * base.scale));
  // Rotating beam, strongest at midnight and in the monsoon murk.
  const beamAlpha = state.sortie.stars ? 0.34 : state.sortie.rain ? 0.2 : 0.1;
  const angle = state.time * 0.55;
  const beamLen = Math.min(W * 0.42, 340 * base.scale + 120);
  for (const dir of [0, Math.PI]) {
    const a = angle + dir;
    const ex = top.x + Math.cos(a) * beamLen;
    const ey = top.y + Math.sin(a) * beamLen * 0.16;
    const grad = ctx.createLinearGradient(top.x, top.y, ex, ey);
    grad.addColorStop(0, `rgba(255,240,190,${beamAlpha})`);
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(ex, ey - beamLen * 0.055);
    ctx.lineTo(ex, ey + beamLen * 0.055);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(top.x, top.y - 2, Math.max(2.5, 5 * base.scale), 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9a8';
  ctx.fill();
}

function drawVolcano(ctx, state, W, H) {
  const peak = project(state, W, H, VOLCANO.x, VOLCANO.height + 6, VOLCANO.z);
  if (!peak || peak.fwd > 5600) return;
  // Crater glow and a lazy smoke plume bending with the wind.
  ctx.beginPath();
  ctx.ellipse(peak.x, peak.y, Math.max(4, 34 * peak.scale), Math.max(2, 10 * peak.scale), 0, 0, Math.PI * 2);
  ctx.fillStyle = state.sortie.stars ? '#ff7a3c' : '#8a4a34';
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const t = (i + (state.time * 0.24) % 1) / 9;
    const x = peak.x + t * 130 * peak.scale * 3 + Math.sin(state.time + i) * 4;
    const y = peak.y - t * 190 * peak.scale * 3;
    const r = (10 + t * 46) * Math.max(0.4, peak.scale * 2.2);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(226,222,216,${0.34 - t * 0.26})`;
    ctx.fill();
  }
}

function drawRunway(ctx, state, W, H) {
  const r = WORLD.runway;
  const corners = [
    [-r.width / 2, -r.length / 2], [r.width / 2, -r.length / 2],
    [r.width / 2, r.length / 2], [-r.width / 2, r.length / 2],
  ].map(([x, z]) => project(state, W, H, x, 0.4, z, true));
  polygon(ctx, corners, '#2c343c');
  const inner = [
    [-r.width / 2 + 2, -r.length / 2 + 4], [r.width / 2 - 2, -r.length / 2 + 4],
    [r.width / 2 - 2, r.length / 2 - 4], [-r.width / 2 + 2, r.length / 2 - 4],
  ].map(([x, z]) => project(state, W, H, x, 0.6, z, true));
  polygon(ctx, inner, '#39434d');
  // Threshold piano keys, centreline dashes and the big 36.
  ctx.fillStyle = '#f4f1e6';
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = project(state, W, H, i * 4.2, 0.8, -r.length / 2 + 12, true);
    const b = project(state, W, H, i * 4.2 + 2.2, 0.8, -r.length / 2 + 52, true);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(1.5, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
  }
  for (let z = -r.length / 2 + 80; z < r.length / 2 - 30; z += 64) {
    const a = project(state, W, H, -0.9, 0.8, z, true);
    const b = project(state, W, H, 0.9, 0.8, z + 34, true);
    if (a && b && a.fwd > 6) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = 'rgba(244,241,230,0.9)';
      ctx.lineWidth = Math.max(1, 1.8 * a.scale);
      ctx.stroke();
    }
  }
  const num = project(state, W, H, 0, 1, -r.length / 2 + 96);
  if (num && num.fwd > 40 && num.fwd < 1600) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.42);
    ctx.font = `700 ${clamp(44 * num.scale, 8, 74)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(244,241,230,0.92)';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Sequenced approach lights running south from the threshold, then edge lights and PAPI.
  for (let i = 1; i <= 7; i++) {
    const p = project(state, W, H, 0, 1.4, -r.length / 2 - i * 46);
    if (!p || p.fwd > 2600) continue;
    const flashOn = Math.floor(state.time * 2.2 + i) % 7 === 0;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp((flashOn ? 5 : 3) * p.scale, 1.6, 8), 0, Math.PI * 2);
    ctx.fillStyle = flashOn ? '#ffffff' : '#ffd97a';
    ctx.fill();
  }
  // PAPI: white/white is high, red/red is low, split is on glide.
  for (let z = -r.length / 2; z <= r.length / 2; z += 52) {
    for (const side of [-1, 1]) {
      const p = project(state, W, H, side * (r.width / 2 + 3), 1.2, z);
      if (!p || p.fwd > 2400) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1.2, 5), 0, Math.PI * 2);
      ctx.fillStyle = '#ffe6a3';
      ctx.fill();
    }
  }
  const glide = state.y / Math.max(60, Math.hypot(state.x, state.z + r.length / 2));
  for (let i = 0; i < 4; i++) {
    const p = project(state, W, H, -r.width / 2 - 12 - i * 5, 1.6, -r.length / 2 + 130);
    if (!p || p.fwd > 2400) continue;
    const white = glide > 0.055 + i * 0.012;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(3.4 * p.scale, 1.6, 7), 0, Math.PI * 2);
    ctx.fillStyle = white ? '#ffffff' : '#ff4b3e';
    ctx.fill();
  }
  // Windsock streaming away from the wind.
  const sockBase = project(state, W, H, r.width / 2 + 26, 0, -r.length / 2 + 150);
  if (sockBase && sockBase.fwd < 2000) {
    const topY = sockBase.y - clamp(26 * sockBase.scale, 6, 60);
    ctx.strokeStyle = '#d8dee2';
    ctx.lineWidth = Math.max(1.4, 2 * sockBase.scale);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockBase.x, topY); ctx.stroke();
    const stream = clamp(state.windKnots / 22, 0.25, 1);
    const len = clamp(34 * sockBase.scale, 8, 70) * stream;
    const droop = (1 - stream) * len * 0.55;
    ctx.beginPath();
    ctx.moveTo(sockBase.x, topY);
    ctx.lineTo(sockBase.x + len, topY + droop);
    ctx.lineTo(sockBase.x, topY + clamp(7 * sockBase.scale, 2, 14));
    ctx.closePath();
    ctx.fillStyle = '#f2762e';
    ctx.fill();
  }
}

function drawRings(ctx, state, W, H) {
  const next = state.rings.find((r) => !r.taken);
  const sorted = [...state.rings]
    .map((ring) => ({ ring, p: project(state, W, H, ring.x, ring.y, ring.z) }))
    .filter((e) => e.p)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { ring, p } of sorted) {
    const radius = ring.radius * p.scale;
    if (radius < 3) continue;
    const isNext = ring === next;
    const pulse = isNext ? 1 + Math.sin(state.time * 4) * 0.045 : 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.94);
    ctx.beginPath();
    ctx.arc(0, 0, radius * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = ring.taken ? 'rgba(110,220,200,0.4)' : isNext ? PALETTE.gold : 'rgba(255,207,77,0.62)';
    ctx.lineWidth = clamp(radius * 0.075, 2, 15);
    ctx.shadowColor = 'rgba(255,190,60,0.85)';
    ctx.shadowBlur = isNext ? 26 : 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Dashed clean-centre guide: fly through this and the combo grows.
    ctx.beginPath();
    ctx.arc(0, 0, radius * WORLD.cleanCentre * pulse, 0, Math.PI * 2);
    ctx.setLineDash([radius * 0.14, radius * 0.1]);
    ctx.strokeStyle = ring.taken ? 'rgba(110,220,200,0.35)' : 'rgba(255,244,214,0.95)';
    ctx.lineWidth = clamp(radius * 0.03, 1.2, 5);
    ctx.stroke();
    ctx.setLineDash([]);
    // Lantern beads around the rim.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + state.time * 0.25;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * radius * pulse, Math.sin(a) * radius * pulse, clamp(radius * 0.045, 1.4, 6), 0, Math.PI * 2);
      ctx.fillStyle = ring.taken ? '#8fe3cf' : '#ffdf8a';
      ctx.fill();
    }
    ctx.restore();
    ctx.font = `700 ${clamp(radius * 0.34, 10, 34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = ring.taken ? 'rgba(160,240,220,0.8)' : '#fff4d6';
    ctx.fillText(ring.taken ? '✓' : String(ring.index + 1), p.x, p.y + clamp(radius * 0.12, 4, 12));
    if (isNext && p.fwd > 120) {
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,244,214,0.92)';
      ctx.fillText(`${Math.round(p.fwd)} m`, p.x, p.y + radius + 20);
    }
  }
}

function drawDressing(ctx, state, W, H) {
  // Thermals as rising spiral ribbons.
  for (const t of THERMALS) {
    const base = project(state, W, H, t.x, 10, t.z);
    if (!base || base.fwd > 3000) continue;
    ctx.strokeStyle = 'rgba(255,244,214,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const f = i / 40;
      const a = f * Math.PI * 5 + state.time * 1.6;
      const p = project(state, W, H, t.x + Math.cos(a) * t.r * 0.4, 10 + f * 300, t.z + Math.sin(a) * t.r * 0.4);
      if (!p) continue;
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  // Palms: leaning trunk, five fronds, coconuts for the close ones.
  const palms = state.palms
    .map((palm) => ({ palm, p: project(state, W, H, palm.x, terrainHeight(palm.x, palm.z), palm.z) }))
    .filter((e) => e.p && e.p.fwd > 30 && e.p.fwd < 1900)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { palm, p } of palms) {
    const h = palm.h * p.scale;
    if (h < 3) continue;
    const topX = p.x + palm.lean * h;
    const topY = p.y - h;
    ctx.strokeStyle = '#6d4c2f';
    ctx.lineWidth = clamp(1.8 * p.scale, 1, 4);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(p.x + palm.lean * h * 0.4, p.y - h * 0.6, topX, topY);
    ctx.stroke();
    ctx.strokeStyle = state.sortie.stars ? '#14532d' : '#2e7d46';
    ctx.lineWidth = clamp(1.5 * p.scale, 1, 3.4);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + palm.phase;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(a) * h * 0.42, topY - h * 0.2,
        topX + Math.cos(a) * h * 0.62, topY + h * 0.12,
      );
      ctx.stroke();
    }
  }
  // Festival lanterns glowing on the water and over the harbour string.
  for (const lantern of state.lanterns) {
    const bob = Math.sin(state.time * 1.3 + lantern.phase) * 1.2;
    const p = project(state, W, H, lantern.x, lantern.y + bob, lantern.z);
    if (!p || p.fwd > 3400) continue;
    const r = clamp(3.6 * p.scale, 1.3, 7);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
    glow.addColorStop(0, 'rgba(255,196,92,0.85)');
    glow.addColorStop(1, 'rgba(255,196,92,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - r * 3.4, p.y - r * 3.4, r * 6.8, r * 6.8);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.78, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = lantern.warm > 0.6 ? '#ffb454' : '#ff8a5c';
    ctx.fill();
  }
}

function drawRain(ctx, state, W, H) {
  if (!state.sortie.rain) return;
  ctx.strokeStyle = 'rgba(205,225,238,0.5)';
  ctx.lineWidth = 1.3;
  const slant = state.bank * 90 + 26;
  ctx.beginPath();
  for (let i = 0; i < 170; i++) {
    const seedX = (i * 173.3) % W;
    const speed = 620 + (i % 7) * 90;
    const y = ((i * 291.7 + state.time * speed) % (H + 60)) - 30;
    const x = (seedX + state.time * slant * 2) % W;
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant * 0.045, y + 21);
  }
  ctx.stroke();
  // Squall veil: the far islands fade into grey.
  ctx.fillStyle = 'rgba(140,160,172,0.13)';
  ctx.fillRect(0, 0, W, H * 0.62);
}

// The festival air-mail plane from behind: saffron spine, teal wings, glowing lantern pods.
export function drawPlaneChase(ctx, state, W, H) {
  const cx = W / 2;
  const cy = H * 0.62 + Math.sin(state.time * 2.1) * 2;
  const span = Math.min(W * 0.46, 560);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.bank * 0.9);
  const wingY = span * 0.015;
  // Main wing with dihedral and striped tips.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * span * 0.05, wingY);
    ctx.lineTo(side * span * 0.5, wingY - span * 0.055);
    ctx.lineTo(side * span * 0.5, wingY - span * 0.012);
    ctx.lineTo(side * span * 0.06, wingY + span * 0.045);
    ctx.closePath();
    ctx.fillStyle = PALETTE.teal;
    ctx.fill();
    ctx.fillStyle = PALETTE.saffron;
    ctx.fillRect(side > 0 ? span * 0.462 : -span * 0.5, wingY - span * 0.05, span * 0.038, span * 0.036);
    // Lantern pod under each wing, lit for the festival run.
    const podX = side * span * 0.3;
    const podY = wingY + span * 0.055;
    const glow = ctx.createRadialGradient(podX, podY, 0, podX, podY, span * 0.07);
    glow.addColorStop(0, 'rgba(255,196,92,0.9)');
    glow.addColorStop(1, 'rgba(255,196,92,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(podX - span * 0.07, podY - span * 0.07, span * 0.14, span * 0.14);
    ctx.beginPath();
    ctx.ellipse(podX, podY, span * 0.02, span * 0.028, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb454';
    ctx.fill();
    // Navigation lights: red left, green right.
    ctx.beginPath();
    ctx.arc(side * span * 0.5, wingY - span * 0.033, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff4b3e' : '#3ee06f';
    ctx.fill();
  }
  // Fuselage, canopy and tail.
  ctx.beginPath();
  ctx.ellipse(0, span * 0.01, span * 0.062, span * 0.105, 0, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.saffron;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -span * 0.035, span * 0.045, span * 0.055, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#bfe3ea';
  ctx.fill();
  ctx.strokeStyle = PALETTE.tealDark;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath(); // vertical fin with lantern emblem
  ctx.moveTo(-span * 0.012, span * 0.075);
  ctx.lineTo(0, -span * 0.055);
  ctx.lineTo(span * 0.012, span * 0.075);
  ctx.closePath();
  ctx.fillStyle = PALETTE.teal;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, span * 0.018, span * 0.016, 0, Math.PI * 2);
  ctx.fillStyle = '#ffcf4d';
  ctx.fill();
  for (const side of [-1, 1]) { // tailplane
    ctx.beginPath();
    ctx.moveTo(side * span * 0.02, span * 0.085);
    ctx.lineTo(side * span * 0.17, span * 0.062);
    ctx.lineTo(side * span * 0.17, span * 0.088);
    ctx.lineTo(side * span * 0.02, span * 0.108);
    ctx.closePath();
    ctx.fillStyle = PALETTE.teal;
    ctx.fill();
  }
  // Propeller blur ahead of the nose and the mail sack strapped behind the canopy.
  ctx.beginPath();
  ctx.ellipse(0, -span * 0.085, span * 0.115, span * 0.02, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230,238,240,0.28)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, span * 0.062, span * 0.038, span * 0.03, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a5a34';
  ctx.fill();
  ctx.fillStyle = '#fff4d6';
  ctx.font = `700 ${span * 0.026}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, span * 0.072);
  if (state.gearDown) {
    ctx.strokeStyle = '#22303c';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * span * 0.07, span * 0.06);
      ctx.lineTo(side * span * 0.09, span * 0.125);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * span * 0.09, span * 0.135, span * 0.016, span * 0.024, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#141c22';
      ctx.fill();
    }
  }
  if (state.flaps) {
    ctx.fillStyle = 'rgba(242,165,65,0.9)';
    for (const side of [-1, 1]) {
      ctx.fillRect(side > 0 ? span * 0.1 : -span * 0.3, wingY + span * 0.038, span * 0.2, span * 0.02);
    }
  }
  ctx.restore();
}

// Lit cockpit: glareshield, six-pack gauges, yoke that moves with your inputs.
export function drawCockpit(ctx, state, W, H) {
  const panelY = H * 0.74;
  ctx.save();
  // Windshield pillars and centre post.
  ctx.fillStyle = 'rgba(16,28,38,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.3); ctx.lineTo(W * 0.09, panelY); ctx.lineTo(W * 0.16, H);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, H); ctx.lineTo(W, H * 0.3); ctx.lineTo(W * 0.91, panelY); ctx.lineTo(W * 0.84, H);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(W / 2 - 5, H * 0.1, 10, panelY - H * 0.1);
  // Instrument panel.
  const grad = ctx.createLinearGradient(0, panelY, 0, H);
  grad.addColorStop(0, '#24313d');
  grad.addColorStop(1, '#101a23');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(W * 0.06, H);
  ctx.lineTo(W * 0.1, panelY);
  ctx.quadraticCurveTo(W / 2, panelY - H * 0.045, W * 0.9, panelY);
  ctx.lineTo(W * 0.94, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Gauges: airspeed, attitude, altimeter, heading, vertical speed, fuel.
  const gauges = [
    { label: 'KNOTS', value: state.knots / 200, text: String(Math.round(state.knots)) },
    { label: 'ATTITUDE', value: 0.5 + state.bank * 0.4, text: `${Math.round(state.pitch * 57)}°` },
    { label: 'ALT m', value: state.y / 650, text: String(Math.round(state.y)) },
    { label: 'HDG', value: ((state.heading * 180) / Math.PI % 360 + 360) % 360 / 360, text: String(Math.round(((state.heading * 180) / Math.PI % 360 + 360) % 360)).padStart(3, '0') },
    { label: 'V/S', value: 0.5 + clamp(state.verticalSpeed / 24, -0.5, 0.5), text: state.verticalSpeed.toFixed(1) },
    { label: 'FUEL', value: state.fuel / 100, text: String(Math.round(state.fuel)) },
  ];
  const gaugeR = Math.min(W * 0.045, 54);
  gauges.forEach((gauge, i) => {
    const gx = W * (0.24 + i * 0.104);
    const gy = panelY + H * 0.085;
    ctx.beginPath();
    ctx.arc(gx, gy, gaugeR, 0, Math.PI * 2);
    ctx.fillStyle = '#0b141c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,150,0.75)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (let tick = 0; tick < 9; tick++) {
      const a = Math.PI * 0.75 + (tick / 8) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * gaugeR * 0.8, gy + Math.sin(a) * gaugeR * 0.8);
      ctx.lineTo(gx + Math.cos(a) * gaugeR * 0.94, gy + Math.sin(a) * gaugeR * 0.94);
      ctx.strokeStyle = 'rgba(255,244,214,0.8)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + clamp(gauge.value, 0, 1) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(needle) * gaugeR * 0.78, gy + Math.sin(needle) * gaugeR * 0.78);
    ctx.strokeStyle = '#ffcf4d';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff4d6';
    ctx.font = `700 ${gaugeR * 0.34}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(gauge.text, gx, gy + gaugeR * 0.52);
    ctx.font = `600 ${gaugeR * 0.24}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,244,214,0.72)';
    ctx.fillText(gauge.label, gx, gy - gaugeR * 0.42);
  });
  // Warning lamps and gear lights.
  const lamps = [
    { label: 'STALL', on: state.stalled, colour: '#ff4b3e' },
    { label: 'GEAR', on: state.gearDown, colour: '#3ee06f' },
    { label: 'FLAP', on: state.flaps, colour: '#ffcf4d' },
    { label: 'FUEL', on: state.fuel < 18, colour: '#ffb454' },
  ];
  lamps.forEach((lamp, i) => {
    const lx = W * (0.36 + i * 0.09);
    const ly = panelY + H * 0.185;
    ctx.fillStyle = lamp.on ? lamp.colour : 'rgba(70,84,96,0.7)';
    ctx.beginPath();
    ctx.roundRect(lx - 30, ly - 12, 60, 24, 5);
    ctx.fill();
    ctx.fillStyle = lamp.on ? '#10202e' : 'rgba(255,244,214,0.55)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lamp.label, lx, ly + 4);
  });
  // Yoke following bank and pitch.
  const yokeX = W / 2 + state.bank * W * 0.05;
  const yokeY = H * 0.93 - state.pitch * H * 0.06;
  ctx.strokeStyle = '#0b141c';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(W / 2, H);
  ctx.lineTo(yokeX, yokeY);
  ctx.stroke();
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(state.bank * 0.8);
  ctx.strokeStyle = '#1c2a36';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(0, 0, W * 0.055, Math.PI * 0.08, Math.PI * 0.92, true);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.saffron;
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

export function renderWorld(ctx, state, W, H) {
  drawSky(ctx, state, W, H);
  drawSea(ctx, state, W, H);
  const islands = [...ISLANDS]
    .map((isle) => ({ isle, d: Math.hypot(isle.x - state.x, isle.z - state.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { isle } of islands) drawIsland(ctx, state, W, H, isle);
  drawTown(ctx, state, W, H);
  drawVolcano(ctx, state, W, H);
  drawLighthouse(ctx, state, W, H);
  drawRunway(ctx, state, W, H);
  drawDressing(ctx, state, W, H);
  drawRings(ctx, state, W, H);
  drawRain(ctx, state, W, H);
  if (state.camera === 'cockpit') drawCockpit(ctx, state, W, H);
  else drawPlaneChase(ctx, state, W, H);
}
