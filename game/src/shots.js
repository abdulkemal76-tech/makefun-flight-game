// Screenshot staging — one clear job: turn ?shot=start|play|end (and ?seed=N)
// into a real, playable game state, so a screenshot is a render of the
// game's own code, not a mock-up. The staged state then just sits there
// while the browser takes its picture.

import { PLANE, MAIL_SACKS } from './config.js';

export function stageShot(shot, game, world, startDay, flyTo, endDay, restart) {
  if (shot === 'start') {
    // Title screen: the plane on the Priok strip at first light, engine idling.
    game.state = 'title';
    game.plane.throttle = 0.25;
    game.plane.loadKg = 0;
    game.dayProgress = 0.06;
    game.clockMinutes = 5 * 60 + 26;
    game.clockText = '05:26';
    return true;
  }

  if (shot === 'play') {
    // Mid-flight, cockpit lit, the Bromo strip and its target ring ahead:
    // the plane is over the sea east of Krakatau, climbing toward Bromo at
    // cruise, carrying the seed parcels, sun rising off the right wing.
    startDay();
    const bromo = world.islandById('bromo');
    const sack = MAIL_SACKS.find((m) => m.to === 'bromo');
    flyTo(sack);
    const p = game.plane;
    // Place the plane on the approach: 5.2 km out from the strip (not the
    // island centre — the strip sits on the coastal fringe), 140 m above
    // the strip, lined up on the strip heading, at cruise throttle, flaps
    // up — close enough that the volcano cone, its crater smoke and the
    // threshold bars fill the frame, far enough that the whole island
    // still reads as a landmass.
    const headingRad = (bromo.stripHeading * Math.PI) / 180;
    const backX = Math.sin(headingRad);
    const backZ = Math.cos(headingRad);
    const strip = world.stripRect(bromo);
    p.x = strip.cx - backX * 5200;
    p.z = strip.cz - backZ * 5200;
    p.alt = 640; // 140 m above Bromo's 500 m strip, below the 900 m caldera rim
    p.heading = headingRad;
    p.speed = 46;
    p.throttle = 0.72;
    p.pitch = 0.04;
    p.bank = 0;
    p.verticalSpeed = 0.5;
    p.onGround = false;
    p.fuel = 71;
    game.clockMinutes = 5 * 60 + 48;
    game.clockText = '05:48';
    game.dayProgress = 0.3;
    game.message = 'BROMO — 5.2 km · seed parcels aboard · watch the weight';
    game.messageUntil = game.now + 3600;
    return true;
  }

  if (shot === 'end') {
    // The day is done: all five sacks delivered, the plane parked on the
    // Raja Ampat strip at full morning, score tallied.
    restart();
    const raja = world.islandById('rajaampat');
    const t = world.stripThreshold(raja, false);
    game.plane.x = t.x;
    game.plane.z = t.z;
    game.plane.heading = (raja.stripHeading * Math.PI) / 180;
    game.plane.alt = raja.elevation + 1.2;
    game.plane.speed = 0;
    game.plane.throttle = 0;
    game.plane.onGround = true;
    game.plane.fuel = 23;
    game.delivered = MAIL_SACKS.length;
    game.softLandings = 4;
    game.hardLandings = 1;
    game.score = 640;
    game.clockMinutes = 6 * 60 + 41;
    game.clockText = '06:41';
    game.dayProgress = 0.85;
    game.currentIsland = raja;
    game.destination = null;
    game.remainingSacks = [];
    game.message = '';
    game.messageUntil = 0;
    endDay(true);
    return true;
  }

  return false;
}
