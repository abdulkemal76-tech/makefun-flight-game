// The flight model — one clear job: how the old mail plane flies, and how
// the mail load moves its centre of gravity.
//   CG = -1 (tail-heavy, light load, twitchy) … 0 (balanced) … +1 (nose-heavy,
//   heavy parcels, sluggish). CG shifts stall speed, pitch authority, the
//   speed at which the nose drops, and how hard a short strip is to hit.

import { PLANE } from './config.js';
import { windAt, inStorm } from './world.js';

export function makePlaneState(startX, startZ, startHeadingDeg, startAlt) {
  return {
    x: startX,
    z: startZ,
    alt: startAlt,          // metres above sea level
    heading: (startHeadingDeg * Math.PI) / 180, // radians, 0 = north (+z)
    speed: 0,               // m/s along the heading
    pitch: 0,               // radians, + = nose up
    bank: 0,                // radians, + = right wing down
    verticalSpeed: 0,
    throttle: 0,            // 0..1
    flaps: false,
    fuel: PLANE.fuelCapacity,
    loadKg: 0,
    onGround: true,
    crashed: false,
    crashReason: '',
    landed: false,
    time: 0,
  };
}

// Centre of gravity from the mail load. 0 kg = -0.55 (light, tail-heavy),
// 60 kg = 0 (balanced), 120 kg = +1 (nose-heavy).
export function centreOfGravity(loadKg) {
  return (loadKg - 55) / 55;
}

// Stall speed rises with load and falls with flaps.
export function stallSpeed(loadKg, flaps) {
  const cg = centreOfGravity(loadKg);
  const heavy = Math.max(0, cg);
  let s = PLANE.stallSpeedBase + heavy * (PLANE.stallSpeedHeavy - PLANE.stallSpeedBase);
  if (flaps) s -= 4.5;
  return s;
}

export function stepPhysics(plane, input, world, dt) {
  const cg = centreOfGravity(plane.loadKg);
  const stalled = plane.speed < stallSpeed(plane.loadKg, plane.flaps) && !plane.onGround;

  // --- Throttle and speed -------------------------------------------------
  const targetSpeed = plane.throttle * PLANE.maxSpeed;
  const accel = (targetSpeed - plane.speed) * 0.25;
  plane.speed += accel * dt;
  // Drag grows with load; a heavy plane never quite reaches its book speed.
  plane.speed -= Math.max(0, cg) * 2.2 * dt;
  // Flaps add drag, but not so much that an approach at half throttle
  // bleeds below stall — a short-field landing must stay flyable.
  if (plane.flaps && !plane.onGround) plane.speed -= 1.2 * dt;
  plane.speed = Math.max(0, plane.speed);

  // --- Pitch: authority shrinks when nose-heavy, grows when tail-heavy ---
  const authority = PLANE.pitchAuthority * (1 - 0.38 * Math.max(0, cg)) *
    (1 + 0.30 * Math.max(0, -cg));
  plane.pitch += input.pitch * authority * dt;
  plane.pitch = Math.max(-0.5, Math.min(0.5, plane.pitch));
  // A nose-heavy plane drops its nose on its own; a light one floats.
  // The drift is gentle: it should be felt, not fight the pilot.
  plane.pitch -= Math.max(0, cg) * 0.055 * dt * (plane.onGround ? 0 : 1);
  plane.pitch += Math.max(0, -cg) * 0.012 * dt * (plane.onGround ? 0 : 1);
  if (stalled) plane.pitch -= 0.35 * dt; // the nose falls through in a stall
  if (plane.onGround) plane.pitch = Math.max(0, plane.pitch);

  // --- Bank and heading ---------------------------------------------------
  const bankTarget = input.bank * PLANE.maxBank;
  plane.bank += (bankTarget - plane.bank) * Math.min(1, 3.2 * dt);
  plane.heading += plane.bank * PLANE.turnRate * dt * (0.4 + plane.speed / PLANE.maxSpeed);
  if (plane.heading < 0) plane.heading += Math.PI * 2;
  if (plane.heading >= Math.PI * 2) plane.heading -= Math.PI * 2;

  // --- Vertical speed: lift from speed and pitch, gravity always pulls ----
  const liftSpeed = plane.speed * Math.sin(plane.pitch);
  const climbPower = plane.throttle * PLANE.climbRate * (1 - 0.3 * Math.max(0, cg));
  let vs = liftSpeed + climbPower * 0.5 - PLANE.sinkRate * 0.45;
  if (stalled) vs -= 6;
  // On the ground the plane stays planted until it is fast enough AND the
  // pilot is pulling up — otherwise a light load's nose-up drift would lift
  // her off again in the middle of a landing roll-out.
  if (plane.onGround && (plane.speed < stallSpeed(plane.loadKg, plane.flaps) + 5 ||
      plane.pitch <= 0.05)) {
    vs = 0; // not flying yet: the wheels hold the plane down
  }
  plane.verticalSpeed += (vs - plane.verticalSpeed) * Math.min(1, 2.5 * dt);
  plane.alt += plane.verticalSpeed * dt;

  // --- Position: forward motion plus the wind's push ----------------------
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  const wind = windAt(world, plane.x, plane.z);
  plane.x += (fx * plane.speed + wind.wx) * dt;
  plane.z += (fz * plane.speed + wind.wz) * dt;
  // A storm cell shakes the airframe and shoves it sideways.
  const cell = inStorm(world, plane.x, plane.z);
  if (cell && !plane.onGround) {
    const shake = Math.sin(plane.time * 9.3) * 1.6 + Math.sin(plane.time * 5.1) * 1.1;
    plane.alt += shake * dt * 0.6;
    plane.bank += Math.sin(plane.time * 7.7) * 0.02 * dt * 10;
  }

  // --- Fuel ----------------------------------------------------------------
  const burn = PLANE.fuelBurnCruise + plane.throttle * (PLANE.fuelBurnFull - PLANE.fuelBurnCruise);
  plane.fuel -= burn * dt * (plane.onGround ? 0.35 : 1);
  if (plane.fuel <= 0) {
    plane.fuel = 0;
    plane.throttle = 0;
  }

  // --- Ground contact ------------------------------------------------------
  const ground = world.groundHeight(plane.x, plane.z);
  if (plane.alt <= ground + 1.2) {
    plane.alt = ground + 1.2;
    if (!plane.onGround) {
      // Touchdown: judge it. Too fast on a short strip, or stalled, is a crash.
      const tooFast = plane.speed > PLANE.gearSpeedMax;
      const tooHard = plane.verticalSpeed < -4.5;
      if (tooFast || tooHard || stalled) {
        plane.crashed = true;
        plane.crashReason = tooFast
          ? 'Too fast for the strip — the gear folded on touchdown.'
          : tooHard
            ? 'Came down too hard — the old girl broke her back.'
            : 'Stalled onto the ground — the wing gave up first.';
      } else {
        plane.onGround = true;
        plane.landed = true;
      }
      plane.verticalSpeed = 0;
    }
    if (plane.onGround) {
      // Rolling resistance: strong when the throttle is closed (brakes and
      // grass hold the plane), light when the pilot is pushing for takeoff —
      // otherwise the plane could never roll fast enough to lift off.
      const resistance = plane.throttle < 0.1 ? 9 : 1.2;
      plane.speed = Math.max(0, plane.speed - resistance * dt);
      if (plane.speed < 0.5 && plane.throttle < 0.05) plane.speed = 0;
    }
  } else if (plane.alt > ground + 2.5) {
    plane.onGround = false;
    plane.landed = false;
  }

  // --- Off the map ---------------------------------------------------------
  if (plane.x < -2000 || plane.x > world.worldWidth + 2000 ||
      plane.z < -2000 || plane.z > world.worldDepth + 2000) {
    plane.crashed = true;
    plane.crashReason = 'Flew off the chart — the sea out there has no strips.';
  }

  plane.time += dt;
  return { cg, stalled, cell: !!cell, ground };
}

// Is the plane on (or just past) a given island's strip, slow enough to count
// as a delivery? Used by the game loop when the wheels touch.
export function stripCheck(plane, world, island) {
  const { hx, hz, px, pz, cx, cz } = world.stripRect(island);
  const along = (plane.x - cx) * hx + (plane.z - cz) * hz;
  const across = (plane.x - cx) * px + (plane.z - cz) * pz;
  const onStrip = Math.abs(along) <= island.stripLength / 2 &&
                  Math.abs(across) <= island.stripWidth / 2 + 12;
  const aligned = Math.abs(angleDiff(plane.heading, (island.stripHeading * Math.PI) / 180)) < 0.5 ||
                  Math.abs(angleDiff(plane.heading, ((island.stripHeading + 180) * Math.PI) / 180)) < 0.5;
  return { onStrip, aligned, along, across };
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
