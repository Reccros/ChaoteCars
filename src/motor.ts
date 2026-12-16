// Motorklang je Auto. Alles wird live erzeugt (Web-Audio-API), keine fremden Audiodateien.
//
// So entsteht der Klang: Für jedes Auto wird einmal ein Stück Auspuffdruck berechnet, Viertakt-Zyklus für
// Viertakt-Zyklus. Jede Zündung ist ein kurzer Druckstoß im richtigen Kurbelwinkel, auf die richtige
// Zylinderbank verteilt (beim V8 mit Kreuz-Kurbelwelle ungleichmäßig, daher das Blubbern), mit kleinen
// Schwankungen von Zündung zu Zündung. Dieses Stück läuft als Schleife, die Abspielgeschwindigkeit folgt der
// Drehzahl. Auspuffrohr (Kammfilter mit Rückkopplung), Schalldämpfer und Ventiltrieb kommen danach als feste
// Filter, so bleiben die Resonanzen wie bei einem echten Auspuff bei jeder Drehzahl an derselben Stelle.
// Dazu je Auto: Turbo mit Pfeifen und Abblasventil, Kompressor-Heulen, Diesel-Nageln, Ventilklappern,
// Schaltschläge, Fehlzündungen im Schiebebetrieb, Anlasser, Elektromotor-Surren, Reifen, Bremsen und Wind.

type Kind = 'otto' | 'diesel' | 'elektro';
type Layout = 'reihe' | 'v8' | 'boxer';
interface Profile {
  kind: Kind;
  cyl: number;
  layout: Layout;
  idle: number; redline: number;
  /** Grundresonanz der Auspuffrohre je Bank in Hz */
  pipeA: number; pipeB: number;
  /** Schalldämpfer-Bauch (dB Anhebung um 100 Hz) */
  boom: number;
  /** Rauschanteil der Druckstöße: 0 weich und satt, 1 rau und kratzig */
  rasp: number;
  /** Länge eines Druckstoßes in ms (bei 1500/min) */
  tau: number;
  /** ungleichmäßiger Lauf (scharfe Nockenwelle, müder Motor) */
  lope: number;
  /** Ventilklappern bzw. Diesel-Nageln, Lautstärke und Klangfarbe */
  mech: number; mechHz: number;
  intake: number;
  turbo: number;
  bov: 'kein' | 'zisch' | 'flattern';
  kompressor: number;
  /** Fehlzündungen im Schiebebetrieb */
  pops: number;
  /** Zündunterbrechung beim Hochschalten unter Vollgas (Knall) */
  shiftPop: boolean;
  airBrake: boolean;
  loud: number;
  whine: number;
  /** Reifen: Tonhöhe beim Quietschen, Stollenbrummen grober Geländereifen */
  tyre: number; stollen: number;
  revRate: number; shiftTime: number;
  seed: number;
  kuehlung?: boolean;
  /** Verbrennungsbrüllen unter Volllast (Rauschen im Takt der Zündungen) und seine Klangfarbe */
  roar: number; roarHz: number;
  /** Dröhnfrequenz von Auspuff und Karosserie, tritt bei hoher Drehzahl hervor */
  drone: number;
}

const BASE: Omit<Profile, 'seed'> = {
  kind: 'otto', cyl: 4, layout: 'reihe', idle: 800, redline: 6500, pipeA: 150, pipeB: 150, boom: 6, rasp: 0.35, tau: 2,
  lope: 0.08, mech: 0.3, mechHz: 4200, intake: 1, turbo: 0, bov: 'kein', kompressor: 0, pops: 0.3, shiftPop: false,
  airBrake: false, roar: 0.4, roarHz: 900, drone: 110, loud: 1, whine: 1, tyre: 1, stollen: 0, revRate: 1, shiftTime: 0.22,
};
const P = (seed: number, p: Partial<Profile>): Profile => ({ ...BASE, ...p, seed });

const PROFILES: Record<string, Profile> = {
  // luftgekühlter Vierzylinder-Boxer im Heck: knatternd, klapprig, hohe Rohre
  sandfloh: P(11, { roar: 0.7, roarHz: 1200, drone: 140, cyl: 4, layout: 'boxer', idle: 950, redline: 6200, pipeA: 245, pipeB: 290, boom: 3, rasp: 0.55, tau: 1.5, lope: 0.12, mech: 0.75, mechHz: 3600, pops: 0.35, loud: 1.1, whine: 1.3, tyre: 1.15, stollen: 0.4, revRate: 1.35, shiftTime: 0.2 }),
  // alter Vierzylinder mit Vergaser: etwas unrund, dumpfer Topf
  rostbueffel: P(23, { roar: 0.5, roarHz: 1000, drone: 115, cyl: 4, idle: 750, redline: 5800, pipeA: 135, pipeB: 135, boom: 7, rasp: 0.4, tau: 2.3, lope: 0.2, mech: 0.45, mechHz: 3800, pops: 0.25, whine: 1.1, tyre: 0.95, stollen: 0.3, revRate: 0.95, shiftTime: 0.26 }),
  // Militärlaster: großer Reihensechser-Turbodiesel, Druckluftbremse
  brummbaer: P(37, { roar: 0.9, roarHz: 450, drone: 60, kind: 'diesel', cyl: 6, idle: 600, redline: 2800, pipeA: 82, pipeB: 82, boom: 7, rasp: 0.25, tau: 3.6, lope: 0.05, mech: 1.1, mechHz: 2400, turbo: 1, pops: 0, airBrake: true, loud: 1.05, whine: 1.6, tyre: 0.75, stollen: 1, revRate: 0.55, shiftTime: 0.45 }),
  // hochdrehender Turbo-Vierzylinder: Pfeifen, Abblasventil, Knallen beim Schalten
  zischer: P(41, { roar: 0.6, roarHz: 1400, drone: 150, cyl: 4, idle: 950, redline: 8200, pipeA: 270, pipeB: 270, boom: 3, rasp: 0.45, tau: 1.2, lope: 0.03, mech: 0.25, mechHz: 5200, intake: 1.4, turbo: 0.85, bov: 'flattern', pops: 0.75, shiftPop: true, loud: 1.15, whine: 0.8, tyre: 1.1, revRate: 1.45, shiftTime: 0.15 }),
  // Militär-Geländewagen: V8-Turbodiesel, tief und grollend
  wuestenwolf: P(53, { kind: 'diesel', cyl: 8, layout: 'v8', idle: 650, redline: 4300, pipeA: 94, pipeB: 111, boom: 9, rasp: 0.3, tau: 3, lope: 0.08, mech: 0.7, mechHz: 2600, intake: 1.5, turbo: 1, roar: 1, roarHz: 520, drone: 72, pops: 0, loud: 1.0, whine: 1.3, tyre: 0.85, stollen: 0.8, revRate: 0.75, shiftTime: 0.3 }),
  // Top-Buggy: großer Sauger-V8 mit offenen Rohren, blubbert und knallt
  duenenhai: P(67, { roar: 0.8, roarHz: 750, drone: 95, cyl: 8, layout: 'v8', idle: 850, redline: 7600, pipeA: 118, pipeB: 136, boom: 5, rasp: 0.5, tau: 1.8, lope: 0.22, mech: 0.3, mechHz: 4600, intake: 1.3, pops: 0.95, shiftPop: true, loud: 1.3, whine: 1.1, tyre: 1.05, stollen: 0.3, revRate: 1.3, shiftTime: 0.17 }),
  // kantiger Luxus-Geländewagen: Biturbo-V8 mit Sidepipes, sattes Grollen, Prasseln beim Gaswegnehmen
  kirschbock: P(71, { roar: 0.6, roarHz: 800, drone: 100, cyl: 8, layout: 'v8', idle: 700, redline: 6800, pipeA: 132, pipeB: 150, boom: 7, rasp: 0.35, tau: 2, lope: 0.1, mech: 0.25, mechHz: 4400, turbo: 0.5, bov: 'zisch', pops: 0.8, shiftPop: true, loud: 1.12, whine: 1, tyre: 0.95, stollen: 0.2, revRate: 1.05, shiftTime: 0.2 }),
  // Elektro-Pickup: kein Verbrenner, nur Elektromotor, Untersetzung und Reifen
  keilblitz: P(79, { kind: 'elektro', cyl: 0, idle: 0, redline: 16000, pops: 0, whine: 0.6, tyre: 1, stollen: 0.2, revRate: 2, shiftTime: 0 }),
  // Eiswagen: müder Vierzylinder-Diesel, nagelt, Kühlaggregat brummt auf dem Dach
  frostkiste: P(83, { roar: 0.6, roarHz: 700, drone: 95, kind: 'diesel', cyl: 4, idle: 780, redline: 4200, pipeA: 128, pipeB: 128, boom: 8, rasp: 0.3, tau: 2.8, lope: 0.12, mech: 1.15, mechHz: 2800, turbo: 0.35, pops: 0, loud: 0.95, whine: 1.4, tyre: 0.95, revRate: 0.7, shiftTime: 0.32, kuehlung: true }),
  // Muscle-Pickup: Kompressor-V8 mit scharfer Nockenwelle, unruhiger Leerlauf, heulender Lader
  feuerfohlen: P(97, { roar: 0.8, roarHz: 700, drone: 90, cyl: 8, layout: 'v8', idle: 820, redline: 6600, pipeA: 102, pipeB: 116, boom: 6, rasp: 0.55, tau: 2.1, lope: 0.42, mech: 0.35, mechHz: 4000, kompressor: 1, pops: 0.6, shiftPop: true, loud: 1.22, whine: 1, tyre: 1, revRate: 1.15, shiftTime: 0.2 }),
  // Monster-Geländewagen: großer Sauger-V8, tiefer Bass, brummende Stollenreifen
  bergbulle: P(101, { roar: 0.7, roarHz: 600, drone: 80, cyl: 8, layout: 'v8', idle: 680, redline: 5800, pipeA: 92, pipeB: 104, boom: 9, rasp: 0.4, tau: 2.5, lope: 0.16, mech: 0.4, mechHz: 3800, pops: 0.4, loud: 1.2, whine: 1.6, tyre: 0.8, stollen: 1.2, revRate: 0.9, shiftTime: 0.26 }),
};

let prof: Profile = PROFILES.rostbueffel;
let profId = '';

/** Motordaten eines Autos für die Fahrphysik: Schaltzeit, Hochdrehen und Motorart (ohne den Ton umzuschalten) */
export function motorData(id: string) {
  const p = PROFILES[id] ?? PROFILES.rostbueffel;
  return { shiftTime: p.shiftTime, revRate: p.revRate, diesel: p.kind === 'diesel', electric: p.kind === 'elektro', redline: p.redline };
}

/** Daten für die Drehzahlrechnung im Hauptprogramm */
export function engineSpec() {
  return { idle: prof.idle || 800, redline: prof.redline, electric: prof.kind === 'elektro', revRate: prof.revRate, shiftTime: prof.shiftTime };
}

// ---------- Grundzustand ----------
let c: AudioContext | null = null;
let bus!: GainNode;
let verb!: AudioNode;
let noise!: AudioBuffer;

const rand32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------- Auspuffdruck vorberechnen ----------
/** Grundpegel, abgeglichen auf die übrigen Geräusche */
const MIX_VERBRENNER = 0.62, MIX_ELEKTRO = 4.5;
const BASE_RPM = 1500;
/** Die Schleife wird bei Höchstdrehzahl berechnet und nur langsamer abgespielt, nie schneller:
 *  so entstehen beim Hochdrehen keine kratzigen Spiegelfrequenzen (Aliasing). */
const loopRpm = (p: Profile) => p.redline * 1.06;
const CYCLES = 72;
const loops = new Map<string, AudioBuffer>();

function bankPattern(p: Profile): number[] {
  if (p.layout === 'v8') return [0, 1, 1, 0, 1, 0, 0, 1]; // Zündfolge 1-8-4-3-6-5-7-2 auf die Bänke verteilt
  if (p.layout === 'boxer') return Array.from({ length: p.cyl }, (_, i) => i % 2);
  return Array.from({ length: p.cyl }, () => 0);
}

function renderLoop(id: string, p: Profile): AudioBuffer {
  const cached = loops.get(id);
  if (cached) return cached;
  const sr = c!.sampleRate;
  const cycle = 120 / loopRpm(p);
  const sc = BASE_RPM / loopRpm(p); // Druckstöße so kurz, dass sie bei 1500/min wieder ihre Länge haben
  const len = Math.round(cycle * CYCLES * sr);
  const buf = c!.createBuffer(3, len, sr);
  const A = buf.getChannelData(0), B = buf.getChannelData(1), M = buf.getChannelData(2);
  const rnd = rand32(p.seed);
  const n = Math.max(1, p.cyl);
  const banks = bankPattern(p);
  const imb = Array.from({ length: n }, () => 1 + (rnd() - 0.5) * 0.22); // jeder Zylinder etwas anders
  const tau = p.tau / 1000 * sc, rise = 0.00022 * sc;
  const pl = Math.ceil(tau * 7 * sr);
  let nz = 0;
  for (let cy = 0; cy < CYCLES; cy++) {
    // unrunder Lauf: manche Zyklen deutlich schwächer (Überschneidung der Ventile)
    const cyAmp = 1 - p.lope * (rnd() < 0.35 ? 0.5 + rnd() * 0.5 : rnd() * 0.3);
    for (let k = 0; k < n; k++) {
      const t0 = (cy + (k + (rnd() - 0.5) * 0.04) / n) * cycle;
      const i0 = Math.round(t0 * sr);
      const amp = imb[k] * cyAmp * (0.88 + rnd() * 0.24);
      const out = banks[k] ? B : A;
      const tw = tau * (0.9 + rnd() * 0.2);
      for (let j = 0; j < pl; j++) {
        const t = j / sr;
        const e = (1 - Math.exp(-t / rise)) * Math.exp(-t / tw);
        const reb = -0.5 * Math.exp(-(((t - tw * 2.4) / (tw * 1.1)) ** 2)); // Rückschwingen im Rohr
        nz += ((rnd() * 2 - 1) - nz) * 0.35; // weiches statt weißes Rauschen: rau, aber nicht zischelnd
        const r = nz * 1.6;
        out[(i0 + j) % len] += (e * (1 - p.rasp + p.rasp * r * 1.7) + reb) * amp;
      }
      // Mechanik: Diesel nagelt kurz vor der Zündung, beim Benziner klicken die Ventile dazwischen
      const off = p.kind === 'diesel' ? -0.0005 : (cycle / n) * (0.35 + rnd() * 0.3);
      const im = ((i0 + Math.round(off * sr)) % len + len) % len;
      const ca = (p.kind === 'diesel' ? 1 : 0.55) * (0.5 + rnd() * 0.9);
      for (let j = 0; j < 24; j++) M[(im + j) % len] += ca * Math.sin(j * 0.9) * Math.exp(-j / 6);
      if (p.kind !== 'diesel' && rnd() < 0.5) {
        const im2 = (im + Math.round(cycle / n * 0.5 * sr)) % len;
        for (let j = 0; j < 20; j++) M[(im2 + j) % len] += ca * 0.6 * Math.sin(j * 1.1) * Math.exp(-j / 5);
      }
    }
  }
  // Gleichanteil weg und auf einen festen Pegel bringen
  for (const ch of [A, B, M]) {
    let mean = 0;
    for (let i = 0; i < len; i++) mean += ch[i];
    mean /= len;
    for (let i = 0; i < len; i++) ch[i] -= mean;
  }
  let pk = 1e-6, pm = 1e-6;
  for (let i = 0; i < len; i++) { pk = Math.max(pk, Math.abs(A[i]), Math.abs(B[i])); pm = Math.max(pm, Math.abs(M[i])); }
  for (let i = 0; i < len; i++) { A[i] *= 0.9 / pk; B[i] *= 0.9 / pk; M[i] *= 0.9 / pm; }
  loops.set(id, buf);
  return buf;
}

// ---------- Knoten ----------
interface Bank { shelf: BiquadFilterNode; delay: DelayNode; fb: GainNode; peak: BiquadFilterNode; lp: BiquadFilterNode; pan: StereoPannerNode; gain: GainNode }
let src: AudioBufferSourceNode | null = null;
let split!: ChannelSplitterNode;
let banks: Bank[] = [];
let drive!: GainNode;
let droneEq!: BiquadFilterNode;
let roarBp!: BiquadFilterNode;
let roarGain!: GainNode;
let exhGain!: GainNode;
let engineGain!: GainNode;
let jitter!: GainNode;
let mechBp!: BiquadFilterNode;
let mechGain!: GainNode;
let intakeBp!: BiquadFilterNode;
let intakeGain!: GainNode;
let turboOsc!: OscillatorNode;
let turboBp!: BiquadFilterNode;
let turboGain!: GainNode;
let turboHiss!: GainNode;
let kompOsc!: OscillatorNode;
let kompBp!: BiquadFilterNode;
let kompGain!: GainNode;
let eMotor!: OscillatorNode;
let eMotorBp!: BiquadFilterNode;
let eMotorGain!: GainNode;
let eHarm!: OscillatorNode;
let eHarmGain!: GainNode;
let eInv!: OscillatorNode;
let eInvGain!: GainNode;
let whineOsc!: OscillatorNode;
let whineBp!: BiquadFilterNode;
let whineGain!: GainNode;
let rollLp!: BiquadFilterNode;
let rollGain!: GainNode;
let gravelGain!: GainNode;
let stollenOsc!: OscillatorNode;
let stollenGain!: GainNode;
let windGain!: GainNode;
let windLp!: BiquadFilterNode;
const squealBps: BiquadFilterNode[] = [];
let squealGain!: GainNode;
let skidBroad!: GainNode;
let sandSpray!: GainNode;
let scrubBp!: BiquadFilterNode;
let scrubGain!: GainNode;
let brakeOsc!: OscillatorNode;
let brakeSqGain!: GainNode;
let coolGain!: GainNode;

function biq(type: BiquadFilterType, f: number, q = 0.7, gain = 0): BiquadFilterNode {
  const b = c!.createBiquadFilter();
  b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain;
  return b;
}
function gain(v = 0): GainNode { const g = c!.createGain(); g.gain.value = v; return g; }
function loopNoise(rate = 1): AudioBufferSourceNode {
  const s = c!.createBufferSource();
  s.buffer = noise; s.loop = true; s.playbackRate.value = rate;
  s.start(0, Math.random() * 1.9);
  return s;
}
function oscN(type: OscillatorType, f: number): OscillatorNode {
  const o = c!.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o;
}
function softClip(amount: number): WaveShaperNode {
  const w = c!.createWaveShaper();
  const n = 2048, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  w.curve = curve; w.oversample = '2x';
  return w;
}

export function build(ctx: AudioContext, engineBus: GainNode, reverbSend: AudioNode, noiseBuf: AudioBuffer) {
  c = ctx; bus = engineBus; verb = reverbSend; noise = noiseBuf;
  engineGain = gain(0);
  engineGain.connect(bus);
  exhGain = gain(0);
  drive = gain(1);
  const clip = softClip(1.1);
  droneEq = biq('peaking', 110, 3, 0);
  exhGain.connect(droneEq).connect(drive).connect(clip).connect(engineGain);
  // Brüllen unter Volllast: Rauschen, das im Takt der Auspuffstöße geöffnet wird (Hüllkurve aus dem Auspuffsignal)
  const env = c.createWaveShaper();
  const ec = new Float32Array(1025);
  for (let i = 0; i < ec.length; i++) ec[i] = Math.abs((i / (ec.length - 1)) * 2 - 1);
  env.curve = ec;
  const envLp = biq('lowpass', 260);
  const roarAm = gain(0);
  exhGain.connect(env).connect(envLp).connect(roarAm.gain);
  roarBp = biq('bandpass', 900, 0.8);
  roarGain = gain(0);
  loopNoise().connect(roarBp).connect(roarAm).connect(biq('lowpass', 3200)).connect(roarGain).connect(engineGain);
  split = c.createChannelSplitter(3);
  // Verbrennungsschwankungen: langsames Rauschen auf die Tonhöhe
  const jl = biq('lowpass', 25);
  jitter = gain(10);
  loopNoise(0.04).connect(jl).connect(jitter);
  // zwei Auspuffstränge
  for (let b = 0; b < 2; b++) {
    const hp = biq('highpass', 28);
    const shelf = biq('lowshelf', 105, 0.7, 6);
    const sum = gain(1);
    const delay = c.createDelay(0.05); delay.delayTime.value = 1 / 150;
    const fb = gain(0.42);
    const peak = biq('peaking', 420, 1.8, 4);
    const lp = biq('lowpass', 1500, 0.9);
    const pan = c.createStereoPanner();
    const g = gain(1);
    split.connect(hp, b);
    hp.connect(shelf).connect(sum);
    sum.connect(delay).connect(fb).connect(sum);
    sum.connect(peak).connect(lp).connect(g).connect(pan).connect(exhGain);
    banks.push({ shelf, delay, fb, peak, lp, pan, gain: g });
  }
  // Ventiltrieb / Diesel-Nageln
  mechBp = biq('bandpass', 3000, 0.8);
  mechGain = gain(0);
  split.connect(mechBp, 2);
  mechBp.connect(mechGain).connect(engineGain);
  // Ansaugen
  intakeBp = biq('bandpass', 600, 1.6);
  intakeGain = gain(0);
  loopNoise().connect(intakeBp).connect(intakeGain).connect(engineGain);
  // Turbo: Pfeifen (Ton) und Strömungsrauschen
  turboOsc = oscN('sine', 3000);
  turboGain = gain(0);
  turboOsc.connect(turboGain).connect(engineGain);
  turboBp = biq('bandpass', 3000, 1.5);
  turboHiss = gain(0);
  loopNoise().connect(turboBp).connect(turboHiss).connect(engineGain);
  // Kompressor-Heulen
  kompOsc = oscN('sawtooth', 1000);
  kompBp = biq('bandpass', 1500, 1.5);
  kompGain = gain(0);
  kompOsc.connect(kompBp).connect(kompGain).connect(engineGain);
  // Elektromotor: Surren, Oberton der Untersetzung, Pfeifen des Umrichters beim Anfahren
  eMotor = oscN('triangle', 100);
  eMotorBp = biq('bandpass', 400, 1.2);
  eMotorGain = gain(0);
  eMotor.connect(eMotorBp).connect(eMotorGain).connect(engineGain);
  eHarm = oscN('sine', 300);
  eHarmGain = gain(0);
  eHarm.connect(eHarmGain).connect(engineGain);
  eInv = oscN('square', 1700);
  const invBp = biq('bandpass', 1700, 6);
  eInvGain = gain(0);
  eInv.connect(invBp).connect(eInvGain).connect(engineGain);
  // Getriebe
  whineOsc = oscN('sawtooth', 300);
  whineBp = biq('bandpass', 900, 1.2);
  whineGain = gain(0);
  whineOsc.connect(whineBp).connect(whineGain).connect(bus);
  // Abrollen, Sandprasseln, Stollen, Wind (laufen auch bei ausgeschaltetem Motor)
  rollLp = biq('lowpass', 200);
  rollGain = gain(0);
  loopNoise(0.7).connect(rollLp).connect(rollGain).connect(bus);
  const gbp = biq('bandpass', 2600, 0.8);
  const gam = gain(0.5);
  loopNoise(0.02).connect(gam.gain);
  gravelGain = gain(0);
  loopNoise(1.3).connect(gbp).connect(gam).connect(gravelGain).connect(bus);
  stollenOsc = oscN('triangle', 60);
  const slp = biq('lowpass', 380);
  stollenGain = gain(0);
  stollenOsc.connect(slp).connect(stollenGain).connect(bus);
  windLp = biq('lowpass', 500);
  windGain = gain(0);
  loopNoise(0.9).connect(windLp).connect(windGain).connect(bus);
  // Reifen: Quietschen auf festem Boden aus mehreren schmalen Bändern, auf Sand ein Zischen
  squealGain = gain(0);
  squealGain.connect(bus);
  for (const f of [950, 1420, 2150]) {
    const b = biq('bandpass', f, 11);
    loopNoise().connect(b).connect(squealGain);
    squealBps.push(b);
  }
  skidBroad = gain(0);
  loopNoise().connect(biq('bandpass', 1500, 0.9)).connect(skidBroad).connect(bus);
  sandSpray = gain(0);
  loopNoise(1.1).connect(biq('highpass', 1700)).connect(sandSpray).connect(bus);
  // Bremsen: Rubbeln der Reifen, Quietschen der Beläge kurz vorm Stehen
  scrubBp = biq('bandpass', 650, 1.2);
  scrubGain = gain(0);
  loopNoise(0.8).connect(scrubBp).connect(scrubGain).connect(bus);
  brakeOsc = oscN('sine', 3100);
  const vib = oscN('sine', 7); const vibG = gain(28); vib.connect(vibG).connect(brakeOsc.frequency);
  brakeSqGain = gain(0);
  brakeOsc.connect(brakeSqGain).connect(bus);
  // Kühlaggregat (Eiswagen): Verdichter brummt, Lüfter rauscht
  coolGain = gain(0);
  coolGain.connect(bus);
  oscN('sawtooth', 49).connect(biq('lowpass', 260)).connect(gain(0.5)).connect(coolGain);
  loopNoise(0.6).connect(biq('bandpass', 700, 1.4)).connect(gain(0.6)).connect(coolGain);
  const keep = profId || 'rostbueffel';
  profId = '';
  setVoice(keep);
}

function setVoice(id: string) {
  const p = PROFILES[id] ?? PROFILES.rostbueffel;
  const key = PROFILES[id] ? id : 'rostbueffel';
  if (key === profId) return;
  profId = key; prof = p;
  if (!c) return;
  const t = c.currentTime;
  if (src) { try { src.stop(); } catch { /* schon aus */ } src.disconnect(); src = null; }
  if (p.kind !== 'elektro') {
    src = c.createBufferSource();
    src.buffer = renderLoop(key, p);
    src.loop = true;
    src.playbackRate.value = p.idle / loopRpm(p);
    jitter.connect(src.detune);
    src.connect(split);
    src.start(0, Math.random() * src.buffer.duration);
  }
  const v8 = p.layout === 'v8' || p.layout === 'boxer';
  banks.forEach((b, i) => {
    const pipe = i === 0 ? p.pipeA : p.pipeB;
    b.shelf.gain.setValueAtTime(p.boom, t);
    b.delay.delayTime.setValueAtTime(Math.max(0.0031, 1 / pipe), t);
    b.peak.frequency.setValueAtTime(pipe * 2.8, t);
    b.pan.pan.setValueAtTime(v8 ? (i === 0 ? -0.3 : 0.3) : 0, t);
    b.gain.gain.setValueAtTime(i === 1 && !v8 ? 0 : 1, t);
  });
  mechBp.frequency.setValueAtTime(p.mechHz, t);
  // neues Auto: Motor springt neu an
  wasOn = false; started = false;
}

export function engineVoice(id: string) { setVoice(id); }

/** Untergrund für das Abrollgeräusch: -1 in der Luft, 0 Sand, 1 Asphalt, 2 Beton */
let surf = -1, surfSpeed = 0;
export function surface(s: number, speed: number) { surf = s; surfSpeed = speed; }

// ---------- Einzelgeräusche ----------
function burst(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0, rev = 0) {
  const cc = c!;
  const t = cc.currentTime + delay;
  const s = cc.createBufferSource(); s.buffer = noise; s.loop = true;
  const f = cc.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = cc.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus);
  if (rev > 0) { const r = cc.createGain(); r.gain.value = rev; g.connect(r).connect(verb); }
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function blip(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
  const cc = c!;
  const t = cc.currentTime + delay;
  const o = cc.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = cc.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}

/** Fehlzündung im Auspuff: trockener Knall mit Nachhall */
function pop(v: number, delay = 0) {
  const p = prof;
  burst('bandpass', p.pipeA * 3 + Math.random() * 300, p.pipeA * 2, 1.3, 0.07, 0.13 * v, delay, 0.3);
  blip('sine', p.pipeA * 1.1, 45, 0.08, 0.16 * v, delay);
}

/** Abblasventil des Turbos */
function blowOff(v: number) {
  if (prof.bov === 'flattern') {
    // Verdichter pumpt: "tu-tu-tu-tu"
    for (let i = 0; i < 7; i++) burst('bandpass', 1900 - i * 120, 1500 - i * 100, 2.2, 0.045, 0.09 * v * (1 - i / 8), i * 0.055);
  } else {
    burst('bandpass', 3400, 1100, 0.9, 0.5, 0.11 * v);
    burst('highpass', 5000, 3000, 0.7, 0.35, 0.05 * v);
  }
}

/** Gangwechsel: Schaltschlag im Getriebe, bei Sportlern unter Vollgas ein Knall, beim Turbo das Abblasen */
export function shift(up: boolean, throttle: number) {
  if (!c || prof.kind === 'elektro' || !started) return;
  const p = prof, v = 0.5 + throttle * 0.5;
  blip('sine', 130 * (p.kind === 'diesel' ? 0.75 : 1), 55, 0.07, 0.09 * v);
  burst('bandpass', 2300, 1800, 5, 0.025, 0.035 * v);
  if (!up) return;
  if (throttle > 0.6 && p.shiftPop) { pop(0.9); if (Math.random() < 0.6) pop(0.6, 0.045 + Math.random() * 0.03); }
  if (p.turbo > 0 && p.bov !== 'kein' && boostP > 0.35) blowOff(boostP);
  if (p.airBrake) burst('highpass', 4200, 3500, 0.7, 0.18, 0.035); // Druckluft-Schaltung
}

// ---------- Zustand ----------
let lastMs = 0;
let wasOn = false, started = false;
let startT = -10, crankDur = 0;
let boostP = 0, lastThrottle = 0;
let lastPop = 0, nextBurble = 0;
let braked = false, airDone = true;
const wob = { v: 0, t: 0, next: 0 };
const drift = { rpm: 0, rpmT: 0, vol: 0, volT: 0, tone: 0, toneT: 0, next: 0 };

function starter() {
  const p = prof;
  if (p.kind === 'elektro') {
    // Schütz klackt, Umrichter fährt hoch
    burst('bandpass', 1800, 1800, 3, 0.03, 0.06);
    blip('sine', 500, 1400, 0.35, 0.02, 0.05);
    crankDur = 0;
    return;
  }
  crankDur = p.kind === 'diesel' ? 0.8 : 0.5;
  const cc = c!, t = cc.currentTime;
  // Anlasser: surrender Elektromotor, im Takt der Verdichtung gebremst
  const o = cc.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 210;
  const bp = biq('bandpass', 750, 1.5);
  const g = cc.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.03);
  g.gain.setValueAtTime(0.05, t + crankDur - 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + crankDur + 0.05);
  const am = cc.createGain(); am.gain.value = 0.6;
  const lfo = cc.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = (200 / 120) * Math.max(2, p.cyl);
  const lg = cc.createGain(); lg.gain.value = 0.4;
  lfo.connect(lg).connect(am.gain);
  lfo.connect(o.frequency); // Drehzahl schwankt mit der Verdichtung
  o.connect(bp).connect(am).connect(g).connect(bus);
  o.start(t); lfo.start(t); o.stop(t + crankDur + 0.1); lfo.stop(t + crankDur + 0.1);
  burst('bandpass', 2200, 2200, 4, 0.03, 0.05); // Ritzel spurt ein
}

/**
 * Motor pro Bild aktualisieren.
 * rpm: Drehzahl, throttle: 0..1 (Gas, nicht Bremse), skid: 0..1, boost (Nitro), speed in m/s, on: Motor läuft,
 * shifting: gerade wird geschaltet, brake: 0..1, reverse: Rückwärtsgang
 */
export function engine(rpm: number, throttle: number, skid: number, boost: boolean, speed: number, on: boolean, shifting = false, o: { brake?: number; reverse?: boolean } = {}) {
  if (!c) return;
  const p = prof;
  const t = c.currentTime;
  const ms = performance.now();
  const dt = lastMs ? Math.min(0.1, (ms - lastMs) / 1000) : 0.016;
  lastMs = ms;
  const brake = o.brake ?? 0;
  const reverse = !!o.reverse;
  const elec = p.kind === 'elektro';
  if (on && !wasOn) { startT = t; starter(); started = true; }
  wasOn = on;
  const crank = on && t < startT + crankDur;
  const sinceStart = t - startT - crankDur;
  // langsame Zufallsschwankungen, damit Dauer-Vollgas nicht wie eine Schleife klingt
  if (t > drift.next) {
    drift.next = t + 0.4 + Math.random() * 1.6;
    drift.rpmT = (Math.random() - 0.5) * 0.03;
    drift.volT = (Math.random() - 0.5) * 0.25;
    drift.toneT = (Math.random() - 0.5) * 0.3;
  }
  drift.rpm += (drift.rpmT - drift.rpm) * 0.05;
  drift.vol += (drift.volT - drift.vol) * 0.04;
  drift.tone += (drift.toneT - drift.tone) * 0.04;
  // Fahrbahn und Lastwechsel: bei schneller Fahrt zieht und schiebt der Antrieb ständig ein wenig
  if (t > wob.next) { wob.next = t + 0.06 + Math.random() * 0.2; wob.t = Math.random() * 2 - 1; }
  wob.v += (wob.t - wob.v) * (1 - Math.exp(-14 * dt));
  const wk = wob.v * clamp(Math.abs(speed) / 30, 0, 1) * (surf < 0 ? 0 : surf === 0 ? 1.4 : 0.8);

  const k = 0.03;
  const th = crank ? 0 : shifting ? 0.06 : throttle;
  const span = Math.max(1, p.redline - p.idle);
  // nach dem Anspringen kurz hochdrehen, dann auf Leerlauf fallen
  if (!elec && on && !crank && sinceStart < 1.5) rpm = Math.max(rpm, p.idle + p.idle * 0.9 * Math.exp(-sinceStart / 0.35));
  const r = clamp((rpm - p.idle) / span, 0, 1.05);
  const runK = on ? 1 : 0;

  if (!elec) {
    const eff = crank ? 170 + 40 * Math.sin(t * 9) : rpm * (1 + drift.rpm * (0.3 + th) + wk * 0.009);
    src?.playbackRate.setTargetAtTime(Math.max(0.05, eff / loopRpm(p)), t, crank ? 0.05 : k);
    jitter.gain.setTargetAtTime(6 + (1 - r) * 14 + p.lope * 30 * (1 - r), t, 0.1);
    // Schalldämpfer: unter Last öffnet der Klang, im Schiebebetrieb wird er dumpf
    const diesel = p.kind === 'diesel';
    const bright = diesel ? 320 + r * 1500 + th * 1100 : 420 + r * (2400 + th * 2600) + th * 1500;
    for (const b of banks) {
      b.lp.frequency.setTargetAtTime(bright * (1 + drift.tone * 0.25 + wk * 0.12), t, k);
      b.fb.gain.setTargetAtTime(0.22 + th * 0.1, t, 0.1);
    }
    drive.gain.setTargetAtTime(0.6 + th * 0.55 + r * 0.25, t, k);
    const lvl = crank ? 0.25 : (0.32 + th * 0.4 + r * (0.25 + th * 0.35)) * (1 + drift.vol + wk * 0.08);
    exhGain.gain.setTargetAtTime(runK * lvl * p.loud, t, shifting ? 0.025 : 0.06);
    // Diesel nagelt im Leerlauf und unter Last am lautesten, Ventile klappern mit der Drehzahl
    const mech = diesel ? (0.55 + th * 0.35) * (1 - r * 0.4) : 0.15 + r * 0.1;
    mechGain.gain.setTargetAtTime(runK * mech * p.mech * 0.05, t, 0.08);
    intakeBp.frequency.setTargetAtTime(260 + rpm * (diesel ? 0.35 : 0.22) + th * 700, t, k);
    intakeGain.gain.setTargetAtTime(runK * th * (0.015 + r * 0.05) * p.intake, t, 0.06);
    // hohe Drehzahl unter Last: Dröhnen und Brüllen kommen dazu, jedes Auto in seiner eigenen Lage
    const hiLoad = clamp((r - 0.45) / 0.55, 0, 1) * th;
    droneEq.frequency.setTargetAtTime(p.drone, t, 0.2);
    droneEq.gain.setTargetAtTime(hiLoad * 8, t, 0.15);
    roarBp.frequency.setTargetAtTime(p.roarHz * (0.85 + r * 0.3), t, k);
    roarGain.gain.setTargetAtTime(runK * p.roar * (0.15 + hiLoad * 1.1) * th, t, 0.08);
    // Turbo: Ladedruck baut sich mit Gas und Drehzahl auf und fällt beim Gaswegnehmen
    const boostT = p.turbo > 0 && !crank ? th * clamp((rpm - p.idle - span * 0.18) / (span * 0.4), 0, 1) : 0;
    boostP += (boostT - boostP) * (1 - Math.exp(-(boostT > boostP ? 2.2 : 4.5) * dt));
    const tf = 1800 + boostP * 3200 + rpm * 0.12;
    turboOsc.frequency.setTargetAtTime(tf, t, 0.05);
    turboBp.frequency.setTargetAtTime(tf * 0.8, t, 0.05);
    turboGain.gain.setTargetAtTime(0 * p.turbo, t, 0.05);
    turboHiss.gain.setTargetAtTime(runK * p.turbo * boostP * 0.07, t, 0.05);
    if (p.turbo > 0 && p.bov !== 'kein' && lastThrottle > 0.5 && throttle < 0.15 && boostP > 0.45 && !shifting) blowOff(boostP);
    lastThrottle = throttle;
    // Kompressor heult proportional zur Drehzahl, unter Last lauter
    kompOsc.frequency.setTargetAtTime(rpm * 0.42, t, k);
    kompBp.frequency.setTargetAtTime(rpm * 0.42, t, k);
    kompGain.gain.setTargetAtTime(runK * p.kompressor * (0.002 + th * 0.01) * (0.25 + r), t, 0.05);
    eMotorGain.gain.setTargetAtTime(0, t, 0.05); eHarmGain.gain.setTargetAtTime(0, t, 0.05); eInvGain.gain.setTargetAtTime(0, t, 0.05);
    // Fehlzündungen im Schiebebetrieb: Prasseln und Knallen aus dem Auspuff
    if (on && !crank && p.pops > 0 && throttle < 0.1 && r > 0.4 && t - lastPop > 0.12 && Math.random() < p.pops * 0.045 * r) {
      lastPop = t;
      pop(0.25 + Math.random() * 0.4 * p.pops);
    }
    // unter Volllast ab und zu ein Blubbern, nie im festen Takt
    if (on && p.pops > 0.3 && throttle > 0.85 && r > 0.7 && t > nextBurble) {
      nextBurble = t + 3 + Math.random() * 5;
      for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) pop(0.25 + Math.random() * 0.25, i * (0.05 + Math.random() * 0.05));
    }
    engineGain.gain.setTargetAtTime(runK * MIX_VERBRENNER, t, 0.05);
  } else {
    // Elektromotor: Surren steigt mit dem Tempo, unter Last lauter, beim Rekuperieren leiser und dunkler
    exhGain.gain.setTargetAtTime(0, t, 0.05); mechGain.gain.setTargetAtTime(0, t, 0.05);
    intakeGain.gain.setTargetAtTime(0, t, 0.05); turboGain.gain.setTargetAtTime(0, t, 0.05);
    turboHiss.gain.setTargetAtTime(0, t, 0.05); roarGain.gain.setTargetAtTime(0, t, 0.05); kompGain.gain.setTargetAtTime(0, t, 0.05);
    const v = Math.abs(speed);
    const load = Math.max(th, brake * 0.5);
    const mf = 30 + v * 40;
    eMotor.frequency.setTargetAtTime(mf, t, k);
    eMotorBp.frequency.setTargetAtTime(mf * 2, t, k);
    eHarm.frequency.setTargetAtTime(mf * 3, t, k);
    eMotorGain.gain.setTargetAtTime(runK * (0.012 + load * 0.05) * Math.min(1, v / 4 + 0.15), t, 0.06);
    eHarmGain.gain.setTargetAtTime(runK * (0.001 + load * 0.004) * Math.min(1, v / 10), t, 0.06);
    eInv.frequency.setTargetAtTime(1500 + Math.floor(v / 3) * 140, t, 0.01); // Umrichter schaltet hörbar in Stufen
    eInvGain.gain.setTargetAtTime(0, t, 0.05);
    engineGain.gain.setTargetAtTime(runK * MIX_ELEKTRO, t, 0.05);
  }
  // Kühlaggregat läuft, solange das Auto an ist
  coolGain.gain.setTargetAtTime(p.kuehlung ? runK * 0.02 : 0, t, 0.3);

  // Getriebe: singt mit dem Tempo, der Rückwärtsgang heult laut (gerade verzahnt)
  const sp = Math.abs(speed);
  if (reverse) {
    whineOsc.frequency.setTargetAtTime(180 + sp * 150, t, 0.08);
    whineBp.frequency.setTargetAtTime(360 + sp * 300, t, 0.08);
    whineGain.gain.setTargetAtTime(runK * Math.min(1, sp / 3) * (0.004 + th * 0.006) * p.whine, t, 0.08);
  } else {
    whineOsc.frequency.setTargetAtTime(110 + sp * 32, t, 0.1);
    whineBp.frequency.setTargetAtTime(220 + sp * 64, t, 0.1);
    whineGain.gain.setTargetAtTime(runK * Math.min(1, sp / 45) * (0.0015 + th * 0.003) * p.whine, t, 0.1);
  }
  // Abrollen je Untergrund
  const ss = Math.min(1, surfSpeed / 45);
  const hard = surf >= 1;
  const rollVol = surf < 0 ? 0 : surf === 0 ? 0.05 : surf === 1 ? 0.035 : 0.045;
  rollGain.gain.setTargetAtTime(ss * rollVol * (1 + drift.tone * 0.5), t, 0.12);
  rollLp.frequency.setTargetAtTime(surf === 2 ? 420 : surf === 1 ? 260 : 160, t, 0.2);
  gravelGain.gain.setTargetAtTime(surf === 0 ? ss * 0.05 + brake * Math.min(1, sp / 12) * 0.05 + skid * 0.04 : 0, t, 0.12);
  // grobe Stollenreifen brummen auf festem Boden
  stollenOsc.frequency.setTargetAtTime(8 + sp * 9.5, t, 0.1);
  stollenGain.gain.setTargetAtTime(surf < 0 ? 0 : p.stollen * Math.min(1, sp / 25) * (hard ? 0.02 : 0.007), t, 0.15);
  windLp.frequency.setTargetAtTime(380 + sp * 12, t, 0.3);
  windGain.gain.setTargetAtTime(Math.min(0.13, sp / 60 * 0.13), t, 0.2);

  // Reifen beim Driften: auf festem Boden Quietschen, im Sand Zischen und Prasseln
  let sq = hard ? skid : 0;
  // Vollbremsung aus hohem Tempo: Reifen blockieren kurz (wie mit ABS stotternd)
  if (hard && brake > 0.85 && sp > 14) sq = Math.max(sq, 0.35 * (0.55 + 0.45 * Math.sin(t * Math.PI * 2 * 11)));
  squealBps.forEach((b, i) => b.frequency.setTargetAtTime([950, 1420, 2150][i] * p.tyre * (1 + drift.tone * 0.06 + sq * 0.12), t, 0.15));
  squealGain.gain.setTargetAtTime(sq * 0.22, t, 0.04);
  skidBroad.gain.setTargetAtTime(sq * 0.05, t, 0.05);
  sandSpray.gain.setTargetAtTime(surf === 0 ? skid * 0.07 : 0, t, 0.06);
  // Bremsen: Reifen rubbeln, kurz vorm Stillstand quietschen die Beläge leise
  scrubBp.frequency.setTargetAtTime(500 + sp * 10, t, 0.1);
  scrubGain.gain.setTargetAtTime(surf < 0 ? 0 : brake * Math.min(1, sp / 14) * (hard ? 0.05 : 0.025), t, 0.06);
  brakeOsc.frequency.setTargetAtTime(3100 * p.tyre, t, 0.2);
  brakeSqGain.gain.setTargetAtTime(0, t, 0.08);
  // Druckluftbremse zischt beim Anhalten
  if (brake > 0.2) braked = true;
  if (sp > 3) airDone = false;
  if (p.airBrake && braked && sp < 0.6 && !airDone) { airDone = true; braked = false; burst('highpass', 3800, 2600, 0.7, 0.75, 0.07); }
  if (brake === 0 && sp > 3) braked = false;
}
