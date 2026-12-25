// All sounds are made in code.
let ctx, roll, rollF, wind, scrape;

function noiseLoop(type, freq, q) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
  return [g, f];
}

export function startAudio() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  [roll, rollF] = noiseLoop('lowpass', 300, 1);
  [wind] = noiseLoop('bandpass', 900, 0.5);
  [scrape] = noiseLoop('bandpass', 3200, 6);
}

export function updateAudio(ride) {
  if (!ctx) return;
  const v = ride.speed(), t = ctx.currentTime;
  roll.gain.setTargetAtTime(ride.mode === 'ground' ? Math.min(0.3, v * 0.035) : 0, t, 0.05);
  rollF.frequency.setTargetAtTime(150 + v * 70, t, 0.1);
  wind.gain.setTargetAtTime(Math.min(0.12, Math.max(0, v - 3) * 0.015), t, 0.2);
  scrape.gain.setTargetAtTime(ride.mode === 'grind' ? 0.35 : 0, t, 0.03);
}

function tone(freq, dur, type = 'triangle', gain = 0.18, delay = 0, slide = 1) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur);
}

export const sfx = {
  push: () => tone(140, 0.12, 'sine', 0.2, 0, 0.5),
  hop: () => tone(220, 0.15, 'square', 0.07, 0, 2),
  land: () => tone(90, 0.2, 'sine', 0.5, 0, 0.4),
  bump: () => tone(70, 0.15, 'square', 0.15, 0, 0.6),
  grind: () => tone(900, 0.1, 'square', 0.08),
  trick: () => tone(500, 0.3, 'sawtooth', 0.05, 0, 2.2),
  score: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.22, 'triangle', 0.15, i * 0.08)),
  bail: () => { tone(200, 0.6, 'sawtooth', 0.2, 0, 0.3); tone(60, 0.4, 'sine', 0.5); },
};
