// Alle Geräusche werden live synthetisiert: keine fremden Audiodateien.

let ctx: AudioContext | null = null;
let master!: GainNode;
let noise!: AudioBuffer;
let muted = false;
const VOL = 0.35;

export function init() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOL;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function toggleMute(): boolean {
  muted = !muted;
  if (ctx) master.gain.value = muted ? 0 : VOL;
  return muted;
}

function gain(v: number, attack: number, decay: number): GainNode {
  const g = ctx!.createGain();
  const t = ctx!.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(master);
  return g;
}

function osc(type: OscillatorType, f0: number, f1: number, dur: number, g: GainNode) {
  const o = ctx!.createOscillator();
  const t = ctx!.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(g);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(filter: BiquadFilterType, freq: number, dur: number, g: GainNode) {
  const s = ctx!.createBufferSource();
  s.buffer = noise;
  const f = ctx!.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  s.connect(f).connect(g);
  s.start();
  s.stop(ctx!.currentTime + dur);
}

export function shot(vol = 1) {
  if (!ctx || vol < 0.03) return;
  osc('square', 1100, 180, 0.06, gain(0.09 * vol, 0.002, 0.06));
}

export function hit(vol = 1) {
  if (!ctx || vol < 0.03) return;
  burst('highpass', 2500, 0.06, gain(0.12 * vol, 0.002, 0.05));
}

export function crash(vol = 1) {
  if (!ctx || vol < 0.03) return;
  burst('bandpass', 700, 0.3, gain(0.45 * vol, 0.004, 0.25));
  osc('triangle', 160, 60, 0.15, gain(0.3 * vol, 0.002, 0.14));
}

export function boom(vol = 1) {
  if (!ctx || vol < 0.03) return;
  burst('lowpass', 600, 1.0, gain(0.9 * vol, 0.005, 0.9));
  osc('sine', 120, 35, 0.5, gain(0.8 * vol, 0.005, 0.5));
}

export function rocket(vol = 1) {
  if (!ctx || vol < 0.03) return;
  burst('bandpass', 1800, 0.4, gain(0.25 * vol, 0.01, 0.35));
}

export function pickup() {
  if (!ctx) return;
  osc('square', 520, 520, 0.08, gain(0.12, 0.002, 0.08));
  setTimeout(() => ctx && osc('square', 780, 780, 0.1, gain(0.12, 0.002, 0.1)), 70);
}

export function horn() {
  if (!ctx) return;
  osc('sawtooth', 330, 320, 0.4, gain(0.14, 0.01, 0.4));
  osc('sawtooth', 415, 405, 0.4, gain(0.14, 0.01, 0.4));
}

export function siren() {
  if (!ctx) return;
  for (let i = 0; i < 3; i++) {
    setTimeout(() => ctx && osc('triangle', 600, 900, 0.35, gain(0.15, 0.02, 0.35)), i * 400);
  }
}
