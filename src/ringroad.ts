/**
 * Bergstraße rund um die Karte: eine Piste, die durch die Randberge einmal um die ganze Spielfläche führt.
 * Sie folgt dem Gelände (geglättet), schneidet sich als Hangstraße in die Flanken und geht unter hohen
 * Graten in kurzen Tunneln hindurch. Vier Auffahrten verbinden sie mit der Spielfläche.
 *
 * Die Straße ist eine Liste von Linienzügen mit Höhen. heightAt() fragt hier nach: auf der Fahrbahn gilt
 * ihre Höhe, daneben wird das Gelände zu Böschung (abgetragen) oder Damm (aufgeschüttet) begrenzt.
 */

export const RING_HALF = 6.5;      // halbe Fahrbahnbreite
const CUT_SLOPE = 1.4;             // Böschung neben der Straße (Höhe je Meter): offener Einschnitt statt Schlucht
const FILL_SLOPE = 0.75;           // Damm unter der Straße
const STEP = 4;                    // Abstand der Stützpunkte (m)
export const TUNNEL_DEPTH = 17;    // so tief unter dem Fels: Tunnel statt offenem Einschnitt
/** Tunnel abgeschaltet: die Straße läuft überall im offenen Einschnitt (die Röhren wirkten wie Grafikfehler) */
const TUNNELS = false;
const MAX_GRADE = 0.18;            // größte Steigung der Straße

export interface RoadPt { x: number; z: number; e: number; tunnel: boolean; }

let lines: RoadPt[][] = [];
/** Raster für die schnelle Suche: Zelle -> [Linie, Index] */
const CELL = 24;
let grid = new Map<number, number[]>();
let ready = false;

const key = (cx: number, cz: number) => (cx + 500) * 1000 + (cz + 500);

/** Rundum-Pfad: abgerundetes Quadrat durch die Randberge, leicht geschwungen */
function ringPath(): [number, number][] {
  const pts: [number, number][] = [];
  const R = 548, n = 8;
  // Länge grob 4 * 2R; so viele Stützpunkte, dass sie etwa STEP auseinander liegen
  const N = Math.round((8 * R) / STEP);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const rr = R + 9 * Math.sin(a * 7 + 0.8) + 5 * Math.sin(a * 13);
    pts.push([rr * Math.sign(c) * Math.abs(c) ** (2 / n), rr * Math.sign(s) * Math.abs(s) ** (2 / n)]);
  }
  // nach Weglänge gleichmäßig neu verteilen (sonst liegen die Punkte in den Ecken eng und die Steigung wird dort zu groß)
  const fine: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    for (let k = 0; k < m; k++) fine.push([ax + (bx - ax) * (k / m), az + (bz - az) * (k / m)]);
  }
  const out: [number, number][] = [fine[0]];
  let acc = 0;
  for (let i = 1; i < fine.length; i++) {
    acc += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
    if (acc >= STEP) { out.push(fine[i]); acc = 0; }
  }
  return out;
}

/** Höhenverlauf: geglättetes Gelände, Steigung begrenzt; wo der Fels hoch darüber liegt: Tunnel */
function profile(pts: [number, number][], ground: (x: number, z: number) => number, closed: boolean, e0?: number, e1?: number): RoadPt[] {
  const n = pts.length;
  const g = pts.map(([x, z]) => ground(x, z));
  // gleitender Mittelwert über ~160 m, etwas unter dem Gelände: die Straße liegt im Hang, nicht auf dem Grat
  const W = Math.round(80 / STEP);
  const e = g.map((_, i) => {
    let sum = 0, cnt = 0;
    for (let k = -W; k <= W; k++) {
      const j = closed ? (i + k + n) % n : Math.min(n - 1, Math.max(0, i + k));
      sum += g[j]; cnt++;
    }
    return Math.min(80, Math.max(6, sum / cnt - 7));
  });
  if (e0 !== undefined) e[0] = e0;
  if (e1 !== undefined) e[n - 1] = e1;
  // Steigung begrenzen (vorwärts und rückwärts, bei geschlossenem Ring mehrmals rundum)
  const dmax = MAX_GRADE * STEP;
  for (let pass = 0; pass < (closed ? 4 : 2); pass++) {
    for (let i = 1; i < n + (closed ? 1 : 0); i++) { const a = (i - 1) % n, b = i % n; e[b] = Math.min(e[b], e[a] + dmax); e[b] = Math.max(e[b], e[a] - dmax); }
    for (let i = n - 2; i >= (closed ? -1 : 0); i--) { const a = (i + 1 + n) % n, b = (i + n) % n; e[b] = Math.min(e[b], e[a] + dmax); e[b] = Math.max(e[b], e[a] - dmax); }
    if (e0 !== undefined) e[0] = e0;
    if (e1 !== undefined) e[n - 1] = e1;
  }
  // Knicke ausrunden: nach dem Begrenzen wechselt die Steigung sonst von einem Stützpunkt zum nächsten
  // von bergauf auf bergab, und das Auto hebt an jeder solchen Kuppe ab. Mitteln hält die Steigungsgrenze ein.
  const SR = 6;
  for (let pass = 0; pass < 3; pass++) {
    const src = e.slice();
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -SR; k <= SR; k++) sum += src[closed ? (i + k + n) % n : Math.min(n - 1, Math.max(0, i + k))];
      e[i] = sum / (2 * SR + 1);
    }
    if (e0 !== undefined) e[0] = e0;
    if (e1 !== undefined) e[n - 1] = e1;
  }
  return pts.map(([x, z], i) => ({ x, z, e: e[i], tunnel: TUNNELS && g[i] - e[i] > TUNNEL_DEPTH }));
}

function addToGrid(li: number) {
  const L = lines[li];
  for (let i = 0; i < L.length; i++) {
    const p = L[i];
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = key(cx + dx, cz + dz);
      let a = grid.get(k);
      if (!a) grid.set(k, (a = []));
      a.push(li, i);
    }
  }
}

/** Baut die Straße einmal auf; ground = Geländehöhe ohne Straße */
export function buildRing(ground: (x: number, z: number) => number) {
  if (ready) return;
  ready = true; // vor dem Rechnen setzen: ground() darf hier nicht wieder hineinlaufen
  lines = []; grid = new Map();
  const ring = profile(ringPath(), ground, true);
  // Tunnel nur dort, wo der Berg die Röhre oben und an beiden Seiten ganz umschließt
  const N = ring.length;
  ring.forEach((p, i) => {
    if (!p.tunnel) return;
    const q = ring[(i + 1) % N], o = ring[(i - 1 + N) % N];
    const tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1;
    const nx = tz / tl, nz = -tx / tl;
    for (let d = -RING_HALF * 1.6 - 6; d <= RING_HALF * 1.6 + 6; d += 2) {
      if (ground(p.x + nx * d, p.z + nz * d) - p.e < 13) { p.tunnel = false; return; }
    }
  });
  // kurze Stücke weglassen: ein Tunnel ist mindestens 24 m lang
  for (let i = 0; i < N; i++) {
    if (!ring[i].tunnel || ring[(i - 1 + N) % N].tunnel) continue;
    let j = i; while (ring[(j + 1) % N].tunnel && j - i < N) j++;
    if (j - i + 1 < 6) for (let k = i; k <= j; k++) ring[k % N].tunnel = false;
  }
  lines.push(ring);
  // Auffahrten von der Spielfläche: aus Richtung Kartenmitte gerade auf die Ringstraße
  const ramps: [number, number, number, number][] = [
    // Startpunkt innen (x, z), Richtung nach außen (dx, dz)
    [-150, -440, 0, -1], [150, 440, 0, 1], [440, -120, 1, 0], [-440, 90, -1, 0],
  ];
  for (const [sx, sz, dx, dz] of ramps) {
    // Ende: nächster Ringpunkt in dieser Richtung
    let best = 0, bd = Infinity;
    ring.forEach((p, i) => {
      const along = (p.x - sx) * dx + (p.z - sz) * dz;
      const side = Math.abs((p.x - sx) * dz - (p.z - sz) * dx);
      if (along > 0 && side + along * 0.02 < bd) { bd = side + along * 0.02; best = i; }
    });
    const end = ring[best];
    const len = Math.hypot(end.x - sx, end.z - sz);
    const n = Math.max(2, Math.round(len / STEP));
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) pts.push([sx + (end.x - sx) * (i / n), sz + (end.z - sz) * (i / n)]);
    const ramp = profile(pts, ground, false, ground(sx, sz), end.e);
    // gleichmäßig ansteigen: auf der Auffahrt keine Wellen, nur die Steigung
    ramp.forEach((p, i) => { p.e = ground(sx, sz) + (end.e - ground(sx, sz)) * (i / n); p.tunnel = false; });
    lines.push(ramp);
  }
  lines.forEach((_, i) => addToGrid(i));
}

/** Nächster Straßenpunkt: Abstand zur Mittellinie, Höhe der Straße dort, Tunnel ja/nein */
const res = { d: Infinity, e: 0, tunnel: false, line: -1, i: 0 };
export function ringQuery(x: number, z: number) {
  res.d = Infinity; res.line = -1;
  if (!ready) return res;
  const a = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!a) return res;
  for (let k = 0; k < a.length; k += 2) {
    const L = lines[a[k]], i = a[k + 1], j = i + 1 < L.length ? i + 1 : a[k] === 0 ? 0 : -1;
    if (j < 0) continue;
    const p = L[i], q = L[j];
    const sx = q.x - p.x, sz = q.z - p.z, l2 = sx * sx + sz * sz || 1;
    const t = Math.max(0, Math.min(1, ((x - p.x) * sx + (z - p.z) * sz) / l2));
    const px = p.x + sx * t, pz = p.z + sz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < res.d) { res.d = d; res.e = p.e + (q.e - p.e) * t; res.tunnel = p.tunnel && q.tunnel; res.line = a[k]; res.i = i; }
  }
  return res;
}

/** Gelände mit der Straße darin: Fahrbahn eben, daneben Felswand oder Damm */
export function applyRing(x: number, z: number, h: number): number {
  if (!ready) return h;
  const q = ringQuery(x, z);
  if (q.d === Infinity) return h;
  const t = q.d - RING_HALF;
  if (t <= 0) return q.e;
  // an der Kante weich anfangen (Bankett), dann gleichmäßig ansteigen
  return Math.min(Math.max(h, q.e - t * FILL_SLOPE), q.e + t * CUT_SLOPE * Math.min(1, t / 3));
}

/** 1 auf der Fahrbahn (für die Färbung) */
export function ringRoadAt(x: number, z: number): number {
  const q = ringQuery(x, z);
  return q.d === Infinity ? 0 : 1 - Math.min(1, Math.max(0, (q.d - RING_HALF + 0.8) / 1.6));
}

export function ringLines() { return lines; }
