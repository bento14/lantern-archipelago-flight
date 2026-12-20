// audio.js — every sound synthesised with WebAudio: engine, wind, ring chime, touchdown thump.
let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
    return;
  }
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 52;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0.0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
  engineOsc.start();

  const noiseLength = ctx.sampleRate * 2;
  const noiseBuffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer;
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 700;
  windGain = ctx.createGain();
  windGain.gain.value = 0.0;
  wind.connect(windFilter).connect(windGain).connect(ctx.destination);
  wind.start();
}

export function updateAudio(state) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(48 + state.throttle * 74 + state.knots * 0.12, t, 0.08);
  engineGain.gain.setTargetAtTime(state.phase === 'fly' ? 0.015 + state.throttle * 0.05 : 0.0, t, 0.1);
  windGain.gain.setTargetAtTime(
    state.airborne ? Math.min(0.09, state.knots / 1600 + state.sortie.rain * 0.03) : 0.004, t, 0.15,
  );
}

function tone(freq, seconds, type, gainValue, slideTo) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t = ctx.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
  gain.gain.setValueAtTime(gainValue, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.02);
}

export function ringChime(clean, combo) {
  tone(clean ? 1180 : 880, 0.34, 'sine', 0.12);
  tone(clean ? 1770 : 1320, 0.42, 'sine', 0.08);
  if (combo >= 2) tone(880 + combo * 160, 0.5, 'triangle', 0.09);
}

export function stallHorn() { tone(392, 0.22, 'square', 0.035); }
export function touchdownThump(hard) { tone(hard ? 70 : 96, 0.3, 'sine', hard ? 0.22 : 0.12, 44); }
export function gearClunk() { tone(150, 0.16, 'triangle', 0.1, 82); }
export function crashSound() { tone(120, 0.8, 'sawtooth', 0.16, 36); }
