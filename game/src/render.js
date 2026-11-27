// The renderer — one clear job: everything the pilot sees. A 2.5D cockpit
// view: a dawn sky that brightens as the sun rises, recognisable Indonesian
// terrain projected in perspective (volcanoes, islets, sea, paddies), the
// mail plane's own nose and propeller, lit instruments, and the HUD.
// Everything is drawn with the canvas 2D API; no images, no network.

import { COLOURS, DAWN, ISLANDS } from './config.js';
import { makeRng } from './random.js';

// ---------------------------------------------------------------------------
// Camera: the plane looks along its heading with its pitch. A world point
// becomes a screen point by rotating into camera space and dividing by depth.
// ---------------------------------------------------------------------------
function makeCamera(plane, w, h) {
  const f = (h * 0.52) / Math.tan((62 * Math.PI) / 180 / 2); // focal length
  const cx = w / 2;
  const cy = h * 0.46;
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  const rx = Math.cos(plane.heading);
  const rz = -Math.sin(plane.heading);
  const horizonY = cy + f * Math.tan(plane.pitch);
  return {
    f, cx, cy, horizonY,
    project(x, z, y) {
      const dx = x - plane.x;
      const dz = z - plane.z;
      const camX = dx * rx + dz * rz;
      const camZ = dx * fx + dz * fz;
      if (camZ < 8) return null;
      const relY = y - plane.alt;
      const sy = horizonY - f * (relY / camZ);
      return { sx: cx + (f * camX) / camZ, sy, depth: camZ, scale: f / camZ };
    },
    // Bearing of a world point relative to where the nose points, in radians.
    bearingTo(x, z) {
      const dx = x - plane.x;
      const dz = z - plane.z;
      const bearing = Math.atan2(dx, dz);
      let d = bearing - plane.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    },
  };
}

// Dawn palette: mix the first-light colours toward full morning by progress.
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function dawnColours(progress) {
  return {
    // The sky is already light at first light: a dawn that reads as dawn,
    // not night, even at 05:26 — the top brightens early and the horizon
    // band starts warm.
    skyTop: mix(COLOURS.skyTopStart, COLOURS.skyTopEnd, 0.38 + progress * 0.55),
    skyHorizon: mix(COLOURS.skyHorizonStart, COLOURS.skyHorizonEnd, 0.25 + progress * 0.75),
    sunGlow: progress,
  };
}

// ---------------------------------------------------------------------------
// Sky, sun, sea and clouds
// ---------------------------------------------------------------------------
function drawSky(ctx, w, h, cam, progress, stormy) {
  const c = dawnColours(progress);
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 40);
  g.addColorStop(0, c.skyTop);
  g.addColorStop(0.62, mix(c.skyTop, c.skyHorizon, 0.55));
  g.addColorStop(1, c.skyHorizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, Math.max(0, cam.horizonY + 40));

  // The sun, low in the east, climbing as the morning goes on. Its bearing
  // is measured against the plane's heading, so it sits in the right place
  // whichever way the nose points.
  const sunElev = (-1 + progress * 17) * (Math.PI / 180);
  const sunAz = (DAWN.sunAzimuth * Math.PI) / 180;
  // Project the sun as a far point in its azimuth direction.
  const sunDirX = Math.sin(sunAz);
  const sunDirZ = Math.cos(sunAz);
  const bearing = Math.atan2(sunDirX, sunDirZ) - currentHeading;
  let db = bearing;
  while (db > Math.PI) db -= Math.PI * 2;
  while (db < -Math.PI) db += Math.PI * 2;
  if (Math.abs(db) < 1.4) {
    const sx = cam.cx + Math.tan(db) * cam.f;
    const sy = cam.horizonY - Math.tan(sunElev) * cam.f;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 180);
    glow.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
    glow.addColorStop(0.25, 'rgba(255, 190, 110, 0.55)');
    glow.addColorStop(1, 'rgba(255, 170, 90, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 190, sy - 190, 380, 380);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(sx, sy, 26 + progress * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sea below the horizon, glittering toward the sun.
  const sea = ctx.createLinearGradient(0, cam.horizonY, 0, h);
  sea.addColorStop(0, stormy ? '#274b5e' : COLOURS.seaShallow);
  sea.addColorStop(0.25, COLOURS.seaDeep);
  sea.addColorStop(1, '#0e2f44');
  ctx.fillStyle = sea;
  ctx.fillRect(0, Math.max(0, cam.horizonY), w, h - Math.max(0, cam.horizonY));

  // Sun glitter on the water, a dashed lane toward the east.
  if (Math.abs(db) < 1.2 && cam.horizonY < h) {
    const sx = cam.cx + Math.tan(db) * cam.f;
    ctx.strokeStyle = 'rgba(255, 220, 150, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = cam.horizonY + 14 + i * i * 1.6;
      if (y > h) break;
      const half = 8 + i * 9;
      ctx.beginPath();
      ctx.moveTo(sx - half, y);
      ctx.lineTo(sx + half, y);
      ctx.stroke();
    }
  }
}

// The renderer's current heading is kept in a module slot so drawSky can
// place the sun without a second parameter thread.
let currentHeading = 0;

// ---------------------------------------------------------------------------
// Terrain: islands as projected landmasses, volcano cones, strips, palms.
// ---------------------------------------------------------------------------
function drawIsland(ctx, cam, island, world, progress) {
  const centre = cam.project(island.x, island.z, island.elevation + 10);
  if (!centre || centre.depth > 55000) return;
  const scale = centre.scale;
  const baseColour = island.kind === 'volcano' ? '#5f7d46'
    : island.kind === 'rice' ? '#5da24a'
    : island.kind === 'islets' ? '#3f8f6a'
    : island.kind === 'beach' ? '#7fae62' : '#4a7d4f';
  // Footprint ring, projected point by point: an outer sand shore at sea
  // level, then an inner hill ring at the real ground height, so the island
  // rises out of the water instead of lying flat on it. Volcano islands
  // wear a green scrub skirt with the grey ash cone on top, so the land
  // reads green against the blue sea and the cone reads as a volcano.
  const hillColour = island.kind === 'volcano' ? '#8a8378'
    : island.kind === 'rice' ? '#4a8a3e'
    : island.kind === 'islets' ? '#2f7a58'
    : island.kind === 'beach' ? '#6a9a52' : '#356b40';
  function ringPoints(radiusFrac) {
    const pts = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = island.x + Math.cos(a) * island.radius * radiusFrac;
      const pz = island.z + Math.sin(a) * island.radius * radiusFrac;
      const gy = world.rawGroundHeight(px, pz);
      const p = cam.project(px, pz, Math.max(gy, 2));
      if (p) pts.push(p);
    }
    return pts;
  }
  const outer = ringPoints(0.98);
  if (outer.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(outer[0].sx, outer[0].sy);
    for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i].sx, outer[i].sy);
    ctx.closePath();
    ctx.fillStyle = '#d9c48f'; // sand shore
    ctx.fill();
  }
  const inner = ringPoints(0.85);
  if (inner.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(inner[0].sx, inner[0].sy);
    for (let i = 1; i < inner.length; i++) ctx.lineTo(inner[i].sx, inner[i].sy);
    ctx.closePath();
    ctx.fillStyle = baseColour;
    ctx.fill();
  }
  const crown = ringPoints(0.5);
  if (crown.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(crown[0].sx, crown[0].sy);
    for (let i = 1; i < crown.length; i++) ctx.lineTo(crown[i].sx, crown[i].sy);
    ctx.closePath();
    ctx.fillStyle = hillColour;
    ctx.fill();
  }

  // The volcano cone: a wide base so the cone reads as a volcano even
  // from 8 km out, not a spike — its footprint is a third of the island.
  if (island.cone > 0) {
    const spread = island.radius * 0.30;
    const peak = cam.project(island.x, island.z, island.elevation + island.cone);
    const baseL = cam.project(
      island.x - Math.cos(island.stripHeading * Math.PI / 180) * spread,
      island.z + Math.sin(island.stripHeading * Math.PI / 180) * spread,
      island.elevation);
    const baseR = cam.project(
      island.x + Math.cos(island.stripHeading * Math.PI / 180) * spread,
      island.z - Math.sin(island.stripHeading * Math.PI / 180) * spread,
      island.elevation);
    if (peak && baseL && baseR) {
      // Two flanks: the sunlit east face warm, the west face in shadow, so
      // the cone has a lit side and a dark side instead of one flat grey.
      const midX = (baseL.sx + baseR.sx) / 2;
      const midY = (baseL.sy + baseR.sy) / 2;
      ctx.beginPath();
      ctx.moveTo(baseL.sx, baseL.sy);
      ctx.lineTo(peak.sx, peak.sy);
      ctx.lineTo(midX, midY);
      ctx.closePath();
      ctx.fillStyle = island.id === 'krakatau' ? '#6b4a38' : '#8a7a63';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(peak.sx, peak.sy);
      ctx.lineTo(baseR.sx, baseR.sy);
      ctx.lineTo(midX, midY);
      ctx.closePath();
      ctx.fillStyle = island.id === 'krakatau' ? '#33261f' : '#4e4438';
      ctx.fill();
      // Crater rim: a pale ellipse at the peak, with a dark mouth, so the
      // top reads as a crater instead of a pointed hill.
      const rimW = Math.max(5, Math.abs(baseR.sx - baseL.sx) * 0.09);
      ctx.fillStyle = 'rgba(235, 220, 195, 0.85)';
      ctx.beginPath();
      ctx.ellipse(peak.sx, peak.sy + 2, rimW, rimW * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#241a14';
      ctx.beginPath();
      ctx.ellipse(peak.sx, peak.sy + 2, rimW * 0.55, rimW * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      // Smoke rising from the crater, drifting east with the morning wind.
      const puffs = island.id === 'bromo' ? 4 : 3;
      for (let i = 0; i < puffs; i++) {
        const px = peak.sx + 10 + i * (12 + i * 4);
        const py = peak.sy - 10 - i * 13 - progress * 4;
        const pr = 7 + i * 5;
        ctx.fillStyle = `rgba(228, 226, 220, ${0.55 - i * 0.09})`;
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * 0.45, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawStrip(ctx, cam, world, island, isTarget) {
  const { hx, hz, px, pz, cx, cz } = world.stripRect(island);
  const half = island.stripLength / 2;
  const wHalf = island.stripWidth / 2;
  const corners = [
    [cx - hx * half - px * wHalf, cz - hz * half - pz * wHalf],
    [cx + hx * half - px * wHalf, cz + hz * half - pz * wHalf],
    [cx + hx * half + px * wHalf, cz + hz * half + pz * wHalf],
    [cx - hx * half + px * wHalf, cz - hz * half + pz * wHalf],
  ].map(([x, z]) => cam.project(x, z, island.elevation + 1));
  if (corners.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(corners[0].sx, corners[0].sy);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].sx, corners[i].sy);
  ctx.closePath();
  ctx.fillStyle = isTarget ? '#d8c690' : COLOURS.runway;
  ctx.fill();
  ctx.strokeStyle = isTarget ? '#fff6d8' : COLOURS.runwayEdge;
  ctx.lineWidth = isTarget ? 3 : 2;
  ctx.stroke();
  // Centreline dashes.
  ctx.strokeStyle = 'rgba(255, 250, 230, 0.9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 12]);
  const c1 = cam.project(cx - hx * half * 0.9, cz - hz * half * 0.9, island.elevation + 1.2);
  const c2 = cam.project(cx + hx * half * 0.9, cz + hz * half * 0.9, island.elevation + 1.2);
  if (c1 && c2) {
    ctx.beginPath();
    ctx.moveTo(c1.sx, c1.sy);
    ctx.lineTo(c2.sx, c2.sy);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Threshold bars across both ends, so the strip reads as a runway from
  // kilometres out instead of a pale smear.
  ctx.strokeStyle = 'rgba(255, 250, 230, 0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(corners[0].sx, corners[0].sy);
  ctx.lineTo(corners[3].sx, corners[3].sy);
  ctx.moveTo(corners[1].sx, corners[1].sy);
  ctx.lineTo(corners[2].sx, corners[2].sy);
  ctx.stroke();

  // Target ring over the destination strip: a floating amber ring, big
  // enough to find at 8 km, with a dashed guide line dropping from it to
  // the strip so the eye lands on the runway under the ring.
  if (isTarget) {
    const ring = cam.project(cx, cz, island.elevation + 120);
    if (ring && ring.depth > 30) {
      const r = Math.max(22, 300000 / ring.depth);
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(ring.sx, ring.sy, r, r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 179, 71, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      const foot = cam.project(cx, cz, island.elevation + 2);
      if (foot) {
        ctx.beginPath();
        ctx.moveTo(ring.sx, ring.sy);
        ctx.lineTo(foot.sx, foot.sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffb347';
      ctx.font = `bold ${Math.max(13, Math.min(22, r * 0.5))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(island.name.toUpperCase(), ring.sx, ring.sy - r * 0.38 - 10);
    }
  }
}

// Palms near a strip, as small tufts when close enough to matter.
function drawPalms(ctx, cam, island) {
  for (const palm of island.palms) {
    const px = island.x + palm.dx;
    const pz = island.z + palm.dz;
    const p = cam.project(px, pz, 14 * palm.size);
    if (!p || p.depth > 9000) continue;
    const s = Math.max(2, 900 / p.depth * palm.size);
    ctx.strokeStyle = '#1d4d24';
    ctx.lineWidth = Math.max(1, s * 0.25);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + palm.size;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.sx + Math.cos(a) * s, p.sy - Math.abs(Math.sin(a)) * s * 0.7);
      ctx.stroke();
    }
  }
}

function drawClouds(ctx, cam, world, t) {
  const rng = makeRng(world.seed + 99);
  for (let i = 0; i < 14; i++) {
    const cx = rng.range(0, world.worldWidth);
    const cz = rng.range(0, world.worldDepth);
    const cy = 900 + rng.range(0, 500);
    const p = cam.project(cx, cz, cy);
    if (!p || p.depth > 60000) continue;
    const s = Math.max(8, 9000 / p.depth);
    ctx.fillStyle = 'rgba(255, 248, 235, 0.75)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, s * 3.2, s * 0.9, 0, 0, Math.PI * 2);
    ctx.ellipse(p.sx - s * 1.6, p.sy + s * 0.3, s * 1.8, s * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Monsoon cells: dark bellies low on the horizon.
  for (const cell of world.cells) {
    const p = cam.project(cell.x, cell.z, 700);
    if (!p || p.depth > 60000) continue;
    const s = Math.max(20, (cell.radius * 1.6 * cam.f) / p.depth);
    const g = ctx.createRadialGradient(p.sx, p.sy, 4, p.sx, p.sy, s);
    g.addColorStop(0, `rgba(40, 44, 58, ${cell.darkness})`);
    g.addColorStop(1, 'rgba(40, 44, 58, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, s, s * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// The aircraft in frame: engine cowling, spinning propeller, wing struts.
// ---------------------------------------------------------------------------
function drawAircraft(ctx, w, h, plane, t) {
  const cx = w / 2;
  const dashY = h * 0.82;
  const baseY = h * 0.80;
  // Lower wing, seen from the cockpit: it sweeps out from the fuselage
  // sides and rises above the dashboard top near the nose, so a red wing
  // wedge is always in frame on both sides of the cowling instead of
  // hiding behind the panel.
  ctx.fillStyle = '#8c2f26';
  ctx.beginPath();
  ctx.moveTo(cx - 100, baseY - 18);
  ctx.lineTo(cx - w * 0.45, baseY + 40);
  ctx.lineTo(cx - w * 0.45, baseY + 74);
  ctx.lineTo(cx - 100, baseY + 16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 100, baseY - 18);
  ctx.lineTo(cx + w * 0.45, baseY + 40);
  ctx.lineTo(cx + w * 0.45, baseY + 74);
  ctx.lineTo(cx + 100, baseY + 16);
  ctx.closePath();
  ctx.fill();
  // Aileron hinge line along each wing, and a sunlit leading edge.
  ctx.strokeStyle = '#5e1d15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 100, baseY - 2);
  ctx.lineTo(cx - w * 0.45, baseY + 56);
  ctx.moveTo(cx + 100, baseY - 2);
  ctx.lineTo(cx + w * 0.45, baseY + 56);
  ctx.stroke();
  ctx.strokeStyle = '#c65a48';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 100, baseY - 18);
  ctx.lineTo(cx - w * 0.45, baseY + 40);
  ctx.moveTo(cx + 100, baseY - 18);
  ctx.lineTo(cx + w * 0.45, baseY + 40);
  ctx.stroke();

  // Engine cowling: a rounded nose dead ahead, a little larger than before.
  const cow = ctx.createLinearGradient(cx, baseY - 64, cx, baseY + 30);
  cow.addColorStop(0, '#b8a06a');
  cow.addColorStop(0.5, '#8f7a4a');
  cow.addColorStop(1, '#5e4d2e');
  ctx.fillStyle = cow;
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 6, 100, 64, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d2f1a';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Exhaust stubs on the cowling flanks.
  ctx.fillStyle = '#2e2113';
  ctx.beginPath();
  ctx.ellipse(cx - 96, baseY - 2, 10, 5, 0.3, 0, Math.PI * 2);
  ctx.ellipse(cx + 96, baseY - 2, 10, 5, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Spinning propeller: a translucent disc plus two blurred blades.
  const spin = t * (4 + plane.throttle * 22);
  ctx.save();
  ctx.translate(cx, baseY - 6);
  ctx.rotate(spin % Math.PI);
  ctx.fillStyle = 'rgba(40, 30, 18, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 10, 150, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = 'rgba(40, 30, 18, 0.20)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 10, 150, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Prop hub.
  ctx.fillStyle = '#2e2113';
  ctx.beginPath();
  ctx.arc(cx, baseY - 6, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9a86a';
  ctx.beginPath();
  ctx.arc(cx, baseY - 6, 5, 0, Math.PI * 2);
  ctx.fill();

  // Windscreen struts.
  ctx.strokeStyle = '#2e2113';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 150, baseY - 40);
  ctx.lineTo(cx - 210, h * 0.42);
  ctx.moveTo(cx + 150, baseY - 40);
  ctx.lineTo(cx + 210, h * 0.42);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Instruments: lit dials on a wood dashboard.
// ---------------------------------------------------------------------------
function dial(ctx, x, y, r, label, valueText, needleAngle, min, max, val) {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  g.addColorStop(0, '#f7ecd0');
  g.addColorStop(0.85, '#e8d9ae');
  g.addColorStop(1, '#8a6f3f');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2e2113';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Tick marks.
  ctx.strokeStyle = '#3a2c14';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = (-Math.PI * 0.75) + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
    ctx.lineTo(Math.cos(a) * (r - 9), Math.sin(a) * (r - 9));
    ctx.stroke();
  }
  const frac = Math.max(0, Math.min(1, (val - min) / (max - min)));
  const ang = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = '#a32c1e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(ang) * (r - 10), Math.sin(ang) * (r - 10));
  ctx.stroke();
  ctx.fillStyle = '#2e2113';
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2c14';
  ctx.font = `bold ${Math.max(9, r * 0.28)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, r * 0.42);
  ctx.font = `${Math.max(10, r * 0.34)}px sans-serif`;
  ctx.fillText(valueText, 0, -r * 0.28);
  ctx.restore();
}

function drawDashboard(ctx, w, h, plane, cg, stalled, dayProgress) {
  const dashY = h * 0.82;
  const wood = ctx.createLinearGradient(0, dashY, 0, h);
  wood.addColorStop(0, '#4a2f1c');
  wood.addColorStop(0.12, '#6b4423');
  wood.addColorStop(1, '#2e1c0e');
  ctx.fillStyle = wood;
  ctx.fillRect(0, dashY, w, h - dashY);
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashY);
  ctx.lineTo(w, dashY);
  ctx.stroke();

  const r = Math.min(44, h * 0.055);
  const cy = dashY + (h - dashY) * 0.52;
  const gap = r * 2.5;
  const cx = w / 2;

  dial(ctx, cx - gap * 2, cy, r, 'SPEED', `${Math.round(plane.speed * 3.6)}`, 0, 0, 230, plane.speed * 3.6);
  dial(ctx, cx - gap, cy, r, 'ALT m', `${Math.round(plane.alt)}`, 0, 0, 3000, plane.alt);
  // Compass dial: a rotating card instead of a needle.
  ctx.save();
  ctx.translate(cx, cy);
  const cg2 = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  cg2.addColorStop(0, '#f7ecd0');
  cg2.addColorStop(0.85, '#e8d9ae');
  cg2.addColorStop(1, '#8a6f3f');
  ctx.fillStyle = cg2;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2e2113'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save();
  ctx.rotate(-plane.heading);
  ctx.fillStyle = '#3a2c14';
  ctx.font = `bold ${Math.max(10, r * 0.3)}px sans-serif`;
  ctx.textAlign = 'center';
  const pts = ['N', 'E', 'S', 'W'];
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    ctx.fillText(pts[i], Math.sin(a) * (r - 13), -Math.cos(a) * (r - 13) + 4);
  }
  ctx.restore();
  ctx.fillStyle = '#a32c1e';
  ctx.beginPath();
  ctx.moveTo(0, -r + 4);
  ctx.lineTo(-5, -r + 14);
  ctx.lineTo(5, -r + 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2c14';
  ctx.font = `bold ${Math.max(9, r * 0.28)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('HDG', 0, r * 0.42);
  ctx.font = `${Math.max(10, r * 0.34)}px sans-serif`;
  ctx.fillText(`${Math.round(((plane.heading * 180) / Math.PI) % 360)}°`, 0, -r * 0.28);
  ctx.restore();

  dial(ctx, cx + gap, cy, r, 'FUEL L', `${Math.round(plane.fuel)}`, 0, 0, 100, plane.fuel);
  // CG gauge: a horizontal balance bar, needle swings with the load.
  ctx.save();
  ctx.translate(cx + gap * 2, cy);
  ctx.fillStyle = '#e8d9ae';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2e2113'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = '#3a2c14'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r + 8, 0); ctx.lineTo(r - 8, 0); ctx.stroke();
  ctx.fillStyle = '#3a2c14';
  ctx.font = `bold ${Math.max(8, r * 0.22)}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('TAIL', -r + 6, r * 0.62);
  ctx.textAlign = 'right';
  ctx.fillText('NOSE', r - 6, r * 0.62);
  ctx.textAlign = 'center';
  const nx = cg * (r - 14);
  ctx.fillStyle = cg > 0.4 ? '#a32c1e' : cg < -0.4 ? '#b07a1e' : '#2e6b3a';
  ctx.beginPath();
  ctx.moveTo(nx, -r + 14);
  ctx.lineTo(nx - 6, -r + 26);
  ctx.lineTo(nx + 6, -r + 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2c14';
  ctx.font = `bold ${Math.max(9, r * 0.26)}px sans-serif`;
  ctx.fillText('LOAD', 0, r * 0.42);
  ctx.font = `${Math.max(10, r * 0.32)}px sans-serif`;
  ctx.fillText(`${Math.round(plane.loadKg)}kg`, 0, -r * 0.28);
  ctx.restore();

  // Throttle lever on the left of the panel.
  ctx.fillStyle = '#1c1208';
  ctx.fillRect(18, dashY + 10, 14, h - dashY - 20);
  ctx.fillStyle = '#c9a86a';
  const leverY = dashY + 12 + (1 - plane.throttle) * (h - dashY - 32);
  ctx.fillRect(14, leverY, 22, 10);
  ctx.fillStyle = '#e8d9ae';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('THR', 36, dashY + 22);

  // Stall warning lamp.
  if (stalled && !plane.onGround) {
    ctx.fillStyle = `rgba(220, 40, 20, ${0.55 + 0.45 * Math.sin(plane.time * 12)})`;
    ctx.beginPath();
    ctx.arc(w - 30, dashY + 22, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd9d0';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('STALL', w - 46, dashY + 26);
  }
  if (plane.flaps) {
    ctx.fillStyle = '#7fc4ff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('FLAPS DOWN', w - 30, dashY + 46);
  }
}

// ---------------------------------------------------------------------------
// HUD: the numbers a pilot reads at a glance.
// ---------------------------------------------------------------------------
function drawHud(ctx, w, h, plane, game, world) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Top bar.
  ctx.fillStyle = 'rgba(12, 18, 30, 0.55)';
  ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = '#ffe9b8';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`ALT ${Math.round(plane.alt)} m`, 16, 24);
  ctx.fillText(`SPD ${Math.round(plane.speed * 3.6)} km/h`, 200, 24);
  const hdg = Math.round(((plane.heading * 180) / Math.PI) % 360);
  ctx.fillText(`HDG ${String(hdg).padStart(3, '0')}°`, 400, 24);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#cfe3ff';
  ctx.fillText(`FUEL ${Math.round(plane.fuel)} L`, 16, 46);
  ctx.fillText(`MAIL ${Math.round(plane.loadKg)} kg`, 150, 46);
  ctx.fillText(`SCORE ${game.score}`, 290, 46);
  const clock = game.clockMinutes;
  const hh = Math.floor(clock / 60);
  const mm = Math.floor(clock % 60);
  ctx.fillText(`TIME ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, 420, 46);
  ctx.fillText(`DELIVERED ${game.delivered}/${game.totalDeliveries}`, 540, 46);

  // Destination guidance: distance and bearing measured to the STRIP, not
  // the island centre — the strip is what the pilot has to hit.
  const dest = game.destination;
  if (dest) {
    const strip = world.stripRect(dest);
    const dx = strip.cx - plane.x;
    const dz = strip.cz - plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    let rel = bearing - plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`▸ ${dest.name.toUpperCase()}  ${(dist / 1000).toFixed(1)} km`, w - 16, 24);
    // Turn arrow: which way to steer.
    const arrow = rel > 0.12 ? '⟶ turn RIGHT' : rel < -0.12 ? '⟵ turn LEFT' : '✓ on course';
    ctx.font = '15px sans-serif';
    ctx.fillText(arrow, w - 16, 46);
    // Edge arrow pointing at the destination when it is off-screen.
    if (Math.abs(rel) > 0.6) {
      const ay = h * 0.32;
      const ax = rel > 0 ? w - 40 : 40;
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      if (rel > 0) {
        ctx.moveTo(ax - 14, ay - 12); ctx.lineTo(ax + 10, ay); ctx.lineTo(ax - 14, ay + 12);
      } else {
        ctx.moveTo(ax + 14, ay - 12); ctx.lineTo(ax - 10, ay); ctx.lineTo(ax + 14, ay + 12);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.textAlign = 'left';

  // Message line (landing calls, storm warnings, delivery confirmations).
  if (game.message && game.messageUntil > game.now) {
    ctx.fillStyle = 'rgba(12, 18, 30, 0.65)';
    const mw = ctx.measureText(game.message).width + 32;
    ctx.fillRect((w - mw) / 2, h * 0.62, mw, 34);
    ctx.fillStyle = '#ffe9b8';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.message, w / 2, h * 0.62 + 23);
    ctx.textAlign = 'left';
  }
}

// ---------------------------------------------------------------------------
// The whole frame.
// ---------------------------------------------------------------------------
export function renderFrame(ctx, w, h, state) {
  const { plane, world, game, t } = state;
  currentHeading = plane.heading;
  const progress = game.dayProgress;
  const cam = makeCamera(plane, w, h);
  const stormy = !!state.stormCell;

  ctx.clearRect(0, 0, w, h);
  drawSky(ctx, w, h, cam, progress, stormy);
  drawClouds(ctx, cam, world, t);

  // Islands far to near, so nearer land overlaps farther land.
  const sorted = [...world.islands].sort((a, b) => {
    const da = Math.hypot(a.x - plane.x, a.z - plane.z);
    const db = Math.hypot(b.x - plane.x, b.z - plane.z);
    return db - da;
  });
  for (const isl of sorted) {
    drawIsland(ctx, cam, isl, world, progress);
  }
  for (const isl of sorted) {
    const d = Math.hypot(isl.x - plane.x, isl.z - plane.z);
    if (d < 26000) {
      drawStrip(ctx, cam, world, isl, game.destination && isl.id === game.destination.id);
    }
  }
  for (const isl of sorted) {
    const d = Math.hypot(isl.x - plane.x, isl.z - plane.z);
    if (d < 9000) drawPalms(ctx, cam, isl);
  }

  drawDashboard(ctx, w, h, plane, state.cg, state.stalled, progress);
  // The aircraft sits in front of the panel: nose, cowling and propeller.
  drawAircraft(ctx, w, h, plane, t);
  drawHud(ctx, w, h, plane, game, world);

  // Vignette for the dawn mood.
  const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10, 8, 20, 0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
}
