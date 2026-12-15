import type { TowerKind } from './tower';
import * as THREE from 'three';
import { clamp, mesh, sandTextures, seeded, weathered } from './render';
import { buildCity, buildOldRoad, buildRefinery, type RuinCtx } from './ruins';
import { RING_HALF, applyRing, buildRing, ringLines, ringQuery, ringRoadAt } from './ringroad';
import { applyUnder, buildUnder, buildUnderMeshes, inPortal, nearUnder, portalInfo, portalSeam, underAt, underCrates } from './underground';

// Karte "Glutkessel": eine verwüstete Wüste nach dem Krieg.
// Weite, sanft rollende Dünen, ein paar Bombenkrater, ein zerstörtes Windrad in der Ebene.
// Ruinen, Wracks und Rauchsäulen stehen draußen auf dem Plateau rund um den Kessel.
// Norden = -z (oben auf dem Bildschirm), Osten = +x. Spielfläche rund 1000 x 1000 m, ringsum steile Berge, die man nicht hochkommt.

/** Maßstab der Karte: alle Formen sind auf 400 m entworfen und werden hochskaliert */
const S = 3;
export const HALF = 200 * S;
/** Fuß der Randberge: dahinter steigt das Gelände steil an und ist nicht befahrbar */
export const RIM_START = 166 * S;
const MOUNTAIN_HEIGHT = 85;
/** Ab dieser Steigung kommt kein Auto mehr hoch */
export const MAX_SLOPE = 0.82; // 50 % mehr Steigfähigkeit als früher (0.55)

const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Bombenkrater: x, z, Radius, Tiefe (flach und weit, damit man durchfahren kann)
const CRATERS: [number, number, number, number][] = [
  [-62, -25, 18, 3.2], [75, 25, 15, 2.6], [-144, -75, 17, 2.8], [38, -88, 14, 2.4], [-75, 119, 20, 3.4],
  [60, -110, 14, 2.2], [144, 112, 17, 2.8], [-150, 60, 15, 2.4], [10, 150, 14, 2.4], [-20, -150, 16, 2.6],
];

function craterAt(x: number, z: number): number {
  let h = 0;
  for (const [cx, cz, r, d] of CRATERS) {
    const q = Math.hypot(x - cx, z - cz) / r;
    if (q < 1) h -= d * (1 - q * q) * (1 - q * q) - d * 0.2 * smooth(0.55, 1, q);
    else if (q < 1.6) h += d * 0.2 * (1 - smooth(1, 1.6, q));
  }
  return h;
}

/**
 * Bauflächen: die graue Ruinenstadt im Nordwesten und die verfallene Ölraffinerie im Südosten.
 * Dort wird das Gelände eingeebnet (rechteckige Fläche mit weichem Rand).
 */
export interface Zone { x: number; z: number; hw: number; hd: number; edge: number; }
export const CITY: Zone = { x: -240, z: -200, hw: 92, hd: 88, edge: 28 };
export const REFINERY: Zone = { x: 215, z: 322, hw: 68, hd: 56, edge: 24 };
/** Straßenraster der Stadt: alle 44 m eine 11 m breite Straße */
export const CITY_PITCH = 44;
export const STREET_HALF = 5.5;

/** 1 innerhalb einer Zone, weicher Übergang am Rand, 0 außerhalb */
export function zoneAt(zn: Zone, x: number, z: number): number {
  const d = Math.max(Math.abs(x - zn.x) - zn.hw, Math.abs(z - zn.z) - zn.hd);
  return 1 - smooth(0, zn.edge, d);
}

/** 1 auf einer Stadtstraße, 0 in den Häuserblocks */
export function streetAt(x: number, z: number): number {
  const lx = x - CITY.x, lz = z - CITY.z;
  const ox = Math.abs(lx - Math.round(lx / CITY_PITCH) * CITY_PITCH);
  const oz = Math.abs(lz - Math.round(lz / CITY_PITCH) * CITY_PITCH);
  return 1 - smooth(STREET_HALF - 1, STREET_HALF + 0.5, Math.min(ox, oz));
}

/**
 * Alte Fernstraße: läuft fast gerade von Nord nach Süd durch die Kartenmitte,
 * leicht geschwungen, von Kratern zerrissen.
 */
export const OLD_ROAD_HALF = 6.5;
export function oldRoadX(z: number): number {
  return 18 + 22 * Math.sin(z * 0.0045 + 0.6) + 8 * Math.sin(z * 0.013);
}
/** Kratertiefe (negativ) an einer Weltposition, für Lücken in der Straße */
export function craterDepth(wx: number, wz: number): number {
  return craterAt(wx / S, wz / S);
}

/**
 * Zwei steile Tafelberge in der Nordost- und der Südwestecke der Spielfläche. Nur eine in den Hang geschnittene Straße
 * führt nach oben, alles andere ist zu steil zum Hochfahren.
 * Jeder Berg hat seinen eigenen Weg: lange Querungen am Hang und Serpentinen mit Kehren.
 * Die Straße liegt auf der Höhe des Hangs, wo sie gerade ist; was nicht passt, wird als
 * Böschung abgegraben oder aufgeschüttet. Die Flanken sind unregelmäßig, mit Rippen und Rinnen.
 */
interface Mountain {
  x: number; z: number; R: number; top: number; H: number; seed: number;
  /**
   * Verlauf der Straße als Winkel um die Bergmitte (Grad): von einem Winkel zum nächsten quert sie
   * den Hang, wo die Richtung umkehrt, liegt eine Kehre. Wie weit innen die Straße liegt, folgt aus ihrer Höhe.
   */
  legs: number[];
}
export const MOUNTAINS: Mountain[] = [
  {
    // Südwestberg in der Ecke: lange Querung über die Nord- und Ostflanke, eine Kehre, zurück,
    // zweite Kehre und hinauf auf die Kuppe
    x: -370, z: 370, R: 124, top: 24, H: 102, seed: 1.7,
    legs: [40, -150, -60, -170],
  },
  {
    // Nordostberg in der Ecke: Serpentinen im Zickzack die Südwestwand hinauf, zwei Kehren übereinander
    x: 370, z: -370, R: 116, top: 22, H: 90, seed: 4.2,
    legs: [205, 75, 180, 95],
  },
];
const ROAD_HALF = 5;
/** Steilheit der Böschungen neben der Straße (Höhe je Meter) */
const BANK_SLOPE = 1.6;
/** Auflösung der vorberechneten Berghöhen (Meter) */
const CELL = 0.7;

/** Fuß und Kuppe eines Bergs je Richtung: der Fuß ist unregelmäßig, die Kuppe leicht verbeult */
function footTop(m: Mountain, phi: number): [number, number] {
  return [
    m.R * (0.9 + 0.06 * Math.sin(phi * 3 + m.seed) + 0.04 * Math.sin(phi * 5 - m.seed * 2)),
    m.top * (1 + 0.15 * Math.sin(phi * 2 + m.seed * 3)),
  ];
}

/** Anteil der Berghöhe (0 am Fuß, 1 auf der Kuppe): gleichmäßig steile Flanke, oben und unten gerundet */
function bodyShare(m: Mountain, phi: number, d: number): number {
  const [foot, top] = footTop(m, phi);
  const u = (d - top) / (foot - top), c = 0.1;
  const g = (u: number) => Math.sqrt(u * u + c * c) - Math.sqrt((u - 1) * (u - 1) + c * c);
  return 1 - clamp((g(u) - g(0)) / (g(1) - g(0)), 0, 1);
}

/** Höhe des Bergkörpers ohne Straße: Flanke mit Rippen und Rinnen, flache Kuppe */
function mountainBody(m: Mountain, dx: number, dz: number, d: number): number {
  const phi = Math.atan2(dz, dx);
  const f = bodyShare(m, phi, d);
  const ribs = Math.sin(phi * 11 + Math.sin(d * 0.06 + m.seed) * 1.6) * 0.5 + Math.sin(phi * 7 - d * 0.04) * 0.5;
  return m.H * f + ribs * 5 * Math.sin(Math.PI * f);
}

/** Abstand zur Mitte, an dem der Hang in dieser Richtung die Höhe f (Anteil) hat */
function radiusFor(m: Mountain, phi: number, f: number): number {
  let lo = 0, hi = m.R;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bodyShare(m, phi, mid) > f) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Halber Abstand der beiden Äste einer Kehre */
const HAIRPIN = 11;

/** Straße als dicht abgetastete Kurve: x, z, Höhe */
function buildRoad(m: Mountain): number[][] {
  const legs = m.legs.map((a) => (a * Math.PI) / 180), nl = legs.length - 1;
  // Anteil der Höhe am Anfang und Ende jedes Abschnitts; die Längen hängen am Radius,
  // der wieder an der Höhe hängt, darum ein paar Runden rechnen
  let s0 = legs.slice(0, nl).map((_, i) => i / nl), s1 = s0.map((_, i) => (i + 1) / nl);
  let pts: number[][] = [];
  for (let iter = 0; iter < 6; iter++) {
    pts = [];
    const tag: number[] = []; // Steilheit des Stücks vor jedem Punkt
    const legStart: number[] = [], legEnd: number[] = [];
    for (let l = 0; l < nl; l++) {
      const a0 = legs[l], a1 = legs[l + 1], dir = Math.sign(a1 - a0);
      // Querung: Radius aus der Höhe, zur Kehre hin nach außen (unterer Ast) bzw. innen (oberer Ast) gerückt
      const rMid = radiusFor(m, a0, (s0[l] + s1[l]) / 2);
      const steps = Math.max(8, Math.ceil((Math.abs(a1 - a0) * rMid) / 0.75));
      const len = Math.abs(a1 - a0) * rMid;
      legStart.push(pts.length);
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, phi = a0 + (a1 - a0) * t, sh = s0[l] + (s1[l] - s0[l]) * t;
        let r = radiusFor(m, phi, sh);
        if (l > 0) r -= HAIRPIN * (1 - smooth(0, 45, t * len));
        if (l < nl - 1) r += HAIRPIN * (1 - smooth(0, 45, (1 - t) * len));
        // ganz unten sanft aus der Ebene vor dem Fuß kommen
        if (l === 0) {
          const plain = m.R + 4 - t * len * 0.6;
          r = (r + plain + Math.hypot(r - plain, 12)) / 2;
        }
        pts.push([m.x + Math.cos(phi) * r, m.z + Math.sin(phi) * r, sh]);
        tag.push(l === 0 && t * len < 25 ? 0.5 : 1);
      }
      legEnd.push(pts.length - 1);
      if (l < nl - 1) {
        // Kehre: Halbkreis vom Ende dieses Asts zum Anfang des nächsten, in Fahrtrichtung ausgebeult
        const pa = pts[pts.length - 1];
        const next = legs[l + 1], sh = s0[l + 1];
        const rb = radiusFor(m, next, sh) - HAIRPIN;
        const pb = [m.x + Math.cos(next) * rb, m.z + Math.sin(next) * rb];
        const tx = -Math.sin(next) * dir, tz = Math.cos(next) * dir;
        const half = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / 2;
        const hs = Math.ceil((Math.PI * half) / 0.75);
        for (let k = 1; k < hs; k++) {
          const th = (k / hs) * Math.PI, u = (1 - Math.cos(th)) / 2;
          pts.push([pa[0] + (pb[0] - pa[0]) * u + tx * half * Math.sin(th), pa[1] + (pb[1] - pa[1]) * u + tz * half * Math.sin(th), pa[2] + (sh - pa[2]) * u]);
          tag.push(0.5);
        }
      }
    }
    // zum Schluss in einem Bogen auf die Kuppe
    {
      const la = legs[nl], dir = Math.sign(legs[nl] - legs[nl - 1]);
      const last = pts[pts.length - 1];
      const r0 = Math.hypot(last[0] - m.x, last[1] - m.z), r1 = footTop(m, la)[1] * 0.8; // vor dem Turm in der Mitte enden
      const steps = Math.ceil((r0 * 0.5) / 0.75);
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, phi = la + dir * 0.6 * Math.sin((t * Math.PI) / 2), r = r0 + (r1 - r0) * smooth(0, 1, t);
        pts.push([m.x + Math.cos(phi) * r, m.z + Math.sin(phi) * r, 1]);
        tag.push(0.4);
      }
    }
    // Höhenanteile neu nach gewichteter Länge verteilen
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * tag[i]);
    const total = acc[acc.length - 1];
    s0 = legStart.map((i) => acc[i] / total);
    s1 = legEnd.map((i) => acc[i] / total);
    if (iter === 5) pts = pts.map((p, i) => [p[0], p[1], (acc[i] / total) * m.H]);
  }
  // Höhe glätten, damit die Steigung ohne Knicke wechselt; an den Enden gespiegelt fortsetzen
  const N = pts.length, w = 24;
  return pts.map((p, i) => {
    let sum = 0;
    for (let j = i - w; j <= i + w; j++) {
      sum += j < 0 ? 2 * pts[0][2] - pts[-j][2] : j >= N ? 2 * pts[N - 1][2] - pts[2 * N - 2 - j][2] : pts[j][2];
    }
    return [p[0], p[1], sum / (2 * w + 1)];
  });
}

interface MountainField { x0: number; z0: number; n: number; h: Float32Array; road: Float32Array; }

/**
 * Berghöhe samt Straße einmal vorberechnen: auf der Straße ihre Höhe, daneben der Hang,
 * aber nie steiler als die Böschung über oder unter der Straße (abgegraben bzw. aufgeschüttet).
 */
function buildField(m: Mountain): MountainField {
  // für die Suche reicht jeder vierte Punkt (alle 3 m), das spart beim Start viel Rechenzeit
  const fine = buildRoad(m);
  const road = fine.filter((_, i) => i % 4 === 0 || i === fine.length - 1);
  const size = (m.R + 14) * 2, n = Math.ceil(size / CELL) + 1;
  const x0 = m.x - size / 2, z0 = m.z - size / 2;
  // Straßenstücke in ein grobes Raster sortieren, damit die Suche schnell bleibt
  const gc = 8, reach = ROAD_HALF + 40, gn = Math.ceil(size / gc) + 1;
  const buckets: number[][] = Array.from({ length: gn * gn }, () => []);
  for (let i = 0; i < road.length - 1; i++) {
    const [ax, az] = road[i], [bx, bz] = road[i + 1];
    const cx0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / gc)), cx1 = Math.min(gn - 1, Math.floor((Math.max(ax, bx) + reach - x0) / gc));
    const cz0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / gc)), cz1 = Math.min(gn - 1, Math.floor((Math.max(az, bz) + reach - z0) / gc));
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) buckets[cz * gn + cx].push(i);
  }
  const h = new Float32Array(n * n), mask = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const wx = x0 + i * CELL, wz = z0 + j * CELL, dx = wx - m.x, dz = wz - m.z, d = Math.hypot(dx, dz);
    const body = mountainBody(m, dx, dz, d);
    let best = Infinity, lo = -Infinity, hi = Infinity, wsum = 0, ysum = 0;
    for (const k of buckets[Math.floor((wz - z0) / gc) * gn + Math.floor((wx - x0) / gc)]) {
      const ax = road[k][0], az = road[k][1], bx = road[k + 1][0] - ax, bz = road[k + 1][1] - az;
      const t = clamp(((wx - ax) * bx + (wz - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
      const dist = Math.hypot(wx - ax - bx * t, wz - az - bz * t);
      const y = road[k][2] + (road[k + 1][2] - road[k][2]) * t;
      if (dist > 40) continue;
      if (dist < best) best = dist;
      // Höhe der Straße: Mittel der nahen Stücke, damit die Innenseite einer Kehre keine Stufe bekommt
      const wgt = Math.exp(-(dist * dist) / 18);
      wsum += wgt; ysum += wgt * y;
      const free = Math.max(0, dist - ROAD_HALF - 1) * BANK_SLOPE;
      lo = Math.max(lo, y - free); hi = Math.min(hi, y + free);
    }
    let hv = body;
    if (lo <= hi) hv = clamp(body, lo, hi);
    else hv = (lo + hi) / 2;
    if (wsum > 1e-9) {
      // Fahrbahn selbst flach, mit schmalem Bankett zum Hang
      const k = 1 - smooth(ROAD_HALF, ROAD_HALF + 1, best);
      hv = hv * (1 - k) + (ysum / wsum) * k;
    }
    // am Rand läuft alles in die Ebene aus
    hv *= 1 - smooth(m.R + 6, m.R + 12, d);
    h[j * n + i] = hv;
    mask[j * n + i] = 1 - smooth(ROAD_HALF - 1, ROAD_HALF + 0.5, best);
  }
  return { x0, z0, n, h, road: mask };
}
const FIELDS = MOUNTAINS.map(buildField);

/** Wert aus einem vorberechneten Raster, zwischen den Punkten weich gemittelt */
function sampleField(f: MountainField, data: Float32Array, wx: number, wz: number): number {
  const gx = clamp((wx - f.x0) / CELL, 0, f.n - 1.001), gz = clamp((wz - f.z0) / CELL, 0, f.n - 1.001);
  const i = Math.floor(gx), j = Math.floor(gz), tx = gx - i, tz = gz - j, k = j * f.n + i;
  return (data[k] * (1 - tx) + data[k + 1] * tx) * (1 - tz) + (data[k + f.n] * (1 - tx) + data[k + f.n + 1] * tx) * tz;
}

/** Index des Bergs an dieser Stelle, oder -1 */
function mountainIndex(wx: number, wz: number): number {
  for (let i = 0; i < MOUNTAINS.length; i++) {
    const m = MOUNTAINS[i];
    if (Math.hypot(wx - m.x, wz - m.z) <= m.R + 12) return i;
  }
  return -1;
}
const ZONES = [CITY, REFINERY];

/**
 * Trockener Kanal: läuft quer (West–Ost) über die ganze Karte, leicht geschwungen.
 * Flache Betonsohle, schräge Böschungen, die man gerade noch hochfahren kann.
 */
export const CANAL_DEPTH = 5.5, CANAL_BED = 7, CANAL_TOP = 23; // flache Böschungen: überall wieder hochfahrbar
export const canalZ = (x: number) => 175 + 20 * Math.sin(x * 0.005);
/** 1 im Kanal (Sohle und Böschung), 0 außerhalb */
export function canalAt(wx: number, wz: number): number {
  return (1 - smooth(CANAL_BED, CANAL_TOP, Math.abs(wz - canalZ(wx)))) * canalFade(wx);
}
/** Der Kanal läuft vor den Randbergen als Rampe aus (1 = voll, 0 = zu Ende) */
export const canalFade = (wx: number) => 1 - smooth(RIM_START - 75, RIM_START - 25, Math.abs(wx));
/**
 * Sprungschanzen am Kanalrand: x, Seite (-1 = Nordufer, Schanze zeigt nach Süden; 1 = Südufer, zeigt nach Norden).
 * Die Rampe steigt über RAMP_LEN Meter auf RAMP_H und endet genau an der Kanalkante.
 */
/** Abgestürzter Transportflieger: Mitte und Drehung (der Rumpf ist zum Durchfahren offen) */
export const PLANE = { x: -300, z: -20, rot: 0.4 };
/** Ruine eines Kernkraftwerks mit zwei Kühltürmen: Mitte und Drehung */
export const NUKE = { x: 320, z: 80, rot: 0.25 };
export const RAMPS: [number, -1 | 1][] = [[0, -1], [-230, 1], [260, 1]];
export const RAMP_LEN = 24, RAMP_H = 4.2, RAMP_HALF = 6;
for (const r of RAMPS) r[0] = r[0] === 0 ? oldRoadX(canalZ(oldRoadX(175))) : r[0];
/** Zusatzhöhe der Schanzen (0 außerhalb) */
export function rampAt(wx: number, wz: number): number {
  for (const [rx, side] of RAMPS) {
    const ax = Math.abs(wx - rx);
    if (ax > RAMP_HALF + 2) continue;
    const d = (wz - canalZ(wx)) * side; // Abstand von der Kanalmitte, auf der Seite der Schanze positiv
    const t = (CANAL_TOP + RAMP_LEN - d) / RAMP_LEN; // 0 am Fuß, 1 an der Kante
    if (t <= 0 || t > 1) continue;
    return RAMP_H * t * (1 - smooth(RAMP_HALF, RAMP_HALF + 2, ax));
  }
  return 0;
}

/** 1 auf einer Bergstraße, 0 daneben (für die Färbung) */
export function roadAt(wx: number, wz: number): number {
  const i = mountainIndex(wx, wz);
  return i < 0 ? 0 : sampleField(FIELDS[i], FIELDS[i].road, wx, wz);
}

/** Geländehöhe an einer Stelle (Meter), mit der Bergstraße rund um die Karte */
export function heightAt(wx: number, wz: number): number {
  return applyUnder(wx, wz, applyRing(wx, wz, baseHeightAt(wx, wz)));
}
/** Gelände ohne die Gräben der Unterwelt-Einfahrten (die Oberfläche, wie sie ohne Unterwelt wäre) */
export const surfaceAt = (wx: number, wz: number) => applyRing(wx, wz, baseHeightAt(wx, wz));

/**
 * Boden unter einem Punkt in Höhe y: unter der Erde (unterhalb der Tunneldecke) der Tunnelboden, sonst das Gelände.
 * Für alles, was in die Unterwelt fahren oder fliegen kann (Autos, Schüsse, Raketen).
 */
export function groundAt(x: number, z: number, y: number): number {
  const u = underAt(x, z, 1);
  if (u && y < u.ceil - 0.2) return u.floor;
  return heightAt(x, z);
}
/** Neigung des Bodens unter einem Punkt in Höhe y */
export function gradGround(x: number, z: number, y: number): [number, number] {
  const u = underAt(x, z, 1);
  if (u && y < u.ceil - 0.2) return [u.gx, u.gz];
  return gradAt(x, z);
}
/** Tunneldecke über einem Punkt in Höhe y (Infinity unter freiem Himmel) */
export function ceilAt(x: number, z: number, y: number): number {
  const u = underAt(x, z, 1);
  return u && y < u.ceil - 0.2 ? u.ceil : Infinity;
}
export { nearUnder, underAt };

/** Geländehöhe ohne Ringstraße */
export function baseHeightAt(wx: number, wz: number): number {
  const x = wx / S, z = wz / S;
  // lange, flache Dünenwellen statt vieler kurzer Täler
  let h =
    4.2 * Math.sin(x * 0.016 + Math.sin(z * 0.011) * 1.4) * Math.cos(z * 0.013 + 0.6) +
    2.0 * Math.sin((x + z) * 0.024 + 1.3) +
    0.7 * Math.sin(x * 0.043 - z * 0.031);
  h += craterAt(x, z);
  // Stadt und Raffinerie stehen auf fast ebenem Grund
  for (const zn of ZONES) {
    const k = zoneAt(zn, wx, wz);
    if (k > 0) h *= 1 - k * 0.85;
  }
  const mi = mountainIndex(wx, wz);
  if (mi >= 0) h += sampleField(FIELDS[mi], FIELDS[mi].h, wx, wz);
  // Kanal: Dünen glätten und eingraben; Schanzen obendrauf
  const cn = canalAt(wx, wz);
  if (cn > 0) h = h * (1 - 0.8 * cn) - CANAL_DEPTH * cn;
  h += rampAt(wx, wz);
  // Randberge: unregelmäßiger Fuß, steile Flanken, zerklüftete Grate
  const rim = mountainAt(wx, wz);
  return rim > 0 ? h * (1 - rim) + rim * ridgeAt(wx, wz) : h;
}

/** 0 in der Spielfläche, 1 auf den Randbergen */
export function mountainAt(wx: number, wz: number): number {
  const r = Math.max(Math.abs(wx), Math.abs(wz)) + 22 * Math.sin(wx * 0.011 + 1.3) * Math.cos(wz * 0.013 + 0.4);
  return smooth(RIM_START, RIM_START + 75, r);
}

function ridgeAt(wx: number, wz: number): number {
  return MOUNTAIN_HEIGHT +
    22 * Math.sin(wx * 0.019 + Math.sin(wz * 0.011) * 2) * Math.cos(wz * 0.017 + 0.8) +
    9 * Math.sin((wx - wz) * 0.047) + 4 * Math.sin(wx * 0.11 + wz * 0.07);
}

/** Steigung (dh/dx, dh/dz) */
export function gradAt(x: number, z: number): [number, number] {
  const e = 0.4;
  return [
    (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e),
    (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e),
  ];
}

/** Tiefster Bodenpunkt unter einer Grundfläche, damit nichts in der Luft schwebt */
export function groundUnder(x: number, z: number, w: number, d: number, rot = 0): number {
  let min = Infinity;
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const u of [-0.5, 0, 0.5]) {
    for (const v of [-0.5, 0, 0.5]) {
      const lx = u * w, lz = v * d;
      min = Math.min(min, heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
    }
  }
  return min;
}

/** Feste Hindernisse in der Spielfläche: Windrad und Deckungen. Kreis oder gedrehte Box. */
export interface Solid {
  kind: 'circle' | 'box';
  x: number; z: number;
  r: number;              // Kreis
  hw: number; hd: number; // halbe Breite/Tiefe (Box)
  rot: number;            // Drehung der Box um y
  y: number;              // Bodenhöhe
  h: number;              // Höhe über dem Boden
}

export function circleSolid(x: number, z: number, r: number, h: number): Solid {
  return { kind: 'circle', x, z, r, hw: 0, hd: 0, rot: 0, y: heightAt(x, z) - 0.5, h: h + 0.5 };
}

/** Punkt in Box-Koordinaten (lokal) */
export function toLocal(s: Solid, x: number, z: number): [number, number] {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.rot), n = Math.sin(s.rot);
  return [dx * c - dz * n, dx * n + dz * c];
}

/** Trifft ein Punkt (z. B. ein Geschoss) eine Deckung? */
export function solidAt(solids: Solid[], x: number, y: number, z: number): Solid | null {
  for (const s of solids) {
    if (y < s.y || y > s.y + s.h) continue;
    if (s.kind === 'circle') { if ((x - s.x) ** 2 + (z - s.z) ** 2 < s.r * s.r) return s; continue; }
    const [lx, lz] = toLocal(s, x, z);
    if (Math.abs(lx) < s.hw && Math.abs(lz) < s.hd) return s;
  }
  return null;
}

/** Halbe Kantenlänge des Bereichs, in dem Asche um den Spieler herum treibt, und der Staubschwaden */
const ASH_BOX = 75, DUST_BOX = 160;
/** Windrichtung und -stärke (m/s) für Asche, Staub und Rauch */
const WIND_X = 3.2, WIND_Z = -1.4;

interface Smoke { mesh: THREE.Sprite; base: THREE.Vector3; t: number; speed: number; size: number; spin: number; ph: number; dark: number; }

/** Weiche, unregelmäßige Rauchwolken-Texturen (aus vielen verlaufenden Flecken zusammengesetzt, nicht rund) */
let puffTex: THREE.Texture[] | null = null;
function smokePuffs(): THREE.Texture[] {
  if (puffTex) return puffTex;
  const rnd = seeded(77);
  puffTex = [0, 1, 2, 3].map(() => {
    const N = 128, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 70; i++) {
      // Flecken häufen sich zur Mitte hin, an den Rändern zerfasert es
      const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.8) * N * 0.3;
      const x = N / 2 + Math.cos(a) * d, y = N / 2 + Math.sin(a) * d;
      const r = N * (0.08 + rnd() * 0.18) * (1 - d / (N * 0.45));
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const v = 200 + Math.floor(rnd() * 55);
      gr.addColorStop(0, `rgba(${v},${v},${v},${0.16 + rnd() * 0.14})`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // weicher Rand, damit keine Kante sichtbar ist
    g.globalCompositeOperation = 'destination-in';
    const edge = g.createRadialGradient(N / 2, N / 2, N * 0.2, N / 2, N / 2, N / 2);
    edge.addColorStop(0, 'rgba(0,0,0,1)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = edge; g.fillRect(0, 0, N, N);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  return puffTex;
}
const SMOKE_PUFFS = 34;
const WIND_LEN = Math.hypot(3.2, -1.4);

export class Arena {
  group = new THREE.Group();
  solids: Solid[] = [];
  /** Kisten in der Unterwelt: x, z, Bodenhöhe */
  underCrates: [number, number, number][] = [];
  private smokes: Smoke[] = [];
  private ash!: THREE.Points;
  private dust: { s: THREE.Sprite; base: number; ph: number; speed: number }[] = [];
  /** 0 = draußen, 1 = unter der Erde: Asche und Staubschwaden ausblenden */
  setUnder(k: number) {
    const v = k < 0.5;
    if (this.ash) this.ash.visible = v;
    for (const d of this.dust) d.s.visible = v;
  }
  private rotor = new THREE.Group();

  /** Mitte: schwache Türme (Silber), außen: starke Festungstürme (Gold) */
  towerSpots: [number, number, TowerKind][] = [
    [-115, -60, 'schwach'], [100, -105, 'schwach'], [-55, 125, 'schwach'], [125, 30, 'schwach'],
    [-360, -300, 'stark'], [215, -415, 'stark'], [-415, 215, 'stark'], [380, 300, 'stark'],
    // Feuertürme auf den Gipfeln
    ...MOUNTAINS.map((m) => [m.x, m.z, 'feuer'] as [number, number, TowerKind]),
  ];
  /** Tanklager: rostige Treibstofftanks, die riesig explodieren */
  tankSpots: [number, number][] = [
    [-20, -128], [138, 8], [-128, 18], [40, 128],
  ].map(([x, z]) => [x * S, z * S] as [number, number]);
  spawnPoints: [number, number][] = [
    [-156, -12], [156, -12], [-50, 156], [30, -160], [-150, -156], [138, 150], [0, 25],
  ].map(([x, z]) => [x * S, z * S] as [number, number]);
  /** Kisten liegen entlang einer Rundstrecke um die Kesselmitte */
  cratePoints: [number, number][] = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2 + Math.PI / 2;
    const r = (i % 2 === 0 ? 118 : 74) * S;
    return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)] as [number, number];
  }).filter(([x, z]) => MOUNTAINS.every((m) => Math.hypot(x - m.x, z - m.z) > m.R + 12))
    .concat(MOUNTAINS.map((m) => [m.x + m.top * 0.6, m.z] as [number, number]))
    .concat([[PLANE.x, PLANE.z]]); // eine normale Kiste mitten im Flugzeugwrack
  constructor(scene: THREE.Scene) {
    buildRing(baseHeightAt);
    buildUnder(surfaceAt, canalZ, CANAL_BED);
    this.underCrates = underCrates.map(([x, z, y]) => [x, z, y] as [number, number, number]);
    this.buildTerrain();
    this.buildRingTunnels();
    this.buildWindTurbine(68 * S, -44 * S);
    this.buildCover();
    this.buildSmoke();
    this.buildZones();
    this.buildPlaneWreck();
    this.buildNuclear();
    this.buildRamps();
    this.buildCanalLining();
    buildUnderMeshes(this.group, heightAt, surfaceAt, this.solids);
    this.buildAsh();
    scene.add(this.group);
  }

  private buildTerrain() {
    const size = HALF * 2 + 260, seg = 600;
    const valley = new THREE.Color(0x58554f), crest = new THREE.Color(0x8e8a82); // graues Ödland: Kies und Staub
    const scorch = new THREE.Color(0x2b2622), ash = new THREE.Color(0x8a857e), tmp = new THREE.Color();
    const rock = new THREE.Color(0x5e5a55), rockDark = new THREE.Color(0x3e3b38), rockTmp = new THREE.Color(), roadCol = new THREE.Color(0x5e4a3a);
    const cityGrey = new THREE.Color(0x66696c), asphalt = new THREE.Color(0x323438), curb = new THREE.Color(0x8c8e90);
    const padGrey = new THREE.Color(0x5b5853), oil = new THREE.Color(0x161311), oilTmp = new THREE.Color();
    const rnd = seeded(4);
    const oilSpots: [number, number, number][] = [];
    const ro = seeded(91);
    for (let i = 0; i < 16; i++) oilSpots.push([REFINERY.x + (ro() - 0.5) * 2 * REFINERY.hw, REFINERY.z + (ro() - 0.5) * 2 * REFINERY.hd, 4 + ro() * 9]);
    const burns: [number, number, number][] = [];
    for (let i = 0; i < 260; i++) burns.push([(rnd() - 0.5) * 2 * RIM_START, (rnd() - 0.5) * 2 * RIM_START, 4 + rnd() * 9]);

    /** Höhe setzen und Farbe berechnen, für das große Gelände und die feinen Berg-Flicken */
    const shade = (geo: THREE.BufferGeometry) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const h = heightAt(x, z);
        pos.setY(i, h);
        uv.setXY(i, 0.5 + x / size, 0.5 - z / size); // gleiche Sandstruktur überall
        const [gx, gz] = gradAt(x, z);
        const t = clamp((h + 6) / 14, 0, 1) * 0.7 + clamp(0.5 - (gx * 1.5 + gz * 1.0), 0, 1) * 0.3;
        tmp.copy(valley).lerp(crest, t);
        for (const [cx, cz, r] of CRATERS) {
          const q = Math.hypot(x / S - cx, z / S - cz) / r;
          if (q < 1.3) tmp.lerp(scorch, 0.8 * (1 - smooth(0.3, 1.3, q)));
        }
        for (const [bx, bz, br] of burns) {
          const q = Math.hypot(x - bx, z - bz) / br;
          if (q < 1) tmp.lerp(q < 0.6 ? scorch : ash, 0.5 * (1 - q));
        }
        // Graue Stadt: Betonstaub, Asphaltstraßen mit hellen Bordsteinkanten
        const ck = zoneAt(CITY, x, z);
        if (ck > 0) {
          tmp.lerp(cityGrey, ck * 0.92);
          const st = streetAt(x, z);
          const lx = x - CITY.x, lz = z - CITY.z;
          const edge = Math.min(Math.abs(Math.abs(lx - Math.round(lx / CITY_PITCH) * CITY_PITCH) - STREET_HALF - 1),
            Math.abs(Math.abs(lz - Math.round(lz / CITY_PITCH) * CITY_PITCH) - STREET_HALF - 1));
          if (edge < 1.2 && st < 0.5) tmp.lerp(curb, ck * 0.6);
          if (st > 0) tmp.lerp(asphalt, ck * st * 0.85);
        }
        // Raffinerie: ölgetränkter Beton, schwarze Lachen
        const rk = zoneAt(REFINERY, x, z);
        if (rk > 0) {
          tmp.lerp(padGrey, rk * 0.85);
          for (const [ox, oz, or] of oilSpots) {
            const q = Math.hypot(x - ox, z - oz) / or;
            if (q < 1) tmp.lerp(oilTmp.copy(oil), rk * 0.85 * (1 - smooth(0.5, 1, q)));
          }
        }
        // Bergflanken als Fels, die Straße als festgefahrene Piste
        const steep = Math.hypot(gx, gz);
        if (steep > 0.3) tmp.lerp(rockTmp.copy(rock).lerp(rockDark, 0.5 + 0.5 * Math.sin(h * 0.5)), smooth(0.3, 0.7, steep));
        const road = roadAt(x, z);
        if (road > 0) tmp.lerp(roadCol, road * 0.85);
        // Kanal: verwaschener grauer Beton, Sohle etwas dunkler mit Schlammstreifen
        const cn = canalAt(x, z);
        if (cn > 0.02) tmp.lerp(rockTmp.set(cn > 0.97 ? 0x77716a : 0x8a847b).lerp(rockDark, 0.12 + 0.1 * Math.sin(x * 0.07)), smooth(0.02, 0.4, cn) * 0.8);
        // Fels an den Randbergen, in Bändern geschichtet
        const m = mountainAt(x, z);
        if (m > 0.02) tmp.lerp(rockTmp.copy(rock).lerp(rockDark, 0.5 + 0.5 * Math.sin(h * 0.3)), smooth(0.05, 0.45, m));
        // Bergstraße rundum: festgefahrene Piste, auch durch den Fels
        const rr = ringRoadAt(x, z);
        if (rr > 0) tmp.lerp(roadCol, rr * 0.9);
        colors.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
    };

    // Sand: feine Körner und Windrippel als Normalenkarte (ca. 5 m je Kachel),
    // darüber großflächige Verwitterung im Shader, damit sich die Kacheln nicht sichtbar wiederholen
    const sand = sandTextures();
    sand.map.repeat.set(size / 5, size / 5);
    sand.normalMap.repeat.copy(sand.map.repeat);
    const mat = weathered(new THREE.MeshStandardMaterial({
      color: 0xffffff, map: sand.map, normalMap: sand.normalMap, normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.97, metalness: 0, vertexColors: true,
    }), { scale: 9, tint: 0.3, bump: 0.25, dirt: 0x3e3a35 });

    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    shade(geo);
    // Unter den Bergen ein Loch lassen: dort liegen feinere Flicken, damit die Straße saubere Kanten hat
    const pos = geo.attributes.position as THREE.BufferAttribute;
    // ebenso an den Einfahrten in die Unterwelt (Graben mit scharfen Kanten)
    const portals = portalInfo().map((p) => ({ x0: p.x - p.hw - 12, x1: p.x + p.hw + 12, z0: p.z0 - 8, z1: p.z1 + 8 }));
    const inside = (i: number) => MOUNTAINS.some((m) => Math.abs(pos.getX(i) - m.x) < m.R + 10 && Math.abs(pos.getZ(i) - m.z) < m.R + 10) ||
      portals.some((b) => pos.getX(i) > b.x0 + 3 && pos.getX(i) < b.x1 - 3 && pos.getZ(i) > b.z0 + 3 && pos.getZ(i) < b.z1 - 3);
    const idx = geo.index!.array;
    const keep: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      if (inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2])) continue;
      keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    geo.setIndex(keep);
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);

    for (const b of portals) {
      const w = b.x1 - b.x0, d = b.z1 - b.z0;
      const pg = new THREE.PlaneGeometry(w, d, Math.round(w / 0.6), Math.round(d / 0.6));
      pg.rotateX(-Math.PI / 2);
      pg.translate((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
      shade(pg);
      // die Kante zwischen offenem Graben und Gelände über dem Tunnel weglassen: dort steht das Portal
      const pp = pg.attributes.position as THREE.BufferAttribute;
      const pi = pg.index!.array, keepP: number[] = [];
      for (let i = 0; i < pi.length; i += 3) {
        const v = [pi[i], pi[i + 1], pi[i + 2]];
        if (portalSeam(v.map((k) => pp.getX(k)), v.map((k) => pp.getZ(k)))) continue;
        keepP.push(v[0], v[1], v[2]);
      }
      pg.setIndex(keepP);
      const patch = new THREE.Mesh(pg, mat);
      patch.receiveShadow = true;
      patch.castShadow = true;
      this.group.add(patch);
    }
    for (const m of MOUNTAINS) {
      const ps = (m.R + 14) * 2;
      const pg = new THREE.PlaneGeometry(ps, ps, Math.round(ps / 0.8), Math.round(ps / 0.8));
      pg.rotateX(-Math.PI / 2);
      pg.translate(m.x, 0, m.z);
      shade(pg);
      const patch = new THREE.Mesh(pg, mat);
      patch.receiveShadow = true;
      patch.castShadow = true;
      this.group.add(patch);
    }
  }

  private buildWindTurbine(x: number, z: number) {
    this.turbinePos.set(x, 0, z);
    const base = groundUnder(x, z, 8, 8);
    const g = new THREE.Group();
    g.position.set(x, base, z);
    // Fundament, tief in den Boden gesetzt
    const found = mesh(new THREE.CylinderGeometry(5, 5.6, 4, 12), 0x6e6a64);
    found.position.y = -1.2;
    g.add(found);
    // Turm in Segmenten, eines mit Brandspuren
    const H = 46;
    for (let i = 0; i < 4; i++) {
      const r0 = 2.3 - i * 0.22, r1 = 2.3 - (i + 1) * 0.22;
      const seg = mesh(new THREE.CylinderGeometry(r1, r0, H / 4, 16), i === 1 ? 0x5f5a54 : 0xb9b4ab);
      seg.position.y = 0.8 + (i + 0.5) * (H / 4);
      g.add(seg);
    }
    for (let i = 0; i < 6; i++) {
      const streak = mesh(new THREE.BoxGeometry(0.3, 6 + i * 2, 0.1), 0x6b4a35, { edges: false });
      const a = i * 1.1;
      streak.position.set(Math.cos(a) * 1.95, H * 0.55 - i, Math.sin(a) * 1.95);
      streak.rotation.y = -a + Math.PI / 2;
      g.add(streak);
    }
    // Gondel, etwas abgesackt
    const nacelle = new THREE.Group();
    nacelle.position.y = H + 1.5;
    nacelle.rotation.set(0.12, 0.6, 0.05);
    const housing = mesh(new THREE.BoxGeometry(3.2, 3.2, 8), 0xa9a49b);
    housing.position.z = -1;
    nacelle.add(housing);
    const hole = mesh(new THREE.BoxGeometry(1.6, 1.8, 3), 0x1e1b18, { edges: false });
    hole.position.set(1.0, 0.8, -2);
    nacelle.add(hole);
    const hub = mesh(new THREE.SphereGeometry(1.6, 12, 8), 0x8f8a82);
    hub.position.z = 3.3;
    nacelle.add(hub);
    // Rotor: ein verbogener Flügel, ein abgebrochener Stumpf
    this.rotor.position.z = 3.6;
    const blade = (len: number, bend: number) => {
      const b = new THREE.Group();
      const a = mesh(new THREE.BoxGeometry(1.4, len * 0.55, 0.3), 0xd8d3c8);
      a.position.y = len * 0.275;
      b.add(a);
      const tip = mesh(new THREE.BoxGeometry(1.0, len * 0.45, 0.25), 0xd8d3c8);
      tip.position.y = len * 0.55;
      tip.rotation.z = bend;
      tip.geometry.translate(0, len * 0.225, 0);
      b.add(tip);
      return b;
    };
    const b1 = blade(20, 0.5);
    this.rotor.add(b1);
    const b2 = blade(18, -0.25);
    b2.rotation.z = (Math.PI * 2) / 3;
    this.rotor.add(b2);
    const stub = mesh(new THREE.BoxGeometry(1.4, 3.5, 0.3), 0xd8d3c8);
    stub.position.set(Math.cos(Math.PI / 6 + Math.PI) * -1.75, Math.sin(Math.PI / 6 + Math.PI) * -1.75, 0);
    stub.rotation.z = (Math.PI * 4) / 3;
    this.rotor.add(stub);
    nacelle.add(this.rotor);
    g.add(nacelle);
    this.group.add(g);
    this.solids.push(circleSolid(x, z, 4.2, H));

    // Der abgerissene Flügel liegt quer im Sand, halb eingegraben
    const fx = x - 16, fz = z + 10, rot = 0.7;
    const fallen = mesh(new THREE.BoxGeometry(1.6, 0.5, 26), 0xd8d3c8);
    fallen.position.set(fx, groundUnder(fx, fz, 2, 26, rot) + 0.1, fz);
    fallen.rotation.set(0.04, rot, 0.25);
    this.group.add(fallen);
    for (const k of [-10, -3.5, 3, 9.5]) {
      this.solids.push(circleSolid(fx + Math.sin(rot) * k, fz + Math.cos(rot) * k, 1.3, 1.2));
    }
    // Trümmerteile rund um den Fuß
    const rnd = seeded(31);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, d = 7 + rnd() * 12;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const w = 0.6 + rnd() * 1.8;
      const chunk = mesh(new THREE.BoxGeometry(w, 0.3 + rnd() * 0.6, 0.6 + rnd() * 2), rnd() < 0.5 ? 0xb9b4ab : 0x6b4a35);
      chunk.position.set(px, heightAt(px, pz) + 0.1, pz);
      chunk.rotation.set(rnd() * 0.5, rnd() * 3, rnd() * 0.5);
      this.group.add(chunk);
    }
  }


  /** Deckungen in der Spielfläche: dunkelgraue Häuserruinen und Mauerreste */
  private buildCover() {
    const rnd = seeded(77);
    const placed: [number, number][] = [];
    const free = (x: number, z: number, pad: number) => {
      const lim = RIM_START - 14;
      if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
      for (const [tx, tz] of this.towerSpots) if (Math.hypot(x - tx, z - tz) < 22 + pad) return false;
      for (const [tx, tz] of this.tankSpots) if (Math.hypot(x - tx, z - tz) < 26 + pad) return false;
      for (const m of MOUNTAINS) if (Math.hypot(x - m.x, z - m.z) < m.R + 16 + pad) return false;
      for (const [sx, sz] of this.spawnPoints) if (Math.hypot(x - sx, z - sz) < 14 + pad) return false;
      for (const [cx, cz] of this.cratePoints) if (Math.hypot(x - cx, z - cz) < 6 + pad) return false;
      if (Math.hypot(x - 68 * S, z + 44 * S) < 30 + pad) return false; // Windrad
      for (const zn of ZONES) if (zoneAt(zn, x, z) > 0.01) return false; // Stadt und Raffinerie haben eigene Ruinen
      if (Math.abs(x - oldRoadX(z)) < OLD_ROAD_HALF + 12 + pad) return false; // alte Straße bleibt frei
      if (Math.abs(z - canalZ(x)) < CANAL_TOP + RAMP_LEN + 6 + pad) return false; // Kanal und Schanzen frei
      if (ringQuery(x, z).d < RING_HALF + 12 + pad) return false; // Auffahrten zur Bergstraße
      if (inPortal(x, z, 14 + pad)) return false; // Einfahrten in die Unterwelt
      if (Math.hypot(x - PLANE.x, z - PLANE.z) < 42 + pad) return false; // Flugzeugwrack
      if (Math.hypot(x - NUKE.x, z - NUKE.z) < 85 + pad) return false; // Kraftwerksruine
      for (const [px, pz] of placed) if (Math.hypot(x - px, z - pz) < 18 + pad) return false;
      return true;
    };
    // Kleine Deckungsgruppen nahe jedem Turm, damit man sich heranarbeiten kann
    const anchors: [number, number, number][] = [];
    for (const [tx, tz] of this.towerSpots) {
      for (let k = 0; k < 3; k++) {
        const a = rnd() * Math.PI * 2, d = 26 + rnd() * 12;
        anchors.push([tx + Math.cos(a) * d, tz + Math.sin(a) * d, Math.atan2(tx - (tx + Math.cos(a) * d), tz - (tz + Math.sin(a) * d)) + Math.PI / 2]);
      }
    }
    for (let i = 0; i < 200; i++) anchors.push([(rnd() - 0.5) * 2 * (RIM_START - 16), (rnd() - 0.5) * 2 * (RIM_START - 16), rnd() * Math.PI]);
    const concrete = [0x6e6a64, 0x5c5853, 0x7d776e, 0x4f4b47];
    let k = 0;
    for (const [x, z, rot] of anchors) {
      if (!free(x, z, 0)) continue;
      placed.push([x, z]);
      const color = concrete[Math.floor(rnd() * concrete.length)];
      // nur noch Wracks; die braunen Mauer- und Häuserruinen hat der Nutzer entfernt
      if (k++ % 5 === 4) this.wreck(x, z, rot, rnd);
      void color;
    }
  }

  /** Box-Deckung: Modell auf den tiefsten Bodenpunkt stellen und Kollision anlegen */
  private placeBox(obj: THREE.Object3D, x: number, z: number, w: number, d: number, h: number, rot: number) {
    const y = groundUnder(x, z, w, d, rot);
    obj.position.set(x, y, z);
    obj.rotation.y = rot;
    this.group.add(obj);
    this.solids.push({ kind: 'box', x, z, r: 0, hw: w / 2, hd: d / 2, rot, y: y - 0.5, h: h + 0.5 });
  }

  /** Ausgebranntes Panzer- oder Lasterwrack als Deckung */
  private wreck(x: number, z: number, rot: number, rnd: () => number) {
    const g = new THREE.Group();
    const rust = rnd() < 0.5 ? 0x4a3226 : 0x3d3a35;
    const hull = mesh(new THREE.BoxGeometry(3.2, 1.6, 6), rust);
    hull.position.y = 0.6;
    g.add(hull);
    if (rnd() < 0.5) {
      const turret = mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.9, 8), rust);
      turret.position.set(0, 1.85, -0.3);
      g.add(turret);
      const barrel = mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.5, 6), 0x2a2420);
      barrel.rotation.x = Math.PI / 2 - 0.3;
      barrel.position.set(0, 2.3, 2);
      g.add(barrel);
    } else {
      const cab = mesh(new THREE.BoxGeometry(2.8, 1.0, 2.4), rust);
      cab.position.set(0, 1.9, 0.6);
      g.add(cab);
    }
    this.placeBox(g, x, z, 3.2, 6, 2.3, rot);
  }

  /** Abgestürzter Transportflieger: Mittelteil des Rumpfs zum Durchfahren, Bug und Heck abgebrochen, Flügel im Sand */
  private buildPlaneWreck() {
    const { x: px, z: pz, rot } = PLANE;
    const c = Math.cos(rot), s = Math.sin(rot);
    /** lokale Koordinaten (lx quer, lz längs) in Weltkoordinaten */
    const W = (lx: number, lz: number): [number, number] => [px + lx * c + lz * s, pz - lx * s + lz * c];
    const skin = new THREE.MeshStandardMaterial({ color: 0x9aa08c, roughness: 0.7, metalness: 0.35, side: THREE.DoubleSide });
    const skinDark = new THREE.MeshStandardMaterial({ color: 0x4c4f45, roughness: 0.8, metalness: 0.4, side: THREE.DoubleSide });
    const burnt = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.95, metalness: 0.2, side: THREE.DoubleSide });
    const R = 4.3, sink = 1.3;
    const base = groundUnder(px, pz, 8, 40, rot);
    const g = new THREE.Group();
    g.position.set(px, base, pz);
    g.rotation.y = rot;
    this.group.add(g);
    const tube = (len: number, z: number, mat: THREE.Material, tilt = 0, roll = 0) => {
      const m = mesh(new THREE.CylinderGeometry(R, R, len, 28, 6, true), mat);
      m.rotation.set(Math.PI / 2 + tilt, 0, roll, 'ZXY');
      m.position.set(0, R - sink, z);
      g.add(m);
      // Spanten innen
      for (let k = -len / 2 + 1.5; k < len / 2; k += 3) {
        const ring = mesh(new THREE.TorusGeometry(R - 0.12, 0.12, 6, 28, Math.PI * 1.25), skinDark);
        ring.rotation.z = -Math.PI * 0.125 + roll;
        ring.position.set(0, R - sink, z + k);
        g.add(ring);
      }
      return m;
    };
    // Mittelteil, 18 m lang, an beiden Enden aufgerissen: hier fährt man durch
    tube(18, 0, skin);
    // Fensterreihe und Rumpfnummer-Streifen
    for (const sx of [-1, 1]) {
      for (let k = -7; k <= 7; k += 2.2) {
        const win = mesh(new THREE.BoxGeometry(0.1, 0.45, 0.6), 0x1a1c1e);
        win.position.set(sx * (R - 0.02) * Math.cos(0.45), R - sink + R * Math.sin(0.45), k);
        win.rotation.z = sx * 0.45;
        g.add(win);
      }
    }
    // Brandspuren innen am Boden: verkohlte Kisten und Sitzreihen an der Wand
    for (const sx of [-1, 1]) for (let k = -6; k <= 6; k += 2) {
      const seat = mesh(new THREE.BoxGeometry(0.6, 0.5, 1.6), burnt);
      seat.position.set(sx * 3.3, R - sink - 2.5, k);
      seat.rotation.z = sx * -0.4;
      g.add(seat);
    }
    // Heckteil: abgeknickt, mit Seitenleitwerk und Höhenruder
    const tail = new THREE.Group();
    tail.position.set(0.6, 0, -14.5);
    tail.rotation.set(0.06, 0.18, 0.1);
    g.add(tail);
    const tailTube = mesh(new THREE.CylinderGeometry(R * 0.55, R, 10, 24, 1, true), skin);
    tailTube.rotation.x = Math.PI / 2;
    tailTube.position.set(0, R - sink + 0.6, -5);
    tail.add(tailTube);
    const cap = mesh(new THREE.CircleGeometry(R * 0.55, 24), skinDark);
    cap.position.set(0, R - sink + 0.6, -10);
    cap.rotation.y = Math.PI;
    tail.add(cap);
    const fin = mesh(new THREE.BoxGeometry(0.35, 7, 5), skin);
    fin.position.set(0, R - sink + 5.5, -8.5);
    fin.rotation.x = -0.35;
    tail.add(fin);
    const stab = mesh(new THREE.BoxGeometry(12, 0.3, 3), skin);
    stab.position.set(0, R - sink + 2.4, -9);
    stab.rotation.z = 0.12;
    tail.add(stab);
    // Bug: abgerissen, schräg im Sand, mit Cockpitfenstern
    const nose = new THREE.Group();
    nose.position.set(-3, 0, 15.5);
    nose.rotation.set(-0.08, -0.5, -0.2);
    g.add(nose);
    const noseTube = mesh(new THREE.CylinderGeometry(R * 0.5, R, 7, 24, 1, true), skin);
    noseTube.rotation.x = Math.PI / 2;
    noseTube.position.set(0, R - sink - 0.3, 3.5);
    nose.add(noseTube);
    const tip = mesh(new THREE.SphereGeometry(R * 0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0, R - sink - 0.3, 7);
    nose.add(tip);
    for (const sx of [-1, 0, 1]) {
      const cw = mesh(new THREE.BoxGeometry(0.9, 0.5, 0.1), 0x15181a);
      cw.position.set(sx * 0.95, R - sink + 1.4, 6.3);
      cw.rotation.set(-0.6, sx * 0.4, 0);
      nose.add(cw);
    }
    // Flügel: rechter steckt schräg im Sand, linker ist abgebrochen und liegt daneben
    const wing = (sx: number, lx: number, lz: number, rz: number, ry: number, broken: boolean) => {
      const w = new THREE.Group();
      w.position.set(lx, R - sink + 2.2, lz);
      w.rotation.set(0, ry, rz);
      g.add(w);
      const span = broken ? 12 : 17;
      const plate = mesh(new THREE.BoxGeometry(span, 0.45, 4.2), skin);
      plate.position.x = sx * span / 2;
      w.add(plate);
      // zwei Propellertriebwerke unter dem Flügel, eins ausgebrannt
      for (const e of broken ? [6] : [5, 10.5]) {
        const eng = mesh(new THREE.CylinderGeometry(0.9, 1.0, 4, 14), e === 10.5 ? burnt : skinDark);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(sx * e, -0.7, 0.8);
        w.add(eng);
        for (let b = 0; b < 4; b++) {
          const blade = mesh(new THREE.BoxGeometry(0.25, 2.6, 0.08), 0x2c2a27);
          blade.position.set(sx * e, -0.7, 2.9);
          blade.rotation.z = b * Math.PI / 2 + 0.3 + (b === 1 ? 0.5 : 0);
          w.add(blade);
        }
      }
      return w;
    };
    wing(1, R - 0.6, 1, -0.16, 0, false);
    const lw = wing(-1, -R - 6, 3, 0.05, 0.5, true);
    lw.position.y = 0.2 - sink + 1;
    // Trümmer im Sand
    const rnd = seeded(4711);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, d = 10 + rnd() * 18;
      const p = mesh(new THREE.BoxGeometry(0.6 + rnd() * 2, 0.15, 0.6 + rnd() * 2.5), rnd() < 0.4 ? burnt : skin);
      p.position.set(Math.cos(a) * d, 0.05 + rnd() * 0.2, Math.sin(a) * d);
      p.rotation.set(rnd() * 0.4, rnd() * 3, rnd() * 0.4);
      g.add(p);
    }
    this.addSmokeColumn(...W(9, 4), base + 2, seeded(99));
    // Kollision: Rumpfwände links und rechts des Durchgangs, Heck, Bug, Flügel und Triebwerke
    const box = (lx: number, lz: number, hw: number, hd: number, h: number, ry = 0) => {
      const [x, z] = W(lx, lz);
      this.solids.push({ kind: 'box', x, z, r: 0, hw, hd, rot: rot + ry, y: base - 0.5, h });
    };
    const wallX = Math.sqrt(R * R - (R - sink) ** 2) + 0.2;
    box(-wallX - 0.6, 0, 0.6, 9, 7.5);
    box(wallX + 0.6, 0, 0.6, 9, 7.5);
    box(0.6, -19, R * 0.8, 5.5, 8);
    box(-3.2, 19, R * 0.8, 3.8, 5, -0.5);
    box(R + 8.5, 1, 7.5, 2.2, 3.2);
    box(-R - 10, 6.5, 6, 2.5, 2.5, 0.5);
  }

  /** Betonauskleidung des Kanals: durchgehend gegossener Beton auf Sohle und Böschungen, Schmutz- und Rissspuren */
  private buildCanalLining() {
    // Betontextur zur Laufzeit malen: grauer Guss, Flecken, feine Risse
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g = cv.getContext('2d')!;
    const rnd = seeded(808);
    g.fillStyle = '#9a958c';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      const v = 120 + Math.floor(rnd() * 60);
      g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.25)`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(70,60,48,${0.05 + rnd() * 0.08})`;
      g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 40, 6 + rnd() * 20, rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = 'rgba(40,36,32,0.55)'; g.lineWidth = 2;
    g.strokeStyle = 'rgba(40,36,32,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); let x = rnd() * 256, y = rnd() * 256; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); }
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, color: 0xd8d2c8 });
    const PANEL = 11; // gegossener Beton: keine Fugen, die Textur wiederholt sich nur alle 11 m
    const stepX = 2, stepD = 1;
    const lim = RIM_START + 40;
    const nd = Math.round((CANAL_TOP * 2) / stepD) + 1;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let col = 0;
    for (let x = -lim; x <= lim; x += stepX, col++) {
      const cz = canalZ(x);
      for (let j = 0; j < nd; j++) {
        const d = -CANAL_TOP + j * stepD;
        const z = cz + d;
        pos.push(x, heightAt(x, z) + 0.06, z);
        uv.push(x / PANEL, d / PANEL);
      }
    }
    for (let c = 0; c + 1 < col; c++) {
      const xa = -lim + c * stepX;
      if (canalFade(xa) < 0.995 || canalFade(xa + stepX) < 0.995) continue; // vor den Randbergen endet die Auskleidung
      for (let j = 0; j + 1 < nd; j++) {
        const a = c * nd + j, b = a + nd;
        if (inPortal(xa + 1, canalZ(xa) - CANAL_TOP + j + 0.5, 2.5)) continue; // Einfahrt in die Unterwelt: eigener Boden
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const lining = new THREE.Mesh(geo, mat);
    lining.receiveShadow = true;
    this.group.add(lining);
    // Oberkante: Betonbord an beiden Ufern
    const kerbMat = new THREE.MeshStandardMaterial({ color: 0x8c877e, roughness: 0.9 });
    for (const side of [-1, 1]) {
      const kp: number[] = [], ki: number[] = [];
      let n = 0;
      for (let x = -lim; x <= lim; x += stepX, n++) {
        const z = canalZ(x) + side * CANAL_TOP, y = heightAt(x, z);
        kp.push(x, y - 0.2, z, x, y + 0.25, z, x, y + 0.25, z + side * 0.8, x, y - 0.2, z + side * 0.8);
      }
      for (let c = 0; c + 1 < n; c++) {
        const xa = -lim + c * stepX;
        if (canalFade(xa) < 0.995 || canalFade(xa + stepX) < 0.995) continue;
        // Rampen schneiden die Kante nicht: dort liegt die Schanze
        if (RAMPS.some(([rx, s]) => s === side && Math.abs(xa - rx) < RAMP_HALF + 2)) continue;
        if (inPortal(xa + 1, canalZ(xa) + side * CANAL_TOP, 3)) continue;
        const a = c * 4, b = a + 4;
        for (let f = 0; f < 3; f++) ki.push(a + f, b + f, a + f + 1, a + f + 1, b + f, b + f + 1);
      }
      const kg = new THREE.BufferGeometry();
      kg.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3));
      kg.setIndex(ki);
      kg.computeVertexNormals();
      const kerb = new THREE.Mesh(kg, kerbMat);
      kerb.castShadow = kerb.receiveShadow = true;
      (kerbMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      this.group.add(kerb);
    }
  }

  /** Tunnel der Bergstraße: gemauerte Röhre über der Fahrbahn, mit Lampen; in Stücken, damit die Kamera
   *  das Stück über dem Auto ausblenden kann */
  tunnelChunks: { mesh: THREE.Object3D; x: number; z: number }[] = [];
  private buildRingTunnels() {
    const wall = new THREE.MeshStandardMaterial({ color: 0x6a645c, roughness: 0.95, side: THREE.DoubleSide });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x5a4c40, roughness: 1 });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffd890 });
    const R = RING_HALF + 1.5, H = 8;
    for (const L of ringLines()) {
      let i = 0;
      while (i < L.length) {
        if (!L[i].tunnel) { i++; continue; }
        let j = i;
        while (j + 1 < L.length && L[j + 1].tunnel) j++;
        // Portal etwas vor den Tunnel ziehen
        const a = Math.max(0, i - 2), b = Math.min(L.length - 1, j + 2);
        for (let c0 = a; c0 < b; c0 += 6) {
          const c1 = Math.min(b, c0 + 6);
          const pos: number[] = [], idx: number[] = [], rpos: number[] = [];
          const ARC = 10;
          for (let k = c0; k <= c1; k++) {
            const p = L[k], q = L[Math.min(L.length - 1, k + 1)], o = L[Math.max(0, k - 1)];
            const tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1;
            const nx = tz / tl, nz = -tx / tl;
            for (let s = 0; s <= ARC; s++) {
              const ang = (s / ARC) * Math.PI;
              const lx = Math.cos(ang) * R, ly = Math.sin(ang) * H;
              pos.push(p.x + nx * lx, p.e + ly - 0.3, p.z + nz * lx);
              rpos.push(p.x + nx * lx * 1.35, p.e + ly * 1.25 + 0.5, p.z + nz * lx * 1.35);
            }
          }
          const rows = c1 - c0 + 1;
          for (let r = 0; r + 1 < rows; r++) for (let s = 0; s < ARC; s++) {
            const A = r * (ARC + 1) + s, B = A + ARC + 1;
            idx.push(A, B, A + 1, A + 1, B, B + 1);
          }
          const g = new THREE.Group();
          for (const [pp, mat, inward] of [[pos, wall, true], [rpos, rockMat, false]] as const) {
            // einseitig: die Innenwand sieht man nur von innen, den Fels nur von außen
            // (sonst steckt die Kamera zwischen beiden Schalen und alles wird dunkel)
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            const ny = (geo.attributes.normal as THREE.BufferAttribute).getY(ARC / 2);
            if ((ny > 0) === inward) {
              const flipped: number[] = [];
              for (let q = 0; q < idx.length; q += 3) flipped.push(idx[q], idx[q + 2], idx[q + 1]);
              geo.setIndex(flipped);
              geo.computeVertexNormals();
            }
            const m = new THREE.Mesh(geo, mat);
            m.castShadow = m.receiveShadow = true;
            g.add(m);
          }
          // Lampen an der Decke
          for (let k = c0; k <= c1; k += 3) {
            const p = L[k];
            const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.15, 1.6), lamp);
            l.position.set(p.x, p.e + H - 0.5, p.z);
            g.add(l);
          }
          this.group.add(g);
          const mid = L[Math.round((c0 + c1) / 2)];
          this.tunnelChunks.push({ mesh: g, x: mid.x, z: mid.z });
        }
        i = j + 1;
      }
    }
  }
  /** Tunnelstücke direkt über dem Spieler ausblenden, damit man das Auto im Tunnel sieht */
  updateTunnels(px: number, pz: number, cx: number, cy: number, cz: number) {
    // nur ausblenden, wenn die Kamera über der Tunneldecke steht; von innen sieht man die Röhre
    const rq = ringQuery(cx, cz);
    const above = rq.d > RING_HALF + 2 || cy > rq.e + 7.2;
    for (const c of this.tunnelChunks) c.mesh.visible = !above || (Math.hypot(c.x - px, c.z - pz) > 28 && Math.hypot(c.x - cx, c.z - cz) > 20);
  }

  /** Sprungschanzen am Kanalrand: Holzbohlen auf einem Stahlgerüst, folgt genau der Rampe im Gelände */
  private buildRamps() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9, metalness: 0 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.5, metalness: 0.8 });
    const stripe = new THREE.MeshStandardMaterial({ color: 0xe8b21a, roughness: 0.6 });
    for (const [rx, side] of RAMPS) {
      // Bohlen quer zur Fahrtrichtung, jede auf ihrer Höhe
      const n = 20;
      for (let i = 0; i < n; i++) {
        const d = CANAL_TOP + RAMP_LEN - (i + 0.5) * (RAMP_LEN / n);
        const z = canalZ(rx) + d * side;
        const y = heightAt(rx, z);
        const plank = mesh(new THREE.BoxGeometry(RAMP_HALF * 2, 0.16, RAMP_LEN / n - 0.08), i === n - 1 ? stripe : wood);
        plank.position.set(rx, y + 0.06, z);
        plank.rotation.x = side * Math.atan(RAMP_H / RAMP_LEN);
        this.group.add(plank);
      }
      // Kante: gelb-schwarz gestreift, darunter Stahlstützen bis in die Böschung
      const lipZ = canalZ(rx) + CANAL_TOP * side, lipY = heightAt(rx, lipZ - side * 0.3);
      for (const sx of [-1, 1]) {
        const post = mesh(new THREE.CylinderGeometry(0.22, 0.22, RAMP_H + 3, 8), steel);
        post.position.set(rx + sx * (RAMP_HALF - 0.4), lipY - (RAMP_H + 3) / 2, lipZ - side * 0.4);
        this.group.add(post);
        const rail = mesh(new THREE.BoxGeometry(0.25, 0.5, RAMP_LEN), steel);
        rail.position.set(rx + sx * (RAMP_HALF + 0.1), heightAt(rx, lipZ + side * RAMP_LEN / 2) + 0.1, lipZ + side * RAMP_LEN / 2);
        rail.rotation.x = side * Math.atan(RAMP_H / RAMP_LEN);
        this.group.add(rail);
      }
      const beam = mesh(new THREE.BoxGeometry(RAMP_HALF * 2, 0.4, 0.4), steel);
      beam.position.set(rx, lipY - 0.3, lipZ - side * 0.4);
      this.group.add(beam);
    }
  }

  /** Graue Ruinenstadt und verfallene Ölraffinerie (siehe ruins.ts) */
  private buildZones() {
    const ctx: RuinCtx = {
      group: this.group,
      solids: this.solids,
      keepFree: [...this.cratePoints, ...this.spawnPoints, ...this.tankSpots, ...this.towerSpots.map(([x, z]) => [x, z] as [number, number])],
      smoke: (x, z, y) => this.addSmokeColumn(x, z, y, seeded(Math.round(x * 7 + z))),
    };
    buildCity(ctx);
    buildOldRoad(ctx);
    this.flame = buildRefinery(ctx);
    if (this.flame) { this.flame.updateWorldMatrix(true, false); this.fireSpots.push(this.flame.getWorldPosition(new THREE.Vector3())); }
  }

  private flame: THREE.Object3D | null = null;
  /** Brandstellen und Windrad für die Umgebungsgeräusche */
  private fireSpots: THREE.Vector3[] = [];
  private turbinePos = new THREE.Vector3();

  /** wie nah ist ein Punkt an Feuer und Windrad (je 0..1) */
  ambientAt(x: number, z: number) {
    let fire = 0;
    for (const f of this.fireSpots) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < 80) fire = Math.max(fire, (1 - d / 80) ** 2);
    }
    const dt = Math.hypot(this.turbinePos.x - x, this.turbinePos.z - z);
    return { fire, turbine: dt < 100 ? 1 - dt / 100 : 0 };
  }

  /** Eine einzelne Rauchsäule über einem Punkt */
  /**
   * Kraftwerksruine: zwei Kühltürme (einer mit abgebrochener Krone, einer halb eingestürzt, beide mit Einfahrt
   * zum Hineinfahren), ein Reaktorgebäude mit aufgerissener Kuppel, eine Turbinenhalle ohne Dach, Schornstein und Rohre.
   */
  private buildNuclear() {
    const { x: NX, z: NZ, rot } = NUKE;
    const c = Math.cos(rot), sn = Math.sin(rot);
    const W = (lx: number, lz: number): [number, number] => [NX + lx * c + lz * sn, NZ - lx * sn + lz * c];
    const rnd = seeded(1986);
    const tex = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#8a8780'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2000; i++) { const v = 100 + rnd() * 60; g.fillStyle = `rgba(${v},${v - 3},${v - 8},0.15)`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
      for (let i = 0; i < 40; i++) { const x = rnd() * 256; g.fillStyle = `rgba(40,34,28,${0.1 + rnd() * 0.2})`; g.fillRect(x, 0, 1 + rnd() * 4, 60 + rnd() * 196); }
      for (let y = 0; y < 256; y += 32) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y, 256, 2); }
      const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const conc = new THREE.MeshStandardMaterial({ map: tex, color: 0xc8c4bc, roughness: 0.95, side: THREE.DoubleSide });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 });
    const rust = new THREE.MeshStandardMaterial({ color: 0x6a3e24, roughness: 0.9, metalness: 0.3 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x5a5c5e, roughness: 0.6, metalness: 0.6 });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, lx: number, y: number, lz: number, ry = 0) => {
      const o = new THREE.Mesh(geo, m);
      const [x, z] = W(lx, lz);
      o.position.set(x, y, z); o.rotation.y = rot + ry;
      o.castShadow = true; o.receiveShadow = true;
      this.group.add(o);
      return o;
    };
    const boxSolid = (lx: number, lz: number, hw: number, hd: number, y: number, h: number, ry = 0) => {
      const [x, z] = W(lx, lz);
      this.solids.push({ kind: 'box', x, z, r: 0, hw, hd, rot: rot + ry, y, h });
    };
    // ---- Kühltürme ----
    const tower = (lx: number, lz: number, H: number, broken: number, gapAng: number) => {
      const [wx, wz] = W(lx, lz);
      const base = groundUnder(wx, wz, 30, 30) - 1;
      const Rb = 22, Rw = 14, Rt = 16, waistH = H * 0.72;
      const prof = (y: number) => { const t = y / H; return y < waistH ? Rb + (Rw - Rb) * Math.sin((y / waistH) * Math.PI / 2) : Rw + (Rt - Rw) * ((y - waistH) / (H - waistH)) ** 2; };
      // Schale aus Segmenten; unten eine Lücke als Einfahrt, oben gezackt abgebrochen
      const SEG = 48, ROWS = 24;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const topAt: number[] = [];
      for (let i = 0; i <= SEG; i++) topAt.push(H - broken * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))) - rnd() * 2);
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        for (let j = 0; j <= ROWS; j++) {
          const y = (j / ROWS) * topAt[i];
          const rr = prof(y);
          pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
          uv.push((i / SEG) * 12, y / 8);
        }
      }
      const inGap = (a: number) => { const d = Math.atan2(Math.sin(a - gapAng), Math.cos(a - gapAng)); return Math.abs(d) < 0.32; };
      for (let i = 0; i < SEG; i++) {
        const a = ((i + 0.5) / SEG) * Math.PI * 2;
        for (let j = 0; j < ROWS; j++) {
          if (inGap(a) && j < Math.round(ROWS * 10 / H)) continue; // Einfahrt, 10 m hoch
          const A = i * (ROWS + 1) + j, B = A + ROWS + 1;
          idx.push(A, A + 1, B, B, A + 1, B + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      const shell = new THREE.Mesh(geo, conc);
      shell.position.set(wx, base, wz); shell.castShadow = true; shell.receiveShadow = true;
      this.group.add(shell);
      // Stützen am Fuß (die schräg stehenden Beine) und ein Ring
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        if (inGap(a)) continue;
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4, 0.8), dark);
        leg.position.set(wx + Math.cos(a) * (Rb + 0.3), base + 2, wz + Math.sin(a) * (Rb + 0.3));
        leg.rotation.set(0.3 * Math.sin(k), 0, 0.3 * Math.cos(k));
        this.group.add(leg);
      }
      // Wand als Hindernis (Kreis aus Blöcken, die Einfahrt bleibt frei)
      for (let k = 0; k < 40; k++) {
        const a = ((k + 0.5) / 40) * Math.PI * 2;
        if (inGap(a)) continue;
        this.solids.push({ kind: 'box', x: wx + Math.cos(a) * Rb, z: wz + Math.sin(a) * Rb, r: 0, hw: 1.2, hd: 2, rot: -a, y: base, h: H });
      }
      // Trümmer im Inneren
      for (let k = 0; k < 9; k++) {
        const a = rnd() * Math.PI * 2, d = rnd() * Rb * 0.6;
        const x = wx + Math.cos(a) * d, z = wz + Math.sin(a) * d, s = 1.5 + rnd() * 3;
        const b = new THREE.Mesh(new THREE.BoxGeometry(s * 1.6, s * 0.6, s), conc);
        b.position.set(x, heightAt(x, z) + s * 0.2, z); b.rotation.set(rnd(), rnd() * 3, rnd() * 0.5);
        b.castShadow = true; this.group.add(b);
        if (s > 3) this.solids.push({ kind: 'circle', x, z, r: s * 0.6, hw: 0, hd: 0, rot: 0, y: heightAt(x, z) - 0.5, h: s * 0.6 + 0.5 });
      }
      // Dampf aus dem intakteren Turm: dünne Rauchsäule
      if (broken < 15) this.addSmokeColumn(wx, wz, base + H - 4, seeded(Math.round(wx)));
    };
    tower(-42, -30, 58, 9, rot + Math.PI * 0.5);
    tower(18, -48, 48, 22, rot + Math.PI * 0.6);
    // ---- Reaktorgebäude: Zylinder mit aufgerissener Kuppel ----
    {
      const [rx, rz] = W(30, 22);
      const y0 = groundUnder(rx, rz, 30, 30) - 0.5;
      const R = 13;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 22, 32, 1, true), conc);
      cyl.position.set(rx, y0 + 11, rz); cyl.castShadow = true; this.group.add(cyl);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 12, 0.9, Math.PI * 2 - 1.6, 0, Math.PI / 2), conc);
      dome.position.set(rx, y0 + 22, rz); dome.castShadow = true; this.group.add(dome);
      // verbogene Stahlträger, die aus dem Loch ragen
      for (let k = 0; k < 6; k++) {
        const g = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9 + rnd() * 6, 0.4), rust);
        g.position.set(rx + Math.cos(0.9 + k * 0.25) * R * 0.7, y0 + 24, rz + Math.sin(0.9 + k * 0.25) * R * 0.7);
        g.rotation.set(rnd() - 0.5, 0, rnd() - 0.5); this.group.add(g);
      }
      this.solids.push({ kind: 'circle', x: rx, z: rz, r: R, hw: 0, hd: 0, rot: 0, y: y0, h: 34 });
      // Warnschild
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#e2b51e'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#151210';
      g.beginPath(); g.arc(128, 128, 22, 0, 7); g.fill();
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * (Math.PI * 2 / 3); g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 100, a - 0.52, a + 0.52); g.closePath(); g.fill(); }
      g.fillStyle = '#e2b51e'; g.beginPath(); g.arc(128, 128, 32, 0, 7); g.fill(); g.fillStyle = '#151210'; g.beginPath(); g.arc(128, 128, 20, 0, 7); g.fill();
      const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace;
      const signM = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
      const a = rot + Math.PI; signM.position.set(rx + Math.sin(a) * (R + 0.05), y0 + 9, rz + Math.cos(a) * (R + 0.05)); signM.rotation.y = a;
      this.group.add(signM);
    }
    // ---- Turbinenhalle: Wände ohne Dach, eingestürzte Ecke, Dachträger ----
    {
      const L = 48, B = 18, Hh = 13;
      const [hx, hz] = W(-22, 32);
      const y0 = groundUnder(hx, hz, B, L, rot) - 0.5;
      for (const sd of [-1, 1]) {
        add(new THREE.BoxGeometry(0.8, Hh, L * 0.7), conc, -22 + sd * B / 2, y0 + Hh / 2, 32 - L * 0.15);
        boxSolid(-22 + sd * B / 2, 32 - L * 0.15, 0.4, L * 0.35, y0, Hh);
        add(new THREE.BoxGeometry(0.8, Hh * 0.45, L * 0.3), conc, -22 + sd * B / 2, y0 + Hh * 0.22, 32 + L * 0.35);
        boxSolid(-22 + sd * B / 2, 32 + L * 0.35, 0.4, L * 0.15, y0, Hh * 0.45);
      }
      add(new THREE.BoxGeometry(B, Hh, 0.8), conc, -22, y0 + Hh / 2, 32 - L / 2);
      boxSolid(-22, 32 - L / 2, B / 2, 0.4, y0, Hh);
      for (let k = 0; k < 6; k++) {
        const g = add(new THREE.BoxGeometry(B + 1, 0.6, 0.5), rust, -22, y0 + Hh + 0.2 - (k > 3 ? 4 + k : 0), 32 - L / 2 + 4 + k * 7);
        if (k > 3) g.rotation.z = 0.35 * (k - 3);
      }
      // Turbinen im Inneren
      for (let k = 0; k < 2; k++) {
        const t = add(new THREE.CylinderGeometry(2.4, 2.4, 12, 18), steel, -22, y0 + 3, 32 - 14 + k * 16);
        t.rotation.x = Math.PI / 2; t.rotation.order = 'YXZ';
        boxSolid(-22, 32 - 14 + k * 16, 2.6, 6, y0, 5.5);
      }
    }
    // ---- Schornstein und Rohrbrücke ----
    {
      const [sx, sz] = W(55, -10);
      const y0 = heightAt(sx, sz) - 1;
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.8, 40, 16), conc);
      ch.position.set(sx, y0 + 20, sz); ch.castShadow = true; this.group.add(ch);
      for (const yy of [14, 26, 36]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(2.6 - yy * 0.02, 2.6 - yy * 0.02, 1, 16), new THREE.MeshStandardMaterial({ color: 0x8a2a1e, roughness: 0.9 })); b.position.set(sx, y0 + yy, sz); this.group.add(b); }
      this.solids.push({ kind: 'circle', x: sx, z: sz, r: 2.8, hw: 0, hd: 0, rot: 0, y: y0, h: 41 });
      for (let k = 0; k < 7; k++) {
        const lz = -20 + k * 7;
        const [px, pz] = W(5, lz);
        const py = heightAt(px, pz);
        add(new THREE.BoxGeometry(0.5, 7, 0.5), rust, 5, py + 3.5, lz);
      }
      const pipe = add(new THREE.CylinderGeometry(0.9, 0.9, 44, 14), rust, 5, heightAt(...W(5, 0)) + 7.4, 1);
      pipe.rotation.x = Math.PI / 2; pipe.rotation.order = 'YXZ';
    }
    // ---- Zaun mit Lücken und Wachhäuschen ----
    for (let k = 0; k < 28; k++) {
      if (rnd() < 0.3) continue;
      const a = (k / 28) * Math.PI * 2;
      const lx = Math.cos(a) * 80, lz = Math.sin(a) * 70;
      const [x, z] = W(lx, lz);
      const y = heightAt(x, z);
      add(new THREE.BoxGeometry(0.15, 3, 0.15), steel, lx, y + 1.5, lz);
      const f = add(new THREE.BoxGeometry(0.05, 2.4, 17), new THREE.MeshStandardMaterial({ color: 0x6a6a68, roughness: 0.7, metalness: 0.5, transparent: true, opacity: 0.45 }), lx, y + 1.5, lz, -a + Math.PI / 2);
      f.castShadow = false;
    }
  }

  private addSmokeColumn(x: number, z: number, y: number, rnd: () => number) {
    this.smokeColumn(new THREE.Vector3(x, y, z), rnd, 0.8);
  }

  /** Rauchsäule aus weichen, sich drehenden Schwaden: unten dicht und dunkel, oben breit, heller und dünn */
  private smokeColumn(base: THREE.Vector3, rnd: () => number, scale = 1) {
    this.fireSpots.push(base);
    const tex = smokePuffs();
    const speed = 0.03 + rnd() * 0.015;
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[i % tex.length], color: 0x2a2522, transparent: true, opacity: 0, depthWrite: false }));
      m.material.rotation = rnd() * Math.PI * 2;
      this.group.add(m);
      this.smokes.push({ mesh: m, base, t: (i + rnd() * 0.8) / SMOKE_PUFFS, speed, size: scale * (0.75 + rnd() * 0.5), spin: (rnd() - 0.5) * 0.25, ph: rnd() * 6.28, dark: 0.7 + rnd() * 0.3 });
    }
  }

  /** Rauchsäulen von brennenden Ruinen */
  private buildSmoke() {
    const rnd = seeded(23);
    for (let s = 0; s < 16; s++) {
      const a = rnd() * Math.PI * 2, d = (262 + rnd() * 50) * S;
      const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
      base.y = heightAt(base.x, base.z) + 4;
      this.smokeColumn(base, rnd, 1.2);
    }
  }

  /**
   * Asche und Staub als echte Teilchen in der Welt: sie hängen nicht an der Kamera, sondern treiben
   * mit dem Wind über die Wüste. Man fährt durch sie hindurch und sieht sie an sich vorbeiziehen.
   * Nur damit es nie leer wird, werden Teilchen, die zu weit hinter dem Spieler liegen,
   * auf der gegenüberliegenden Seite wieder eingesetzt (außerhalb des Blickfelds, weil sie dort im Dunst liegen).
   */
  private buildAsh() {
    const soft = (inner: string, outer: string) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, inner);
      gr.addColorStop(1, outer);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    // feine Ascheflocken
    const n = 2200;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = (Math.random() - 0.5) * ASH_BOX * 2;
      p[i * 3 + 1] = Math.random() * 30;
      p[i * 3 + 2] = (Math.random() - 0.5) * ASH_BOX * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.ash = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xb0a89c, size: 0.16, sizeAttenuation: true, map: soft('rgba(255,255,255,1)', 'rgba(255,255,255,0)'),
      transparent: true, opacity: 0.8, depthWrite: false,
    }));
    this.ash.frustumCulled = false;
    this.group.add(this.ash);
    // große, flache Staubschwaden dicht über dem Boden, die der Wind über die Ebene schiebt
    const dustTex = soft('rgba(255,255,255,0.55)', 'rgba(255,255,255,0)');
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color: 0xc89a72, transparent: true, opacity: 0, depthWrite: false }));
      const x = (Math.random() - 0.5) * DUST_BOX * 2, z = (Math.random() - 0.5) * DUST_BOX * 2;
      m.position.set(x, heightAt(x, z) + 2, z);
      const sc = 14 + Math.random() * 22;
      m.scale.set(sc * 1.8, sc * 0.45, 1);
      this.dust.push({ s: m, base: 0.1 + Math.random() * 0.16, ph: Math.random() * 6.28, speed: 0.6 + Math.random() * 0.6 });
      this.group.add(m);
    }
  }

  update(dt: number, time: number, cx = 0, cy = 0, cz = 0) {
    const wx = WIND_X / WIND_LEN, wz = WIND_Z / WIND_LEN;
    for (const s of this.smokes) {
      s.t = (s.t + s.speed * dt) % 1;
      const k = s.t;
      // steigt schnell auf, wird oben vom Wind abgeknickt und verwirbelt
      const rise = Math.pow(k, 0.8) * 95 * s.size;
      const drift = Math.pow(k, 1.6) * 55 * s.size;
      const swirl = Math.sin(time * 0.35 + s.ph + k * 7) * (1.5 + k * 7);
      s.mesh.position.set(s.base.x + wx * drift - wz * swirl, s.base.y + rise, s.base.z + wz * drift + wx * swirl);
      const sc = (7 + k * 34) * s.size;
      s.mesh.scale.set(sc, sc * (0.85 + Math.sin(s.ph) * 0.12), 1);
      const mat = s.mesh.material;
      mat.rotation += s.spin * dt;
      mat.opacity = 0.85 * Math.pow(1 - k, 1.4) * Math.min(1, k * 14);
      // unten fast schwarz (frischer Ölrauch), oben grau-braun und vom Abendlicht aufgehellt
      const l = (0.14 + k * 0.32) * s.dark;
      mat.color.setRGB(l * 1.08, l * 0.96, l * 0.9);
    }
    // Restflamme auf dem Fackelturm der Raffinerie flackert
    if (this.flame) {
      const f = 1 + Math.sin(time * 13) * 0.12 + Math.sin(time * 31) * 0.08;
      this.flame.scale.set(f, 1 + Math.sin(time * 9 + 1) * 0.2, f);
      this.flame.rotation.z = Math.sin(time * 1.7) * 0.15;
    }
    // Rotor quietscht im Wind hin und her
    this.rotor.rotation.z = Math.sin(time * 0.35) * 0.25 + Math.sin(time * 1.3) * 0.03;
    // Wind aus Südwest: alle Teilchen treiben in der Welt, nicht mit der Kamera
    const pos = this.ash.geometry.attributes.position as THREE.BufferAttribute;
    const B = ASH_BOX;
    for (let i = 0; i < pos.count; i++) {
      const gust = 1 + Math.sin(time * 0.7 + i * 0.13) * 0.4;
      let x = pos.getX(i) + WIND_X * gust * dt + Math.sin(time * 1.3 + i) * 0.4 * dt;
      let y = pos.getY(i) - (0.35 + (i % 5) * 0.12) * dt + Math.sin(time * 2 + i * 0.7) * 0.25 * dt;
      let z = pos.getZ(i) + WIND_Z * gust * dt;
      // weit hinter dem Spieler gelandet? Dann auf der anderen Seite des Bereichs wieder einsetzen
      if (x - cx > B) x -= 2 * B; else if (x - cx < -B) x += 2 * B;
      if (z - cz > B) z -= 2 * B; else if (z - cz < -B) z += 2 * B;
      // Höhe grob am Spieler ausrichten (Teilchen unter dem Boden verdeckt das Gelände ohnehin)
      if (y < cy - 6) y = cy + 16 + Math.random() * 14;
      else if (y > cy + 34) y = cy - 4;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    for (const d of this.dust) {
      const p = d.s.position;
      p.x += WIND_X * d.speed * 1.6 * dt;
      p.z += WIND_Z * d.speed * 1.6 * dt;
      if (p.x - cx > DUST_BOX) p.x -= 2 * DUST_BOX; else if (p.x - cx < -DUST_BOX) p.x += 2 * DUST_BOX;
      if (p.z - cz > DUST_BOX) p.z -= 2 * DUST_BOX; else if (p.z - cz < -DUST_BOX) p.z += 2 * DUST_BOX;
      p.y += (heightAt(p.x, p.z) + 2.2 - p.y) * Math.min(1, dt * 2);
      // langsam auf- und abschwellen; ganz nah an der Kamera ausblenden, damit sie nicht das Bild verdecken
      const near = Math.min(1, Math.max(0, (Math.hypot(p.x - cx, p.z - cz) - 8) / 20));
      (d.s.material as THREE.SpriteMaterial).opacity = d.base * (0.6 + 0.4 * Math.sin(time * 0.25 + d.ph)) * near;
    }
  }
}

/** Schnittpunkt eines Strahls mit dem Gelände (für die Maus-Zielhilfe). */
export function rayTerrain(origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): boolean {
  let prev = 0;
  for (let t = 1; t < 600; t += 1.5) {
    const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
    if (y < groundAt(x, z, y)) {
      let lo = prev, hi = t;
      for (let k = 0; k < 12; k++) {
        const m = (lo + hi) / 2;
        const my = origin.y + dir.y * m;
        if (my < groundAt(origin.x + dir.x * m, origin.z + dir.z * m, my)) hi = m; else lo = m;
      }
      out.copy(dir).multiplyScalar(hi).add(origin);
      return true;
    }
    prev = t;
  }
  return false;
}
export { ringLines, ringQuery } from './ringroad';
