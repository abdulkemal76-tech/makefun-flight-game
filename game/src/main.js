// The game loop — one clear job: the state machine, the deliveries, the
// scoring, and the glue between input, physics, world and renderer.
// States: title → planning → flying → (landed → planning) → win | lose.
// A leg ends when the wheels touch the destination strip slow and straight;
// a day ends when all five sacks are delivered, or the plane is lost.

import { ISLANDS, MAIL_SACKS, PLANE, SCORE, DAWN, GAME_TITLE } from './config.js';
import { buildWorld, updateWeather, inStorm } from './world.js';
import { makePlaneState, stepPhysics, stripCheck, centreOfGravity } from './physics.js';
import { renderFrame } from './render.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { drawTitle, drawPlanning, drawWin, drawLose, drawPaused } from './screens.js';
import { stageShot } from './shots.js';

export function startGame(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const world = buildWorld(seed);
  const audio = makeAudio();
  const input = makeInput(canvas);
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const shotSeed = Number(params.get('seed') || seed);

  const game = {
    seed: shotSeed,
    state: 'title',
    score: 0,
    delivered: 0,
    totalDeliveries: MAIL_SACKS.length,
    softLandings: 0,
    hardLandings: 0,
    clockMinutes: DAWN.startTimeMinutes,
    clockText: '05:20',
    dayProgress: 0,
    message: '',
    messageUntil: 0,
    now: 0,
    loseTitle: '',
    loseReason: '',
    planCursor: 0,
    remainingSacks: [...MAIL_SACKS],
    currentIsland: world.islandById('priok'),
    destination: null,
    plane: null,
    buttons: [],
    muted: false,
  };

  function placePlaneOnStrip(island) {
    const t = world.stripThreshold(island, false);
    const p = makePlaneState(t.x, t.z, island.stripHeading, island.elevation + 1.2);
    p.fuel = game.plane ? game.plane.fuel : PLANE.fuelCapacity;
    p.loadKg = game.plane ? game.plane.loadKg : 0;
    return p;
  }

  function setMessage(text, seconds = 4) {
    game.message = text;
    game.messageUntil = game.now + seconds;
  }

  function startDay() {
    game.plane = placePlaneOnStrip(game.currentIsland);
    game.plane.fuel = PLANE.fuelCapacity;
    game.plane.loadKg = 0;
    game.state = 'planning';
    game.planCursor = 0;
    setMessage('Load the sacks and pick the first island.', 5);
  }

  function flyTo(sack) {
    const dest = world.islandById(sack.to);
    game.destination = dest;
    game.plane.loadKg = sack.kg;
    game.remainingSacks = game.remainingSacks.filter((s) => s.id !== sack.id);
    game.state = 'flying';
    game.plane.throttle = 0;
    setMessage(`Mail for ${dest.name}: ${sack.label}. Mind the weight — ${sack.kg} kg.`, 5);
    audio.ensure();
    audio.click();
  }

  function landDelivery() {
    const dest = game.destination;
    const check = stripCheck(game.plane, world, dest);
    if (!check.onStrip || !check.aligned) {
      // Landed somewhere that is not the strip: a field landing, not a delivery.
      game.hardLandings += 1;
      setMessage('That was a field, not the strip — no delivery. Take off and try again.', 5);
      game.state = 'flying';
      game.plane.onGround = true;
      // Clear the touchdown flag, or the same landing would be judged again
      // on the very next frame while the wheels are still stopped.
      game.plane.landed = false;
      return;
    }
    const soft = game.plane.speed <= 30 && Math.abs(game.plane.verticalSpeed) < 3;
    const sack = MAIL_SACKS.find((m) => m.to === dest.id);
    let pts = SCORE.deliveryBase + (sack && sack.urgent ? SCORE.urgentBonus : 0);
    if (soft) {
      pts += SCORE.softLandingBonus;
      game.softLandings += 1;
    } else {
      game.hardLandings += 1;
    }
    game.score += pts;
    game.delivered += 1;
    game.plane.loadKg = 0;
    game.currentIsland = dest;
    game.destination = null;
    audio.delivery();
    setMessage(
      soft
        ? `Delivered to ${dest.name}! +${pts} pts — a feather of a landing.`
        : `Delivered to ${dest.name}! +${pts} pts — but she came down hard.`,
      5,
    );
    if (game.delivered >= game.totalDeliveries) {
      endDay(true);
      return;
    }
    // Back to the planning table for the next sack.
    game.state = 'planning';
    game.planCursor = 0;
    game.plane = placePlaneOnStrip(dest);
    game.plane.fuel = Math.max(0, game.plane.fuel);
  }

  function endDay(won, title = '', reason = '') {
    if (won) {
      game.score += Math.round(game.plane.fuel * SCORE.fuelBonusPerLitre);
      game.score += Math.round((1 - game.dayProgress) * 60 * SCORE.timeBonusPerMinute / 10);
      game.state = 'win';
    } else {
      game.loseTitle = title;
      game.loseReason = reason;
      game.state = 'lose';
      audio.thud();
    }
  }

  function restart() {
    game.score = 0;
    game.delivered = 0;
    game.softLandings = 0;
    game.hardLandings = 0;
    game.clockMinutes = DAWN.startTimeMinutes;
    game.dayProgress = 0;
    game.remainingSacks = [...MAIL_SACKS];
    game.currentIsland = world.islandById('priok');
    game.destination = null;
    game.loseTitle = '';
    game.loseReason = '';
    startDay();
  }

  // Test handle: lets automated play-tests read the live game state.
  // It changes nothing about the game itself.
  window.__garuda = { game, world };

  // --- Per-frame update ----------------------------------------------------
  let last = performance.now();
  let shotStaged = false;

  function frame(nowMs) {
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    game.now += dt;
    // CSS pixels: the canvas context is scaled by devicePixelRatio, so the
    // drawing area is the element's client size, not its backing store.
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const inp = input.poll();
    audio.ensure();

    // Clock: the morning advances only while flying.
    if (game.state === 'flying' && game.plane) {
      game.clockMinutes += dt / 60;
      game.dayProgress = Math.max(0, Math.min(1,
        (game.clockMinutes - DAWN.startTimeMinutes) / DAWN.dayLengthMinutes));
      const hh = Math.floor(game.clockMinutes / 60);
      const mm = Math.floor(game.clockMinutes % 60);
      game.clockText = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      if (game.dayProgress >= 1 && game.state === 'flying') {
        endDay(false, 'THE MONSOON CLOSED IN',
          'The morning ran out before the last sack was delivered.');
      }
    }

    // Global keys.
    if (inp.pressed.has('p') || inp.pressed.has('P')) {
      if (game.state === 'flying') game.state = 'paused';
      else if (game.state === 'paused') game.state = 'flying';
    }
    if (inp.pressed.has('m') || inp.pressed.has('M')) game.muted = !game.muted;
    if ((inp.pressed.has('r') || inp.pressed.has('R')) &&
        (game.state === 'win' || game.state === 'lose' || game.state === 'paused')) {
      restart();
    }

    if (game.state === 'title') {
      if (inp.pressed.has('Enter') || inp.pressed.has(' ') || inp.mouseDown) {
        audio.ensure();
        audio.click();
        startDay();
      }
    } else if (game.state === 'planning') {
      if (inp.pressed.has('ArrowUp')) game.planCursor =
        (game.planCursor - 1 + game.remainingSacks.length) % game.remainingSacks.length;
      if (inp.pressed.has('ArrowDown')) game.planCursor =
        (game.planCursor + 1) % game.remainingSacks.length;
      const digit = [...inp.pressed].find((k) => /^[1-5]$/.test(k));
      if (digit) {
        const idx = Number(digit) - 1;
        if (idx < game.remainingSacks.length) flyTo(game.remainingSacks[idx]);
      }
      if (inp.pressed.has('Enter') || inp.pressed.has(' ')) {
        flyTo(game.remainingSacks[game.planCursor]);
      }
    } else if (game.state === 'flying' && game.plane) {
      const plane = game.plane;
      plane.throttle = Math.max(0, Math.min(1,
        plane.throttle + inp.throttleDelta * dt * 0.9));
      if (inp.pressed.has('f') || inp.pressed.has('F')) {
        plane.flaps = !plane.flaps;
        setMessage(plane.flaps ? 'Flaps down — she will float slower.' : 'Flaps up.', 2.5);
      }
      const step = stepPhysics(plane, inp, world, dt);
      updateWeather(world, dt, game.dayProgress);
      game.stormCell = inStorm(world, plane.x, plane.z);
      if (game.stormCell && !game.stormWarned) {
        setMessage('⛈ Monsoon cell! She is being shoved sideways — ride it out.', 4);
        game.stormWarned = true;
      } else if (!game.stormCell) {
        game.stormWarned = false;
      }
      audio.setEngine(plane.throttle, plane.speed, step.stalled);
      if (plane.crashed) {
        endDay(false, 'THE PLANE IS DOWN', plane.crashReason);
      } else if (plane.fuel <= 0 && !plane.onGround) {
        endDay(false, 'OUT OF FUEL',
          'The tank ran dry over the sea. The mail is wet, the pilot is swimming.');
      } else if (plane.fuel <= 0 && plane.onGround && plane.speed < 1 && game.destination) {
        endDay(false, 'OUT OF FUEL',
          'Stranded on the strip with a dry tank and a sack still aboard.');
      } else if (plane.landed && plane.onGround && plane.speed < 1) {
        // Wheels stopped on the ground: the leg is over.
        if (game.destination) landDelivery();
      }
    }

    // --- Draw --------------------------------------------------------------
    const plane = game.plane || placePlaneOnStrip(game.currentIsland);
    const cg = centreOfGravity(plane.loadKg);
    const stalled = game.state === 'flying' &&
      plane.speed < 24 && !plane.onGround;
    renderFrame(ctx, w, h, {
      plane,
      world,
      game,
      t: game.now,
      cg,
      stalled,
      stormCell: game.stormCell,
    });

    if (game.state === 'title') game.buttons = drawTitle(ctx, w, h, game);
    else if (game.state === 'planning') game.buttons = drawPlanning(ctx, w, h, game, world);
    else if (game.state === 'win') game.buttons = drawWin(ctx, w, h, game);
    else if (game.state === 'lose') game.buttons = drawLose(ctx, w, h, game);
    else if (game.state === 'paused') game.buttons = drawPaused(ctx, w, h);
    else game.buttons = [];

    // Clickable buttons (title / planning / win / lose).
    if (inp.mouseDown && game.buttons.length) {
      const mx = inp.mouseX;
      const my = inp.mouseY;
      for (const b of game.buttons) {
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          if (game.state === 'title') startDay();
          else if (game.state === 'planning' && b.sack) flyTo(b.sack);
          else if (game.state === 'win' || game.state === 'lose') restart();
          break;
        }
      }
    }

    // Screenshot staging: freeze a real game state once, then hold it.
    if (shot && !shotStaged) {
      shotStaged = stageShot(shot, game, world, startDay, flyTo, endDay, restart);
    }

    // Status line for screen readers.
    const status = document.getElementById('status');
    if (status) {
      status.textContent = game.state === 'flying'
        ? `Flying to ${game.destination ? game.destination.name : 'nowhere'}, ` +
          `altitude ${Math.round(plane.alt)} metres, speed ${Math.round(plane.speed * 3.6)} km/h, ` +
          `fuel ${Math.round(plane.fuel)} litres, ${game.delivered} of ${game.totalDeliveries} delivered.`
        : `${GAME_TITLE}: ${game.state}. ${game.delivered} of ${game.totalDeliveries} delivered. Score ${game.score}.`;
    }

    requestAnimationFrame(frame);
  }

  // The plane sits on the Priok strip under the title screen.
  game.plane = placePlaneOnStrip(game.currentIsland);
  game.plane.fuel = PLANE.fuelCapacity;
  requestAnimationFrame(frame);
}
