// Screens — one clear job: the non-flying overlays (title, planning table,
// win and lose) drawn over the 3D view. Each returns the list of buttons it
// shows, so the game loop can wire clicks and number keys to them.

import { GAME_TITLE, GAME_SUBTITLE, DAWN } from './config.js';

function panel(ctx, w, h, pad = 0, alpha = 0.72) {
  ctx.fillStyle = `rgba(10, 14, 26, ${alpha})`;
  ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);
  ctx.strokeStyle = 'rgba(255, 220, 150, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad + 6, pad + 6, w - pad * 2 - 12, h - pad * 2 - 12);
}

function heading(ctx, w, y, text, size = 54) {
  ctx.fillStyle = '#ffe9b8';
  ctx.font = `bold ${size}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, y);
}

function body(ctx, w, y, text, size = 19, colour = '#e8e2d2') {
  ctx.fillStyle = colour;
  ctx.font = `${size}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, y);
}

function button(ctx, x, y, bw, bh, label, active) {
  ctx.fillStyle = active ? '#ffb347' : 'rgba(255, 220, 150, 0.14)';
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = active ? '#241708' : '#ffe9b8';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + bw / 2, y + bh / 2 + 7);
  return { x, y, w: bw, h: bh, label };
}

export function drawTitle(ctx, w, h, game) {
  panel(ctx, w, h, 0, 0.55);
  heading(ctx, w, h * 0.26, GAME_TITLE, 64);
  body(ctx, w, h * 0.26 + 44, GAME_SUBTITLE, 22, '#ffb347');
  body(ctx, w, h * 0.42, 'Fly the dawn mail across the islands. Heavy sacks make her', 20);
  body(ctx, w, h * 0.42 + 28, 'nose-heavy; light sacks make her twitchy. Mind the monsoon,', 20);
  body(ctx, w, h * 0.42 + 56, 'mind the fuel, and put her down gently on short strips.', 20);
  body(ctx, w, h * 0.58, 'W/S throttle · Arrows or mouse to steer · F flaps · P pause', 17, '#cfe3ff');
  body(ctx, w, h * 0.58 + 26, 'Deliver all five sacks before the monsoon closes in.', 17, '#cfe3ff');
  const b = button(ctx, w / 2 - 150, h * 0.70, 300, 54, '✈  START THE DAY  (Enter)', true);
  body(ctx, w, h * 0.70 + 84, `Seed ${game.seed} · ${game.totalDeliveries} deliveries · fuel ${game.plane.fuel} L`, 15, '#9fb4d8');
  return [b];
}

// The planning table: pick the next island, see the weather and the fuel it
// costs, and feel the load before you commit to it.
export function drawPlanning(ctx, w, h, game, world) {
  panel(ctx, w, h, 0);
  heading(ctx, w, h * 0.14, 'PLANNING TABLE', 44);
  body(ctx, w, h * 0.14 + 36, 'Choose the next island. The monsoon is moving — so is your fuel.', 18, '#ffb347');
  const from = game.currentIsland;
  const remaining = game.remainingSacks;
  const buttons = [];
  let y = h * 0.26;
  const rowH = 62;
  remaining.forEach((sack, i) => {
    const isl = world.islandById(sack.to);
    const leg = world.legInfo(from, isl);
    const stormy = world.cells.some((c) => Math.hypot(c.x - isl.x, c.z - isl.z) < c.radius + 2600);
    const canReach = leg.fuel * 1.25 < game.plane.fuel;
    const rowY = y + i * rowH;
    ctx.fillStyle = i === game.planCursor ? 'rgba(255, 179, 71, 0.22)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(w * 0.16, rowY, w * 0.68, rowH - 8);
    ctx.strokeStyle = 'rgba(255, 220, 150, 0.35)';
    ctx.strokeRect(w * 0.16, rowY, w * 0.68, rowH - 8);
    ctx.fillStyle = '#ffe9b8';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}. ${isl.name}`, w * 0.18, rowY + 26);
    ctx.font = '16px Georgia, serif';
    ctx.fillStyle = '#e8e2d2';
    ctx.fillText(`${sack.label}${sack.urgent ? '  ★ urgent' : ''}`, w * 0.18, rowY + 48);
    ctx.textAlign = 'right';
    ctx.fillStyle = canReach ? '#cfe3ff' : '#ff9a8a';
    ctx.fillText(`${(leg.distance / 1000).toFixed(0)} km · ~${leg.fuel.toFixed(0)} L fuel`, w * 0.82, rowY + 26);
    ctx.fillStyle = stormy ? '#ff9a8a' : '#9fe8a8';
    ctx.fillText(stormy ? '⛈ monsoon over the strip' : '☀ clear skies', w * 0.82, rowY + 48);
    ctx.textAlign = 'center';
    buttons.push({ x: w * 0.16, y: rowY, w: w * 0.68, h: rowH - 8, label: isl.name, sack });
  });
  const fy = y + remaining.length * rowH + 18;
  body(ctx, w, fy, `Fuel on board: ${Math.round(game.plane.fuel)} L · Load now: ${Math.round(game.plane.loadKg)} kg · Time ${game.clockText}`, 18, '#cfe3ff');
  body(ctx, w, fy + 30, '↑ ↓ choose · Enter fly · a heavy sack pulls the nose down, a light one makes her dance', 15, '#9fb4d8');
  return buttons;
}

export function drawWin(ctx, w, h, game) {
  panel(ctx, w, h, 0, 0.6);
  heading(ctx, w, h * 0.22, 'ALL THE MAIL IS DELIVERED', 46);
  body(ctx, w, h * 0.22 + 44, 'Five islands, five sacks, one dawn. The postmaster is buying breakfast.', 20, '#ffb347');
  const lines = [
    `Deliveries: ${game.delivered} of ${game.totalDeliveries}`,
    `Soft landings: ${game.softLandings}  ·  Hard landings: ${game.hardLandings}`,
    `Fuel left: ${Math.round(game.plane.fuel)} L  (+${Math.round(game.plane.fuel * 2)} pts)`,
    `Finished at ${game.clockText} — before the monsoon closed in`,
    `FINAL SCORE: ${game.score}`,
  ];
  lines.forEach((line, i) => body(ctx, w, h * 0.38 + i * 34, line, i === lines.length - 1 ? 28 : 20, i === lines.length - 1 ? '#ffb347' : '#e8e2d2'));
  const b = button(ctx, w / 2 - 150, h * 0.68, 300, 54, '↻  FLY ANOTHER DAWN  (R)', true);
  return [b];
}

export function drawLose(ctx, w, h, game) {
  panel(ctx, w, h, 0, 0.6);
  heading(ctx, w, h * 0.24, game.loseTitle || 'THE MAIL DID NOT ARRIVE', 46);
  body(ctx, w, h * 0.24 + 44, game.loseReason || '', 20, '#ffb347');
  body(ctx, w, h * 0.42, `Deliveries made: ${game.delivered} of ${game.totalDeliveries}`, 20);
  body(ctx, w, h * 0.42 + 32, `Score: ${game.score}`, 20);
  body(ctx, w, h * 0.52, 'The sacks are fished out of the sea. The postmaster sighs.', 17, '#9fb4d8');
  body(ctx, w, h * 0.52 + 26, 'A lighter load and more throttle on the climb would have helped.', 17, '#9fb4d8');
  const b = button(ctx, w / 2 - 150, h * 0.66, 300, 54, '↻  TRY AGAIN  (R)', true);
  return [b];
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(10, 14, 26, 0.6)';
  ctx.fillRect(0, 0, w, h);
  heading(ctx, w, h * 0.45, 'PAUSED', 54);
  body(ctx, w, h * 0.45 + 40, 'P to resume · R to restart the day', 18, '#cfe3ff');
  return [];
}
