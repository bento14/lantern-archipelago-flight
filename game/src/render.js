// render.js — pseudo-3D canvas renderer: sky, sea, islands, town, runway,
// rings and the festival mail plane in chase view.
// One job: turn world coordinates into a readable, complete flight scene.
// Every object is projected from the same camera, far objects first.

import { VIEW, RUNWAY } from "./config.js";
import { ISLANDS, WORLD, groundHeightAt } from "./world.js";
import { clamp } from "./input.js";

// Camera sits behind and above the plane in chase view, at the pilot's
// eyes in cockpit view. Heading 0 is north; x east, z north, y up.
export function makeCamera(game) {
  const plane = game.plane;
  const fwd = { x: Math.sin(plane.heading), z: Math.cos(plane.heading) };
  const right = { x: Math.cos(plane.heading), z: -Math.sin(plane.heading) };
  const chase = game.camera === "chase";
  const back = chase ? 105 : -8;
  const up = chase ? 30 : 5;
  return {
    x: plane.x - fwd.x * back,
    z: plane.z - fwd.z * back,
    y: plane.y + up,
    fwd, right,
    pitch: plane.pitch,
    bank: plane.bank,
    chase,
  };
}

// Project a world point to screen space, or null when behind the camera.
// Bank rolls the whole world around the screen centre, as a real horizon
// rolls around a banking pilot.
export function projector(camera, width, height) {
  const focal = VIEW.focal * (height / VIEW.height);
  const horizonY = height * 0.47 + camera.pitch * height * 0.85;
  const roll = -camera.bank * 0.62;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  return (x, y, z) => {
    const dx = x - camera.x;
    const dz = z - camera.z;
    const depth = dx * camera.fwd.x + dz * camera.fwd.z;
    if (depth < 8) return null;
    const side = dx * camera.right.x + dz * camera.right.z;
    const up = y - camera.y;
    let sx = width / 2 + (side / depth) * focal;
    let sy = horizonY - (up / depth) * focal;
    const cx = sx - width / 2;
    const cy = sy - height / 2;
    sx = width / 2 + cx * cosR - cy * sinR;
    sy = height / 2 + cx * sinR + cy * cosR;
    return { x: sx, y: sy, depth, scale: focal / depth };
  };
}

function polygon(ctx, points, fill) {
  if (points.length < 3 || points.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * factor, 0, 255);
  const g = clamp(((n >> 8) & 255) * factor, 0, 255);
  const b = clamp((n & 255) * factor, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function drawScene(ctx, game, width, height) {
  const palette = game.sortie.palette;
  const camera = makeCamera(game);
  const project = projector(camera, width, height);
  drawSky(ctx, game, camera, width, height);
  drawSea(ctx, game, camera, project, width, height);

  // Islands first (the ground everything stands on), far to near.
  const islands = [...ISLANDS].sort(
    (a, b) => dist2(camera, b) - dist2(camera, a),
  );
  for (const isle of islands) drawIsland(ctx, game, project, isle);

  // Everything standing on the ground or floating on the sea, far to near.
  const drawables = [];
  drawables.push({ d: dist2(camera, { x: RUNWAY.x, z: RUNWAY.z + 360 }), draw: () => drawAirfield(ctx, game, project) });
  for (const house of WORLD.houses) {
    drawables.push({ d: dist2(camera, house), draw: () => drawHouse(ctx, game, project, house) });
  }
  for (const boat of WORLD.boats) {
    drawables.push({ d: dist2(camera, boat), draw: () => drawBoat(ctx, game, project, boat) });
  }
  for (const pad of game.pads) {
    drawables.push({ d: dist2(camera, pad), draw: () => drawCargoPad(ctx, game, project, pad) });
  }
  drawables.push({ d: dist2(camera, { x: -1150, z: 780 }), draw: () => drawLighthouse(ctx, game, project) });
  drawables.push({ d: dist2(camera, { x: 1350, z: 1250 }), draw: () => drawVolcanoSmoke(ctx, game, project) });
  drawables.sort((a, b) => b.d - a.d);
  for (const item of drawables) item.draw();

  drawTrees(ctx, game, camera, project);
  drawThermals(ctx, game, project);
  for (const ring of game.rings) drawRing(ctx, game, project, ring);
  for (const parcel of game.parcels) drawParcel(ctx, project, parcel);
  for (const balloon of WORLD.balloons) drawBalloon(ctx, game, project, balloon);
  drawClouds(ctx, game, camera, project, width, height);
  drawBirds(ctx, game, project);
  if (game.sortie.fireworks) drawFireworks(ctx, game, project);
  if (game.sortie.rain) drawRain(ctx, game, width, height);
  if (camera.chase) {
    drawPlaneShadow(ctx, game, project);
    drawChasePlane(ctx, game, width, height);
  }
  drawHaze(ctx, game, width, height);
  return { camera, project };
}

function dist2(camera, point) {
  const dx = point.x - camera.x;
  const dz = point.z - camera.z;
  return dx * dx + dz * dz;
}

function drawSky(ctx, game, camera, width, height) {
  const palette = game.sortie.palette;
  const horizonY = height * 0.47 + camera.pitch * height * 0.85;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(0.62, palette.skyMid);
  sky.addColorStop(1, palette.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Stars fade in with the sortie's night factor.
  if (game.sortie.night > 0.3) {
    ctx.fillStyle = "#ffffff";
    for (const star of WORLD.stars) {
      let az = star.az - game.plane.heading;
      az = Math.atan2(Math.sin(az), Math.cos(az));
      if (Math.abs(az) > 1.1) continue;
      const sx = width / 2 + az * width * 0.62;
      const sy = horizonY - Math.sin(star.el) * height * 0.52;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(game.time * 1.7 + star.tw));
      ctx.globalAlpha = game.sortie.night * tw;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Sun (or moon at midnight) rides at a fixed bearing over the water.
  const sunBearing = game.sortie.id === "midnight" ? 0.7 : -0.55;
  let rel = sunBearing - game.plane.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(rel) < 1.25) {
    const sx = width / 2 + rel * width * 0.62;
    const sy = horizonY - height * (0.34 - palette.sunY * 0.4);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 150);
    glow.addColorStop(0, palette.sun);
    glow.addColorStop(0.25, "rgba(255,233,184,0.35)");
    glow.addColorStop(1, "rgba(255,233,184,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 160, sy - 160, 320, 320);
    ctx.beginPath();
    ctx.arc(sx, sy, game.sortie.night > 0.6 ? 30 : 42, 0, Math.PI * 2);
    ctx.fillStyle = palette.sun;
    ctx.fill();
    if (game.sortie.night > 0.6) {
      ctx.beginPath();
      ctx.arc(sx - 13, sy - 7, 26, 0, Math.PI * 2);
      ctx.fillStyle = palette.skyMid;
      ctx.fill();
    }
  }
}

function drawSea(ctx, game, camera, project, width, height) {
  const palette = game.sortie.palette;
  const horizonY = height * 0.47 + camera.pitch * height * 0.85;
  const sea = ctx.createLinearGradient(0, horizonY, 0, height);
  sea.addColorStop(0, palette.sea);
  sea.addColorStop(1, palette.seaDeep);
  ctx.fillStyle = sea;
  ctx.fillRect(0, Math.max(0, horizonY), width, height);

  // Wave sparkles on a world grid, so the water visibly moves beneath
  // the plane and speed reads at a glance.
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1.6;
  const step = 150;
  const baseX = Math.floor(camera.x / step) * step;
  const baseZ = Math.floor(camera.z / step) * step;
  ctx.beginPath();
  for (let gx = -9; gx <= 9; gx++) {
    for (let gz = -2; gz <= 14; gz++) {
      const x = baseX + gx * step + ((gx * 37 + gz * 91) % 60);
      const z = baseZ + gz * step + ((gx * 53 + gz * 29) % 60);
      if (groundHeightAt(x, z) > 1) continue;
      const p = project(x, 0, z);
      if (!p || p.x < -40 || p.x > width + 40 || p.y > height + 20) continue;
      const len = clamp(p.scale * 16, 2, 26);
      const shimmer = 0.5 + 0.5 * Math.sin(game.time * 2 + gx * 1.3 + gz);
      ctx.moveTo(p.x - len / 2, p.y);
      ctx.lineTo(p.x - len / 2 + len * shimmer, p.y);
    }
  }
  ctx.stroke();
}

// An island is five stacked contour rings, sand rim to green summit,
// each ring a projected polygon: recognisable terrain with real relief.
function drawIsland(ctx, game, project, isle) {
  const palette = game.sortie.palette;
  // Cliff skirt: the shore ring extruded down to the sea in dark rock, so
  // the island stands out of the water instead of lying flat on it.
  const skirtTop = [];
  const skirtBottom = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const wobble = 1 + 0.07 * Math.sin(a * 3 + isle.x * 0.01) + 0.05 * Math.cos(a * 5 + isle.z * 0.01);
    const x = isle.x + Math.cos(a) * isle.r * wobble;
    const z = isle.z + Math.sin(a) * isle.r * wobble;
    skirtTop.push(project(x, Math.max(2, isle.h * 0.1), z));
    skirtBottom.push(project(x * 1.0, -4, z));
  }
  if (skirtTop.every(Boolean) && skirtBottom.every(Boolean)) {
    polygon(ctx, [...skirtTop, ...skirtBottom.reverse()], shade(palette.land, 0.52));
  }
  const layers = [
    { f: 1.0, h: 0, color: palette.sand },
    { f: 0.88, h: 0.18, color: shade(palette.land, 0.82) },
    { f: 0.7, h: 0.42, color: palette.land },
    { f: 0.5, h: 0.66, color: shade(palette.land, 1.12) },
    { f: 0.32, h: 0.86, color: palette.landHigh },
    { f: 0.16, h: 1.0, color: shade(palette.landHigh, 1.14) },
  ];
  for (const layer of layers) {
    const points = [];
    const segments = 30;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const wobble = 1 + 0.07 * Math.sin(a * 3 + isle.x * 0.01) + 0.05 * Math.cos(a * 5 + isle.z * 0.01);
      const x = isle.x + Math.cos(a) * isle.r * layer.f * wobble;
      const z = isle.z + Math.sin(a) * isle.r * layer.f * wobble;
      points.push(project(x, isle.h * layer.h, z));
    }
    if (points.every(Boolean)) polygon(ctx, points, layer.color);
  }
  // Foam collar where the island meets the sea.
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const p = project(isle.x + Math.cos(a) * isle.r * 1.02, 0.4, isle.z + Math.sin(a) * isle.r * 1.02);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

// Runway 36 with piano keys, centreline, edge lights, PAPI, windsock,
// hangar and tower: the home every sortie returns to.
function drawAirfield(ctx, game, project) {
  const y = 6.4;
  const hw = RUNWAY.width / 2;
  const z0 = RUNWAY.z;
  const z1 = RUNWAY.z + RUNWAY.length;
  polygon(ctx, [
    project(-hw, y, z0), project(hw, y, z0),
    project(hw, y, z1), project(-hw, y, z1),
  ], "#33383f");
  // Threshold piano keys.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    polygon(ctx, [
      project(i * 5.4 - 1.8, y + 0.1, z0 + 8), project(i * 5.4 + 1.8, y + 0.1, z0 + 8),
      project(i * 5.4 + 1.8, y + 0.1, z0 + 52), project(i * 5.4 - 1.8, y + 0.1, z0 + 52),
    ], "#e8e4d8");
  }
  // Centreline dashes.
  for (let z = z0 + 90; z < z1 - 40; z += 72) {
    polygon(ctx, [
      project(-1.1, y + 0.1, z), project(1.1, y + 0.1, z),
      project(1.1, y + 0.1, z + 36), project(-1.1, y + 0.1, z + 36),
    ], "#f4f0e2");
  }
  // Runway number, big enough to read on final.
  const num = project(0, y + 0.2, z0 + 120);
  if (num && num.depth < 1600) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.55);
    ctx.font = `900 ${clamp(num.scale * 44, 8, 120)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(244,240,226,0.92)";
    ctx.fillText("36", 0, 0);
    ctx.restore();
  }
  // Edge lights, lit amber, brighter at night.
  for (let z = z0; z <= z1; z += 60) {
    for (const side of [-1, 1]) {
      const p = project(side * (hw + 4), y + 1.2, z);
      if (!p) continue;
      const r = clamp(p.scale * 1.6, 1, 5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = game.sortie.night > 0.4 ? "#ffd98a" : "#fff3cf";
      ctx.shadowColor = "#ffca66";
      ctx.shadowBlur = game.sortie.night > 0.4 ? 12 : 4;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  // PAPI: two white, two red when on the glidepath.
  for (let i = 0; i < 4; i++) {
    const p = project(-hw - 16 - i * 7, y + 1.4, z0 + 150);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 1.8, 1.2, 6), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? "#ffffff" : "#ff4a3c";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  drawHangarAndTower(ctx, game, project);
  drawWindsock(ctx, game, project);
}

function drawHangarAndTower(ctx, game, project) {
  // Hangar: arched roof east of the strip, doors open, spare plane inside.
  const hx = 130, hz = -60, hy = groundHeightAt(hx, hz);
  const corners = [
    project(hx - 42, hy, hz - 30), project(hx + 42, hy, hz - 30),
    project(hx + 42, hy + 30, hz - 30), project(hx - 42, hy + 30, hz - 30),
  ];
  polygon(ctx, corners, "#2e7d74");
  const roof = [
    project(hx - 42, hy + 30, hz - 30), project(hx + 42, hy + 30, hz - 30),
    project(hx + 42, hy + 38, hz + 34), project(hx - 42, hy + 38, hz + 34),
  ];
  polygon(ctx, roof, "#25665f");
  const door = [
    project(hx - 26, hy, hz - 31), project(hx + 26, hy, hz - 31),
    project(hx + 26, hy + 24, hz - 31), project(hx - 26, hy + 24, hz - 31),
  ];
  polygon(ctx, door, "#17242e");
  // Control tower with a glass cab that catches the light.
  const tx = 96, tz = 210, ty = groundHeightAt(tx, tz);
  polygon(ctx, [
    project(tx - 9, ty, tz), project(tx + 9, ty, tz),
    project(tx + 7, ty + 44, tz), project(tx - 7, ty + 44, tz),
  ], "#e8dcc0");
  polygon(ctx, [
    project(tx - 13, ty + 44, tz), project(tx + 13, ty + 44, tz),
    project(tx + 11, ty + 56, tz), project(tx - 11, ty + 56, tz),
  ], game.sortie.night > 0.4 ? "#ffd98a" : "#9fd4e8");
  polygon(ctx, [
    project(tx - 15, ty + 56, tz), project(tx + 15, ty + 56, tz),
    project(tx + 3, ty + 64, tz), project(tx - 3, ty + 64, tz),
  ], "#b4503c");
}

function drawWindsock(ctx, game, project) {
  const x = -70, z = RUNWAY.z + 170;
  const y = groundHeightAt(x, z);
  const base = project(x, y, z);
  const top = project(x, y + 22, z);
  if (!base || !top) return;
  ctx.strokeStyle = "#e8e4d8";
  ctx.lineWidth = Math.max(1, top.scale * 0.7);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  const flutter = Math.sin(game.time * 6) * 3;
  const windRad = (game.sortie.windFromDeg * Math.PI) / 180;
  const tip = project(
    x - Math.sin(windRad) * 17, y + 20 + flutter * 0.2, z - Math.cos(windRad) * 17,
  );
  if (tip) {
    ctx.strokeStyle = "#e8763c";
    ctx.lineWidth = Math.max(2, top.scale * 2.2);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(tip.x, tip.y + flutter);
    ctx.stroke();
  }
}

// A gabled house as an extruded box: two walls, a roof, lit windows.
function drawHouse(ctx, game, project, house) {
  const y = groundHeightAt(house.x, house.z);
  const hw = house.w / 2;
  const hd = house.d / 2;
  const c = [
    project(house.x - hw, y, house.z - hd), project(house.x + hw, y, house.z - hd),
    project(house.x + hw, y, house.z + hd), project(house.x - hw, y, house.z + hd),
  ];
  const t = c.map((p, i) => {
    const cx = [house.x - hw, house.x + hw, house.x + hw, house.x - hw][i];
    const cz = [house.z - hd, house.z - hd, house.z + hd, house.z + hd][i];
    return project(cx, y + house.h, cz);
  });
  if (c.some((p) => !p) || t.some((p) => !p)) return;
  const depth = c[0].depth;
  if (depth > 3400) return;
  polygon(ctx, [c[0], c[1], t[1], t[0]], shade(house.wall, 0.94));
  polygon(ctx, [c[1], c[2], t[2], t[1]], shade(house.wall, 0.74));
  polygon(ctx, [c[3], c[0], t[0], t[3]], shade(house.wall, 0.84));
  // Roof prism along the long axis; tower gets a spire instead.
  const ridgeY = y + house.h + (house.tower ? 30 : house.w * 0.34);
  const r0 = project(house.x, ridgeY, house.z - hd);
  const r1 = project(house.x, ridgeY, house.z + hd);
  if (r0 && r1) {
    polygon(ctx, [t[0], t[1], r0], shade(house.roof, 0.9));
    polygon(ctx, [t[1], t[2], r1, r0], house.roof);
    polygon(ctx, [t[3], t[0], r0, r1], shade(house.roof, 0.72));
    polygon(ctx, [t[2], t[3], r1], shade(house.roof, 0.8));
  }
  // Windows: warm squares, lit by day as glass, glowing at night.
  if (depth < 1900) {
    const rows = Math.max(1, Math.floor(house.h / 13));
    const cols = Math.max(2, Math.floor(house.w / 12));
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const wx = house.x - hw + (col + 0.5) * (house.w / cols);
        const wy = y + 6 + r * 12;
        const p = project(wx, wy, house.z - hd - 0.4);
        if (!p) continue;
        const s = clamp(p.scale * 2.6, 1, 7);
        const lit = game.sortie.night > 0.25 || house.hall;
        ctx.fillStyle = lit ? "#ffd98a" : "#7fa8bc";
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 1.25);
      }
    }
  }
  // Festival hall: a string of lanterns along the eaves.
  if (house.hall) {
    for (let i = 0; i <= 10; i++) {
      const lx = house.x - hw + (i / 10) * house.w;
      const p = project(lx, y + house.h - 2 - Math.sin((i / 10) * Math.PI) * 3, house.z - hd - 2);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 1.7, 1, 5), 0, Math.PI * 2);
      ctx.fillStyle = ["#ffb84d", "#ff7a59", "#ffd98a"][i % 3];
      ctx.shadowColor = "#ffb84d";
      ctx.shadowBlur = 9;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

function drawLighthouse(ctx, game, project) {
  const x = -1150, z = 780;
  const y = groundHeightAt(x, z);
  const bands = ["#f4f0e2", "#c64536", "#f4f0e2", "#c64536", "#f4f0e2"];
  let baseY = y;
  bands.forEach((color, i) => {
    const h = 15;
    const r0 = 13 - i * 1.5;
    const r1 = 13 - (i + 1) * 1.5;
    polygon(ctx, [
      project(x - r0, baseY, z), project(x + r0, baseY, z),
      project(x + r1, baseY + h, z), project(x - r1, baseY + h, z),
    ], color);
    baseY += h;
  });
  const lamp = project(x, baseY + 6, z);
  if (!lamp) return;
  polygon(ctx, [
    project(x - 9, baseY, z), project(x + 9, baseY, z),
    project(x + 7, baseY + 12, z), project(x - 7, baseY + 12, z),
  ], "#22303c");
  polygon(ctx, [
    project(x - 10, baseY + 12, z), project(x + 10, baseY + 12, z),
    project(x, baseY + 22, z),
  ], "#c64536");
  // Rotating beam, strongest at midnight, a glint by day.
  const beamAngle = game.time * 0.45;
  const beamEnd = project(
    x + Math.sin(beamAngle) * 620, baseY + 2, z + Math.cos(beamAngle) * 620,
  );
  if (beamEnd) {
    ctx.beginPath();
    ctx.moveTo(lamp.x, lamp.y);
    ctx.lineTo(beamEnd.x, beamEnd.y - 26);
    ctx.lineTo(beamEnd.x, beamEnd.y + 26);
    ctx.closePath();
    ctx.fillStyle = `rgba(255,240,190,${0.05 + game.sortie.night * 0.16})`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(lamp.x, lamp.y, clamp(lamp.scale * 3.4, 2, 10), 0, Math.PI * 2);
  ctx.fillStyle = "#fff3cf";
  ctx.shadowColor = "#ffd98a";
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawVolcanoSmoke(ctx, game, project) {
  const x = 1350, z = 1250, topY = 212;
  // Crater glow.
  const crater = project(x, topY, z);
  if (crater && crater.depth < 3200) {
    ctx.beginPath();
    ctx.ellipse(crater.x, crater.y, clamp(crater.scale * 46, 2, 60), clamp(crater.scale * 13, 1, 18), 0, 0, Math.PI * 2);
    ctx.fillStyle = game.sortie.night > 0.4 ? "#ff7a3c" : "#5a463c";
    ctx.shadowColor = "#ff7a3c";
    ctx.shadowBlur = game.sortie.night > 0.4 ? 22 : 0;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Smoke puffs rising and drifting downwind.
  for (let i = 0; i < 9; i++) {
    const t = ((game.time * 0.05 + i / 9) % 1);
    const p = project(x + t * 190, topY + 18 + t * 230, z - t * 60);
    if (!p) continue;
    const r = clamp(p.scale * (26 + t * 74), 2, 90);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(226,222,216,${0.34 * (1 - t)})`;
    ctx.fill();
  }
}

function drawBoat(ctx, game, project, boat) {
  const bob = Math.sin(game.time * 1.3 + boat.x) * 0.7;
  const fwd = { x: Math.sin(boat.heading), z: Math.cos(boat.heading) };
  const side = { x: Math.cos(boat.heading), z: -Math.sin(boat.heading) };
  const at = (along, across, y) => project(
    boat.x + fwd.x * along + side.x * across, y + bob,
    boat.z + fwd.z * along + side.z * across,
  );
  // Wake: a fading V behind the hull.
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const stern = at(-16, 0, 0.4);
  const wakeL = at(-95, -20, 0.4);
  const wakeR = at(-95, 20, 0.4);
  if (stern && wakeL && wakeR) {
    ctx.moveTo(stern.x, stern.y);
    ctx.lineTo(wakeL.x, wakeL.y);
    ctx.moveTo(stern.x, stern.y);
    ctx.lineTo(wakeR.x, wakeR.y);
    ctx.stroke();
  }
  polygon(ctx, [at(17, 0, 3), at(8, 5.5, 3), at(-14, 5, 3), at(-14, -5, 3), at(8, -5.5, 3)], boat.hull);
  polygon(ctx, [at(17, 0, 6.5), at(8, 5.5, 6.5), at(-14, 5, 6.5), at(-14, -5, 6.5), at(8, -5.5, 6.5)], shade(boat.hull, 1.18));
  if (boat.sail) {
    const mastTop = at(2, 0, 34);
    const mastBase = at(2, 0, 6);
    const boom = at(-13, 0, 8);
    if (mastTop && mastBase && boom) {
      polygon(ctx, [mastTop, mastBase, boom], "#f6ecd8");
      ctx.strokeStyle = "#5a463c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mastBase.x, mastBase.y);
      ctx.lineTo(mastTop.x, mastTop.y);
      ctx.stroke();
    }
  } else {
    polygon(ctx, [at(4, -4, 6), at(4, 4, 6), at(4, 4, 15), at(4, -4, 15)], "#f2e3c2");
  }
}

function drawTrees(ctx, game, camera, project) {
  const visible = WORLD.trees
    .filter((tree) => dist2(camera, tree) < 2400 * 2400)
    .sort((a, b) => dist2(camera, b) - dist2(camera, a));
  for (const tree of visible) {
    const base = project(tree.x, tree.y, tree.z);
    const top = project(tree.x + tree.lean * tree.s, tree.y + tree.s, tree.z);
    if (!base || !top || base.depth < 30) continue;
    const s = clamp(top.scale * tree.s, 1, 64);
    if (s < 2.4) continue;
    ctx.strokeStyle = "#6b4a33";
    ctx.lineWidth = clamp(s * 0.09, 1, 5);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    if (tree.palm) {
      ctx.strokeStyle = game.sortie.night > 0.5 ? "#1f4a38" : "#2e7d4f";
      ctx.lineWidth = clamp(s * 0.07, 1, 4);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + tree.lean;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.quadraticCurveTo(
          top.x + Math.cos(a) * s * 0.55, top.y - s * 0.34,
          top.x + Math.cos(a) * s * 0.85, top.y + s * 0.08,
        );
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = game.sortie.night > 0.5 ? "#1d4230" : "#2f6b3e";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(top.x + (i - 1) * s * 0.22, top.y - i * s * 0.16, s * (0.42 - i * 0.08), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// Thermal columns: spiralling seed fluff the pilot can see and use.
function drawThermals(ctx, game, project) {
  for (const thermal of [{ x: 1350, z: 1250 }, { x: -260, z: 1750 }, { x: 420, z: -1850 }]) {
    ctx.strokeStyle = "rgba(255,246,220,0.3)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 42; i++) {
      const t = i / 42;
      const a = t * Math.PI * 7 + game.time * 1.6;
      const p = project(
        thermal.x + Math.cos(a) * 58 * (1 - t * 0.4),
        30 + t * 300,
        thermal.z + Math.sin(a) * 58 * (1 - t * 0.4),
      );
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}

// A gold sky-ring: thick glowing tube, dashed clean-centre guide,
// lanterns around the rim, its number, and a light pillar for the next.
function drawRing(ctx, game, project, ring) {
  const isNext = game.rings.find((r) => !r.done) === ring;
  const right = { x: Math.cos(ring.heading), z: -Math.sin(ring.heading) };
  const circle = (radius) => {
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      points.push(project(
        ring.x + right.x * Math.cos(a) * radius,
        ring.y + Math.sin(a) * radius,
        ring.z + right.z * Math.cos(a) * radius,
      ));
    }
    return points;
  };
  const centre = project(ring.x, ring.y, ring.z);
  if (!centre) return;
  if (isNext) {
    const foot = project(ring.x, 0, ring.z);
    if (foot) {
      ctx.strokeStyle = "rgba(255,205,92,0.35)";
      ctx.lineWidth = clamp(centre.scale * 5, 1, 7);
      ctx.setLineDash([10, 12]);
      ctx.beginPath();
      ctx.moveTo(centre.x, centre.y);
      ctx.lineTo(foot.x, foot.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const pulse = isNext ? 1 + Math.sin(game.time * 4) * 0.035 : 1;
  const outer = circle(34 * pulse);
  if (outer.some((p) => !p)) return;
  ctx.beginPath();
  outer.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = ring.done ? "rgba(120,220,160,0.55)" : isNext ? "#ffcf4d" : "rgba(255,190,80,0.62)";
  ctx.lineWidth = clamp(centre.scale * 4.6, 2, 17);
  ctx.shadowColor = "#ffb84d";
  ctx.shadowBlur = isNext ? 22 : 8;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Dashed inner guide: thread this for the clean-centre combo.
  if (!ring.done) {
    const inner = circle(13 * pulse);
    if (inner.every(Boolean)) {
      ctx.beginPath();
      inner.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = clamp(centre.scale * 1.7, 1, 6);
      ctx.setLineDash([8, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Lanterns around the rim and the ring's number.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + game.time * 0.25;
    const p = project(
      ring.x + right.x * Math.cos(a) * 38 * pulse,
      ring.y + Math.sin(a) * 38 * pulse,
      ring.z + right.z * Math.cos(a) * 38 * pulse,
    );
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 2.4, 1, 8), 0, Math.PI * 2);
    ctx.fillStyle = ring.done ? "#8fe3ae" : "#ffb84d";
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.font = `900 ${clamp(centre.scale * 30, 10, 54)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 6;
  ctx.fillText(ring.done ? "✓" : String(ring.index), centre.x, centre.y + clamp(centre.scale * 10, 4, 18));
  ctx.shadowBlur = 0;
}

// Cargo pad: a lit circle on the ground with lanterns and its name.
function drawCargoPad(ctx, game, project, pad) {
  const y = Math.max(groundHeightAt(pad.x, pad.z), 0) + 1;
  const points = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    points.push(project(pad.x + Math.cos(a) * 46, y, pad.z + Math.sin(a) * 46));
  }
  if (points.some((p) => !p)) return;
  polygon(ctx, points, pad.supplied ? "rgba(110,220,150,0.4)" : "rgba(255,190,80,0.34)");
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = pad.supplied ? "#8fe3ae" : "#ffcf4d";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p = project(pad.x + Math.cos(a) * 50, y + 3, pad.z + Math.sin(a) * 50);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 2, 1, 6), 0, Math.PI * 2);
    ctx.fillStyle = "#ffb84d";
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  const label = project(pad.x, y + 26, pad.z);
  if (label && label.depth < 2200) {
    ctx.font = `800 ${clamp(label.scale * 17, 9, 30)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff3cf";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 5;
    ctx.fillText(pad.supplied ? `${pad.name} ✓` : pad.name, label.x, label.y);
    ctx.shadowBlur = 0;
  }
}

function drawParcel(ctx, project, parcel) {
  const p = project(parcel.x, parcel.y, parcel.z);
  if (!p) return;
  const s = clamp(p.scale * 7, 2, 30);
  if (parcel.open > 0.15 && !parcel.landed) {
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 1.5, s * 1.7 * parcel.open, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = "#e8763c";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - s * 1.7 * parcel.open, p.y - s * 1.5);
    ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + s * 1.7 * parcel.open, p.y - s * 1.5);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.fillStyle = parcel.scored ? "#7ac74f" : "#c99a5b";
  ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 0.8);
  ctx.strokeStyle = "#7a5a33";
  ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s * 0.8);
}

function drawBalloon(ctx, game, project, balloon) {
  const bob = Math.sin(game.time * 0.5 + balloon.x) * 7;
  const p = project(balloon.x, balloon.y + bob, balloon.z);
  if (!p || p.depth > 3600) return;
  const r = clamp(p.scale * balloon.r, 3, 120);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 0.82, r, 0, 0, Math.PI * 2);
  ctx.clip();
  for (let i = -3; i < 4; i++) {
    ctx.fillStyle = balloon.stripes[Math.abs(i) % 2];
    ctx.fillRect(p.x + i * r * 0.28 - r * 0.14, p.y - r, r * 0.28, r * 2);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(60,40,30,0.75)";
  ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath();
  ctx.moveTo(p.x - r * 0.42, p.y + r * 0.82);
  ctx.lineTo(p.x - r * 0.2, p.y + r * 1.42);
  ctx.moveTo(p.x + r * 0.42, p.y + r * 0.82);
  ctx.lineTo(p.x + r * 0.2, p.y + r * 1.42);
  ctx.stroke();
  ctx.fillStyle = "#8a6238";
  ctx.fillRect(p.x - r * 0.24, p.y + r * 1.42, r * 0.48, r * 0.34);
  // Burner glow at dusk and night.
  if (game.sortie.night > 0.1) {
    ctx.beginPath();
    ctx.arc(p.x, p.y + r * 1.2, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = "#ffb84d";
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawClouds(ctx, game, camera, project, width, height) {
  const palette = game.sortie.palette;
  const drift = game.time * (2 + game.sortie.windKnots * 0.35);
  const clouds = WORLD.clouds
    .map((cloud) => ({ ...cloud, x: cloud.x + drift % 600 }))
    .filter((cloud) => dist2(camera, cloud) < 3400 * 3400)
    .sort((a, b) => dist2(camera, b) - dist2(camera, a));
  for (const cloud of clouds) {
    const p = project(cloud.x, cloud.y, cloud.z);
    if (!p || p.depth < 750) continue; // never a pancake across the lens
    const s = clamp(p.scale * cloud.s, 4, 205);
    if (p.x < -s * 2 || p.x > width + s * 2 || p.y < -s || p.y > height + s) continue;
    ctx.fillStyle = palette.cloud;
    for (let i = 0; i < cloud.puffs; i++) {
      const off = (i - cloud.puffs / 2) * s * 0.42;
      const wobble = Math.sin(cloud.seed + i * 2.1) * s * 0.1;
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + wobble, s * (0.52 - Math.abs(i - cloud.puffs / 2) * 0.07), s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Flat shaded base, the way real cumulus sits on its own shadow.
    ctx.fillStyle = game.sortie.night > 0.5 ? "rgba(30,44,74,0.55)" : "rgba(120,130,150,0.28)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + s * 0.16, s * 0.92, s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBirds(ctx, game, project) {
  ctx.strokeStyle = "rgba(30,40,55,0.8)";
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 7; i++) {
    const a = game.time * 0.14 + i * 0.9;
    const x = -520 + Math.cos(a) * (210 + i * 26);
    const z = 420 + Math.sin(a) * (210 + i * 26);
    const p = project(x, 190 + Math.sin(game.time + i) * 9, z);
    if (!p || p.depth > 2400) continue;
    const s = clamp(p.scale * 9, 2, 20);
    const flap = Math.sin(game.time * 7 + i * 1.7) * s * 0.42;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.24, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.24, p.x + s, p.y - flap);
    ctx.stroke();
  }
}

function drawFireworks(ctx, game, project) {
  for (const burst of game.fireworks) {
    const centre = project(burst.x, burst.y, burst.z);
    if (!centre) continue;
    for (const spark of burst.sparks) {
      const p = project(
        burst.x + spark.vx * burst.age,
        burst.y + spark.vy * burst.age - 26 * burst.age * burst.age,
        burst.z + spark.vz * burst.age,
      );
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 2.2, 1, 5), 0, Math.PI * 2);
      ctx.fillStyle = burst.color;
      ctx.globalAlpha = clamp(1 - burst.age / 2.4, 0, 1);
      ctx.shadowColor = burst.color;
      ctx.shadowBlur = 12;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }
}

function drawRain(ctx, game, width, height) {
  ctx.strokeStyle = "rgba(210,228,240,0.5)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const slant = -14 - game.plane.bank * 22;
  for (let i = 0; i < 240; i++) {
    const seed = i * 137.5;
    const x = (seed + game.time * 260) % (width + 80) - 40;
    const y = (seed * 1.7 + game.time * 980) % (height + 60) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant, y + 30);
  }
  ctx.stroke();
  // Squall gloom at the edges of the frame.
  const vignette = ctx.createRadialGradient(
    width / 2, height / 2, height * 0.42, width / 2, height / 2, height * 0.95,
  );
  vignette.addColorStop(0, "rgba(20,32,44,0)");
  vignette.addColorStop(1, "rgba(20,32,44,0.42)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawPlaneShadow(ctx, game, project) {
  const plane = game.plane;
  const ground = Math.max(groundHeightAt(plane.x, plane.z), 0);
  const p = project(plane.x, ground + 0.6, plane.z);
  if (!p) return;
  const heightAbove = clamp(plane.y - ground, 0, 420);
  const r = clamp(p.scale * (26 + heightAbove * 0.05), 4, 130);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.3, -plane.bank * 0.4, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(8,20,28,${clamp(0.42 - heightAbove / 900, 0.08, 0.42)})`;
  ctx.fill();
}

// The festival mail plane from behind and above: saffron fuselage, teal
// wings with dihedral, glass canopy, lantern pods, gear, flaps, strobe.
function drawChasePlane(ctx, game, width, height) {
  const plane = game.plane;
  const cx = width / 2;
  const cy = height * 0.64 - plane.pitch * height * 0.1;
  const s = height / 800;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.88);
  ctx.scale(s, s);

  // Exhaust puffs trailing from the cowl.
  for (let i = 0; i < 6; i++) {
    const t = ((game.time * 2.2 + i / 6) % 1);
    ctx.beginPath();
    ctx.arc((i % 2 ? 9 : -9) + Math.sin(i * 4) * 4, 58 + t * 92, 5 + t * 15, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(235,232,226,${0.2 * (1 - t) * (0.3 + plane.throttle)})`;
    ctx.fill();
  }

  // Main wings with dihedral, teal tops, saffron leading edges, roundels.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 16, -26);
    ctx.lineTo(side * 196, -58);
    ctx.lineTo(side * 208, -40);
    ctx.lineTo(side * 24, 16);
    ctx.closePath();
    ctx.fillStyle = "#1f7a72";
    ctx.fill();
    ctx.strokeStyle = "#14554f";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 16, -26);
    ctx.lineTo(side * 196, -58);
    ctx.lineTo(side * 199, -49);
    ctx.lineTo(side * 20, -18);
    ctx.closePath();
    ctx.fillStyle = "#e8a33c";
    ctx.fill();
    // Aileron hinge line and festival roundel.
    ctx.strokeStyle = "rgba(10,50,46,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 118, -34);
    ctx.lineTo(side * 196, -52);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 132, -38, 17, 0, Math.PI * 2);
    ctx.fillStyle = "#f6ecd8";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 132, -38, 11, 0, Math.PI * 2);
    ctx.fillStyle = "#c65d63";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 132, -38, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffcf4d";
    ctx.fill();
    // Flap panel, deflected when flaps are set.
    if (plane.flaps > 0) {
      ctx.beginPath();
      ctx.moveTo(side * 30, 12);
      ctx.lineTo(side * 104, -8);
      ctx.lineTo(side * 104, 6 + plane.flaps * 13);
      ctx.lineTo(side * 30, 24 + plane.flaps * 13);
      ctx.closePath();
      ctx.fillStyle = "#18625b";
      ctx.fill();
    }
    // Glowing lantern pod under each wing — the mail plane's signature.
    const podX = side * 92;
    const podY = -2;
    ctx.strokeStyle = "#5a463c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(podX, podY - 14);
    ctx.lineTo(podX, podY);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(podX, podY + 13, 13, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ffb84d";
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 26;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#b46a1e";
    ctx.lineWidth = 1.6;
    for (let rib = -1; rib <= 1; rib++) {
      ctx.beginPath();
      ctx.ellipse(podX, podY + 13, Math.abs(rib) * 6 + 4, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Navigation light at the wingtip: red left, green right.
    ctx.beginPath();
    ctx.arc(side * 204, -46, 6, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? "#ff4a3c" : "#3ce88a";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Fuselage: tapered saffron body, nose away from the camera.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, "#c47a24");
  body.addColorStop(0.5, "#f0aa3e");
  body.addColorStop(1, "#c47a24");
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(25, -88, 30, -44, 27, 4);
  ctx.bezierCurveTo(24, 48, 15, 82, 0, 92);
  ctx.bezierCurveTo(-15, 82, -24, 48, -27, 4);
  ctx.bezierCurveTo(-30, -44, -25, -88, 0, -96);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = "#9c5f18";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Teal spine stripe running nose to tail.
  ctx.beginPath();
  ctx.moveTo(0, -94);
  ctx.bezierCurveTo(7, -50, 7, 40, 0, 90);
  ctx.bezierCurveTo(-7, 40, -7, -50, 0, -94);
  ctx.fillStyle = "#1f7a72";
  ctx.fill();

  // Glass canopy with a sky reflection and the pilot's helmet inside.
  ctx.beginPath();
  ctx.ellipse(0, -38, 19, 34, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-18, -70, 18, -6);
  glass.addColorStop(0, "#cfeef7");
  glass.addColorStop(0.55, "#5d93ad");
  glass.addColorStop(1, "#2c546e");
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = "#17384a";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -30, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = "#f2e3c2";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -33, 10.5, Math.PI, 0);
  ctx.fillStyle = "#b4503c";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-7, -52, 5, 15, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fill();

  // Propeller blur disc and spinner at the nose.
  ctx.beginPath();
  ctx.ellipse(0, -99, 52, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(40,36,32,${0.16 + plane.throttle * 0.2})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(40,36,32,${0.3 + plane.throttle * 0.3})`;
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(0, -99);
    ctx.lineTo(Math.cos(a) * 50, -99 + Math.sin(a) * 12);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, -99, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#c64536";
  ctx.fill();

  // Tail: horizontal stabilisers, tall fin, rudder stripe, mail emblem.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, 66);
    ctx.lineTo(side * 74, 50);
    ctx.lineTo(side * 78, 62);
    ctx.lineTo(side * 12, 84);
    ctx.closePath();
    ctx.fillStyle = "#1f7a72";
    ctx.fill();
    ctx.strokeStyle = "#14554f";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, 34);
  ctx.lineTo(0, 96);
  ctx.lineTo(15, 96);
  ctx.bezierCurveTo(13, 66, 9, 46, 0, 34);
  ctx.closePath();
  ctx.fillStyle = "#c65d63";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 34);
  ctx.lineTo(0, 96);
  ctx.lineTo(-15, 96);
  ctx.bezierCurveTo(-13, 66, -9, 46, 0, 34);
  ctx.closePath();
  ctx.fillStyle = "#a84a50";
  ctx.fill();
  // Envelope emblem on the rear fuselage.
  ctx.save();
  ctx.translate(0, 22);
  ctx.fillStyle = "#f6ecd8";
  ctx.fillRect(-13, -9, 26, 18);
  ctx.strokeStyle = "#9c5f18";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-13, -9, 26, 18);
  ctx.beginPath();
  ctx.moveTo(-13, -9);
  ctx.lineTo(0, 3);
  ctx.lineTo(13, -9);
  ctx.stroke();
  ctx.restore();

  // Landing gear: legs, spats and wheels when down.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = "#3c4650";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * 20, 6);
      ctx.lineTo(side * 34, 40);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * 36, 50, 10, 14, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#22282e";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * 36, 50, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = "#c8ccd2";
      ctx.fill();
    }
    ctx.strokeStyle = "#3c4650";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.lineTo(0, 104);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 110, 6, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#22282e";
    ctx.fill();
  }

  // White tail strobe, double-flashing.
  const strobe = game.time % 1.4 < 0.07 || (game.time % 1.4 > 0.16 && game.time % 1.4 < 0.23);
  if (strobe) {
    ctx.beginPath();
    ctx.arc(0, 97, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 22;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawHaze(ctx, game, width, height) {
  ctx.fillStyle = game.sortie.palette.haze;
  ctx.fillRect(0, height * 0.4, width, height * 0.14);
}
