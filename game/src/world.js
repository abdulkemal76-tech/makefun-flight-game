// The archipelago itself — one clear job: where the islands are, how high
// the ground is under any point, and where the monsoon cells drift.
// Terrain is a height function: sea is 0, islands rise as smooth hills, and
// the two volcanoes rise as cones. The renderer asks it for heights; the
// physics asks it whether the plane has hit the ground.

import { ISLANDS, WORLD, WEATHER, MAIL_SACKS } from './config.js';
import { makeRng, noise2 } from './random.js';

// Island footprints: each island is a flattened hill with a radius and a peak
// height; volcanoes get a steep cone on top.
const FOOTPRINTS = {
  priok:      { radius: 5200, peak: 60, cone: 0 },
  krakatau:   { radius: 4200, peak: 240, cone: 640 },
  bromo:      { radius: 6800, peak: 900, cone: 420 },
  bali:       { radius: 6000, peak: 320, cone: 0 },
  lombok:     { radius: 4600, peak: 180, cone: 0 },
  rajaampat:  { radius: 5400, peak: 140, cone: 0 },
};

export function buildWorld(seed) {
  const rng = makeRng(seed);
  const islands = ISLANDS.map((def) => {
    const fp = FOOTPRINTS[def.id];
    return {
      ...def,
      radius: fp.radius,
      peak: fp.peak,
      cone: fp.cone,
      // A few palm clusters and huts scattered near the strip, placed once.
      palms: Array.from({ length: 26 }, () => ({
        dx: rng.range(-fp.radius * 0.9, fp.radius * 0.9),
        dz: rng.range(-fp.radius * 0.9, fp.radius * 0.9),
        size: rng.range(0.7, 1.4),
      })),
      huts: Array.from({ length: 7 }, () => ({
        dx: rng.range(-900, 900),
        dz: rng.range(-900, 900),
        w: rng.range(14, 26),
      })),
    };
  });

  // Monsoon cells: dark, drifting rain cells with a wind vector each.
  const cells = Array.from({ length: WEATHER.cellCount }, (_, i) => {
    const angle = rng.range(0, Math.PI * 2);
    return {
      x: 20000 + rng.range(0, 55000),
      z: 12000 + rng.range(0, 34000),
      radius: WEATHER.cellRadius * rng.range(0.8, 1.25),
      windDir: angle,
      windSpeed: WEATHER.cellWind * rng.range(0.8, 1.2),
      driftDir: rng.range(0, Math.PI * 2),
      driftSpeed: WEATHER.cellDrift * rng.range(0.7, 1.3),
      darkness: rng.range(0.55, 0.8),
      seed: i * 31 + 7,
    };
  });

  // Ground height at any (x, z): the highest island hill under the point,
  // plus a little noise so the jungle is not a billiard table.
  function groundHeight(x, z) {
    let h = 0;
    for (const isl of islands) {
      const dx = x - isl.x;
      const dz = z - isl.z;
      const d = Math.hypot(dx, dz);
      if (d < isl.radius) {
        const t = 1 - d / isl.radius; // 1 at the centre, 0 at the shore
        const hill = isl.peak * t * t * (3 - 2 * t);
        h = Math.max(h, hill);
        if (isl.cone > 0) {
          const cd = Math.hypot(dx, dz);
          const coneR = isl.radius * 0.28;
          if (cd < coneR) {
            const ct = 1 - cd / coneR;
            h = Math.max(h, isl.peak * 0.55 + isl.cone * ct);
          }
        }
      }
    }
    if (h > 2) {
      h += noise2(x / 900, z / 900, seed) * 26 - 6;
      h = Math.max(h, 2);
    }
    return h;
  }

  // The strip is graded flat: within the strip rectangle the ground is the
  // island's strip elevation, so a landing is a fair test of speed, not luck.
  // Around it, an apron blends the pad into the natural hill over 600 m, so
  // no approach ends in a cliff or a bowl.
  function stripCentre(island) {
    return { x: island.x + (island.stripDx || 0), z: island.z + (island.stripDz || 0) };
  }

  function stripRect(island) {
    const c = stripCentre(island);
    const heading = (island.stripHeading * Math.PI) / 180;
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);
    const px = Math.cos(heading);
    const pz = -Math.sin(heading);
    return { heading, hx, hz, px, pz, cx: c.x, cz: c.z };
  }

  function groundHeightWithStrip(x, z) {
    for (const isl of islands) {
      const c = stripCentre(isl);
      const { hx, hz, px, pz } = stripRect(isl);
      const along = (x - c.x) * hx + (z - c.z) * hz;
      const across = (x - c.x) * px + (z - c.z) * pz;
      const halfL = isl.stripLength / 2;
      const halfW = isl.stripWidth / 2;
      if (Math.abs(along) <= halfL && Math.abs(across) <= halfW) {
        return isl.elevation;
      }
      const aOut = Math.max(0, Math.abs(along) - halfL);
      const cOut = Math.max(0, Math.abs(across) - halfW);
      const dist = Math.hypot(aOut, cOut);
      if (dist < 600) {
        const hill = groundHeight(x, z);
        const t = dist / 600;
        const s = t * t * (3 - 2 * t);
        return isl.elevation + (hill - isl.elevation) * s;
      }
    }
    return groundHeight(x, z);
  }

  // Where on the strip the plane sits at the start of a leg (threshold end).
  function stripThreshold(island, atFarEnd = false) {
    const c = stripCentre(island);
    const { hx, hz } = stripRect(island);
    const s = atFarEnd ? 1 : -1;
    return {
      x: c.x + hx * (island.stripLength / 2 - 60) * s,
      z: c.z + hz * (island.stripLength / 2 - 60) * s,
      heading: island.stripHeading,
    };
  }

  // How far a leg is, and what it costs in fuel at cruise burn. Measured
  // strip to strip, since that is the distance the pilot actually flies.
  function legInfo(from, to) {
    const fc = stripCentre(from);
    const tc = stripCentre(to);
    const dx = tc.x - fc.x;
    const dz = tc.z - fc.z;
    const distance = Math.hypot(dx, dz);
    const minutes = distance / (48 * 60); // cruise 48 m/s
    const fuel = minutes * 60 * 0.055;
    return { distance, minutes, fuel };
  }

  function islandById(id) {
    return islands.find((i) => i.id === id);
  }

  function mailFor(islandId) {
    return MAIL_SACKS.filter((m) => m.to === islandId);
  }

  return {
    seed,
    islands,
    cells,
    groundHeight: groundHeightWithStrip,
    rawGroundHeight: groundHeight,
    stripRect,
    stripThreshold,
    legInfo,
    islandById,
    mailFor,
    worldWidth: WORLD.width,
    worldDepth: WORLD.depth,
  };
}

// Move the monsoon cells with the clock; they grow stronger as the morning
// wears on, so the last legs are flown in worse weather than the first.
export function updateWeather(world, dt, dayProgress) {
  const closing = 1 + WEATHER.closingRate * dayProgress;
  for (const cell of world.cells) {
    cell.x += Math.cos(cell.driftDir) * cell.driftSpeed * closing * dt;
    cell.z += Math.sin(cell.driftDir) * cell.driftSpeed * closing * dt;
    // Wrap around the map edges so cells never vanish entirely.
    if (cell.x < 0) cell.x += WORLD.width;
    if (cell.x > WORLD.width) cell.x -= WORLD.width;
    if (cell.z < 0) cell.z += WORLD.depth;
    if (cell.z > WORLD.depth) cell.z -= WORLD.depth;
    cell.strength = closing;
  }
}

// Wind felt at a point: the sum of every cell covering it, plus a light
// prevailing easterly breeze. Returns { wx, wz } in m/s.
export function windAt(world, x, z) {
  let wx = 2.5;
  let wz = 0.5;
  for (const cell of world.cells) {
    const d = Math.hypot(x - cell.x, z - cell.z);
    if (d < cell.radius) {
      const falloff = 1 - d / cell.radius;
      const s = (cell.strength || 1) * falloff;
      wx += Math.cos(cell.windDir) * cell.windSpeed * s;
      wz += Math.sin(cell.windDir) * cell.windSpeed * s;
    }
  }
  return { wx, wz };
}

// Is the point inside a rain cell? The renderer darkens the sky there and
// the physics shakes the plane.
export function inStorm(world, x, z) {
  for (const cell of world.cells) {
    if (Math.hypot(x - cell.x, z - cell.z) < cell.radius) return cell;
  }
  return null;
}
