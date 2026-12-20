// All sound is synthesised in the browser: a puttering engine whose pitch
// follows the throttle, wind that rises with speed, a chime for a clean ring
// and a thud for the other kind of arrival. Nothing is loaded from anywhere.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let wind = null;
  let master = null;
  let muted = false;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, chopped by a slow tremolo
    // so it putters like a small piston engine rather than humming.
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    const tremolo = ctx.createOscillator();
    tremolo.frequency.value = 23;
    const tremoloGain = ctx.createGain();
    tremoloGain.gain.value = 0.35;
    const chop = ctx.createGain();
    chop.gain.value = 0.65;
    tremolo.connect(tremoloGain);
    tremoloGain.connect(chop.gain);
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(chop);
    chop.connect(engineGain);
    engineGain.connect(master);
    oscA.start(); oscB.start(); tremolo.start();
    engine = { oscA, oscB, tremolo, gain: engineGain, filter };

    // Wind: filtered noise, gain follows airspeed.
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noise.start();
    wind = { gain: windGain, filter: windFilter };
  }

  function update(state, flying) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const rpm = flying ? 42 + state.throttle * 78 + (state.boosting ? 16 : 0) : 0;
    engine.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    engine.oscB.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    engine.tremolo.frequency.setTargetAtTime(14 + state.throttle * 22, t, 0.1);
    engine.filter.frequency.setTargetAtTime(420 + state.throttle * 900, t, 0.1);
    engine.gain.gain.setTargetAtTime(flying ? 0.10 + state.throttle * 0.10 : 0, t, 0.15);
    wind.gain.gain.setTargetAtTime(flying ? Math.min(0.16, state.speed / 900) : 0, t, 0.2);
    wind.filter.frequency.setTargetAtTime(600 + state.speed * 7, t, 0.2);
  }

  function tone(freq, when, length, type, gain) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + length);
    osc.connect(g);
    g.connect(master);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + length + 0.05);
  }

  return {
    start,
    update,
    ring() { tone(880, 0, 0.35, 'sine', 0.16); tone(1318, 0.09, 0.45, 'sine', 0.13); },
    drop() { tone(392, 0, 0.3, 'triangle', 0.14); tone(587, 0.12, 0.4, 'triangle', 0.12); },
    thud() { tone(74, 0, 0.5, 'sine', 0.32); tone(52, 0.05, 0.65, 'sine', 0.26); },
    stall() { tone(1180, 0, 0.16, 'square', 0.045); tone(1180, 0.22, 0.16, 'square', 0.045); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.13, 0.55, 'triangle', 0.15));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
  };
}
