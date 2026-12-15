// Alle Geräusche werden live mit der Web-Audio-API erzeugt: keine fremden Audiodateien.
// Für einen realistischeren Klang gibt es einen Hall (Faltung mit erzeugter Impulsantwort),
// mehrschichtige Schüsse (Knall, Körper, Druckwelle, Nachhall) und einen Motor mit Gangwechseln.

let ctx: AudioContext | null = null;
let master!: GainNode;
let verb!: ConvolverNode;
let verbSend!: GainNode;
let noise!: AudioBuffer;
let muted = false;
const VOL = 0.5;
let fxBus!: GainNode;
let engineBus!: GainNode;
const vols = { master: 1, engine: 1, fx: 1 };

// Motor
let engineGain!: GainNode;
let engineFilter!: BiquadFilterNode;
let engineOscs: OscillatorNode[] = [];
let engineRes!: BiquadFilterNode;
let engineJitter!: GainNode;
/** Heulen bei hoher Drehzahl: obere Ordnungen, die erst unter Vollgas weit oben aufdrehen */
let screamGain!: GainNode;
let screamFilter!: BiquadFilterNode;
const screamOscs: OscillatorNode[] = [];
let roughFilter!: BiquadFilterNode;
let roughGain!: GainNode;
let lastPop = 0;
/** Getriebeheulen (geht mit dem Tempo, nicht mit der Drehzahl) */
let whineOsc!: OscillatorNode;
let whineGain!: GainNode;
let whineBp!: BiquadFilterNode;
/** Abrollgeräusch je Untergrund */
let rollFilter!: BiquadFilterNode;
let rollGain!: GainNode;
let gravelGain!: GainNode;
let surf = -1, surfSpeed = 0;
/** Langsame Zufallsschwankungen, damit Dauer-Vollgas nicht wie eine Schleife klingt */
const drift = { rpm: 0, rpmT: 0, vol: 0, volT: 0, tone: 0, toneT: 0, next: 0 };
let nextBurble = 0;
/** Klang je Auto: Zylinder (Zündungen pro Umdrehung), Auspuffrohr, Rauheit, Tonhöhe */
interface Voice { fire: number; pipe: number; rough: number; pitch: number; whine: number; }
const VOICES: Record<string, Voice> = {
  sandfloh: { fire: 1.5, pipe: 210, rough: 1.4, pitch: 1.15, whine: 0.6 },     // Dreizylinder, knattrig
  rostbueffel: { fire: 2, pipe: 140, rough: 1.0, pitch: 1.0, whine: 1.0 },     // Vierzylinder
  brummbaer: { fire: 3, pipe: 90, rough: 1.3, pitch: 0.7, whine: 1.4 },        // großer Sechszylinder-Diesel
  zischer: { fire: 2, pipe: 260, rough: 0.6, pitch: 1.25, whine: 0.8 },        // hochdrehender Vierer
  wuestenwolf: { fire: 3, pipe: 150, rough: 0.8, pitch: 1.0, whine: 1.0 },     // Reihensechser
  duenenhai: { fire: 4, pipe: 110, rough: 1.1, pitch: 0.85, whine: 1.1 },      // V8
  kirschbock: { fire: 2.5, pipe: 180, rough: 1.2, pitch: 1.05, whine: 0.9 },   // Fünfzylinder
  keilblitz: { fire: 6, pipe: 240, rough: 0.5, pitch: 1.1, whine: 0.7 },       // V12, kreischt
  frostkiste: { fire: 2, pipe: 120, rough: 1.5, pitch: 0.9, whine: 1.3 },      // müder Lieferwagen
  feuerfohlen: { fire: 4, pipe: 95, rough: 1.4, pitch: 0.8, whine: 1.0 },      // grober V8 mit offenem Auspuff
  bergbulle: { fire: 4, pipe: 80, rough: 1.2, pitch: 0.72, whine: 1.5 },       // großer V8 im Gelände
};
let voice: Voice = VOICES.rostbueffel;
let exhaustPipe!: BiquadFilterNode;
export function engineVoice(id: string) { voice = VOICES[id] ?? VOICES.rostbueffel; }
/** Untergrund für das Abrollgeräusch: -1 in der Luft, 0 Sand, 1 Asphalt, 2 Beton */
export function surface(s: number, speed: number) { surf = s; surfSpeed = speed; }
const engineRatios: number[] = [];
let intakeFilter!: BiquadFilterNode;
let intakeGain!: GainNode;
let skidGain!: GainNode;
let skidFilter!: BiquadFilterNode;
let turboOsc!: OscillatorNode;
let turboGain!: GainNode;
let windGain!: GainNode;

/** Ton ganz anhalten, solange das Spiel nicht im Vordergrund ist */
export function setActive(active: boolean) {
  if (!ctx) return;
  void (active ? ctx.resume() : ctx.suspend());
}

export function init() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOL * vols.master;
  fxBus = ctx.createGain(); fxBus.gain.value = vols.fx; fxBus.connect(master);
  engineBus = ctx.createGain(); engineBus.gain.value = vols.engine; engineBus.connect(master);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);

  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Hall: offenes Gelände mit kurzer, rauer Reflexion
  verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.2);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const echo = t > 0.18 && t < 0.24 ? 1.8 : 1; // ein Echo von den Ruinen
      data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.6) * echo * 0.6;
    }
  }
  verb.buffer = ir;
  verbSend = ctx.createGain();
  verbSend.gain.value = 0.35;
  verbSend.connect(verb).connect(fxBus);

  buildEngine();
}

export function toggleMute(): boolean {
  muted = !muted;
  applyVolumes();
  return muted;
}

/** Lautstärken aus dem Optionsmenü (0 bis 1) */
export function setVolumes(masterVol: number, engineVol: number, fxVol: number) {
  vols.master = masterVol; vols.engine = engineVol; vols.fx = fxVol;
  applyVolumes();
}

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(muted ? 0 : VOL * vols.master, t, 0.02);
  engineBus.gain.setTargetAtTime(vols.engine, t, 0.02);
  fxBus.gain.setTargetAtTime(vols.fx, t, 0.02);
}

// ---------- Bausteine ----------
const now = () => ctx!.currentTime;

function env(v: number, attack: number, decay: number, delay = 0, reverb = 0): GainNode {
  const g = ctx!.createGain();
  const t = now() + delay;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(fxBus);
  if (reverb > 0) {
    const s = ctx!.createGain();
    s.gain.value = reverb;
    g.connect(s).connect(verbSend);
  }
  return g;
}

function noiseSrc(dur: number, delay = 0): AudioBufferSourceNode {
  const s = ctx!.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const t = now() + delay;
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

function filter(type: BiquadFilterType, f0: number, f1 = f0, dur = 0.1, q = 0.7, delay = 0): BiquadFilterNode {
  const f = ctx!.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  const t = now() + delay;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  return f;
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, out: AudioNode, delay = 0) {
  const o = ctx!.createOscillator();
  o.type = type;
  const t = now() + delay;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function distortion(amount: number): WaveShaperNode {
  const w = ctx!.createWaveShaper();
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount);
  }
  w.curve = curve;
  return w;
}

/** Metallischer Klang: unharmonische Teiltöne wie bei angeschlagenem Blech */
function metal(vol: number, base: number, dur: number, delay = 0) {
  for (const [ratio, amp] of [[1, 1], [2.76, 0.6], [5.4, 0.4], [8.93, 0.25]] as const) {
    tone('sine', base * ratio, base * ratio * 0.98, dur, env(0.12 * vol * amp, 0.001, dur / ratio ** 0.5, delay, 0.2), delay);
  }
}

// ---------- Waffen ----------
/** Schrotschleuder: harter Knall, Druckwelle, Hall, danach das Durchladen */
export function shotgun(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.12).connect(filter('highpass', 1800)).connect(env(1.0 * vol, 0.001, 0.07, 0, 0.6));
  noiseSrc(0.35).connect(filter('lowpass', 2400, 300, 0.3)).connect(env(0.9 * vol, 0.002, 0.3, 0, 0.8));
  tone('sine', 150, 42, 0.18, env(1.0 * vol, 0.001, 0.2));
  // Durchladen (Klick-klack)
  for (const dl of [0.32, 0.45]) {
    noiseSrc(0.03, dl).connect(filter('bandpass', 3200, 3200, 0.03, 4, dl)).connect(env(0.35 * vol, 0.001, 0.03, dl));
    metal(0.5 * vol, 1400 + dl * 400, 0.06, dl);
  }
}

/** Entzünden: dumpfes "Wumms" mit Flammenrauschen */
export function ignite(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(1.2).connect(filter('lowpass', 180, 2200, 0.25)).connect(env(0.9 * vol, 0.05, 1.0, 0, 0.6));
  tone('sine', 75, 40, 0.4, env(0.7 * vol, 0.02, 0.4));
}

/** Rakete: Zündknall und lang anhaltendes Zischen */
export function rocket(vol = 1) {
  if (!ctx || vol < 0.02) return;
  tone('sine', 120, 50, 0.15, env(0.6 * vol, 0.001, 0.15));
  noiseSrc(1.1).connect(filter('bandpass', 2200, 900, 1.0, 0.9)).connect(env(0.55 * vol, 0.01, 1.0, 0, 0.4));
  noiseSrc(0.3).connect(filter('highpass', 4000)).connect(env(0.25 * vol, 0.001, 0.25));
}

/** Explosion: Knall, Bassdruck, Grollen und Nachknistern, mit viel Hall */
export function explosion(vol = 1, size: 'klein' | 'mittel' | 'gross' | 'riesig' = 'mittel') {
  if (!ctx || vol < 0.02) return;
  // je größer, desto länger, tiefer und lauter grollt es nach
  const k = { klein: 0.45, mittel: 1, gross: 1.7, riesig: 3 }[size];
  const v = vol * Math.min(1.4, 0.55 + k * 0.3);
  noiseSrc(0.08).connect(filter('highpass', 1200)).connect(env(1.0 * v, 0.001, 0.08, 0, 0.5));
  noiseSrc(1.2 + k * 1.4).connect(filter('lowpass', 1600 / Math.sqrt(k), 90, 1 + k * 0.8)).connect(env(1.3 * v, 0.004, 0.9 + k * 1.2, 0, 1.0));
  tone('sine', 80 / Math.sqrt(k), 22, 0.5 + k * 0.6, env(1.4 * v, 0.003, 0.5 + k * 0.6));
  if (k > 1.5) {
    // Nachgrollen und zweite Detonation bei großen Explosionen
    noiseSrc(3 * k, 0.25).connect(filter('lowpass', 260, 60, 3 * k, 0.6, 0.25)).connect(env(0.9 * v, 0.3, 2.2 * k, 0.25, 1.0));
    tone('sine', 45, 18, 1.5 * k, env(1.0 * v, 0.05, 1.4 * k, 0.12));
  }
  for (let i = 0; i < 6 + k * 6; i++) {
    const dl = 0.15 + Math.random() * 0.8 * k;
    noiseSrc(0.03, dl).connect(filter('highpass', 3000, 3000, 0.03, 0.7, dl)).connect(env(0.25 * v * Math.random(), 0.001, 0.03, dl));
  }
}

/** Turmgeschütz: schwerer Abschuss aus der Ferne */
export function towerShot(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.06).connect(filter('highpass', 900)).connect(env(0.6 * vol, 0.001, 0.06, 0, 0.6));
  noiseSrc(0.3).connect(filter('lowpass', 1100, 200, 0.25)).connect(env(0.7 * vol, 0.002, 0.28, 0, 0.9));
  tone('sine', 110, 45, 0.22, env(0.8 * vol, 0.001, 0.24));
}

/** FM-Ton: Träger mit Modulator, dessen Stärke abklingt (metallisch-elektrischer Laserklang) */
function fm(f0: number, f1: number, ratio: number, idx0: number, idx1: number, dur: number, out: AudioNode, delay = 0) {
  const c = ctx!, t = now() + delay;
  const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain();
  car.frequency.setValueAtTime(f0, t); car.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  mod.frequency.setValueAtTime(f0 * ratio, t); mod.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * ratio), t + dur);
  mg.gain.setValueAtTime(f0 * idx0, t); mg.gain.exponentialRampToValueAtTime(Math.max(1, f1 * idx1), t + dur);
  mod.connect(mg).connect(car.frequency);
  car.connect(out);
  car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
}

/** Raum-Echo: kurzes Ping-Pong mit Rückkopplung, für den Nachhall der Laser */
function echo(time: number, fb: number, v: number): AudioNode {
  const c = ctx!, inp = c.createGain(), d = c.createDelay(1), g = c.createGain(), lp = c.createBiquadFilter(), out = c.createGain();
  d.delayTime.value = time; g.gain.value = fb; lp.type = 'lowpass'; lp.frequency.value = 2400; out.gain.value = v;
  inp.connect(d).connect(lp).connect(g).connect(d);
  lp.connect(out).connect(fxBus);
  setTimeout(() => { try { inp.disconnect(); g.disconnect(); out.disconnect(); } catch { /* schon weg */ } }, 2500);
  return inp;
}

/** Goldturm-Laser: kurzes Aufladen, dann ein schweres, elektrisches Zappen mit Bassdruck und Echo über die Wüste */
export function laserShot(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const v = vol, p = 0.92 + Math.random() * 0.16; // jeder Schuss etwas anders
  // Aufladen: leises steigendes Sirren
  tone('sine', 260 * p, 1900 * p, 0.11, env(0.06 * v, 0.09, 0.03));
  const d0 = 0.1;
  // Einsatz: scharfer Knack
  noiseSrc(0.025, d0).connect(filter('highpass', 5000, 5000, 0.02, 0.7, d0)).connect(env(0.4 * v, 0.001, 0.025, d0));
  // Kern: FM-Zappen von hoch nach tief, verzerrt, mit Echo
  const dist = distortion(4);
  const main = env(0.3 * v, 0.003, 0.42, d0, 0.6);
  dist.connect(main);
  main.connect(echo(0.13 + Math.random() * 0.05, 0.38, 0.5 * v));
  fm(2200 * p, 140 * p, 1.5, 3.5, 0.6, 0.42, dist, d0);
  // zweite, leicht verstimmte Stimme für Breite (Schwebung)
  const bp = filter('bandpass', 2600 * p, 300, 0.38, 2.5, d0);
  bp.connect(env(0.16 * v, 0.003, 0.38, d0, 0.5));
  tone('sawtooth', 1210 * p, 118 * p, 0.38, bp, d0);
  tone('sawtooth', 1190 * p, 112 * p, 0.38, bp, d0);
  // Bassdruck und Luftverdrängung
  tone('sine', 150, 42, 0.3, env(0.6 * v, 0.002, 0.32, d0));
  noiseSrc(0.25, d0).connect(filter('lowpass', 900, 150, 0.25, 0.7, d0)).connect(env(0.22 * v, 0.004, 0.25, d0));
  // Glitzern hinterher
  fm(3400 * p, 2600 * p, 2.01, 1.2, 0.3, 0.3, env(0.035 * v, 0.02, 0.3, d0 + 0.06, 0.9), d0 + 0.06);
}

/** Laser trifft das eigene Auto: Plasma-Schlag, harter Blechschlag, Stromknistern, glühendes Brutzeln */
export function laserHit(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const v = vol;
  // Schlag: Bass, Knall, Blech
  tone('sine', 130, 34, 0.28, env(1.0 * v, 0.001, 0.3));
  noiseSrc(0.05).connect(filter('highpass', 2000)).connect(env(0.6 * v, 0.001, 0.05));
  metal(v * 1.3, 300 + Math.random() * 120, 0.5);
  // Plasma: fallender FM-Ton, verzerrt
  const dist = distortion(6);
  dist.connect(env(0.22 * v, 0.001, 0.25, 0, 0.5));
  fm(1600, 90, 0.7, 6, 1, 0.25, dist);
  // Stromknistern: viele kurze, ungleichmäßige Funken
  for (let i = 0; i < 12; i++) {
    const dl = 0.02 + Math.random() * 0.5;
    noiseSrc(0.015, dl).connect(filter('bandpass', 3000 + Math.random() * 4000, 3000, 0.015, 2, dl)).connect(env(0.28 * v * Math.random(), 0.001, 0.015, dl));
  }
  // Brummen der überladenen Elektrik, klingt aus
  const hum = filter('lowpass', 700);
  hum.connect(env(0.09 * v, 0.01, 0.6, 0.05));
  tone('sawtooth', 100, 96, 0.6, hum, 0.05);
  // Brutzeln des glühenden Blechs
  noiseSrc(0.6).connect(filter('bandpass', 5200, 2000, 0.6, 1.4)).connect(env(0.28 * v, 0.02, 0.6, 0.03, 0.3));
}

/** Laser schlägt in Sand oder Deckung ein: Plasma-Puff, Zischen, singender Abpraller, Sand rieselt */
export function laserImpact(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const v = vol;
  tone('sine', 110, 36, 0.2, env(0.5 * v, 0.001, 0.22, 0, 0.3));
  noiseSrc(0.12).connect(filter('lowpass', 1400, 200, 0.12)).connect(env(0.4 * v, 0.002, 0.13));
  const dist = distortion(3);
  dist.connect(env(0.12 * v, 0.001, 0.18, 0, 0.6));
  fm(1300, 120, 1.3, 4, 0.5, 0.18, dist);
  // Zischen des glühenden Flecks
  noiseSrc(0.5).connect(filter('bandpass', 4800, 1600, 0.5, 1.2)).connect(env(0.22 * v, 0.01, 0.5, 0.02, 0.3));
  // manchmal ein singender Abpraller
  if (Math.random() < 0.45) tone('sine', 2600 + Math.random() * 800, 900, 0.35, env(0.05 * v, 0.005, 0.35, 0.03, 0.8), 0.03);
  for (let i = 0; i < 5; i++) {
    const dl = 0.05 + Math.random() * 0.3;
    noiseSrc(0.012, dl).connect(filter('highpass', 4000, 4000, 0.012, 0.7, dl)).connect(env(0.15 * v * Math.random(), 0.001, 0.012, dl));
  }
}

/** Treffer am Goldturm: schwerer Panzerstahl, tiefes Dröhnen mit Nachhall */
export function goldTowerHit(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const v = vol;
  noiseSrc(0.04).connect(filter('highpass', 2800)).connect(env(0.45 * v, 0.001, 0.04));
  metal(v * 1.4, 150 + Math.random() * 40, 0.7);
  metal(v * 0.6, 620 + Math.random() * 120, 0.25);
  tone('sine', 82, 36, 0.3, env(0.7 * v, 0.001, 0.32, 0, 0.5));
  noiseSrc(0.2).connect(filter('lowpass', 900, 250, 0.18)).connect(env(0.3 * v, 0.002, 0.2, 0, 0.6));
}

/** Treffer auf Blech */
export function hitMetal(vol = 1) {
  if (!ctx || vol < 0.02) return;
  metal(vol, 380 + Math.random() * 300, 0.25);
  noiseSrc(0.04).connect(filter('highpass', 2500)).connect(env(0.4 * vol, 0.001, 0.04));
}

/** Einschlag im Sand */
export function hitSand(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.15).connect(filter('lowpass', 700, 200, 0.12)).connect(env(0.35 * vol, 0.002, 0.13));
}

/** Aufsetzen nach einem Sprung: Federung und Blech */
export function land(vol = 1) {
  if (!ctx || vol < 0.05) return;
  tone('sine', 90, 38, 0.25, env(0.9 * vol, 0.002, 0.25));
  noiseSrc(0.2).connect(filter('lowpass', 500)).connect(env(0.6 * vol, 0.002, 0.18));
  metal(0.6 * vol, 160, 0.3, 0.02);
}

/** Absprung: Federung entlädt sich, kurzes Wusch */
export function jump(vol = 1) {
  if (!ctx || vol < 0.05) return;
  tone('sine', 70, 150, 0.18, env(0.7 * vol, 0.002, 0.18));
  noiseSrc(0.25).connect(filter('bandpass', 400, 1400, 0.22, 0.9)).connect(env(0.35 * vol, 0.01, 0.2));
  metal(0.25 * vol, 260, 0.15, 0.01);
}

/** Nitro zünden: Fauchen mit Zischen */
export function nitro(vol = 1) {
  if (!ctx || vol < 0.05) return;
  noiseSrc(0.5).connect(filter('bandpass', 600, 2600, 0.4, 1.2)).connect(env(0.45 * vol, 0.02, 0.45));
  tone('sawtooth', 55, 110, 0.35, env(0.25 * vol, 0.01, 0.35));
}

/** Zusammenstoß */
export function crash(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.35).connect(filter('bandpass', 900, 400, 0.3, 0.8)).connect(env(0.8 * vol, 0.002, 0.3, 0, 0.4));
  metal(vol, 220, 0.5);
}

/** Holzkiste zerschlagen: Splittern und dumpfes Poltern */
export function crate() {
  if (!ctx) return;
  noiseSrc(0.25).connect(filter('bandpass', 1500, 600, 0.2, 1.5)).connect(env(0.7, 0.001, 0.22, 0, 0.3));
  tone('triangle', 180, 90, 0.15, env(0.6, 0.001, 0.15));
  for (let i = 0; i < 5; i++) {
    const dl = Math.random() * 0.15;
    noiseSrc(0.03, dl).connect(filter('bandpass', 2500 + Math.random() * 2000, 2500, 0.03, 3, dl)).connect(env(0.3, 0.001, 0.03, dl));
  }
}

/** Münzen einsammeln */
export function coins() {
  if (!ctx) return;
  for (let i = 0; i < 4; i++) {
    const dl = i * 0.045 + Math.random() * 0.02;
    metal(0.7, 2200 + Math.random() * 900, 0.18, dl);
  }
}

/** Werkzeug / Nitro einsammeln */
export function pickup() {
  if (!ctx) return;
  metal(0.8, 900, 0.3);
  noiseSrc(0.25).connect(filter('bandpass', 1200, 4000, 0.2, 1)).connect(env(0.3, 0.01, 0.2));
}

/** Nanobot-Schwarm: helles, flirrendes Surren vieler kleiner Motoren, dazu feines Zirpen und Schweißknistern */
export function nanobots(dur = 4) {
  if (!ctx) return;
  const t = now();
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.35);
  g.gain.setValueAtTime(0.05, t + dur - 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 1.2;
  bp.connect(g).connect(fxBus);
  // Schwebung: viele leicht verstimmte Summer
  for (let i = 0; i < 6; i++) {
    const o = ctx.createOscillator();
    o.type = i % 2 ? 'square' : 'sawtooth';
    const f = 520 + i * 37 + Math.random() * 20;
    o.frequency.setValueAtTime(f * 0.7, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.4);
    // Flattern wie Flügel
    const lfo = ctx.createOscillator(); lfo.frequency.value = 14 + Math.random() * 10;
    const lg = ctx.createGain(); lg.gain.value = f * 0.04;
    lfo.connect(lg).connect(o.frequency);
    o.connect(bp);
    o.start(t); lfo.start(t);
    o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  // Zirpen und Knistern der Schweißpunkte
  for (let i = 0; i < Math.round(dur * 7); i++) {
    const dl = 0.2 + Math.random() * (dur - 0.4);
    const f0 = 3000 + Math.random() * 2500;
    tone('sine', f0, f0 * (Math.random() < 0.5 ? 1.6 : 0.6), 0.05, env(0.05, 0.002, 0.05, dl), dl);
    if (Math.random() < 0.5) noiseSrc(0.04, dl).connect(filter('highpass', 4000, 4000, 0.04, 1, dl)).connect(env(0.12, 0.001, 0.04, dl));
  }
}

/** Reparatur fertig: kurzes, aufsteigendes Klingeln */
export function repairDone() {
  if (!ctx) return;
  [880, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.25, env(0.12, 0.005, 0.3, i * 0.08, 0.3), i * 0.08));
  metal(0.4, 2600, 0.3, 0.22);
}

/** Kasse im Shop */
export function buy() {
  if (!ctx) return;
  coins();
  metal(0.9, 1800, 0.5, 0.15);
}

/** Granate: Abzug des Splints und Wurf-Wusch */
export function grenadeThrow(vol = 1) {
  if (!ctx || vol < 0.02) return;
  metal(0.5 * vol, 2100, 0.07);
  noiseSrc(0.35, 0.08).connect(filter('bandpass', 500, 1400, 0.3, 1.2, 0.08)).connect(env(0.35 * vol, 0.08, 0.25, 0.08));
}

/** Rauchgranate: Plopp und langes Zischen */
export function smokeHiss(vol = 1) {
  if (!ctx || vol < 0.02) return;
  tone('sine', 160, 70, 0.12, env(0.5 * vol, 0.002, 0.12));
  noiseSrc(3.2).connect(filter('highpass', 2400, 1200, 3, 0.8)).connect(env(0.3 * vol, 0.15, 3.0, 0, 0.3));
  noiseSrc(2.5).connect(filter('bandpass', 900, 500, 2.5, 0.9)).connect(env(0.2 * vol, 0.2, 2.2));
}

/** Blendgranate: harter, trockener Knall mit hellem Klingeln */
export function flashBang(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.4).connect(filter('lowpass', 9000, 600, 0.35, 0.7)).connect(env(1.1 * vol, 0.001, 0.35, 0, 0.5));
  tone('sine', 110, 40, 0.3, env(0.9 * vol, 0.001, 0.3));
  tone('sine', 3800, 3700, 2.2, env(0.05 * vol, 0.05, 2.2, 0.1));
}

/** Leeres Klicken: keine Munition mehr */
export function dryFire() {
  if (!ctx) return;
  metal(0.35, 2600, 0.06);
}

export function horn() {
  if (!ctx) return;
  const d = distortion(3);
  const g = env(0.2, 0.02, 0.5);
  const f = filter('lowpass', 2200);
  d.connect(f).connect(g);
  tone('sawtooth', 330, 322, 0.5, d);
  tone('sawtooth', 415, 405, 0.5, d);
}

// ---------- Motor ----------
function buildEngine() {
  const c = ctx!;
  engineGain = c.createGain();
  engineGain.gain.value = 0;
  engineFilter = c.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 400;
  engineFilter.Q.value = 1.2;
  const shaper = distortion(3.2);
  // Auspuff-Resonanzen: Rohr und Schalldämpfer formen den Klang
  const res1 = c.createBiquadFilter(); res1.type = 'peaking'; res1.frequency.value = 140; res1.Q.value = 1.4; res1.gain.value = 7;
  const res2 = c.createBiquadFilter(); res2.type = 'peaking'; res2.frequency.value = 420; res2.Q.value = 2; res2.gain.value = 4;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38;
  exhaustPipe = res1;
  shaper.connect(res1).connect(res2).connect(hp).connect(engineFilter).connect(engineGain).connect(engineBus);
  engineRes = res2;
  // Zündimpulse als obertonreiche Welle (kurze Druckstöße statt reinem Sägezahn)
  const n = 40;
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let h = 1; h < n; h++) {
    const amp = 1 / Math.pow(h, 0.85) * (1 + 0.6 * Math.exp(-((h - 6) ** 2) / 6));
    const ph = (h * 1.7) % (Math.PI * 2);
    re[h] = amp * Math.cos(ph); im[h] = amp * Math.sin(ph);
  }
  const pulse = c.createPeriodicWave(re, im);
  // Unregelmäßigkeit der Verbrennung: Rauschen moduliert die Tonhöhe ganz leicht
  const jitter = c.createBufferSource();
  jitter.buffer = noise; jitter.loop = true; jitter.playbackRate.value = 0.05;
  const jf = c.createBiquadFilter(); jf.type = 'lowpass'; jf.frequency.value = 30;
  engineJitter = c.createGain(); engineJitter.gain.value = 18;
  jitter.connect(jf).connect(engineJitter);
  jitter.start();
  // Zündfrequenz, halbe Ordnung (Brummen, Kurbelwelle) und eine leicht verstimmte Bank
  for (const [ratio, amp, wave] of [[1, 0.55, 'pulse'], [0.5, 0.42, 'pulse'], [1.006, 0.3, 'pulse'], [0.25, 0.35, 'triangle'], [2.0, 0.08, 'sawtooth']] as const) {
    const o = c.createOscillator();
    if (wave === 'pulse') o.setPeriodicWave(pulse); else o.type = wave;
    o.frequency.value = 30 * ratio;
    engineJitter.connect(o.detune);
    engineRatios.push(ratio);
    const g = c.createGain();
    g.gain.value = amp;
    o.connect(g).connect(shaper);
    o.start();
    engineOscs.push(o);
  }
  // Heulen: zweite und dritte Ordnung, scharf gefiltert, an der Verzerrung vorbei direkt in den Motorbus
  screamFilter = c.createBiquadFilter(); screamFilter.type = 'bandpass'; screamFilter.Q.value = 2.2; screamFilter.frequency.value = 700;
  screamGain = c.createGain(); screamGain.gain.value = 0;
  const screamShaper = distortion(1.6);
  screamShaper.connect(screamFilter).connect(screamGain).connect(engineBus);
  for (const [ratio, amp] of [[2, 0.5], [3, 0.3], [4.02, 0.15]] as const) {
    const o = c.createOscillator();
    o.setPeriodicWave(pulse);
    engineJitter.connect(o.detune);
    const g = c.createGain(); g.gain.value = amp;
    o.connect(g).connect(screamShaper);
    o.start();
    (o as OscillatorNode & { ratio?: number }).ratio = ratio;
    screamOscs.push(o);
  }
  // Getriebeheulen: feiner, singender Ton, der mit dem Tempo steigt
  whineOsc = c.createOscillator(); whineOsc.type = 'sawtooth'; whineOsc.frequency.value = 300;
  const wbp = c.createBiquadFilter(); wbp.type = 'bandpass'; wbp.Q.value = 8; wbp.frequency.value = 900;
  whineBp = wbp;
  whineGain = c.createGain(); whineGain.gain.value = 0;
  whineOsc.connect(wbp).connect(whineGain).connect(engineBus);
  whineOsc.start();
  // Abrollen: tiefes Rauschen der Reifen, auf Sand dazu prasselnde Körner
  rollFilter = c.createBiquadFilter(); rollFilter.type = 'lowpass'; rollFilter.frequency.value = 200;
  rollGain = c.createGain(); rollGain.gain.value = 0;
  const rs = c.createBufferSource(); rs.buffer = noise; rs.loop = true; rs.playbackRate.value = 0.7;
  rs.connect(rollFilter).connect(rollGain).connect(engineBus); rs.start();
  const gs = c.createBufferSource(); gs.buffer = noise; gs.loop = true; gs.playbackRate.value = 1.3;
  const gbp = c.createBiquadFilter(); gbp.type = 'bandpass'; gbp.frequency.value = 2600; gbp.Q.value = 0.8;
  const gam = c.createGain(); gam.gain.value = 0.5;
  const glfo = c.createBufferSource(); glfo.buffer = noise; glfo.loop = true; glfo.playbackRate.value = 0.02; // unregelmäßiges Prasseln
  glfo.connect(gam.gain); glfo.start();
  gravelGain = c.createGain(); gravelGain.gain.value = 0;
  gs.connect(gbp).connect(gam).connect(gravelGain).connect(engineBus); gs.start();
  // Zündungs-Rauheit: Rauschen, im Takt der Zündung moduliert
  roughFilter = c.createBiquadFilter(); roughFilter.type = 'bandpass'; roughFilter.Q.value = 1.2; roughFilter.frequency.value = 300;
  roughGain = c.createGain(); roughGain.gain.value = 0;
  const rn = c.createBufferSource(); rn.buffer = noise; rn.loop = true;
  const am = c.createGain(); am.gain.value = 0.5;
  engineOscs[1].connect(am.gain);
  rn.connect(roughFilter).connect(am).connect(roughGain).connect(engineFilter);
  rn.start();
  // Ansauggeräusch
  intakeFilter = c.createBiquadFilter();
  intakeFilter.type = 'bandpass';
  intakeFilter.Q.value = 2;
  intakeGain = c.createGain();
  intakeGain.gain.value = 0;
  const n1 = c.createBufferSource();
  n1.buffer = noise; n1.loop = true;
  n1.connect(intakeFilter).connect(intakeGain).connect(engineBus);
  n1.start();
  // Reifenquietschen beim Driften
  skidFilter = c.createBiquadFilter();
  skidFilter.type = 'bandpass';
  skidFilter.frequency.value = 1100;
  skidFilter.Q.value = 6;
  skidGain = c.createGain();
  skidGain.gain.value = 0;
  const n2 = c.createBufferSource();
  n2.buffer = noise; n2.loop = true;
  n2.connect(skidFilter).connect(skidGain).connect(engineBus);
  n2.start();
  // Turbolader-Pfeifen
  turboOsc = c.createOscillator();
  turboOsc.type = 'sine';
  turboOsc.frequency.value = 2500;
  turboGain = c.createGain();
  turboGain.gain.value = 0;
  turboOsc.connect(turboGain).connect(engineBus);
  turboOsc.start();
  // Fahrtwind
  windGain = c.createGain();
  windGain.gain.value = 0;
  const wf = c.createBiquadFilter();
  wf.type = 'lowpass';
  wf.frequency.value = 500;
  const n3 = c.createBufferSource();
  n3.buffer = noise; n3.loop = true;
  n3.connect(wf).connect(windGain).connect(engineBus);
  n3.start();
}

/**
 * Motor pro Bild aktualisieren.
 * rpm: Drehzahl (900..6500), throttle: 0..1, skid: 0..1, boost, speed in m/s
 */
export function engine(rpm: number, throttle: number, skid: number, boost: boolean, speed: number, on: boolean, shifting = false) {
  if (!ctx) return;
  const t = now(), k = 0.03;
  // langsame Zufallsschwankungen: Drehzahl, Lautstärke und Klangfarbe wandern ständig ein wenig
  if (t > drift.next) {
    drift.next = t + 0.4 + Math.random() * 1.6;
    drift.rpmT = (Math.random() - 0.5) * 0.05;
    drift.volT = (Math.random() - 0.5) * 0.35;
    drift.toneT = (Math.random() - 0.5) * 0.4;
  }
  drift.rpm += (drift.rpmT - drift.rpm) * 0.05;
  drift.vol += (drift.volT - drift.vol) * 0.04;
  drift.tone += (drift.toneT - drift.tone) * 0.04;
  rpm *= 1 + drift.rpm * (0.4 + throttle);
  // Zündungen pro Umdrehung je nach Motor (Dreizylinder 1,5 … V12 6), Tonhöhe je Auto
  const fire = (rpm / 60) * voice.fire * voice.pitch / (voice.fire > 3 ? 1.6 : 1);
  exhaustPipe.frequency.setTargetAtTime(voice.pipe * (1 + drift.tone * 0.3), t, 0.2);
  engineOscs.forEach((o, i) => o.frequency.setTargetAtTime(fire * engineRatios[i], t, k));
  const th = shifting ? 0.1 : throttle;
  const load = 0.3 + th * 0.7;
  const r = Math.min(1, rpm / 8400);
  for (const o of screamOscs) o.frequency.setTargetAtTime(fire * (o as OscillatorNode & { ratio?: number }).ratio!, t, k);
  // ab mittlerer Drehzahl kommt das Heulen dazu und wird bis zum Begrenzer immer lauter und heller
  const hi = Math.max(0, (r - 0.35) / 0.65);
  screamFilter.frequency.setTargetAtTime(500 + fire * 3.2, t, k);
  screamGain.gain.setTargetAtTime(on ? hi * hi * (0.03 + th * 0.11) * (shifting ? 0.2 : 1) : 0, t, shifting ? 0.02 : 0.06);
  // unter Last öffnet der Klang, bei hoher Drehzahl wird er heller und kerniger
  engineFilter.frequency.setTargetAtTime(260 + rpm * 0.22 * load + th * 700, t, k);
  engineRes.frequency.setTargetAtTime(300 + r * 500, t, 0.05);
  engineJitter.gain.setTargetAtTime(10 + (1 - r) * 25, t, 0.1);
  roughFilter.frequency.setTargetAtTime(200 + rpm * 0.12, t, k);
  roughGain.gain.setTargetAtTime(on ? (0.05 + th * 0.12) * voice.rough * (1 + drift.tone) : 0, t, 0.05);
  engineGain.gain.setTargetAtTime(on ? (0.07 + th * 0.12 + r * r * 0.12 * (0.4 + th)) * (1 + drift.vol) : 0, t, shifting ? 0.03 : 0.08);
  intakeFilter.frequency.setTargetAtTime(fire * 5 + 400 * th, t, k);
  intakeGain.gain.setTargetAtTime(on ? th * 0.08 * (0.4 + r * 1.2) + 0.008 : 0, t, 0.06);
  skidGain.gain.setTargetAtTime(on ? skid * 0.16 : 0, t, 0.05);
  skidFilter.frequency.setTargetAtTime(900 + skid * 600 + Math.random() * 150, t, 0.02);
  turboOsc.frequency.setTargetAtTime(1800 + rpm * 0.6, t, k);
  turboGain.gain.setTargetAtTime(on && boost ? 0.025 : 0, t, 0.15);
  windGain.gain.setTargetAtTime(on ? Math.min(0.14, speed / 60 * 0.14) : 0, t, 0.2);
  // Getriebe und Abrollen hängen am Tempo
  whineOsc.frequency.setTargetAtTime(120 + speed * 34 * voice.pitch, t, 0.1);
  whineBp.frequency.setTargetAtTime(240 + speed * 68 * voice.pitch, t, 0.1);
  whineGain.gain.setTargetAtTime(on ? Math.min(1, speed / 45) * (0.006 + th * 0.014) * voice.whine * (1 + drift.vol) : 0, t, 0.1);
  const sp = Math.min(1, surfSpeed / 45);
  const rollVol = surf < 0 ? 0 : surf === 0 ? 0.05 : surf === 1 ? 0.035 : 0.045;
  rollGain.gain.setTargetAtTime(sp * rollVol * (1 + drift.tone * 0.5), t, 0.12);
  rollFilter.frequency.setTargetAtTime(surf === 2 ? 420 : surf === 1 ? 260 : 160, t, 0.2);
  gravelGain.gain.setTargetAtTime(surf === 0 ? sp * 0.05 : 0, t, 0.15);
  // unter Volllast ab und zu ein Blubbern aus dem Auspuff, nie im festen Takt
  if (on && throttle > 0.8 && rpm > 5000 && t > nextBurble) {
    nextBurble = t + 1.5 + Math.random() * 4;
    for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) {
      const d = i * (0.05 + Math.random() * 0.05);
      const s = noiseSrc(0.03, d);
      s.connect(filter('bandpass', voice.pipe * 3 + Math.random() * 300, 200, 0.03, 1.2, d)).connect(env(0.05 + Math.random() * 0.06, 0.001, 0.04, d, 0.25));
    }
  }
  // Fehlzündungen im Schiebebetrieb bei hoher Drehzahl
  if (on && throttle < 0.1 && rpm > 3800 && t - lastPop > 0.09 && Math.random() < 0.25) {
    lastPop = t;
    noiseSrc(0.04).connect(filter('bandpass', 500 + Math.random() * 400, 300, 0.04, 1.5)).connect(env(0.12 + Math.random() * 0.12, 0.001, 0.05, 0, 0.3));
  }
}

// ---------- Umgebungsgeräusche ----------
// Wind in Böen, rieselnder Sand, fernes Knarren von Blech, gelegentlich ferner Donner von Explosionen,
// Feuerknistern in der Nähe von Bränden und das Quietschen des Windrads. Alles erzeugt, nichts geladen.
let ambBus: GainNode | null = null;
let ambVol = 0.7;
let ambWind!: { f: BiquadFilterNode; g: GainNode };
let ambSand!: { g: GainNode };
let ambFire!: { g: GainNode };
let ambT = 0, gust = 0.5, gustTarget = 0.5, gustT = 0, creakT = 4, rumbleT = 12, crackleT = 0, turbT = 0;

function loopNoise(filterType: BiquadFilterType, freq: number, q: number) {
  const src = ctx!.createBufferSource();
  src.buffer = noise; src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  const f = ctx!.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  const g = ctx!.createGain(); g.gain.value = 0;
  src.connect(f).connect(g).connect(ambBus!);
  src.start();
  return { f, g };
}

function ensureAmbient() {
  if (!ctx || ambBus) return;
  ambBus = ctx.createGain();
  ambBus.gain.value = ambVol;
  ambBus.connect(master);
  ambWind = loopNoise('bandpass', 420, 0.7);
  ambSand = loopNoise('highpass', 5200, 0.5);
  ambFire = loopNoise('bandpass', 900, 0.4);
}

/** Lautstärke der Umgebung (0 bis 1) */
export function setAmbientVolume(v: number) {
  ambVol = v;
  if (ambBus && ctx) ambBus.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

/** ein kurzes Geräusch in den Umgebungskanal, links/rechts verteilt */
function ambOneShot(build: (out: AudioNode, t: number) => void, pan: number) {
  const p = ctx!.createStereoPanner(); p.pan.value = pan;
  p.connect(ambBus!);
  p.connect(verbSend);
  build(p, ctx!.currentTime);
}

/**
 * Jedes Bild aufrufen. fire: 0..1 Nähe zu Bränden, turbine: 0..1 Nähe zum Windrad,
 * height: Höhe über dem Boden der Ebene (oben auf Bergen weht es stärker), active: im Spiel
 */
export function ambient(dt: number, o: { fire: number; turbine: number; height: number; active: boolean }) {
  if (!ctx || ctx.state !== 'running') return;
  ensureAmbient();
  const t = ctx.currentTime;
  ambT += dt;
  // Böen: der Wind schwillt alle paar Sekunden an und ab
  gustT -= dt;
  if (gustT <= 0) { gustT = 2 + Math.random() * 5; gustTarget = 0.25 + Math.random() * 0.75; }
  gust += (gustTarget - gust) * (1 - Math.exp(-dt * 0.8));
  const on = o.active ? 1 : 0.35;
  const hi = 1 + Math.min(1.2, Math.max(0, o.height) / 60);
  ambWind.g.gain.setTargetAtTime(0.11 * gust * hi * on, t, 0.3);
  ambWind.f.frequency.setTargetAtTime(260 + gust * 520 + Math.sin(ambT * 0.7) * 60, t, 0.4);
  ambSand.g.gain.setTargetAtTime(0.018 * Math.max(0, gust - 0.35) * on, t, 0.3);
  ambFire.g.gain.setTargetAtTime(0.05 * o.fire * on, t, 0.2);
  if (!o.active) return;

  // Feuer knistert: kurze, trockene Knacker
  crackleT -= dt;
  if (o.fire > 0.05 && crackleT <= 0) {
    crackleT = 0.04 + Math.random() * 0.18 / (0.3 + o.fire);
    ambOneShot((out, t0) => {
      const s = ctx!.createBufferSource(); s.buffer = noise; s.playbackRate.value = 1.5 + Math.random();
      const f = ctx!.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500 + Math.random() * 3000;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0.12 * o.fire * (0.4 + Math.random()), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.02 + Math.random() * 0.04);
      s.connect(f).connect(g).connect(out);
      s.start(t0, Math.random() * 1.5, 0.08);
    }, (Math.random() - 0.5) * 0.6);
  }

  // fernes Knarren von verbogenem Blech im Wind
  creakT -= dt;
  if (creakT <= 0) {
    creakT = 5 + Math.random() * 10;
    ambOneShot((out, t0) => {
      const osc = ctx!.createOscillator(); osc.type = 'sawtooth';
      const f0 = 90 + Math.random() * 140, dur = 0.6 + Math.random() * 1.1;
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), t0 + dur);
      const bp = ctx!.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700 + Math.random() * 900; bp.Q.value = 6;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.025 * (0.5 + gust), t0 + 0.15);
      g.gain.linearRampToValueAtTime(0, t0 + dur);
      // Rattern: Lautstärke zittert
      const lfo = ctx!.createOscillator(); lfo.frequency.value = 9 + Math.random() * 14;
      const lg = ctx!.createGain(); lg.gain.value = 0.012;
      lfo.connect(lg).connect(g.gain);
      osc.connect(bp).connect(g).connect(out);
      osc.start(t0); osc.stop(t0 + dur + 0.1); lfo.start(t0); lfo.stop(t0 + dur + 0.1);
    }, (Math.random() - 0.5) * 1.6);
  }

  // ferner Donner: irgendwo hinter den Bergen geht etwas hoch
  rumbleT -= dt;
  if (rumbleT <= 0) {
    rumbleT = 25 + Math.random() * 40;
    ambOneShot((out, t0) => {
      const s = ctx!.createBufferSource(); s.buffer = noise; s.playbackRate.value = 0.25;
      const lp = ctx!.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5);
      s.connect(lp).connect(g).connect(out);
      s.start(t0, Math.random(), 3.6);
    }, (Math.random() - 0.5) * 1.4);
  }

  // Windrad: rostiges Lager quietscht, wenn man nah dran ist
  turbT -= dt;
  if (o.turbine > 0.05 && turbT <= 0) {
    turbT = 2.6 + Math.random() * 1.5;
    ambOneShot((out, t0) => {
      const osc = ctx!.createOscillator(); osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + Math.random() * 80, t0);
      osc.frequency.linearRampToValueAtTime(380 + Math.random() * 60, t0 + 0.9);
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.03 * o.turbine, t0 + 0.2);
      g.gain.linearRampToValueAtTime(0, t0 + 1);
      osc.connect(g).connect(out);
      osc.start(t0); osc.stop(t0 + 1.05);
    }, 0);
  }
}

// ---------- Raketen-Zielerfassung ----------
/** Piepen während der Erfassung, wird mit dem Fortschritt höher */
export function lockBeep(prog: number) {
  if (!ctx) return;
  tone('square', 900 + prog * 700, 900 + prog * 700, 0.05, env(0.05, 0.002, 0.05));
}
/** Ziel erfasst: zwei schnelle hohe Töne */
export function lockOn() {
  if (!ctx) return;
  tone('square', 1800, 1800, 0.07, env(0.07, 0.002, 0.07));
  tone('square', 2200, 2200, 0.12, env(0.07, 0.002, 0.12, 0.08), 0.08);
}
/** Erfassung verloren: fallender Ton */
export function lockLost() {
  if (!ctx) return;
  tone('square', 1200, 400, 0.2, env(0.05, 0.002, 0.2));
}

/** Sandbüchse: trockener, scharfer Knall mit kurzem Nachhall */
export function rifle(vol = 1) {
  if (!ctx || vol < 0.02) return;
  noiseSrc(0.04).connect(filter('highpass', 1800)).connect(env(0.7 * vol, 0.001, 0.04, 0, 0.7));
  noiseSrc(0.18).connect(filter('bandpass', 1400, 500, 0.16, 1.2)).connect(env(0.45 * vol, 0.002, 0.17, 0, 0.9));
  tone('sine', 160, 55, 0.14, env(0.6 * vol, 0.001, 0.15));
}
