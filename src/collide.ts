// Zusammenstöße der neuen Fahrphysik: Autos sind gedrehte Kästen (so lang und breit wie die Karosserie),
// der Stoß wirkt im Berührungspunkt. Wer seitlich oder am Heck getroffen wird, kommt ins Drehen,
// ein Treffer genau mittig schiebt nur. Reibung an der Berührstelle bremst das Entlangschrammen.
import type { Car } from './car';
import { type Solid } from './arena';

/** Gedrehtes Rechteck: Mitte, zwei Achsen (Einheitsvektoren) und halbe Ausdehnung entlang jeder Achse */
interface Box { x: number; z: number; ax: number; az: number; ha: number; bx: number; bz: number; hb: number; }

/** Berührung: Normale zeigt vom Hindernis zum Auto, p = Berührungspunkt, pen = Eindringtiefe */
export interface Hit { nx: number; nz: number; px: number; pz: number; pen: number; impact: number; }

/** Rückprall an festen Dingen und zwischen Autos (0 = klebt, 1 = Flummi) und Reibung beim Entlangschrammen */
const BOUNCE_CAR = 0.3, BOUNCE_WALL = 0.35, BOUNCE_TOWER = 0.4, SCRAPE = 0.35;
/** Autos drehen bei Stößen etwas träger, als sie beim Fahren einlenken (sonst kreiseln sie bei jedem Rempler) */
const SPIN_INERTIA = 2.2;
/** Druckwellen drehen nur mäßig (sonst kreiselt jedes Auto nach einer Granate) */
const BLAST_SPIN = 0.15;

function carBox(c: Car): Box {
  const fx = c.fx, fz = c.fz;
  // Achse a = Seite (links), Achse b = vorn
  return { x: c.x, z: c.z, ax: fz, az: -fx, ha: c.halfWid * 0.92, bx: fx, bz: fz, hb: c.halfLen * 0.92 };
}

function solidBox(s: Solid): Box {
  const co = Math.cos(s.rot), si = Math.sin(s.rot);
  return { x: s.x, z: s.z, ax: co, az: -si, ha: s.hw, bx: si, bz: co, hb: s.hd };
}

const corners = (B: Box): [number, number][] => [
  [B.x + B.ax * B.ha + B.bx * B.hb, B.z + B.az * B.ha + B.bz * B.hb],
  [B.x - B.ax * B.ha + B.bx * B.hb, B.z - B.az * B.ha + B.bz * B.hb],
  [B.x - B.ax * B.ha - B.bx * B.hb, B.z - B.az * B.ha - B.bz * B.hb],
  [B.x + B.ax * B.ha - B.bx * B.hb, B.z + B.az * B.ha - B.bz * B.hb],
];

function inside(B: Box, x: number, z: number, pad = 0.05): boolean {
  const dx = x - B.x, dz = z - B.z;
  return Math.abs(dx * B.ax + dz * B.az) <= B.ha + pad && Math.abs(dx * B.bx + dz * B.bz) <= B.hb + pad;
}

/** Zwei gedrehte Rechtecke (Trennachsen-Test); Normale zeigt von B nach A */
function boxBox(A: Box, B: Box): Omit<Hit, 'impact'> | null {
  const dx = A.x - B.x, dz = A.z - B.z;
  const axes: [number, number][] = [[A.ax, A.az], [A.bx, A.bz], [B.ax, B.az], [B.bx, B.bz]];
  let best = Infinity, nx = 0, nz = 0;
  for (const [x, z] of axes) {
    const rA = A.ha * Math.abs(A.ax * x + A.az * z) + A.hb * Math.abs(A.bx * x + A.bz * z);
    const rB = B.ha * Math.abs(B.ax * x + B.az * z) + B.hb * Math.abs(B.bx * x + B.bz * z);
    const dist = dx * x + dz * z;
    const over = rA + rB - Math.abs(dist);
    if (over <= 0) return null;
    if (over < best) { best = over; const s = dist < 0 ? -1 : 1; nx = x * s; nz = z * s; }
  }
  // Berührungspunkt: Mittel der Ecken, die im anderen Rechteck stecken
  let px = 0, pz = 0, n = 0;
  for (const [x, z] of corners(A)) if (inside(B, x, z)) { px += x; pz += z; n++; }
  for (const [x, z] of corners(B)) if (inside(A, x, z)) { px += x; pz += z; n++; }
  if (n) { px /= n; pz /= n; } else { px = (A.x + B.x) / 2; pz = (A.z + B.z) / 2; }
  return { nx, nz, px, pz, pen: best };
}

/** Rechteck A gegen Kreis; Normale zeigt vom Kreis zum Rechteck */
function boxCircle(A: Box, cx: number, cz: number, r: number): Omit<Hit, 'impact'> | null {
  const dx = cx - A.x, dz = cz - A.z;
  const la = dx * A.ax + dz * A.az, lb = dx * A.bx + dz * A.bz;
  const qa = Math.max(-A.ha, Math.min(A.ha, la)), qb = Math.max(-A.hb, Math.min(A.hb, lb));
  const qx = A.x + A.ax * qa + A.bx * qb, qz = A.z + A.az * qa + A.bz * qb;
  let nx = qx - cx, nz = qz - cz;
  const d = Math.hypot(nx, nz);
  if (d >= r) return null;
  if (d < 1e-5) {
    // Kreismitte steckt im Auto: zur nächsten Seite hinaus
    const oa = A.ha - Math.abs(la), ob = A.hb - Math.abs(lb);
    if (oa < ob) { const s = la > 0 ? -1 : 1; nx = A.ax * s; nz = A.az * s; return { nx, nz, px: cx, pz: cz, pen: oa + r }; }
    const s = lb > 0 ? -1 : 1; nx = A.bx * s; nz = A.bz * s; return { nx, nz, px: cx, pz: cz, pen: ob + r };
  }
  return { nx: nx / d, nz: nz / d, px: qx, pz: qz, pen: r - d };
}

/**
 * Stoß im Berührungspunkt mit Drehimpuls. Ein Punkt im Abstand r von der Mitte bewegt sich
 * mit v + ω·(rz, −rx) (ω = Drehrate, links positiv). Gibt das Aufpralltempo zurück (0 = kein Stoß).
 */
function impulse(a: Car, b: Car | null, h: Omit<Hit, 'impact'>, bounce: number, applyB = true): number {
  const { nx, nz, px, pz } = h;
  const rax = px - a.x, raz = pz - a.z;
  const Ia = a.inertia * SPIN_INERTIA, ma = a.mass;
  let vx = a.vx + a.yawRate * raz, vz = a.vz - a.yawRate * rax;
  let rbx = 0, rbz = 0, Ib = 1, mb = 1;
  if (b) {
    rbx = px - b.x; rbz = pz - b.z; Ib = b.inertia * SPIN_INERTIA; mb = b.mass;
    vx -= b.vx + b.yawRate * rbz; vz -= b.vz - b.yawRate * rbx;
  }
  const vn = vx * nx + vz * nz;
  if (vn >= 0) return 0;
  const ca = raz * nx - rax * nz, cb = rbz * nx - rbx * nz;
  const k = 1 / ma + ca * ca / Ia + (b ? 1 / mb + cb * cb / Ib : 0);
  const j = -(1 + bounce) * vn / k;
  // Reibung quer zur Normalen (Schrammen), höchstens SCRAPE × Stoß
  const tx = -nz, tz = nx, vt = vx * tx + vz * tz;
  const cta = raz * tx - rax * tz, ctb = rbz * tx - rbx * tz;
  const kt = 1 / ma + cta * cta / Ia + (b ? 1 / mb + ctb * ctb / Ib : 0);
  const jt = Math.max(-SCRAPE * j, Math.min(SCRAPE * j, -vt / kt));
  const jx = j * nx + jt * tx, jz = j * nz + jt * tz;
  a.vx += jx / ma; a.vz += jz / ma; a.yawRate += (j * ca + jt * cta) / Ia;
  // seitlicher Stoß bringt das Auto etwas auf zwei Räder
  a.kickTip((jx * a.fz - jz * a.fx) / ma);
  if (b && applyB) {
    b.vx -= jx / mb; b.vz -= jz / mb; b.yawRate -= (j * cb + jt * ctb) / Ib;
    b.kickTip(-(jx * b.fz - jz * b.fx) / mb);
  }
  return -vn;
}

/** Auto gegen runde Sache (Turm, Windrad); schiebt das Auto heraus */
export function hitCircle(c: Car, x: number, z: number, r: number, tower = false): Hit | null {
  const h = boxCircle(carBox(c), x, z, r);
  if (!h) return null;
  c.x += h.nx * h.pen; c.z += h.nz * h.pen;
  return { ...h, impact: impulse(c, null, h, tower ? BOUNCE_TOWER : BOUNCE_WALL) };
}

/** Auto gegen eine Deckung (Kreis oder gedrehte Box) */
export function hitSolid(c: Car, s: Solid): Hit | null {
  if (s.kind === 'circle') return hitCircle(c, s.x, s.z, s.r);
  const h = boxBox(carBox(c), solidBox(s));
  if (!h) return null;
  c.x += h.nx * h.pen; c.z += h.nz * h.pen;
  return { ...h, impact: impulse(c, null, h, BOUNCE_WALL) };
}

/** Zwei Autos; Normale zeigt von b nach a. Das leichtere wird weiter weggeschoben */
export function hitCars(a: Car, b: Car): Hit | null {
  const h = boxBox(carBox(a), carBox(b));
  if (!h) return null;
  const wa = b.mass / (a.mass + b.mass), wb = 1 - wa;
  a.x += h.nx * h.pen * wa; a.z += h.nz * h.pen * wa;
  b.x -= h.nx * h.pen * wb; b.z -= h.nz * h.pen * wb;
  return { ...h, impact: impulse(a, b, h, BOUNCE_CAR) };
}

/** Mitspieler aus dem Netz: nur das eigene Auto wird geschoben (der andere rechnet bei sich dasselbe) */
export function hitRemote(a: Car, b: Car): Hit | null {
  const h = boxBox(carBox(a), carBox(b));
  if (!h) return null;
  a.x += h.nx * h.pen; a.z += h.nz * h.pen;
  return { ...h, impact: impulse(a, b, h, BOUNCE_CAR, false) };
}

/** Wand mit bekannter Richtung (Normale zeigt von der Wand weg), z. B. Tunnelwände; Stoß an der vordersten Ecke */
export function wallHit(c: Car, nx: number, nz: number): number {
  const B = carBox(c);
  const sa = B.ax * nx + B.az * nz < 0 ? 1 : -1, sb = B.bx * nx + B.bz * nz < 0 ? 1 : -1;
  const px = B.x + B.ax * B.ha * sa + B.bx * B.hb * sb, pz = B.z + B.az * B.ha * sa + B.bz * B.hb * sb;
  return impulse(c, null, { nx, nz, px, pz, pen: 0 }, BOUNCE_WALL);
}

/**
 * Druckwelle: schiebt das Auto vom Zentrum weg und wirkt am nächsten Punkt der Karosserie, dadurch dreht
 * es sich. Gibt zurück, wo die Welle traf: side (-1 rechts .. 1 links) und along (-1 Heck .. 1 Front).
 */
export function blast(c: Car, x: number, z: number, dv: number): { side: number; along: number } {
  const B = carBox(c);
  const dx = x - B.x, dz = z - B.z;
  const la = Math.max(-B.ha, Math.min(B.ha, dx * B.ax + dz * B.az)), lb = Math.max(-B.hb, Math.min(B.hb, dx * B.bx + dz * B.bz));
  const px = B.x + B.ax * la + B.bx * lb, pz = B.z + B.az * la + B.bz * lb;
  const d = Math.hypot(c.x - x, c.z - z) || 1;
  const nx = (c.x - x) / d, nz = (c.z - z) / d;
  c.vx += nx * dv; c.vz += nz * dv;
  // Drehung: die Welle drückt die nahe Fläche von der Explosion weg (Hebel um die Mitte)
  const ex = px - x, ez = pz - z, el = Math.hypot(ex, ez);
  const qx = el > 0.3 ? ex / el : nx, qz = el > 0.3 ? ez / el : nz;
  const rx = px - c.x, rz = pz - c.z;
  c.yawRate += BLAST_SPIN * dv * (rz * qx - rx * qz) / (c.inertia / c.mass);
  return { side: la / B.ha, along: lb / B.hb };
}
