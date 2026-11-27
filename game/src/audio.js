// Sound — one clear job: every noise the plane makes, synthesized live with
// WebAudio. No audio files, no network: a radial engine drone, wind rush,
// a storm rumble, and chimes for deliveries. Starts only after the pilot
// touches a key or clicks, as browsers require.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let windSrc = null;
  let started = false;

  function ensure() {
    if (started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      // Engine: two detuned sawtooth oscillators through a low-pass filter,
      // the classic radial drone.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 55.7;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      osc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      osc2.start();
      // Wind: looped filtered noise, louder with speed.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      windSrc.start();
      started = true;
    } catch (e) {
      // Sound is garnish: a silent game is still a game.
      started = false;
    }
  }

  function setEngine(throttle, speed, stalled) {
    if (!started) return;
    const t = ctx.currentTime;
    engineGain.gain.setTargetAtTime(0.02 + throttle * 0.09, t, 0.15);
    engineOsc.frequency.setTargetAtTime(48 + throttle * 55 + (stalled ? -14 : 0), t, 0.2);
    windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0016), t, 0.2);
  }

  function blip(freq, dur, type, vol, when = 0) {
    if (!started) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    ensure,
    setEngine,
    // A three-note delivery chime, like a postman's bell.
    delivery() {
      blip(659, 0.22, 'sine', 0.22);
      blip(880, 0.22, 'sine', 0.22, 0.12);
      blip(1175, 0.4, 'sine', 0.2, 0.24);
    },
    // A low thud for a hard landing or a crash.
    thud() {
      blip(70, 0.5, 'triangle', 0.5);
      blip(45, 0.7, 'sine', 0.4, 0.05);
    },
    // A soft click for menu moves.
    click() { blip(1200, 0.06, 'square', 0.08); },
    // A rising whistle for takeoff.
    takeoff() {
      blip(300, 0.5, 'sine', 0.12);
      blip(520, 0.6, 'sine', 0.1, 0.15);
    },
  };
}
