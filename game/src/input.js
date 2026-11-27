// Input — one clear job: keyboard and mouse into a single control signal.
//   W/S or Up/Down .... throttle and pitch (Up = nose down, Down = nose up
//                         is the arcade choice; the sim crowd can invert it)
//   A/D or Left/Right . bank left / right
//   F ................. flaps down / up (short-field landings)
//   Mouse ............. steer: pointer left/right banks, up/down pitches
//   Enter / Space ..... confirm, start, restart
//   P ................. pause   M ......... mute   R ... restart the day

export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false, down: false };
  const pressed = new Set(); // keys pressed since last poll (edge-triggered)

  function keyName(e) {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }

  window.addEventListener('keydown', (e) => {
    const k = keyName(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(keyName(e)));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - rect.left) / rect.width - 0.5;
    mouse.y = (e.clientY - rect.top) / rect.height - 0.5;
    mouse.active = true;
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('mouseleave', () => { mouse.active = false; });

  function poll() {
    // Pitch: ArrowUp noses down, ArrowDown noses up (arcade stick feel);
    // W/S are throttle, so pitch lives on the arrows and the mouse.
    let pitch = 0;
    if (keys.has('ArrowDown')) pitch += 1;
    if (keys.has('ArrowUp')) pitch -= 1;
    let bank = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) bank -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) bank += 1;
    // Mouse steering blends in gently when the pilot is actually moving it:
    // point where you want to go — mouse up climbs, mouse right banks right.
    if (mouse.active) {
      bank += mouse.x * 1.4;
      pitch -= mouse.y * 1.2;
    }
    let throttleDelta = 0;
    if (keys.has('w')) throttleDelta += 1;
    if (keys.has('s')) throttleDelta -= 1;
    const out = {
      pitch: Math.max(-1, Math.min(1, pitch)),
      bank: Math.max(-1, Math.min(1, bank)),
      throttleDelta,
      pressed: new Set(pressed),
      mouseDown: mouse.down,
      // Pointer position in CSS pixels, for clicking on-screen buttons.
      mouseX: (mouse.x + 0.5) * canvas.clientWidth,
      mouseY: (mouse.y + 0.5) * canvas.clientHeight,
    };
    pressed.clear();
    return out;
  }

  return { poll, keys };
}
