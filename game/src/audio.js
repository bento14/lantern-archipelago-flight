// audio.js — synthesised sound: engine, wind, ring chime, touchdown thump.
// One job: every noise the game makes, generated live. No audio files.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;

  // Browsers only start audio after a gesture; the first key or click
  // anywhere in the game calls this.
  function ensureStarted() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return; // silent flight is still flight
    }
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.value = 55;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
  }

  // Continuous engine and wind, following throttle and airspeed.
  function updateEngine(throttle, knots, airborne) {
    if (!ctx) return;
    const t = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(48 + throttle * 95, t, 0.08);
    engineGain.gain.setTargetAtTime(0.015 + throttle * 0.05, t, 0.1);
    windGain.gain.setTargetAtTime(airborne ? Math.min(0.06, knots / 2600) : 0.004, t, 0.15);
  }

  function tone(freq, seconds, gainValue, type = "sine", slideTo = null) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  return {
    ensureStarted,
    updateEngine,
    ringChime(clean) {
      tone(clean ? 1180 : 880, 0.35, 0.12);
      if (clean) setTimeout(() => tone(1560, 0.4, 0.1), 90);
    },
    parcelAway() { tone(520, 0.5, 0.08, "sine", 240); },
    touchdown(hard) { tone(hard ? 70 : 95, 0.3, hard ? 0.22 : 0.12, "triangle", 45); },
    stallHorn() { tone(196, 0.18, 0.05, "square"); },
    radioClick() { tone(1400, 0.05, 0.04, "square"); },
    fanfare() {
      [660, 880, 990, 1320].forEach((f, i) => setTimeout(() => tone(f, 0.45, 0.1), i * 130));
    },
  };
}
