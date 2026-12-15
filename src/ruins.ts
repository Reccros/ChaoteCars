import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, CITY_PITCH, MOUNTAINS, OLD_ROAD_HALF, REFINERY, RIM_START, STREET_HALF, circleSolid, craterDepth, groundUnder, heightAt, mountainAt, oldRoadX, type Solid } from './arena';
import { mesh, normalMapFrom, seeded, toon } from './render';

// Zwei Orte nach dem Krieg, komplett im Code gebaut:
// - "Aschgrau": eine graue Stadt aus zerbombten Wohnblocks, Skeletten, eingestürzten Häusern und Wracks.
// - "Teerwerk": eine verlassene, ausgebrannte Ölraffinerie mit aufgerissenen Tanks, umgeknickten Kolonnen,
//   eingesackten Rohrbrücken und einem Fackelturm, auf dem noch ein Rest Gas brennt.
// Alle Teile gleicher Farbe werden zu einem Modell zusammengefasst, damit das Spiel flüssig bleibt.

export interface RuinCtx {
  group: THREE.Group;
  solids: Solid[];
  /** Punkte (Kisten, Spawns, Türme, Tanks), an denen nichts gebaut werden darf */
  keepFree: [number, number][];
  smoke: (x: number, z: number, y: number) => void;
}

/** Sammelt Bauteile nach Farbe und fügt sie am Ende zu wenigen Modellen zusammen */
class Batch {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);

  /** Teil in lokalen Koordinaten eines Rahmens (Gebäude) einsetzen */
  add(geo: THREE.BufferGeometry, color: number, frame: THREE.Matrix4, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0, edges = true) {
    this.e.set(rx, ry, rz);
    this.q.setFromEuler(this.e);
    this.v.set(x, y, z);
    this.m.compose(this.v, this.q, this.one).premultiply(frame);
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(this.m);
    g.clearGroups();
    const key = color + (edges ? 'e' : 'n');
    let list = this.parts.get(key);
    if (!list) this.parts.set(key, (list = []));
    list.push(g);
  }

  box(color: number, frame: THREE.Matrix4, w: number, h: number, d: number, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0, edges = true) {
    this.add(new THREE.BoxGeometry(w, h, d), color, frame, x, y, z, rx, ry, rz, edges);
  }

  cyl(color: number, frame: THREE.Matrix4, rTop: number, rBot: number, h: number, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0, seg = 12, edges = true, open = false) {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), color, frame, x, y, z, rx, ry, rz, edges);
  }

  /** Dünner Stab zwischen zwei Punkten im Rahmen (Seile, Streben) */
  rod(color: number, frame: THREE.Matrix4, a: THREE.Vector3, c: THREE.Vector3, thick: number) {
    const dir = c.clone().sub(a), len = dir.length();
    const g = new THREE.BoxGeometry(thick, len, thick);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = a.clone().add(c).multiplyScalar(0.5);
    this.add(g, color, frame, mid.x, mid.y, mid.z, 0, 0, 0, false);
  }

  /** Schuttberg: abgeflachte Halbkugel */
  heap(color: number, frame: THREE.Matrix4, sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0) {
    const g = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(sx, sy, sz);
    this.add(g, color, frame, x, y, z, 0, ry, 0, false);
  }

  flush(group: THREE.Group) {
    for (const [key, list] of this.parts) {
      const color = parseInt(key, 10);
      const edges = key.endsWith('e');
      // in Häppchen zusammenfassen, damit Umrisslinien-Berechnung nicht zu groß wird
      for (let i = 0; i < list.length; i += 400) {
        const merged = mergeGeometries(list.slice(i, i + 400), false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        group.add(mesh(merged, color, { edges }));
      }
    }
    this.parts.clear();
  }
}

const frameAt = (x: number, y: number, z: number, rotY = 0, rotX = 0, rotZ = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)), new THREE.Vector3(1, 1, 1));

/** Ist um (x, z) im Radius r alles frei von Kisten, Spawns usw.? */
function freeOf(ctx: RuinCtx, x: number, z: number, r: number) {
  return ctx.keepFree.every(([px, pz]) => Math.hypot(px - x, pz - z) > r);
}

// ---------------------------------------------------------------- Stadt

const WALL = [0x7d8084, 0x6c6f73, 0x8a8c8f, 0x5f6266, 0x76797c];
const SLAB = 0x9c9fa2;
const DARK = 0x141312;
const SOOT = 0x2a2826;
const REBAR = 0x4a3a30;
const RUBBLE = 0x707376;
const FLOOR_H = 3.2;

export function buildCity(ctx: RuinCtx) {
  const b = new Batch();
  const rnd = seeded(1945);
  const P = CITY_PITCH;
  const nx = Math.round((CITY.hw * 2) / P), nz = Math.round((CITY.hd * 2) / P);
  const lot = P - STREET_HALF * 2 - 3; // bebaubare Fläche je Block
  // Blockarten so verteilt, dass jede Art vorkommt
  const kinds = ['hoch', 'zwei', 'hoch', 'skelett', 'einsturz', 'zwei', 'hoch', 'platz', 'zwei', 'schief', 'hoch', 'einsturz', 'zwei', 'skelett', 'hoch', 'zwei'];
  let k = 0;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const cx = CITY.x - CITY.hw + P / 2 + i * P + (CITY.hw * 2 - nx * P) / 2;
      const cz = CITY.z - CITY.hd + P / 2 + j * P + (CITY.hd * 2 - nz * P) / 2;
      const kind = kinds[k++ % kinds.length];
      cityBlock(ctx, b, rnd, cx, cz, lot, kind);
    }
  }
  streetStuff(ctx, b, rnd);
  b.flush(ctx.group);
  // Ein paar Häuser brennen noch
  ctx.smoke(CITY.x - 30, CITY.z - 25, heightAt(CITY.x - 30, CITY.z - 25) + 14);
  ctx.smoke(CITY.x + 55, CITY.z + 40, heightAt(CITY.x + 55, CITY.z + 40) + 10);
}

function cityBlock(ctx: RuinCtx, b: Batch, rnd: () => number, cx: number, cz: number, lot: number, kind: string) {
  const half = lot / 2;
  /** Baut nur, wenn keine Kiste o. Ä. unter dem Haus läge */
  const place = (x: number, z: number, w: number, d: number, rot: number, build: (f: THREE.Matrix4, base: number) => number) => {
    if (!freeOf(ctx, x, z, Math.hypot(w, d) / 2 + 3)) {
      // statt Haus nur ein flacher Schuttberg am Rand
      return;
    }
    const base = groundUnder(x, z, w, d, rot);
    const f = frameAt(x, base, z, rot);
    const h = build(f, base);
    ctx.solids.push({ kind: 'box', x, z, r: 0, hw: w / 2 + 0.2, hd: d / 2 + 0.2, rot, y: base - 1, h: h + 1 });
  };
  const wall = () => WALL[Math.floor(rnd() * WALL.length)];
  const rot = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.04;

  if (kind === 'hoch') {
    const w = lot * (0.75 + rnd() * 0.2), d = 12 + rnd() * 4;
    const floors = 5 + Math.floor(rnd() * 4);
    place(cx, cz - half + d / 2 + 1, w, d, rot, (f) => apartment(b, f, rnd, w, d, floors, wall()));
    // Hinterhof: kleiner Flachbau oder Schutt
    if (rnd() < 0.6) {
      const w2 = 10 + rnd() * 6, d2 = 8 + rnd() * 3;
      place(cx + (rnd() - 0.5) * (lot - w2), cz + half - d2 / 2 - 1, w2, d2, rot, (f) => apartment(b, f, rnd, w2, d2, 1 + Math.floor(rnd() * 2), wall()));
    } else {
      const hx = cx + (rnd() - 0.5) * 10, hz = cz + half - 6;
      if (freeOf(ctx, hx, hz, 8)) b.heap(RUBBLE, frameAt(hx, heightAt(hx, hz) - 0.3, hz), 7, 2.2, 4, 0, 0, 0, rnd());
    }
  } else if (kind === 'zwei') {
    for (const s of [-1, 1]) {
      const w = lot * 0.42, d = 10 + rnd() * 5;
      const floors = 2 + Math.floor(rnd() * 4);
      place(cx + s * lot * 0.26, cz + (rnd() - 0.5) * (lot - d - 2), w, d, rot, (f) => apartment(b, f, rnd, w, d, floors, wall()));
    }
  } else if (kind === 'skelett') {
    const w = lot * 0.7, d = 14;
    const floors = 4 + Math.floor(rnd() * 3);
    place(cx, cz, w, d, rot, (f) => skeleton(b, f, rnd, w, d, floors));
  } else if (kind === 'einsturz') {
    const w = lot * 0.65, d = 16;
    place(cx, cz + 2, w, d, rot, (f) => pancake(b, f, rnd, w, d, wall()));
    // ein Rest steht noch
    const w2 = 9, d2 = 9;
    place(cx + (rnd() < 0.5 ? -1 : 1) * (lot / 2 - 5), cz - half + 5.5, w2, d2, rot, (f) => apartment(b, f, rnd, w2, d2, 3 + Math.floor(rnd() * 2), wall()));
  } else if (kind === 'schief') {
    // Hochhaus, dessen Fundament weggesackt ist: steht schräg
    const w = 14, d = 14, floors = 9;
    place(cx, cz, w + 4, d + 4, 0, (f) => {
      const lean = frameAt(0, 0, 0, 0, 0.11, 0.04).premultiply(f);
      apartment(b, lean, rnd, w, d, floors, wall(), false);
      b.heap(RUBBLE, f, 10, 2.5, 7, 0, -0.4, d / 2 + 2);
      return floors * FLOOR_H;
    });
  } else {
    // Platz: Bombentrichter-Schutt, ein Denkmalsockel ohne Figur, Bänke, Wracks
    const f = frameAt(cx, heightAt(cx, cz), cz);
    if (freeOf(ctx, cx, cz, 5)) {
      b.box(0x8a8781, f, 4, 2.4, 4, 0, 0.8, 0);
      b.box(0x8a8781, f, 2.4, 1.6, 2.4, 0, 2.6, 0, 0, 0, 0.15);
      ctx.solids.push(circleSolid(cx, cz, 2.9, 3));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, r = 9 + rnd() * 3;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      if (!freeOf(ctx, cx + bx, cz + bz, 3)) continue;
      b.box(0x4a3a30, f, 2.2, 0.15, 0.6, bx, 0.6, bz, 0, -a + Math.PI / 2, i % 3 === 0 ? 0.4 : 0);
      b.heap(RUBBLE, f, 1.6 + rnd() * 2, 0.6 + rnd() * 0.6, 1.4 + rnd(), bx * 1.4, -0.2, bz * 1.4, rnd() * 3);
    }
  }
}

/**
 * Zerbombter Wohnblock: Säulen aus Geschossen mit dunklen Fensterhöhlen, ein Stück herausgerissen,
 * Deckenplatten hängen in die Lücke, rußige Brandspuren, Bewehrung ragt heraus, Schutt am Fuß.
 * Gibt die höchste Oberkante zurück.
 */
function apartment(b: Batch, f: THREE.Matrix4, rnd: () => number, w: number, d: number, floors: number, color: number, plinth = true): number {
  const cols = Math.max(2, Math.round(w / 3.6));
  const segW = w / cols;
  // Herausgerissenes Stück: Mitte, Tiefe in Geschossen, Breite in Säulen
  const biteC = Math.floor(rnd() * cols), biteW = 1 + Math.floor(rnd() * Math.min(3, cols - 1)), biteDepth = Math.max(1, Math.floor(floors * (0.4 + rnd() * 0.5)));
  const tops: number[] = [];
  if (plinth) b.box(0x4a4640, f, w + 0.8, 3, d + 0.8, 0, -1.2, 0);
  let hMax = 0;
  for (let c = 0; c < cols; c++) {
    const inBite = Math.abs(c - biteC) < biteW / 2 + 0.01 || (biteW > 1 && c === biteC + Math.floor(biteW / 2));
    let fl = floors - (inBite ? biteDepth : 0);
    fl -= Math.floor(rnd() * 1.6); // zackige Dachkante
    fl = Math.max(1, fl);
    const x = -w / 2 + segW * (c + 0.5);
    let y = 0;
    for (let k = 0; k < fl; k++) {
      const last = k === fl - 1;
      const hgt = last ? 0.8 + rnd() * 2.4 : FLOOR_H;
      b.box(color, f, segW - 0.12, hgt, d, x, y + hgt / 2, 0);
      if (hgt > 1.9) {
        const shop = k === 0;
        for (const side of [-1, 1]) {
          const burnt = rnd() < 0.18;
          b.box(DARK, f, segW * (shop ? 0.7 : 0.45), shop ? 2.1 : 1.3, 0.2, x, y + (shop ? 1.15 : 1.8), side * (d / 2 + 0.03), 0, 0, 0, false);
          // Rußfahne über ausgebrannten Fenstern
          if (burnt && !last) b.box(SOOT, f, segW * 0.55, 2.2, 0.12, x, y + 3.2, side * (d / 2 + 0.06), 0, 0, (rnd() - 0.5) * 0.2, false);
        }
        // Seitenfenster an den Enden
        if (c === 0 || c === cols - 1) {
          const s = c === 0 ? -1 : 1;
          for (const zz of [-d / 4, d / 4]) b.box(DARK, f, 0.2, 1.3, d * 0.2, s * (w / 2 + 0.03), y + 1.8, zz, 0, 0, 0, false);
        }
      }
      y += hgt;
    }
    tops.push(y);
    hMax = Math.max(hMax, y);
    // Bewehrung ragt aus der Bruchkante
    for (let r = 0; r < 2; r++) {
      const bh = 1.2 + rnd() * 2.5;
      b.box(REBAR, f, 0.14, bh, 0.14, x + (rnd() - 0.5) * segW * 0.8, y + bh * 0.4, (rnd() - 0.5) * d * 0.8, (rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9, false);
    }
  }
  // Deckenplatten hängen in die Lücke: dort, wo die Nachbarsäule höher ist
  for (let c = 0; c < cols; c++) {
    for (const s of [-1, 1]) {
      const n = c + s;
      if (n < 0 || n >= cols) continue;
      if (tops[n] - tops[c] < FLOOR_H * 1.5) continue;
      const x = -w / 2 + segW * (c + 0.5);
      for (let y = Math.ceil(tops[c] / FLOOR_H) * FLOOR_H; y < tops[n] - 1; y += FLOOR_H) {
        if (rnd() < 0.35) continue;
        const len = segW * (0.4 + rnd() * 0.5);
        const tilt = 0.15 + rnd() * 0.6;
        // Platte, die am Nachbarn hängt und nach unten abknickt
        b.box(SLAB, f, len, 0.3, d * (0.6 + rnd() * 0.35), x + s * (segW / 2 - len / 2 + 0.05), y - Math.sin(tilt) * len * 0.5, 0, 0, 0, s * tilt);
      }
    }
  }
  // Schuttberge vor der Lücke und an den Längsseiten
  const bx = -w / 2 + segW * (biteC + 0.5);
  for (const s of [-1, 1]) {
    b.heap(RUBBLE, f, segW * biteW * 0.7 + 1.5, 1.4 + rnd() * 1.6, 2.6, bx, -0.3, s * (d / 2 + 1.2), rnd() * 0.4);
  }
  for (let i = 0; i < 6; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    b.box(color, f, 0.6 + rnd() * 1.4, 0.4 + rnd() * 0.5, 0.6 + rnd() * 1.2, (rnd() - 0.5) * w, 0.1, s * (d / 2 + 1 + rnd() * 2.5), rnd(), rnd() * 3, rnd());
  }
  // Rußspuren an der Lücke: dort hat es gebrannt
  b.box(SOOT, f, segW * biteW * 0.9, Math.max(1, tops[biteC] - 0.5), 0.1, bx, tops[biteC] / 2, d / 2 + 0.07, 0, 0, 0, false);
  return hMax;
}

/** Rohbau-Skelett: nur Stützen und Decken, Wände weggesprengt, einige Decken abgesackt */
function skeleton(b: Batch, f: THREE.Matrix4, rnd: () => number, w: number, d: number, floors: number): number {
  const nx = Math.max(2, Math.round(w / 5)), nz = 3;
  const colH: number[][] = [];
  b.box(0x4a4640, f, w + 0.6, 3, d + 0.6, 0, -1.2, 0);
  for (let i = 0; i <= nx; i++) {
    colH.push([]);
    for (let j = 0; j < nz; j++) {
      const x = -w / 2 + (w / nx) * i, z = -d / 2 + (d / (nz - 1)) * j;
      // Stützen auf der einen Seite höher, auf der anderen weggebrochen
      const fl = Math.max(1, Math.round(floors * (0.55 + 0.45 * (i / nx)) - rnd() * 1.5));
      const h = fl * FLOOR_H - 0.3 - rnd() * 1.2;
      colH[i].push(h);
      b.box(0x8a8781, f, 0.6, h, 0.6, x, h / 2, z);
      if (rnd() < 0.5) b.box(REBAR, f, 0.12, 1.6, 0.12, x + 0.1, h + 0.6, z, 0.3, 0, -0.3, false);
    }
  }
  let hMax = 0;
  for (let k = 1; k <= floors; k++) {
    const y = k * FLOOR_H;
    for (let i = 0; i < nx; i++) {
      const h0 = Math.min(...colH[i]), h1 = Math.min(...colH[i + 1]);
      const x = -w / 2 + (w / nx) * (i + 0.5);
      if (h0 >= y - 0.2 && h1 >= y - 0.2) {
        b.box(SLAB, f, w / nx + 0.3, 0.32, d + 0.4, x, y, 0);
        hMax = Math.max(hMax, y);
      } else if ((h0 >= y - 0.2 || h1 >= y - 0.2) && rnd() < 0.7) {
        // Decke hängt nur noch an einer Seite und kippt nach unten
        const s = h0 >= y - 0.2 ? 1 : -1;
        const tilt = 0.35 + rnd() * 0.5;
        b.box(SLAB, f, w / nx, 0.32, d + 0.2, x - s * 0.5 + s * Math.cos(tilt) * 0.3, y - Math.sin(tilt) * (w / nx) * 0.5, 0, 0, 0, -s * tilt);
      }
    }
  }
  // Treppenhauskern aus Beton
  b.box(0x6b6966, f, 4, hMax * 0.8 + 2, 4, w / 2 - 3, (hMax * 0.8 + 2) / 2, 0);
  b.box(DARK, f, 1.2, 2.2, 0.2, w / 2 - 3, 1.1, -2.05, 0, 0, 0, false);
  for (const s of [-1, 1]) b.heap(RUBBLE, f, w * 0.35, 1.6, 2.5, -w / 4, -0.3, s * (d / 2 + 1), rnd());
  return Math.max(hMax, hMax * 0.8 + 2);
}

/** Eingestürztes Haus: Decken liegen schräg übereinander wie ein zusammengefallener Stapel */
function pancake(b: Batch, f: THREE.Matrix4, rnd: () => number, w: number, d: number, color: number): number {
  b.heap(RUBBLE, f, w * 0.62, 2.4, d * 0.65, 0, -0.4, 0);
  let y = 0.6;
  for (let i = 0; i < 5; i++) {
    const sw = w * (0.95 - i * 0.08), sd = d * (0.9 - i * 0.07);
    b.box(i % 2 ? SLAB : 0x8a8781, f, sw, 0.4, sd, (rnd() - 0.5) * 2, y, (rnd() - 0.5) * 2, (rnd() - 0.5) * 0.18, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.22);
    y += 0.55 + rnd() * 0.35;
  }
  // Wandstücke stehen noch an den Ecken
  for (const [sx, sz] of [[-1, -1], [1, 1]]) {
    const h = 3 + rnd() * 4;
    b.box(color, f, 3 + rnd() * 2, h, 0.5, sx * (w / 2 - 2), h / 2, sz * (d / 2 - 0.25), 0, 0, sx * 0.05);
    b.box(DARK, f, 1, 1.2, 0.55, sx * (w / 2 - 2), h - 1.4, sz * (d / 2 - 0.25), 0, 0, 0, false);
  }
  // Heizkörper, Rohre und Stahlträger ragen heraus
  for (let i = 0; i < 5; i++) {
    b.box(REBAR, f, 0.25, 0.25, 4 + rnd() * 3, (rnd() - 0.5) * w * 0.7, y * 0.6, (rnd() - 0.5) * d * 0.5, (rnd() - 0.5) * 0.9, rnd() * 3, (rnd() - 0.5) * 0.4, false);
  }
  return y + 0.5;
}

/** Straßen: ausgebrannte Autos, ein Bus, umgeknickte Laternen, Betonsperren, Schutt */
function streetStuff(ctx: RuinCtx, b: Batch, rnd: () => number) {
  const P = CITY_PITCH;
  const streets: { x: number; z: number; along: 'x' | 'z' }[] = [];
  const n = Math.round((CITY.hw * 2) / P);
  for (let i = 0; i <= n; i++) {
    const off = -CITY.hw + i * P + (CITY.hw * 2 - n * P) / 2;
    streets.push({ x: CITY.x + off, z: CITY.z, along: 'z' });
    streets.push({ x: CITY.x, z: CITY.z + off, along: 'x' });
  }
  const at = (s: (typeof streets)[number], t: number, side: number): [number, number] =>
    s.along === 'z' ? [s.x + side, s.z + t] : [s.x + t, s.z + side];
  const len = Math.min(CITY.hw, CITY.hd) * 2 - 10;

  // Laternen am Straßenrand, viele verbogen oder umgefallen
  for (const s of streets) {
    for (let t = -len / 2; t < len / 2; t += 22 + rnd() * 6) {
      const side = (rnd() < 0.5 ? -1 : 1) * (STREET_HALF + 1.2);
      const [x, z] = at(s, t, side);
      if (!freeOf(ctx, x, z, 3)) continue;
      const y = heightAt(x, z);
      const roll = rnd();
      const yaw = s.along === 'z' ? (side < 0 ? Math.PI / 2 : -Math.PI / 2) : (side < 0 ? 0 : Math.PI);
      if (roll < 0.3) {
        // umgefallen, liegt quer auf dem Gehweg
        const f = frameAt(x, y + 0.15, z, rnd() * Math.PI);
        b.cyl(0x3a3836, f, 0.12, 0.16, 7, 0, 0, 0, 0, 0, Math.PI / 2, 6);
        continue;
      }
      const bend = roll < 0.7 ? 0.25 + rnd() * 0.45 : 0;
      const f = frameAt(x, y, z, yaw + (rnd() - 0.5) * 0.6);
      b.cyl(0x3a3836, f, 0.12, 0.18, 4.2, 0, 2.1, 0, 0, 0, 0, 6);
      const top = frameAt(0, 4.1, 0, 0, bend).premultiply(f);
      b.cyl(0x3a3836, top, 0.1, 0.12, 3, 0, 1.5, 0, 0, 0, 0, 6);
      b.box(0x2a2826, top, 0.3, 0.2, 1.4, 0, 3, 0.6);
      ctx.solids.push(circleSolid(x, z, 0.35, 4));
    }
  }

  // Ausgebrannte Autos, kreuz und quer
  for (let i = 0; i < 22; i++) {
    const s = streets[Math.floor(rnd() * streets.length)];
    const [x, z] = at(s, (rnd() - 0.5) * len, (rnd() - 0.5) * STREET_HALF * 1.4);
    if (!freeOf(ctx, x, z, 5)) continue;
    const rot = (s.along === 'z' ? 0 : Math.PI / 2) + (rnd() - 0.5) * 1.4 + (rnd() < 0.5 ? Math.PI : 0);
    burntCar(ctx, b, rnd, x, z, rot);
  }

  // Ein ausgebrannter Linienbus quer über der Kreuzung
  {
    const x = CITY.x + 4, z = CITY.z - 3, rot = 0.6;
    if (freeOf(ctx, x, z, 8)) {
      const y = groundUnder(x, z, 2.6, 11, rot);
      const f = frameAt(x, y, z, rot, 0, 0.04);
      b.box(0x4a3a2c, f, 2.6, 2.6, 11, 0, 1.6, 0);
      for (let k = -4; k <= 4; k += 1.6) for (const s of [-1, 1]) b.box(DARK, f, 0.1, 1.1, 1.2, s * 1.32, 2.2, k, 0, 0, 0, false);
      b.box(SOOT, f, 2.62, 0.4, 9, 0, 2.95, 0.5, 0, 0, 0, false);
      b.box(SLAB, f, 2.0, 0.1, 3, 0.4, 3.1, -3, 0.12, 0, 0.1); // Dachklappe abgerissen
      ctx.solids.push({ kind: 'box', x, z, r: 0, hw: 1.4, hd: 5.6, rot, y: y - 0.5, h: 3.4 });
    }
  }

  // Betonsperren und Sandsack-Reste an den Kreuzungen
  for (let i = 0; i < 14; i++) {
    const s = streets[Math.floor(rnd() * streets.length)];
    const t = (Math.round((rnd() - 0.5) * len / P) * P) + (rnd() < 0.5 ? -10 : 10);
    const [x, z] = at(s, t, (rnd() - 0.5) * STREET_HALF);
    if (!freeOf(ctx, x, z, 5)) continue;
    const rot = (s.along === 'z' ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.5;
    const y = groundUnder(x, z, 3, 0.8, rot);
    const f = frameAt(x, y, z, rot);
    b.box(0x9a968f, f, 3, 0.5, 0.9, 0, 0.25, 0);
    b.box(0x9a968f, f, 3, 0.6, 0.4, 0, 0.8, 0);
    ctx.solids.push({ kind: 'box', x, z, r: 0, hw: 1.5, hd: 0.45, rot, y: y - 0.5, h: 1.6 });
  }

  // Lose Brocken auf den Straßen (flach, man fährt drüber)
  for (let i = 0; i < 90; i++) {
    const s = streets[Math.floor(rnd() * streets.length)];
    const [x, z] = at(s, (rnd() - 0.5) * len, (rnd() - 0.5) * STREET_HALF * 2);
    const f = frameAt(x, heightAt(x, z), z, rnd() * 3);
    b.box(WALL[i % WALL.length], f, 0.5 + rnd() * 1.2, 0.2 + rnd() * 0.25, 0.4 + rnd() * 1, 0, 0.05, 0, rnd() * 0.3, 0, rnd() * 0.3);
  }
}

// ---------------------------------------------------------------- Raffinerie

const RUST = 0x6b3f2a;
const RUST2 = 0x5a3424;
const STEEL = 0x6d6a66;
const TANK_WHITE = 0x9a917f;
const BURNT = 0x2b2724;
const PAINT = 0x8a6d2a;

/** Baut die Raffinerie und gibt die flackernde Restflamme zurück */
export function buildRefinery(ctx: RuinCtx): THREE.Object3D {
  const b = new Batch();
  const rnd = seeded(1973);
  const R = REFINERY;
  const g0 = (x: number, z: number) => heightAt(x, z);
  const ok = (x: number, z: number, r: number) => freeOf(ctx, x, z, r);

  // --- Tanklager im Westteil: vier große Tanks, jeder anders kaputt
  const tanks: [number, number, number, 'heil' | 'aufgerissen' | 'ausgebrannt' | 'eingedrückt'][] = [
    [R.x - 44, R.z - 30, 10, 'aufgerissen'],
    [R.x - 44, R.z + 4, 9, 'ausgebrannt'],
    [R.x - 18, R.z - 32, 8, 'heil'],
    [R.x - 42, R.z + 36, 8.5, 'eingedrückt'],
  ];
  for (const [x, z, r, state] of tanks) {
    if (!ok(x, z, r + 4)) continue;
    const y = groundUnder(x, z, r * 2, r * 2);
    const f = frameAt(x, y, z);
    // Betonring als Fundament, Auffangwall drumherum
    b.cyl(0x6b6862, f, r + 0.8, r + 1, 1.2, 0, 0, 0, 0, 0, 0, 24);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      b.box(0x7d776e, f, r * 1.3, 1, 0.8, Math.cos(a) * (r + 4), 0.3, Math.sin(a) * (r + 4), 0, -a + Math.PI / 2, 0);
    }
    const h = 11;
    if (state === 'heil' || state === 'eingedrückt') {
      b.cyl(state === 'heil' ? TANK_WHITE : RUST, f, r, r, h, 0, h / 2 + 0.5, 0, 0, 0, 0, 24);
      // Rostfahnen
      for (let i = 0; i < 8; i++) {
        const a = rnd() * Math.PI * 2, hh = 3 + rnd() * 6;
        b.box(RUST2, f, 1 + rnd(), hh, 0.1, Math.cos(a) * (r + 0.04), h + 0.5 - hh / 2, Math.sin(a) * (r + 0.04), 0, -a + Math.PI / 2, 0, false);
      }
      // Dach: beim eingedrückten Tank eingesackt und schief
      if (state === 'heil') b.cyl(STEEL, f, 1.5, r + 0.2, 1.6, 0, h + 1.3, 0, 0, 0, 0, 24);
      else {
        b.cyl(STEEL, f, r * 0.6, r - 0.3, 0.4, 0, h - 1.6, 0, 0.14, 0, -0.1, 20);
        b.box(BURNT, f, r * 1.2, 3, 0.2, 0, h - 0.2, r - 0.2, 0, 0, 0, false);
      }
      // Wendeltreppe außen
      for (let k = 0; k < 14; k++) {
        const a = k * 0.32, yy = 1 + k * (h / 14);
        b.box(PAINT, f, 1.2, 0.12, 0.8, Math.cos(a) * (r + 0.6), yy, Math.sin(a) * (r + 0.6), 0, -a, 0, false);
      }
      b.box(BURNT, f, 3, 4, 0.15, 0, 2, r + 0.05, 0, 0, 0, false); // Brandfleck am Fuß
    } else {
      // Aufgerissene oder ausgebrannte Wand: Ring aus Blechen mit zackiger Kante
      const segs = 28;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        let hh = h * (state === 'aufgerissen' ? 0.35 + 0.65 * Math.abs(Math.sin(i * 0.37 + 0.4)) : 0.3 + rnd() * 0.5);
        if (state === 'aufgerissen' && i > 3 && i < 9) hh = 0.8 + rnd(); // die Explosion hat die Wand weggerissen
        const sw = (Math.PI * 2 * r) / segs + 0.05;
        // Bleche biegen sich oben nach außen
        const bendOut = state === 'aufgerissen' && hh > h * 0.6 ? 0.25 : 0.05 + rnd() * 0.1;
        b.box(state === 'ausgebrannt' ? BURNT : (i % 3 ? RUST : TANK_WHITE), f, sw, hh, 0.18, Math.cos(a) * r, hh / 2 + 0.5, Math.sin(a) * r, 0, -a + Math.PI / 2, 0);
        if (bendOut > 0.2) b.box(RUST, f, sw, 1.8, 0.16, Math.cos(a) * (r + 0.6), hh + 1.1, Math.sin(a) * (r + 0.6), 0, -a + Math.PI / 2, 0);
      }
      // Boden: verkohlter Ölschlamm, das abgestürzte Dach liegt schräg drin
      b.cyl(0x141210, f, r - 0.2, r - 0.2, 0.3, 0, 0.8, 0, 0, 0, 0, 24, false);
      b.cyl(BURNT, f, r * 0.85, r * 0.85, 0.3, 0.5, 2.4, -0.4, 0.28, 0, 0.12, 20);
      if (state === 'aufgerissen') {
        // weggeschleuderte Blechteile im Sand
        for (let i = 0; i < 9; i++) {
          const a = 0.2 + rnd() * 1.6, dd = r + 4 + rnd() * 14;
          const px = Math.cos(a) * dd, pz = Math.sin(a) * dd;
          b.box(i % 2 ? RUST : TANK_WHITE, f, 2 + rnd() * 3, 0.15, 1.5 + rnd() * 2, px, g0(x + px, z + pz) - y + 0.3, pz, (rnd() - 0.5) * 0.8, rnd() * 3, (rnd() - 0.5) * 0.8);
        }
        ctx.smoke(x, z, y + 4);
      }
    }
    ctx.solids.push(circleSolid(x, z, r + 0.4, h));
  }

  // Ein kleiner liegender Tank, von der Druckwelle umgeworfen
  {
    const x = R.x - 12, z = R.z + 30, rot = 0.9;
    if (ok(x, z, 8)) {
      const y = groundUnder(x, z, 4, 12, rot);
      const f = frameAt(x, y + 2, z, rot);
      b.cyl(TANK_WHITE, f, 2, 2, 12, 0, 0, 0, Math.PI / 2, 0, 0, 16);
      for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), TANK_WHITE, f, 0, 0, s * 6, s * Math.PI / 2, 0, 0, false);
      b.box(RUST2, f, 1.5, 0.1, 9, 0, 1.95, 0, 0, 0, 0, false);
      b.box(BURNT, f, 3.6, 1.2, 0.2, 0, -0.8, 2.5, 0, 0, 0, false);
      for (let k = -4; k <= 4; k += 4) {
        // abgerissene Sattelstützen
        b.box(STEEL, f, 3, 0.6, 0.6, 0, -1.6, k, 0, 0, (rnd() - 0.5) * 0.6);
      }
      for (const k of [-4, 0, 4]) ctx.solids.push(circleSolid(x + Math.sin(rot) * k, z + Math.cos(rot) * k, 2.3, 4));
    }
  }

  // --- Prozessanlage in der Mitte: Destillationskolonnen mit Bühnen, eine geknickt, eine schief
  const cols: [number, number, number, number, 'steht' | 'schief' | 'geknickt'][] = [
    [R.x + 6, R.z - 8, 2.2, 34, 'steht'],
    [R.x + 14, R.z - 2, 1.8, 30, 'schief'],
    [R.x + 4, R.z + 6, 2, 32, 'geknickt'],
  ];
  for (const [x, z, r, h, state] of cols) {
    if (!ok(x, z, r + 3)) continue;
    const y = groundUnder(x, z, r * 2, r * 2);
    b.cyl(0x6b6862, frameAt(x, y, z), r + 1.4, r + 1.6, 1.4, 0, 0, 0, 0, 0, 0, 16);
    const standH = state === 'geknickt' ? 13 : h;
    const f = state === 'schief' ? frameAt(x, y + 0.3, z, 0.6, 0.09, 0.05) : frameAt(x, y + 0.3, z);
    b.cyl(state === 'schief' ? RUST : STEEL, f, r, r * 1.05, standH, 0, standH / 2, 0, 0, 0, 0, 16);
    // Bühnen ringsum, manche abgesackt
    for (let yy = 6; yy < standH - 1; yy += 6) {
      const droop = rnd() < 0.3 ? 0.25 : 0;
      b.cyl(PAINT, f, r + 1.1, r + 1.1, 0.18, 0, yy, 0, droop, 0, 0, 16);
    }
    b.box(PAINT, f, 0.6, standH - 1, 0.15, r + 0.25, standH / 2, 0, 0, 0, 0, false); // Leiter
    // Rohrstutzen
    for (let k = 0; k < 4; k++) {
      const a = rnd() * Math.PI * 2, yy = 3 + rnd() * (standH - 5);
      b.cyl(RUST, f, 0.35, 0.35, 2.5, Math.cos(a) * (r + 1), yy, Math.sin(a) * (r + 1), 0, -a, Math.PI / 2, 8);
    }
    if (state === 'geknickt') {
      // Bruchstelle: gezackter Rand, das obere Stück liegt quer am Boden
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.box(STEEL, f, r * 0.8, 1 + rnd() * 1.5, 0.15, Math.cos(a) * r, standH + 0.5, Math.sin(a) * r, 0, -a + Math.PI / 2, (rnd() - 0.5) * 0.5);
      }
      const len = h - standH, rot = 2.4;
      const cx = x + Math.cos(rot) * (len / 2 + 3), cz = z + Math.sin(rot) * (len / 2 + 3);
      const fy = groundUnder(cx, cz, r * 2, len, -rot + Math.PI / 2);
      const lf = frameAt(cx, fy + r * 0.8, cz, -rot + Math.PI / 2);
      b.cyl(STEEL, lf, r, r, len, 0, 0, 0, Math.PI / 2, 0, 0.05, 16);
      b.cyl(BURNT, lf, r + 0.02, r + 0.02, 3, 0, 0, -len / 2 + 1.5, Math.PI / 2, 0, 0, 16, false);
      for (let yy = -len / 2 + 4; yy < len / 2; yy += 6) b.cyl(PAINT, lf, r + 1.1, r + 1.1, 0.18, 0, -0.3, yy, Math.PI / 2 + 0.2, 0, 0.3, 16);
      for (let k = -len / 2 + 2; k < len / 2; k += 3.5) ctx.solids.push(circleSolid(cx + Math.sin(-rot + Math.PI / 2) * k, cz + Math.cos(-rot + Math.PI / 2) * k, r + 0.3, r * 2));
      ctx.smoke(x, z, y + standH);
    }
    ctx.solids.push(circleSolid(x, z, r + 1.2, standH));
  }
  // Stahlgerüst neben den Kolonnen, teils eingeknickt
  {
    const x = R.x + 16, z = R.z + 14;
    if (ok(x, z, 8)) {
      const y = groundUnder(x, z, 8, 8);
      const f = frameAt(x, y, z, 0.2);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const hh = sx > 0 && sz > 0 ? 9 : 18; // eine Ecke weggeknickt
        b.box(RUST2, f, 0.45, hh, 0.45, sx * 3.5, hh / 2, sz * 3.5);
      }
      for (let yy = 4; yy <= 16; yy += 4) {
        b.box(RUST2, f, 7.4, 0.35, 0.35, 0, yy, -3.5);
        b.box(RUST2, f, 0.35, 0.35, 7.4, -3.5, yy, 0);
        if (yy <= 8) { b.box(RUST2, f, 7.4, 0.35, 0.35, 0, yy, 3.5); b.box(RUST2, f, 0.35, 0.35, 7.4, 3.5, yy, 0); }
        else b.box(RUST2, f, 0.35, 0.35, 7.4, 3.5, yy - 2.4, 0, 0.6, 0, 0.3); // hängt herunter
      }
      b.box(STEEL, f, 7, 0.2, 7, 0, 8, 0, 0, 0, 0.04); // Gitterboden
      b.cyl(RUST, f, 1.4, 1.4, 6, 0, 10.5, 0, 0, 0, 0, 12); // Behälter auf dem Gerüst
      ctx.solids.push({ kind: 'box', x, z, r: 0, hw: 4, hd: 4, rot: 0.2, y: y - 0.5, h: 18 });
    }
  }

  // --- Rohrbrücken: lange Stahlstraßen mit Rohren, man fährt darunter durch. Ein Stück ist eingebrochen.
  const rack = (x0: number, z0: number, len: number, rot: number, breakAt: number) => {
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const ystart = g0(x0, z0);
    const f = frameAt(x0, ystart, z0, -rot + Math.PI / 2);
    // im Rahmen: Rohre laufen entlang z
    const bents = Math.floor(len / 7);
    for (let i = 0; i <= bents; i++) {
      const t = i * 7;
      const wx = x0 + ca * t, wz = z0 + sa * t;
      const gy = g0(wx, wz) - ystart;
      if (!ok(wx, wz, 3)) continue;
      const broken = Math.abs(i - breakAt) < 0.6;
      for (const s of [-1, 1]) {
        const lx = s * 3;
        const px = wx + (-sa) * lx * -1, pz = wz + ca * lx * -1;
        if (broken && s > 0) {
          // Stütze umgeknickt
          b.box(STEEL, f, 0.5, 6, 0.5, lx + 1.5, gy + 0.6, t, 0, 0, 1.2);
        } else {
          b.box(STEEL, f, 0.5, 6.2, 0.5, lx, gy + 3.1, t);
          ctx.solids.push(circleSolid(px, pz, 0.45, 6.2));
        }
      }
      if (!broken) b.box(STEEL, f, 6.8, 0.45, 0.5, 0, gy + 6, t);
    }
    // Rohre in Abschnitten; am Bruch sacken sie zu Boden
    const pipes = [[-2.2, 0.45, RUST], [-1.1, 0.3, STEEL], [0, 0.55, RUST2], [1.2, 0.35, TANK_WHITE], [2.3, 0.4, RUST]] as const;
    for (let i = 0; i < bents; i++) {
      const t0 = i * 7, t1 = t0 + 7, tm = (t0 + t1) / 2;
      const wx = x0 + ca * tm, wz = z0 + sa * tm;
      const gy = g0(wx, wz) - ystart;
      const sag = i === breakAt - 1 || i === breakAt;
      for (const [px, pr, pc] of pipes) {
        if (sag) {
          const dir = i === breakAt - 1 ? 1 : -1;
          b.cyl(pc, f, pr, pr, 7.3, px, gy + 3.4, tm, Math.PI / 2 + dir * 0.75, 0, 0, 8);
        } else {
          b.cyl(pc, f, pr, pr, 7.05, px, gy + 6.5 + pr, tm, Math.PI / 2, 0, 0, 8);
        }
      }
    }
  };
  rack(R.x - 30, R.z - 48, 84, 0, 7);
  rack(R.x + 34, R.z - 46, 76, Math.PI / 2, 4);

  // --- Fackelturm: schlanker Schlot mit verblassten Warnringen; oben brennt noch eine Restflamme
  const fx = R.x + 50, fz = R.z + 38;
  const fy = g0(fx, fz);
  const ff = frameAt(fx, fy, fz);
  const H = 44;
  b.cyl(0x6b6862, ff, 2.6, 3, 1.5, 0, 0, 0, 0, 0, 0, 12);
  for (let i = 0; i < 8; i++) b.cyl(i % 2 ? 0x8a3a2a : 0xa49e92, ff, 0.95 - i * 0.04, 1.0 - i * 0.04, H / 8, 0, 0.6 + (i + 0.5) * (H / 8), 0, 0, 0, 0, 10);
  b.cyl(BURNT, ff, 1.1, 0.8, 2, 0, H + 1.5, 0, 0, 0, 0, 10);
  for (let i = 0; i < 3; i++) {
    // Abspannseile zu Betonklötzen, eines gerissen und hängt am Schlot herunter
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const top = new THREE.Vector3(0, H * 0.75, 0);
    const gx = Math.cos(a) * 24, gz = Math.sin(a) * 24;
    if (i === 1) b.rod(0x2a2826, ff, top, new THREE.Vector3(1.4, H * 0.75 - 16, 0.6), 0.1);
    else b.rod(0x2a2826, ff, top, new THREE.Vector3(gx, g0(fx + gx, fz + gz) - fy + 0.8, gz), 0.1);
    b.box(0x7d776e, ff, 1.6, 1.2, 1.6, gx, g0(fx + gx, fz + gz) - fy + 0.3, gz);
  }
  ctx.solids.push(circleSolid(fx, fz, 1.6, H));
  const flame = new THREE.Group();
  flame.position.set(fx, fy + H + 2.5, fz);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(1.2, 5, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  outer.position.y = 2.2;
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  inner.position.y = 1.4;
  flame.add(outer, inner);
  ctx.group.add(flame);
  ctx.smoke(fx, fz, fy + H + 6);

  // --- Pumpenhalle aus Wellblech im Osten: Dach eingebrochen, Wände durchlöchert
  {
    const x = R.x + 38, z = R.z + 4, w = 22, d = 13, hh = 8, rot = Math.PI / 2;
    if (ok(x, z, 14)) {
      const y = groundUnder(x, z, w, d, rot);
      const f = frameAt(x, y, z, rot);
      b.box(0x4a4640, f, w + 0.6, 2, d + 0.6, 0, -0.8, 0);
      const panels = 9;
      for (let i = 0; i < panels; i++) {
        const px = -w / 2 + (w / panels) * (i + 0.5);
        for (const s of [-1, 1]) {
          if (s > 0 && (i === 3 || i === 4)) continue; // großes Loch, man kann hineinsehen
          const ph = hh * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.9 + s)));
          b.box(i % 3 ? RUST : RUST2, f, w / panels + 0.05, ph, 0.15, px, ph / 2, s * d / 2);
        }
      }
      for (const s of [-1, 1]) b.box(RUST2, f, 0.15, hh * 0.8, d, s * w / 2, hh * 0.4, 0);
      // Dachträger, das halbe Dach hängt hinein
      for (let i = -2; i <= 2; i++) b.box(STEEL, f, 0.3, 0.4, d + 0.4, i * 4.4, hh - 0.2, 0, i > 0 ? 0.35 : 0, 0, 0);
      b.box(STEEL, f, w * 0.5, 0.15, d * 0.9, -w * 0.25, hh + 0.2, 0, 0, 0, 0.04);
      b.box(STEEL, f, w * 0.45, 0.15, d * 0.9, w * 0.25, hh * 0.55, 0, 0.1, 0, -0.55);
      // Pumpen drinnen
      for (const px of [-6, 0]) b.cyl(0x3a3836, f, 1.2, 1.2, 2.5, px, 1.25, 0, 0, 0, Math.PI / 2, 10);
      ctx.solids.push({ kind: 'box', x, z, r: 0, hw: w / 2 + 0.3, hd: d / 2 + 0.3, rot, y: y - 0.5, h: hh });
    }
  }

  // --- Zaun ringsum, an vielen Stellen umgerissen
  {
    const segLen = 6;
    const sides: [number, number, number, number][] = [
      [R.x - R.hw + 2, R.z - R.hd + 2, 1, 0], [R.x - R.hw + 2, R.z + R.hd - 2, 1, 0],
      [R.x - R.hw + 2, R.z - R.hd + 2, 0, 1], [R.x + R.hw - 2, R.z - R.hd + 2, 0, 1],
    ];
    for (const [sx, sz, dx, dz] of sides) {
      const L = dx ? R.hw * 2 - 4 : R.hd * 2 - 4;
      for (let t = 0; t < L; t += segLen) {
        const x = sx + dx * (t + segLen / 2), z = sz + dz * (t + segLen / 2);
        if (!ok(x, z, 5)) continue;
        const roll = rnd();
        if (roll < 0.25) continue; // Lücke
        const rot = dx ? 0 : Math.PI / 2;
        const y = g0(x, z);
        const f = frameAt(x, y, z, rot);
        if (roll < 0.45) {
          // umgefallenes Feld liegt flach im Sand
          b.box(0x3a3836, f, segLen, 0.08, 2.4, 0, 0.15, 1.3, 0, 0, 0, false);
          continue;
        }
        const lean = roll < 0.6 ? 0.35 : 0;
        b.box(0x4a4846, f, 0.15, 2.6, 0.15, -segLen / 2, 1.3, 0, lean, 0, 0);
        b.box(0x4a4846, f, segLen, 0.1, 0.1, 0, 2.5 - lean * 1.2, lean * 0.4, 0, 0, 0, false);
        // Maschendraht als dunkles Gitter
        b.box(0x2e2c2a, f, segLen, 2.2, 0.04, 0, 1.3 - lean * 0.6, lean * 0.4, lean, 0, 0, false);
        if (!lean) ctx.solids.push({ kind: 'box', x, z, r: 0, hw: segLen / 2, hd: 0.2, rot, y: y - 0.5, h: 3 });
      }
    }
  }

  // --- Ölfässer und ein ausgebrannter Tanklaster an der Einfahrt
  for (let i = 0; i < 50; i++) {
    const cx = R.x + (rnd() - 0.5) * R.hw * 1.6, cz = R.z + (rnd() - 0.5) * R.hd * 1.6;
    const n = 1 + Math.floor(rnd() * 4);
    if (!ok(cx, cz, 3)) continue;
    for (let k = 0; k < n; k++) {
      const x = cx + (rnd() - 0.5) * 2.5, z = cz + (rnd() - 0.5) * 2.5;
      const lying = rnd() < 0.35;
      const f = frameAt(x, g0(x, z), z, rnd() * 3);
      b.cyl([RUST, 0x2f4a5a, 0x7a2a1e, BURNT][Math.floor(rnd() * 4)], f, 0.4, 0.4, 0.95, 0, lying ? 0.4 : 0.47, 0, lying ? Math.PI / 2 : 0, 0, 0, 8);
    }
  }
  {
    const x = R.x + 12, z = R.z + R.hd - 12, rot = 0.25;
    if (ok(x, z, 9)) {
      const y = groundUnder(x, z, 2.6, 12, rot);
      const f = frameAt(x, y, z, rot, 0, 0.06);
      b.box(BURNT, f, 2.5, 2.4, 3, 0, 1.6, 4.5); // Führerhaus
      b.box(DARK, f, 2.2, 0.9, 0.1, 0, 2.3, 6.02, 0, 0, 0, false);
      b.cyl(0x4a4240, f, 1.3, 1.3, 8, 0, 2.1, -1.5, Math.PI / 2, 0, 0, 14);
      b.box(STEEL, f, 2.2, 0.4, 11, 0, 0.6, 0);
      for (const k of [5, -1, -4.5]) for (const s of [-1, 1]) b.cyl(0x1c1a18, f, 0.5, 0.5, 0.4, s * 1.15, 0.5, k, 0, 0, Math.PI / 2, 8, false);
      ctx.solids.push({ kind: 'box', x, z, r: 0, hw: 1.4, hd: 6, rot, y: y - 0.5, h: 3.4 });
    }
  }

  b.flush(ctx.group);
  return flame;
}

/** Ausgebranntes Auto als Deckung */
function burntCar(ctx: RuinCtx, b: Batch, rnd: () => number, x: number, z: number, rot: number) {
  const y = groundUnder(x, z, 2, 4.4, rot);
  const tilt = rnd() < 0.15 ? 0.5 : 0; // schräg in den Graben gerutscht
  const f = frameAt(x, y, z, rot, 0, tilt);
  const body = [0x2b2724, 0x4a3226, 0x5a524a, 0x3d3a35][Math.floor(rnd() * 4)];
  b.box(body, f, 1.9, 0.75, 4.4, 0, 0.55, 0);
  b.box(body, f, 1.7, 0.6, 2.1, 0, 1.2, -0.2);
  b.box(DARK, f, 1.72, 0.42, 1.6, 0, 1.22, -0.2, 0, 0, 0, false);
  for (const [wx, wz] of [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]]) {
    if (rnd() < 0.3) continue; // Felge fehlt
    b.cyl(0x1c1a18, f, 0.34, 0.34, 0.25, wx, 0.25, wz, 0, 0, Math.PI / 2, 8, false);
  }
  ctx.solids.push({ kind: 'box', x, z, r: 0, hw: 1.0, hd: 2.2, rot, y: y - 0.5, h: 2 });
}

// ---------------------------------------------------------------- Alte Fernstraße

/** Asphalt-Textur: Risse, Flickstellen, Schlaglöcher (durchsichtig), verblasste Mittellinie, Sandverwehungen */
function asphaltTexture(): THREE.CanvasTexture {
  const W = 256, H = 2048; // 13 m breit, 80 m lang
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const rnd = seeded(66);
  const px = W / 13, pm = H / 80; // Pixel je Meter quer/längs
  // Fahrbahn mit ausgefransten Rändern
  g.fillStyle = '#403f42';
  g.beginPath();
  const edge = (y: number, s: number) => 0.4 * px + Math.abs(Math.sin(y * 0.013 + s) * 0.9 + Math.sin(y * 0.051 + s * 2) * 0.5) * px;
  g.moveTo(edge(0, 0), 0);
  for (let y = 0; y <= H; y += 16) g.lineTo(edge(y, 0) + rnd() * 6, y);
  for (let y = H; y >= 0; y -= 16) g.lineTo(W - edge(y, 3) - rnd() * 6, y);
  g.closePath();
  g.fill();
  // Körnung
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  g.globalCompositeOperation = 'source-atop';
  // Flickstellen in anderem Grau
  for (let i = 0; i < 18; i++) {
    g.fillStyle = rnd() < 0.5 ? '#4b4a4c' : '#333235';
    g.fillRect(rnd() * W * 0.8, rnd() * H, (1 + rnd() * 4) * px, (1.5 + rnd() * 5) * pm);
  }
  // verblasste Rand- und Mittellinien, stückweise abgeplatzt
  g.fillStyle = 'rgba(200,192,170,0.55)';
  for (let y = 0; y < H; y += 9 * pm) {
    if (rnd() < 0.25) continue;
    g.fillRect(W / 2 - 3, y, 6, 3 * pm * (0.4 + rnd() * 0.6));
  }
  for (const xx of [1.6 * px, W - 1.6 * px - 4]) {
    for (let y = 0; y < H; y += 24) if (rnd() < 0.6) g.fillRect(xx, y, 4, 24);
  }
  // Risse: lange Längsrisse und Netzrisse
  g.strokeStyle = 'rgba(15,14,13,0.85)';
  for (let i = 0; i < 70; i++) {
    g.lineWidth = 1 + rnd() * 2;
    let x = rnd() * W, y = rnd() * H;
    g.beginPath(); g.moveTo(x, y);
    const len = 6 + rnd() * 20, dir = rnd() < 0.6 ? 0 : 1;
    for (let k = 0; k < len; k++) {
      x += dir ? (rnd() - 0.5) * 30 : (rnd() - 0.5) * 10;
      y += dir ? (rnd() - 0.5) * 12 : 8 + rnd() * 14;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * W, cy = rnd() * H, r = (1 + rnd() * 2.5) * px;
    g.lineWidth = 1;
    for (let k = 0; k < 14; k++) {
      g.beginPath();
      g.moveTo(cx + (rnd() - 0.5) * r * 2, cy + (rnd() - 0.5) * r * 2);
      g.lineTo(cx + (rnd() - 0.5) * r * 2, cy + (rnd() - 0.5) * r * 2);
      g.stroke();
    }
  }
  // Sand, der über die Straße geweht ist
  for (let i = 0; i < 26; i++) {
    const y = rnd() * H, x = rnd() < 0.5 ? 0 : W;
    const grd = g.createRadialGradient(x, y, 0, x, y, (2 + rnd() * 5) * px);
    grd.addColorStop(0, 'rgba(182,163,133,0.9)');
    grd.addColorStop(1, 'rgba(182,163,133,0)');
    g.fillStyle = grd;
    g.fillRect(0, y - 8 * pm, W, 16 * pm);
  }
  // Schlaglöcher: herausgebrochen, darunter sieht man den Sand
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 30; i++) {
    const cx = rnd() * W, cy = rnd() * H, r = (0.3 + rnd() * 1.1) * px;
    g.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.6);
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.3);
    }
    g.closePath();
    g.fill();
  }
  // Ränder bröckeln stärker
  for (let i = 0; i < 160; i++) {
    const side = rnd() < 0.5 ? 0 : W;
    const cy = rnd() * H, r = (0.3 + rnd() * 1) * px;
    g.beginPath();
    g.arc(side + (side ? -1 : 1) * rnd() * px * 1.5, cy, r, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Alte Fernstraße von Nord nach Süd: ein dünnes Asphaltband, das auf dem Gelände liegt.
 * Wo Bomben eingeschlagen sind, fehlt sie. Am Rand liegen Asphaltbrocken, Leitplankenreste,
 * verbogene Schilder und Wracks, in der Mitte die Reste einer eingestürzten Brücke.
 */
export function buildOldRoad(ctx: RuinCtx) {
  const b = new Batch();
  const rnd = seeded(1961);
  const W = OLD_ROAD_HALF * 2;
  const zEnd = RIM_START + 20, step = 2, across = 8;
  const blocked = (x: number, z: number) =>
    mountainAt(x, z) > 0.35 || craterDepth(x, z) < -1.1 || MOUNTAINS.some((m) => Math.hypot(x - m.x, z - m.z) < m.R + 8);

  // --- Asphaltband
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const rows = Math.floor((zEnd * 2) / step) + 1;
  for (let r = 0; r < rows; r++) {
    const z = -zEnd + r * step;
    const cx = oldRoadX(z);
    for (let a = 0; a <= across; a++) {
      const u = a / across;
      const x = cx + (u - 0.5) * W;
      pos.push(x, heightAt(x, z) + 0.12, z);
      uv.push(u, z / 80);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    const z = -zEnd + (r + 0.5) * step, cx = oldRoadX(z);
    // Lücke, wo ein Krater die Straße zerrissen hat oder Berge im Weg sind
    if (blocked(cx - W / 2, z) || blocked(cx, z) || blocked(cx + W / 2, z)) continue;
    for (let a = 0; a < across; a++) {
      const i0 = r * (across + 1) + a, i1 = i0 + 1, i2 = i0 + across + 1, i3 = i2 + 1;
      idx.push(i0, i2, i1, i1, i2, i3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const at = asphaltTexture();
  const mat = toon(0xffffff, at);
  mat.normalMap = normalMapFrom(at.image as HTMLCanvasElement, 2.5);
  mat.normalMap.wrapS = THREE.ClampToEdgeWrapping;
  mat.roughness = 0.92;
  mat.alphaTest = 0.5;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  const road = new THREE.Mesh(geo, mat);
  road.receiveShadow = true;
  ctx.group.add(road);

  const onRoad = (z: number) => !blocked(oldRoadX(z), z);

  // --- Herausgebrochene Asphaltschollen an den Rändern und an den Kraterkanten
  let prevOk = true;
  for (let z = -zEnd; z < zEnd; z += 1.5) {
    const ok = onRoad(z);
    const cx = oldRoadX(z);
    const atGap = ok !== prevOk;
    prevOk = ok;
    if (!ok) continue;
    const n = atGap ? 6 : rnd() < 0.22 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      const side = atGap ? (rnd() - 0.5) * W : (rnd() < 0.5 ? -1 : 1) * (OLD_ROAD_HALF + 0.3 + rnd() * 1.6);
      const x = cx + side, zz = z + (rnd() - 0.5) * 2;
      const f = frameAt(x, heightAt(x, zz) + 0.1, zz, rnd() * 3);
      b.box(0x3f3e41, f, 0.6 + rnd() * 1.6, 0.18, 0.5 + rnd() * 1.4, 0, 0, 0, (rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.7);
    }
  }

  // --- Leitplankenreste auf der Ostseite, in Abschnitten, teils verbogen oder umgerissen
  for (let z0 = -zEnd + 30; z0 < zEnd - 30; z0 += 70 + rnd() * 60) {
    const run = 24 + rnd() * 40;
    for (let z = z0; z < z0 + run; z += 4) {
      const x = oldRoadX(z + 2) + OLD_ROAD_HALF + 1.2;
      if (!onRoad(z + 2) || !freeOf(ctx, x, z + 2, 4)) continue;
      const roll = rnd();
      if (roll < 0.15) continue;
      const y = heightAt(x, z + 2);
      const f = frameAt(x, y, z + 2);
      if (roll < 0.3) {
        // umgerissen, liegt im Sand
        b.box(0x8a8c8f, f, 0.1, 0.35, 4, 0.8, 0.15, 0, 0, 0.4, Math.PI / 2 - 0.2);
        continue;
      }
      const lean = roll < 0.5 ? 0.4 + rnd() * 0.4 : 0;
      b.box(0x5a5856, f, 0.15, 1, 0.15, 0, 0.4, -2, 0, 0, lean);
      b.box(0x8a8c8f, f, 0.1, 0.35, 4.05, lean * 0.4, 0.75 - lean * 0.3, 0, 0, 0, lean);
      if (!lean) ctx.solids.push({ kind: 'box', x, z: z + 2, r: 0, hw: 0.15, hd: 2, rot: 0, y: y - 0.5, h: 1.4 });
    }
  }

  // --- Verbogene Schilder ohne Schrift (verblasst, Farbe abgeplatzt)
  for (let i = 0; i < 9; i++) {
    const z = -zEnd + 60 + (i + rnd() * 0.6) * ((zEnd * 2 - 120) / 9);
    if (!onRoad(z)) continue;
    const side = rnd() < 0.5 ? -1 : 1;
    const x = oldRoadX(z) + side * (OLD_ROAD_HALF + 2.2);
    if (!freeOf(ctx, x, z, 3)) continue;
    const lean = (rnd() - 0.5) * 0.9;
    const f = frameAt(x, heightAt(x, z), z, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0, lean);
    b.box(0x5a5856, f, 0.12, 3, 0.12, 0, 1.5, 0);
    const shape = rnd();
    if (shape < 0.4) b.box(0x7a2a1e, f, 1.1, 1.1, 0.06, 0, 3, 0.08, 0, 0, Math.PI / 4); // Raute
    else if (shape < 0.7) b.cyl(0x2f4a5a, f, 0.6, 0.6, 0.06, 0, 3, 0.08, Math.PI / 2, 0, 0, 14);
    else b.box(0x8a8c8f, f, 1.8, 1, 0.06, 0, 3, 0.08);
    b.box(0x4a3a30, f, 0.5, 0.4, 0.07, 0.2, 3.1, 0.1, 0, 0, 0.4, false); // Rostfleck
  }

  // --- Liegengebliebene Wracks auf der Fahrbahn
  for (let i = 0; i < 9; i++) {
    const z = (rnd() - 0.5) * (zEnd * 2 - 80);
    if (!onRoad(z)) continue;
    const x = oldRoadX(z) + (rnd() - 0.5) * W * 0.7;
    if (!freeOf(ctx, x, z, 6)) continue;
    burntCar(ctx, b, rnd, x, z, (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 1.2);
  }

  // --- Eingestürzte Autobahnbrücke quer über der Straße: die Mitte ist heruntergefallen
  {
    const z = -150, cx = oldRoadX(z);
    if (freeOf(ctx, cx, z, 30)) {
      const g = (x: number) => heightAt(x, z);
      const deckY = g(cx) + 7.5;
      const f0 = frameAt(cx, 0, z);
      const pillar = (x: number) => {
        for (const dz of [-3, 3]) {
          const y = g(cx + x);
          const ph = deckY - y + 1;
          b.box(0x8a8c8f, f0, 1.3, ph, 1.3, x, y - 1 + ph / 2, dz);
          ctx.solids.push(circleSolid(cx + x, z + dz, 0.9, deckY - y));
        }
        b.box(0x7d8084, f0, 2, 1, 8.5, x, deckY + 0.2, 0); // Querträger
      };
      for (const x of [-30, -12, 12, 30]) pillar(x);
      // Brückenteile außen liegen noch auf, enden in Bruchkanten mit Bewehrung
      for (const s of [-1, 1]) {
        b.box(0x9c9fa2, f0, 22, 1.1, 10, s * 25, deckY + 1.2, 0, 0, 0, s * -0.02);
        b.box(0x5f6266, f0, 22, 0.8, 0.4, s * 25, deckY + 2.1, -4.8);
        b.box(0x5f6266, f0, 18, 0.8, 0.4, s * 27, deckY + 2.1, 4.8);
        for (let k = 0; k < 7; k++) {
          const bl = 1.5 + rnd() * 2.5;
          b.box(REBAR, f0, 0.12, bl, 0.12, s * (14 - 0.2), deckY + 1 - bl * 0.3, -4 + k * 1.3, (rnd() - 0.5) * 0.6, 0, s * (0.9 + rnd() * 0.5), false);
        }
      }
      // heruntergefallenes Mittelstück: ein Ende auf dem Boden, das andere noch am Pfeiler, eine Spur bleibt frei
      const fx = cx - 5;
      const fallen = frameAt(fx, g(fx) + 2.6, z + 1.5, 0.12, 0, 0.32);
      b.box(0x9c9fa2, fallen, 16, 1.1, 7, 0, 0, 0);
      b.box(SOOT, fallen, 6, 1.12, 3, 3, 0, 1, 0, 0, 0, false);
      ctx.solids.push({ kind: 'box', x: fx - 2, z: z + 1.5, r: 0, hw: 6, hd: 3.6, rot: 0.12, y: g(fx) - 0.5, h: 4.5 });
      b.heap(RUBBLE, f0, 6, 1.4, 4, -9, g(cx - 9) - 0.3, 5);
      b.heap(RUBBLE, f0, 4, 1, 3, 6, g(cx + 6) - 0.3, -4);
      for (let k = 0; k < 16; k++) {
        const x = (rnd() - 0.5) * 24, dz = (rnd() - 0.5) * 14;
        b.box(0x9c9fa2, f0, 0.6 + rnd() * 1.5, 0.3 + rnd() * 0.5, 0.6 + rnd() * 1.2, x, g(cx + x) + 0.1, dz, rnd(), rnd() * 3, rnd());
      }
    }
  }

  b.flush(ctx.group);
}
