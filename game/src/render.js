// Rendering: a hand-rolled projected world on one canvas. Terrain mesh,
// sea, harbour town, lighthouse, gold rings, the aircraft in chase view
// and a lit cockpit — everything drawn by code, no image assets.

import { SKY_STOPS, WORLD, clamp, lerp } from "./config.js";
import { DRESSING, LIGHTHOUSE, VOLCANO, heightAt, makeRng } from "./world.js";
import { currentRing } from "./state.js";

export function skyAt(t) {
  let a = SKY_STOPS[0];
  let b = SKY_STOPS[SKY_STOPS.length - 1];
  for (let i = 0; i < SKY_STOPS.length - 1; i++) {
    if (t >= SKY_STOPS[i].t && t <= SKY_STOPS[i + 1].t) {
      a = SKY_STOPS[i];
      b = SKY_STOPS[i + 1];
      break;
    }
  }
  const f = (t - a.t) / Math.max(0.0001, b.t - a.t);
  const mix = (ca, cb) => ca.map((v, i) => Math.round(lerp(v, cb[i], f)));
  return { top: mix(a.top, b.top), mid: mix(a.mid, b.mid), low: mix(a.low, b.low), sun: mix(a.sun, b.sun) };
}

export function daylight(t) {
  // 0 at midnight, 1 at noon — drives terrain brightness and lamps.
  return clamp(Math.sin(((t - 0.25) / 0.5) * Math.PI), 0.06, 1);
}

const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const shade = (c, f) => c.map((v) => clamp(Math.round(v * f), 0, 255));

// Fixed cloud field and star field, generated once.
const rng = makeRng(777);
const CLOUDS = Array.from({ length: 70 }, () => ({
  x: (rng() - 0.5) * 9000,
  y: 620 + rng() * 520,
  z: (rng() - 0.5) * 9000,
  s: 160 + rng() * 340,
  drift: 2 + rng() * 5,
}));
const STARS = Array.from({ length: 260 }, () => ({
  a: rng() * Math.PI * 2,
  e: Math.asin(rng() * 0.98),
  s: 0.6 + rng() * 1.7,
  tw: rng() * 6.28,
}));
const BIRDS = Array.from({ length: 14 }, (_, i) => ({
  cx: 900 + (i % 5) * 260,
  cz: 700 + Math.floor(i / 5) * 420,
  r: 120 + (i % 4) * 55,
  h: 240 + (i % 3) * 60,
  phase: i * 1.7,
}));

// Camera + projection. Returns a project(x,y,z) -> {x,y,depth,scale}|null.
export function makeCamera(state, W, H) {
  const chase = state.camera === "chase";
  const heading = state.heading;
  const pitch = chase ? state.pitch * 0.5 : state.pitch * 0.92;
  const bank = chase ? state.bank * 0.42 : state.bank * 0.85;
  const fwd = [
    Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(heading) * Math.cos(pitch),
  ];
  const right = [Math.cos(heading), 0, -Math.sin(heading)];
  const up = [
    -Math.sin(heading) * Math.sin(pitch),
    Math.cos(pitch),
    -Math.cos(heading) * Math.sin(pitch),
  ];
  const back = chase ? 34 : -2;
  const lift = chase ? 10.5 : 1.6;
  const shakeX = state.shake ? (Math.random() - 0.5) * state.shake * 7 : 0;
  const shakeY = state.shake ? (Math.random() - 0.5) * state.shake * 7 : 0;
  const cam = {
    x: state.x - fwd[0] * back,
    y: state.y - fwd[1] * back + lift,
    z: state.z - fwd[2] * back,
  };
  const focal = H * 0.92;
  const cosB = Math.cos(-bank);
  const sinB = Math.sin(-bank);

  function project(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (cz < 6) return null;
    const cx = dx * right[0] + dy * right[1] + dz * right[2];
    const cy = dx * up[0] + dy * up[1] + dz * up[2];
    let sx = (cx / cz) * focal;
    let sy = -(cy / cz) * focal;
    const rx = sx * cosB - sy * sinB;
    const ry = sx * sinB + sy * cosB;
    return {
      x: W / 2 + rx + shakeX,
      y: H / 2 + ry + shakeY,
      depth: cz,
      scale: focal / cz,
    };
  }
  return { project, cam, heading, pitch, bank };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function terrainColor(h, cellHash, day, mission) {
  let c;
  if (h < 1.5) c = cellHash > 0.5 ? [30, 102, 134] : [27, 97, 129]; // sea, near-flat
  else if (h < 8) c = [222, 198, 142];                  // sand
  else if (h < 55) c = cellHash > 0.5 ? [104, 168, 84] : [86, 150, 78]; // patchwork fields
  else if (h < 150) c = [58, 122, 70];                  // forest slopes
  else if (h < 375) c = [104, 100, 96];                 // rock
  else c = [232, 236, 242];                             // snowcap, peaks only
  if (mission.rain > 0.4) c = shade(c, 0.72);
  return shade(c, 0.32 + day * 0.78);
}

function drawSky(ctx, state, W, H, cam) {
  const sky = skyAt(state.mission.timeOfDay);
  if (state.mission.rain > 0.4) {
    // Monsoon overcast: pull every stop toward storm grey.
    for (const key of ["top", "mid", "low"]) {
      sky[key] = sky[key].map((v, i) => Math.round(lerp(v, [92, 102, 118][i], 0.55)));
    }
  }
  const day = daylight(state.mission.timeOfDay);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, rgb(sky.top));
  grad.addColorStop(0.52, rgb(sky.mid));
  grad.addColorStop(0.78, rgb(sky.low));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Stars fade in as daylight dies.
  if (day < 0.55) {
    ctx.fillStyle = "#ffffff";
    for (const star of STARS) {
      let az = star.a - cam.heading;
      while (az > Math.PI) az -= Math.PI * 2;
      while (az < -Math.PI) az += Math.PI * 2;
      if (Math.abs(az) > 1.2) continue;
      const sx = W / 2 + Math.tan(az) * H * 0.92;
      const sy = H / 2 - Math.tan(star.e - cam.pitch) * H * 0.92;
      if (sy < 0 || sy > H * 0.75) continue;
      const tw = 0.55 + 0.45 * Math.sin(state.clock * 2 + star.tw);
      ctx.globalAlpha = (0.55 - day) * 1.7 * tw;
      ctx.fillRect(sx, sy, star.s, star.s);
    }
    ctx.globalAlpha = 1;
  }

  // Sun (or moon) placed by time of day, east at dawn, west at dusk.
  const t = state.mission.timeOfDay;
  const sunAz = (t - 0.25) * Math.PI * 2; // 0.25 dawn east-ish, 0.75 dusk
  const sunEl = Math.sin(((t - 0.25) / 0.5) * Math.PI) * 0.85;
  let rel = sunAz - cam.heading + Math.PI / 2;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.25) {
    const sx = W / 2 + Math.tan(rel) * H * 0.92;
    const sy = H / 2 - Math.tan(clamp(sunEl, -0.12, 1.2) - cam.pitch) * H * 0.92;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.34);
    glow.addColorStop(0, rgb(sky.sun, 0.95));
    glow.addColorStop(0.12, rgb(sky.sun, 0.55));
    glow.addColorStop(1, rgb(sky.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sx - H * 0.34, sy - H * 0.34, H * 0.68, H * 0.68);
    ctx.beginPath();
    ctx.arc(sx, sy, day < 0.2 ? 17 : 26, 0, Math.PI * 2);
    ctx.fillStyle = rgb(sky.sun);
    ctx.fill();
    if (day < 0.2) { // moon crescent shadow
      ctx.beginPath();
      ctx.arc(sx + 8, sy - 5, 15, 0, Math.PI * 2);
      ctx.fillStyle = rgb(sky.top, 0.9);
      ctx.fill();
    }
  }
  return { sky, day };
}

function drawTerrain(ctx, state, W, H, cam, day) {
  const step = 125;
  const extent = 3000;
  const cx = Math.round(state.x / step) * step;
  const cz = Math.round(state.z / step) * step;
  const quads = [];
  const fog = state.mission.fog;
  const sky = skyAt(state.mission.timeOfDay);

  for (let gx = cx - extent; gx < cx + extent; gx += step) {
    for (let gz = cz - extent; gz < cz + extent; gz += step) {
      const corners = [
        [gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step],
      ].map(([x, z]) => {
        const h = Math.max(heightAt(x, z), 0);
        return { x, z, h, p: cam.project(x, h, z) };
      });
      if (corners.some((c) => !c.p)) continue;
      const depth = corners.reduce((s, c) => s + c.p.depth, 0) / 4;
      if (depth > 5600) continue;
      const hAvg = corners.reduce((s, c) => s + c.h, 0) / 4;
      const hash = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233)) % 1;
      quads.push({ corners, depth, hAvg, hash, gx, gz });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    let c = terrainColor(q.hAvg, q.hash, day, state.mission);
    // Ember Peak's basalt cone and lava seam.
    const dv = Math.hypot(q.gx - VOLCANO.x, q.gz - VOLCANO.z);
    if (dv < 520 && q.hAvg > 200) {
      c = shade([74, 62, 66], 0.35 + day * 0.75);
      if (dv < 190 && q.hAvg > 330) {
        const pulse = 0.75 + 0.25 * Math.sin(state.clock * 2.2 + q.hash * 9);
        c = [Math.round(235 * pulse), Math.round(96 * pulse), 34];
      }
    }
    // Sea glitter: brighten random wave cells near the sun path.
    if (q.hAvg < 1.5) {
      const sparkle = Math.sin(state.clock * 1.7 + q.hash * 40 + q.gx * 0.01);
      if (sparkle > 0.86) c = shade(c, 1.35);
    }
    const fogF = clamp((q.depth / 5600) * (0.35 + fog * 1.5), 0, 0.92);
    c = c.map((v, i) => Math.round(lerp(v, sky.low[i], fogF)));
    poly(ctx, q.corners.map((k) => k.p), rgb(c));
  }
}

function drawRunway(ctx, state, cam, day) {
  const hw = WORLD.runwayHalfWidth;
  const hl = WORLD.runwayHalfLength;
  const y = 6.4;
  const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]
    .map(([x, z]) => cam.project(x, y, z));
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, rgb(shade([52, 54, 60], 0.35 + day * 0.8)));

  // Threshold bars, centreline dashes, touchdown markers, "36".
  ctx.fillStyle = `rgba(245,245,240,${0.35 + day * 0.6})`;
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = cam.project(i * 5.4 - 1.6, y + 0.2, -hl + 14);
    const b = cam.project(i * 5.4 + 1.6, y + 0.2, -hl + 74);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(1.5, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
  }
  for (let z = -hl + 110; z < hl - 40; z += 90) {
    const a = cam.project(-1.1, y + 0.2, z);
    const b = cam.project(1.1, y + 0.2, z + 46);
    if (a && b) poly(ctx, [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], ctx.fillStyle);
  }
  const num = cam.project(0, y + 0.3, -hl + 130);
  if (num && num.depth < 1600) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.rotate(-cam.bank);
    ctx.font = `700 ${Math.max(9, num.scale * 30)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("36", 0, 0);
    ctx.restore();
  }

  // Edge lights + approach strobes, brighter as daylight dies.
  const lampAlpha = clamp(1.15 - day, 0.25, 1);
  for (let z = -hl; z <= hl; z += 92) {
    for (const side of [-1, 1]) {
      const p = cam.project(side * (hw + 4), y + 1.6, z);
      if (!p || p.depth > 3200) continue;
      const r = clamp(p.scale * 1.5, 1, 5);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
      glow.addColorStop(0, `rgba(255,214,120,${lampAlpha})`);
      glow.addColorStop(1, "rgba(255,214,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI lights beside the touchdown zone: two red, two white = on slope.
  for (let i = 0; i < 4; i++) {
    const p = cam.project(-hw - 14 - i * 7, y + 1.4, -hl + 210);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 1.6, 1.2, 5), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? "#ff5040" : "#fff6e0";
    ctx.fill();
  }
  // Windsocks at both ends, streaming with the living wind.
  for (const z of [-hl + 60, hl - 60]) {
    const base = cam.project(hw + 26, y, z);
    const top = cam.project(hw + 26, y + 13, z);
    if (!base || !top) continue;
    ctx.strokeStyle = "rgba(230,230,230,0.85)";
    ctx.lineWidth = Math.max(1, top.scale * 0.5);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const windRad = ((state.windNow.from + 180) * Math.PI) / 180;
    const tip = cam.project(
      hw + 26 + Math.sin(windRad) * 11,
      y + 12 - Math.max(0, 6 - state.windNow.knots) * 0.5,
      z + Math.cos(windRad) * 11,
    );
    if (tip) {
      ctx.strokeStyle = "#ff7a3c";
      ctx.lineWidth = Math.max(1.6, top.scale * 1.5);
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
    }
  }
}

function drawDressing(ctx, state, cam, day) {
  const items = [];
  for (const t of DRESSING.trees) items.push({ kind: "tree", ...t });
  for (const h of DRESSING.houses) items.push({ kind: "house", ...h });
  for (const b of DRESSING.boats) items.push({ kind: "boat", ...b });
  const projected = [];
  for (const item of items) {
    const p = cam.project(item.x, item.h ?? 0, item.z);
    if (!p || p.depth > 3400) continue;
    projected.push({ item, p });
  }
  projected.sort((a, b) => b.p.depth - a.p.depth);

  for (const { item, p } of projected) {
    if (item.kind === "tree") {
      const hgt = p.scale * 17 * item.s;
      if (hgt < 2) continue;
      const wdt = hgt * 0.42;
      ctx.fillStyle = rgb(shade([34, 92, 52], 0.3 + day * 0.85));
      ctx.beginPath();
      ctx.moveTo(p.x + item.lean * hgt, p.y - hgt);
      ctx.lineTo(p.x - wdt, p.y);
      ctx.lineTo(p.x + wdt, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgb(shade([52, 128, 66], 0.3 + day * 0.85));
      ctx.beginPath();
      ctx.moveTo(p.x + item.lean * hgt, p.y - hgt);
      ctx.lineTo(p.x, p.y - hgt * 0.25);
      ctx.lineTo(p.x + wdt, p.y);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === "house") {
      const w = p.scale * item.w;
      const tall = p.scale * item.tall;
      if (w < 2) continue;
      const wall = shade([232, 214, 188], (0.35 + day * 0.75) * (0.85 + item.hue * 0.3));
      ctx.fillStyle = rgb(wall);
      ctx.fillRect(p.x - w / 2, p.y - tall, w, tall);
      const roof = shade(item.hue > 0.5 ? [178, 74, 52] : [96, 110, 128], 0.35 + day * 0.8);
      ctx.fillStyle = rgb(roof);
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - tall);
      ctx.lineTo(p.x, p.y - tall - w * 0.34);
      ctx.lineTo(p.x + w * 0.62, p.y - tall);
      ctx.closePath();
      ctx.fill();
      if (day < 0.62 && w > 7) {
        ctx.fillStyle = `rgba(255,196,92,${0.95 - day})`;
        const ww = Math.max(1.4, w * 0.13);
        ctx.fillRect(p.x - w * 0.3, p.y - tall * 0.68, ww, ww * 1.3);
        ctx.fillRect(p.x + w * 0.14, p.y - tall * 0.68, ww, ww * 1.3);
        ctx.fillRect(p.x - w * 0.08, p.y - tall * 0.34, ww, ww * 1.3);
      }
    } else {
      const w = p.scale * 22;
      if (w < 2) continue;
      const bob = Math.sin(state.clock * 1.3 + item.bob) * p.scale * 0.7;
      ctx.fillStyle = rgb(shade(item.hue > 0.5 ? [196, 84, 60] : [64, 110, 150], 0.35 + day * 0.8));
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y + bob);
      ctx.lineTo(p.x + w / 2, p.y + bob);
      ctx.lineTo(p.x + w * 0.32, p.y + bob + w * 0.2);
      ctx.lineTo(p.x - w * 0.32, p.y + bob + w * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(240,240,235,${0.3 + day * 0.6})`;
      ctx.lineWidth = Math.max(1, p.scale * 0.5);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + bob);
      ctx.lineTo(p.x, p.y + bob - w * 0.85);
      ctx.lineTo(p.x + w * 0.34, p.y + bob - w * 0.08);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Festival lanterns: warm paper globes that own the night shots.
  for (const l of DRESSING.lanterns) {
    const sway = Math.sin(state.clock * 1.6 + l.phase) * 1.6;
    const p = cam.project(l.x + sway, l.h, l.z);
    if (!p || p.depth > 2600) continue;
    const r = clamp(p.scale * 2.6, 1.1, 7);
    const glowA = clamp(1.2 - day, 0.18, 0.95);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4.2);
    glow.addColorStop(0, `rgba(255,${170 + Math.round(l.warm * 50)},84,${glowA})`);
    glow.addColorStop(1, "rgba(255,170,84,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.8, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,${196 + Math.round(l.warm * 40)},110,${0.45 + glowA * 0.55})`;
    ctx.fill();
  }

  // Keeper's Light: striped tower, rotating beam after dark.
  const base = cam.project(LIGHTHOUSE.x, LIGHTHOUSE.h, LIGHTHOUSE.z);
  const top = cam.project(LIGHTHOUSE.x, LIGHTHOUSE.h + 62, LIGHTHOUSE.z);
  if (base && top && base.depth < 5200) {
    const w = clamp(base.scale * 13, 2, 46);
    for (let i = 0; i < 5; i++) {
      const y0 = lerp(base.y, top.y, i / 5);
      const y1 = lerp(base.y, top.y, (i + 1) / 5);
      const w0 = w * (1 - i * 0.09);
      ctx.fillStyle = i % 2 ? rgb(shade([196, 60, 48], 0.35 + day * 0.8)) : rgb(shade([242, 240, 232], 0.35 + day * 0.8));
      ctx.fillRect(base.x - w0 / 2, y1, w0, y0 - y1 + 1);
    }
    ctx.fillStyle = "#2c2f36";
    ctx.fillRect(top.x - w * 0.34, top.y - w * 0.4, w * 0.68, w * 0.42);
    if (day < 0.7) {
      const ang = state.clock * 0.55;
      for (const dir of [0, Math.PI]) {
        const ex = top.x + Math.cos(ang + dir) * base.scale * 420;
        const ey = top.y - w * 0.2 + Math.sin(ang + dir) * base.scale * 46;
        const beam = ctx.createLinearGradient(top.x, top.y, ex, ey);
        beam.addColorStop(0, `rgba(255,240,190,${0.5 - day * 0.5})`);
        beam.addColorStop(1, "rgba(255,240,190,0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y - w * 0.2);
        ctx.lineTo(ex, ey - base.scale * 26);
        ctx.lineTo(ex, ey + base.scale * 26);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.arc(top.x, top.y - w * 0.2, clamp(base.scale * 3.4, 1.6, 8), 0, Math.PI * 2);
    ctx.fillStyle = "#fff2c4";
    ctx.fill();
  }
}

function drawClouds(ctx, state, cam, day) {
  const sorted = CLOUDS
    .map((c) => {
      const x = c.x + ((state.clock * c.drift) % 9000) - 4500 + state.x * 0.0;
      const wrapped = ((x + 4500) % 9000 + 9000) % 9000 - 4500;
      return { c, p: cam.project(wrapped + Math.round(state.x / 9000) * 9000, c.y, c.z) };
    })
    .filter((e) => e.p && e.p.depth < 7000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of sorted) {
    const w = p.scale * c.s;
    if (w < 14) continue;
    const storm = state.mission.rain > 0.4;
    const base = storm ? [88, 94, 108] : shade([248, 246, 242], 0.4 + day * 0.68);
    ctx.fillStyle = rgb(base, storm ? 0.82 : 0.66);
    for (const [ox, oy, s] of [[0, 0, 1], [-0.42, 0.1, 0.66], [0.44, 0.08, 0.72], [0.1, -0.22, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.32, w * 0.5 * s, w * 0.17 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function ringPoints(state, cam, ring, radius) {
  // Rings face the course direction: use the segment from the previous
  // point (or the runway) so the hoop reads as a gate, not a coin.
  const idx = state.mission.rings.indexOf(ring);
  const prev = idx > 0 ? state.mission.rings[idx - 1] : [0, 120, -400];
  let nx = ring[0] - prev[0];
  let nz = ring[2] - prev[2];
  const len = Math.hypot(nx, nz) || 1;
  nx /= len;
  nz /= len;
  const rx = nz;
  const rz = -nx;
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = cam.project(
      ring[0] + Math.cos(a) * radius * rx,
      ring[1] + Math.sin(a) * radius,
      ring[2] + Math.cos(a) * radius * rz,
    );
    if (!p) return null;
    pts.push(p);
  }
  return pts;
}

function drawRings(ctx, state, cam) {
  const rings = state.mission.rings;
  // Far to near so the active ring draws last, on top.
  const order = rings
    .map((ring, i) => ({ ring, i, d: Math.hypot(state.x - ring[0], state.z - ring[2]) }))
    .sort((a, b) => b.d - a.d);

  for (const { ring, i } of order) {
    const pts = ringPoints(state, cam, ring, WORLD.ringRadius);
    if (!pts) continue;
    const done = i < state.ringIndex;
    const active = i === state.ringIndex;
    const pulse = active ? 0.82 + 0.18 * Math.sin(state.clock * 4.2) : 1;
    ctx.beginPath();
    pts.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    const w = clamp(pts[0].scale * 3.4, 1.4, 13);
    if (active) {
      ctx.strokeStyle = `rgba(255,186,44,${0.28 * pulse})`;
      ctx.lineWidth = w * 3.1;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,204,64,${pulse})`;
      ctx.lineWidth = w;
      ctx.stroke();
      // Dashed clean-centre guide.
      const inner = ringPoints(state, cam, ring, WORLD.cleanRadius);
      if (inner) {
        ctx.beginPath();
        inner.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.setLineDash([7, 6]);
        ctx.strokeStyle = "rgba(255,246,214,0.95)";
        ctx.lineWidth = Math.max(1.4, w * 0.4);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Number badge at the top of the hoop.
      const top = pts.reduce((best, p) => (p.y < best.y ? p : best), pts[0]);
      const r = clamp(top.scale * 13, 9, 30);
      ctx.beginPath();
      ctx.arc(top.x, top.y - r * 0.4, r, 0, Math.PI * 2);
      ctx.fillStyle = "#ffb02e";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#7a4a00";
      ctx.stroke();
      ctx.fillStyle = "#3a2400";
      ctx.font = `800 ${r * 1.15}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), top.x, top.y - r * 0.38);
      ctx.textBaseline = "alphabetic";
      // Light column so the objective reads from anywhere.
      const foot = cam.project(ring[0], Math.max(heightAt(ring[0], ring[2]), 0), ring[2]);
      const crown = cam.project(ring[0], ring[1] + WORLD.ringRadius, ring[2]);
      if (foot && crown) {
        const beam = ctx.createLinearGradient(0, crown.y, 0, foot.y);
        beam.addColorStop(0, "rgba(255,196,64,0.20)");
        beam.addColorStop(1, "rgba(255,196,64,0)");
        ctx.fillStyle = beam;
        const bw = clamp(crown.scale * 26, 3, 60);
        ctx.fillRect(crown.x - bw / 2, crown.y, bw, foot.y - crown.y);
      }
    } else if (done) {
      ctx.strokeStyle = "rgba(110,230,150,0.5)";
      ctx.lineWidth = w * 0.7;
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(255,214,120,0.34)";
      ctx.lineWidth = w * 0.7;
      ctx.stroke();
    }
  }
}

function drawBirds(ctx, state, cam) {
  ctx.strokeStyle = "rgba(30,34,44,0.75)";
  ctx.lineWidth = 2;
  for (const bird of BIRDS) {
    const a = state.clock * 0.14 + bird.phase;
    const x = bird.cx + Math.cos(a) * bird.r;
    const z = bird.cz + Math.sin(a) * bird.r;
    const p = cam.project(x, bird.h + Math.sin(state.clock + bird.phase) * 6, z);
    if (!p || p.depth > 2200) continue;
    const w = clamp(p.scale * 7, 3, 16);
    const flap = Math.sin(state.clock * 9 + bird.phase * 3) * w * 0.45;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y - flap);
    ctx.quadraticCurveTo(p.x - w * 0.3, p.y + w * 0.22, p.x, p.y);
    ctx.quadraticCurveTo(p.x + w * 0.3, p.y + w * 0.22, p.x + w, p.y - flap);
    ctx.stroke();
  }
}

function drawContrail(ctx, state, cam) {
  for (const puff of state.contrail) {
    const p = cam.project(puff.x, puff.y, puff.z);
    if (!p) continue;
    const r = clamp(p.scale * (0.9 + puff.age * 1.9), 1, 15);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(245,248,252,${0.20 * (1 - puff.age / 2.6)})`;
    ctx.fill();
  }
}

// The aircraft, rear three-quarter, saffron and teal with lantern pods.
export function drawPlane(ctx, state, W, H) {
  const cx = W / 2;
  const cy = H * 0.70 + state.pitch * H * 0.10;
  const s = Math.min(W, H) / 980;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.bank * 0.55);
  ctx.scale(s, s);

  // Soft shadow blob is skipped in flight; exhaust shimmer instead.
  if (state.throttle > 0.25 && !state.onGround) {
    ctx.fillStyle = `rgba(255,190,110,${0.10 + state.throttle * 0.10})`;
    ctx.beginPath();
    ctx.ellipse(0, 66, 16 + state.throttle * 12, 44 + state.throttle * 40, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main wing with striped tips and drooping flaps.
  const flapDrop = state.flaps ? 13 : 0;
  const wingGrad = ctx.createLinearGradient(-260, 0, 260, 0);
  wingGrad.addColorStop(0, "#0f6f6a");
  wingGrad.addColorStop(0.5, "#17a398");
  wingGrad.addColorStop(1, "#0f6f6a");
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-268, -6);
  ctx.lineTo(-52, -26);
  ctx.lineTo(52, -26);
  ctx.lineTo(268, -6);
  ctx.lineTo(252, 16 + flapDrop * 0.4);
  ctx.lineTo(60, 6 + flapDrop);
  ctx.lineTo(-60, 6 + flapDrop);
  ctx.lineTo(-252, 16 + flapDrop * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffb02e";
  ctx.fillRect(-268, -7, 42, 21);
  ctx.fillRect(226, -7, 42, 21);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("LN-36", -150, 4);
  ctx.fillText("LN-36", 150, 4);

  // Lantern cargo pods under the wings, glowing.
  for (const side of [-1, 1]) {
    const px = side * 128;
    const glow = ctx.createRadialGradient(px, 34, 2, px, 34, 46);
    glow.addColorStop(0, "rgba(255,190,92,0.85)");
    glow.addColorStop(1, "rgba(255,190,92,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, 34, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px, 34, 17, 21, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ffcf7d";
    ctx.fill();
    ctx.strokeStyle = "#b96a1e";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - 15, 24);
    ctx.quadraticCurveTo(px, 34, px - 15, 44);
    ctx.moveTo(px + 15, 24);
    ctx.quadraticCurveTo(px, 34, px + 15, 44);
    ctx.stroke();
  }

  // Fuselage: saffron spine over a teal belly, canopy glinting.
  const body = ctx.createLinearGradient(0, -118, 0, 78);
  body.addColorStop(0, "#ffc44d");
  body.addColorStop(0.55, "#f59b23");
  body.addColorStop(1, "#c96a12");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -126);
  ctx.bezierCurveTo(34, -104, 40, -40, 34, 18);
  ctx.bezierCurveTo(30, 52, 16, 74, 0, 80);
  ctx.bezierCurveTo(-16, 74, -30, 52, -34, 18);
  ctx.bezierCurveTo(-40, -40, -34, -104, 0, -126);
  ctx.fill();
  ctx.fillStyle = "rgba(20,60,86,0.92)";
  ctx.beginPath();
  ctx.ellipse(0, -74, 21, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(190,230,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-7, -88, 7, 16, -0.35, 0, Math.PI * 2);
  ctx.fill();
  // Propeller blur disc at the nose.
  ctx.fillStyle = `rgba(40,40,46,${0.16 + state.throttle * 0.2})`;
  ctx.beginPath();
  ctx.ellipse(0, -128, 74, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tail: fin with a lantern emblem, stabilisers with stripe tips.
  ctx.fillStyle = "#0f6f6a";
  ctx.beginPath();
  ctx.moveTo(-6, 34);
  ctx.lineTo(0, -34);
  ctx.lineTo(9, 34);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1, 2, 7.5, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#ffcf7d";
  ctx.fill();
  ctx.strokeStyle = "#b96a1e";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "#12837c";
  ctx.beginPath();
  ctx.moveTo(-104, 52);
  ctx.lineTo(-24, 38);
  ctx.lineTo(24, 38);
  ctx.lineTo(104, 52);
  ctx.lineTo(96, 68);
  ctx.lineTo(-96, 68);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffb02e";
  ctx.fillRect(-104, 51, 24, 15);
  ctx.fillRect(80, 51, 24, 15);

  // Gear legs and wheels when down.
  if (state.gear) {
    ctx.strokeStyle = "#3a3f47";
    ctx.lineWidth = 6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 30, 44);
      ctx.lineTo(side * 46, 96);
      ctx.stroke();
      ctx.fillStyle = "#22252b";
      ctx.beginPath();
      ctx.ellipse(side * 48, 104, 13, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c8ccd4";
      ctx.beginPath();
      ctx.arc(side * 48, 104, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Nav lights: red left, green right, white strobe.
  const blink = Math.sin(state.clock * 5.2) > 0.55;
  ctx.beginPath();
  ctx.arc(-266, 4, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#ff4030";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(266, 4, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#2ee66b";
  ctx.fill();
  if (blink) {
    ctx.beginPath();
    ctx.arc(0, 76, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
  }
  ctx.restore();
}

// Lit cockpit: panel, gauges, yoke, warning lamps, windshield pillars.
export function drawCockpit(ctx, state, W, H) {
  const panelY = H * 0.74;
  ctx.save();
  // Pillars and glareshield.
  ctx.fillStyle = "#1d2129";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W * 0.075, 0);
  ctx.lineTo(W * 0.16, panelY);
  ctx.lineTo(0, panelY);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(W * 0.925, 0);
  ctx.lineTo(W * 0.84, panelY);
  ctx.lineTo(W, panelY);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, W, H * 0.045);
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, H);
  panelGrad.addColorStop(0, "#2b303c");
  panelGrad.addColorStop(1, "#171a21");
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, panelY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, panelY - H * 0.055, W, panelY + H * 0.05);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,190,92,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, panelY - H * 0.055, W, panelY + H * 0.05);
  ctx.stroke();

  const gauge = (cx, cy, r, label, frac, text, danger) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#10131a";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = danger ? "#ff5040" : "#ffb02e";
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
      ctx.strokeStyle = "rgba(240,240,235,0.8)";
      ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
      ctx.stroke();
    }
    const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * r * 0.78, cy + Math.sin(na) * r * 0.78);
    ctx.strokeStyle = "#ffd76a";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = "#e8e8e2";
    ctx.fill();
    ctx.fillStyle = "#f2ead8";
    ctx.font = `700 ${Math.max(10, r * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, cx, cy + r * 0.52);
    ctx.font = `800 ${Math.max(11, r * 0.36)}px ui-monospace, monospace`;
    ctx.fillText(text, cx, cy - r * 0.34);
  };

  const gy = H * 0.885;
  const gr = Math.min(W, H) * 0.082;
  const hdg = ((state.heading * 180) / Math.PI % 360 + 360) % 360;
  gauge(W * 0.20, gy, gr, "KNOTS", state.speed / 130, String(Math.round(state.speed * 1.94)), state.stalled);
  gauge(W * 0.355, gy, gr, "ALT m", state.y / 900, String(Math.round(state.y)), false);
  gauge(W * 0.645, gy, gr, "HDG", hdg / 360, String(Math.round(hdg)).padStart(3, "0") + "°", false);
  gauge(W * 0.80, gy, gr, "VARIO", (state.vy + 15) / 30, (state.vy >= 0 ? "+" : "") + state.vy.toFixed(1), state.vy < -7);

  // Attitude ball in the middle.
  const ax = W * 0.5;
  const ay = gy;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, gr, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-state.bank);
  ctx.translate(0, state.pitch * gr * 1.5);
  ctx.fillStyle = "#3d7dc4";
  ctx.fillRect(-gr * 1.6, -gr * 1.6, gr * 3.2, gr * 1.6);
  ctx.fillStyle = "#8a6a42";
  ctx.fillRect(-gr * 1.6, 0, gr * 3.2, gr * 1.6);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-gr * 1.6, -1.5, gr * 3.2, 3);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(ax, ay, gr, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffb02e";
  ctx.stroke();
  ctx.strokeStyle = "#ffd76a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ax - gr * 0.55, ay);
  ctx.lineTo(ax - gr * 0.16, ay);
  ctx.lineTo(ax, ay + gr * 0.14);
  ctx.lineTo(ax + gr * 0.16, ay);
  ctx.lineTo(ax + gr * 0.55, ay);
  ctx.stroke();

  // Warning lamps row.
  const lamps = [
    ["STALL", state.stalled, "#ff4030"],
    ["GEAR", state.gear, "#2ee66b"],
    ["FLAP", state.flaps, "#ffd76a"],
    ["FUEL", state.fuel < 18, "#ff9040"],
  ];
  lamps.forEach(([label, on, color], i) => {
    const lx = W * 0.5 + (i - 1.5) * W * 0.085;
    const ly = H * 0.755;
    ctx.fillStyle = on ? color : "rgba(70,76,88,0.55)";
    ctx.beginPath();
    ctx.roundRect(lx - W * 0.036, ly - 13, W * 0.072, 26, 6);
    ctx.fill();
    ctx.fillStyle = on ? "#1a1206" : "#9aa2b0";
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, lx, ly + 4.5);
  });

  // Yoke, turning with bank, and the throttle quadrant.
  ctx.save();
  ctx.translate(W * 0.5, H * 1.02);
  ctx.rotate(state.bank * 0.8);
  ctx.strokeStyle = "#11141b";
  ctx.lineWidth = Math.min(W, H) * 0.028;
  ctx.beginPath();
  ctx.arc(0, 0, Math.min(W, H) * 0.16, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.restore();
  const tx = W * 0.915;
  ctx.fillStyle = "#10131a";
  ctx.beginPath();
  ctx.roundRect(tx - 16, H * 0.80, 32, H * 0.16, 8);
  ctx.fill();
  const leverY = H * 0.945 - state.throttle * H * 0.125;
  ctx.strokeStyle = "#c8ccd4";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(tx, H * 0.955);
  ctx.lineTo(tx, leverY);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(tx, leverY, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#f59b23";
  ctx.fill();
  ctx.fillStyle = "#f2ead8";
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("THR", tx, H * 0.985);
  ctx.restore();
}

function drawRain(ctx, state, W, H) {
  const n = Math.floor(state.mission.rain * 240);
  if (!n) return;
  ctx.strokeStyle = "rgba(200,222,245,0.42)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const slant = state.bank * 60 + 14;
  for (let i = 0; i < n; i++) {
    const seed = Math.sin(i * 127.1) * 43758.5453;
    const fx = seed - Math.floor(seed);
    const speed = 900 + fx * 500;
    const x = ((fx * W + state.clock * slant * 3) % W + W) % W;
    const y = (fx * H * 3 + state.clock * speed) % H;
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant * 0.045, y + 26 + fx * 18);
  }
  ctx.stroke();
}

export function drawScene(ctx, state, W, H) {
  const cam = makeCamera(state, W, H);
  const { day } = drawSky(ctx, state, W, H, cam);
  drawClouds(ctx, state, cam, day);
  drawTerrain(ctx, state, W, H, cam, day);
  drawRunway(ctx, state, cam, day);
  drawDressing(ctx, state, cam, day);
  drawRings(ctx, state, cam);
  drawBirds(ctx, state, cam);
  if (state.camera === "chase") {
    drawContrail(ctx, state, cam);
    drawPlane(ctx, state, W, H);
  } else {
    drawCockpit(ctx, state, W, H);
  }
  drawRain(ctx, state, W, H);
  // Gentle vignette grade.
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(6,8,18,0.34)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  return cam;
}

export { currentRing };
