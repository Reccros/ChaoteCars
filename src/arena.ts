import type { TowerKind } from './tower';
import * as THREE from 'three';
import { chalkTexture, clamp, mesh, seeded, toon } from './render';
import { buildCity, buildOldRoad, buildRefinery, type RuinCtx } from './ruins';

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
  [131, -100, 14, 2.2], [144, 112, 17, 2.8], [-150, 144, 15, 2.4], [10, 150, 14, 2.4], [-20, -150, 16, 2.6],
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
 * Zwei steile Tafelberge in der Spielfläche. Nur eine in den Hang geschnittene Straße
 * windet sich nach oben, alles andere ist zu steil zum Hochfahren.
 */
interface Mountain { x: number; z: number; R: number; top: number; H: number; turns: number; start: number; }
export const MOUNTAINS: Mountain[] = [
  { x: -204, z: 204, R: 124, top: 24, H: 102, turns: 1.8, start: 0.6 },
  { x: 265, z: 70, R: 116, top: 22, H: 90, turns: 1.7, start: 2.8 },
];
const ROAD_HALF = 5;

/** Höhe eines Bergs samt Straße, oder null außerhalb */
function mountainHeight(m: Mountain, wx: number, wz: number): number | null {
  const dx = wx - m.x, dz = wz - m.z;
  const d = Math.hypot(dx, dz);
  if (d > m.R + 12) return null;
  // Bergkörper: steile Flanken, flache Kuppe
  let h = m.H * (1 - smooth(m.top, m.R, d));
  // Straße: Spirale vom Fuß (t = 0) bis zur Kuppe (t = 1)
  const phi = Math.atan2(dz, dx);
  const span = m.turns * Math.PI * 2;
  let best = Infinity, roadY = 0;
  for (let k = -1; k <= 2; k++) {
    const t = (phi - m.start + Math.PI * 2 * k) / span;
    if (t < -0.08 || t > 1) continue;
    const tc = Math.max(0, t);
    const r = m.R - 2 - (m.R - 2 - m.top) * tc;
    const off = Math.abs(d - r);
    if (off < best) { best = off; roadY = m.H * tc; }
  }
  lastRoad = 1 - smooth(ROAD_HALF - 1, ROAD_HALF + 0.5, best);
  if (best < ROAD_HALF + 3) {
    const k = 1 - smooth(ROAD_HALF, ROAD_HALF + 3, best);
    h = h * (1 - k) + roadY * k;
  }
  return h;
}
let lastRoad = 0;
const ZONES = [CITY, REFINERY];

/** 1 auf einer Bergstraße, 0 daneben (für die Färbung) */
export function roadAt(wx: number, wz: number): number {
  for (const m of MOUNTAINS) {
    lastRoad = 0;
    if (mountainHeight(m, wx, wz) !== null) return lastRoad;
  }
  return 0;
}

/** Geländehöhe an einer Stelle (Meter). */
export function heightAt(wx: number, wz: number): number {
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
  for (const m of MOUNTAINS) {
    const mh = mountainHeight(m, wx, wz);
    if (mh !== null) { h += mh; break; }
  }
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

interface Smoke { mesh: THREE.Mesh; base: THREE.Vector3; t: number; speed: number; }

export class Arena {
  group = new THREE.Group();
  solids: Solid[] = [];
  private smokes: Smoke[] = [];
  private ash!: THREE.Points;
  private rotor = new THREE.Group();

  /** Mitte: schwache Türme (Silber), außen: starke Festungstürme (Gold) */
  towerSpots: [number, number, TowerKind][] = [
    [-115, -60, 'schwach'], [100, -105, 'schwach'], [-55, 125, 'schwach'], [125, 30, 'schwach'],
    [-360, -300, 'stark'], [350, -330, 'stark'], [-385, 335, 'stark'], [380, 300, 'stark'],
    // Feuertürme auf den Gipfeln
    ...MOUNTAINS.map((m) => [m.x, m.z, 'feuer'] as [number, number, TowerKind]),
  ];
  /** Tanklager: rostige Treibstofftanks, die riesig explodieren */
  tankSpots: [number, number][] = [
    [-20, -128], [138, 8], [-128, 18], [40, 128],
  ].map(([x, z]) => [x * S, z * S] as [number, number]);
  spawnPoints: [number, number][] = [
    [-156, -12], [156, -12], [-62, 156], [150, -156], [-150, -156], [138, 150], [0, 25],
  ].map(([x, z]) => [x * S, z * S] as [number, number]);
  /** Kisten liegen entlang einer Rundstrecke um die Kesselmitte */
  cratePoints: [number, number][] = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2 + Math.PI / 2;
    const r = (i % 2 === 0 ? 118 : 74) * S;
    return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)] as [number, number];
  }).filter(([x, z]) => MOUNTAINS.every((m) => Math.hypot(x - m.x, z - m.z) > m.R + 12))
    .concat(MOUNTAINS.map((m) => [m.x + m.top * 0.6, m.z] as [number, number]));
  constructor(scene: THREE.Scene) {
    this.buildTerrain();
    this.buildWindTurbine(68 * S, -44 * S);
    this.buildCover();
    this.buildSmoke();
    this.buildZones();
    this.buildAsh();
    scene.add(this.group);
  }

  private buildTerrain() {
    const size = HALF * 2 + 260, seg = 600;
    const valley = new THREE.Color(0x76654f), crest = new THREE.Color(0xb6a385);
    const scorch = new THREE.Color(0x2b2622), ash = new THREE.Color(0x8a857e), tmp = new THREE.Color();
    const rock = new THREE.Color(0x6a5c4f), rockDark = new THREE.Color(0x4a4038), rockTmp = new THREE.Color(), roadCol = new THREE.Color(0x5e4a3a);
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
        // Fels an den Randbergen, in Bändern geschichtet
        const m = mountainAt(x, z);
        if (m > 0.02) tmp.lerp(rockTmp.copy(rock).lerp(rockDark, 0.5 + 0.5 * Math.sin(h * 0.3)), smooth(0.05, 0.45, m));
        colors.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
    };

    const tex = chalkTexture('#ffffff');
    tex.repeat.set(240, 240);
    const mat = toon(0xffffff, tex);
    mat.vertexColors = true;

    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    shade(geo);
    // Unter den Bergen ein Loch lassen: dort liegen feinere Flicken, damit die Straße saubere Kanten hat
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const inside = (i: number) => MOUNTAINS.some((m) => Math.abs(pos.getX(i) - m.x) < m.R + 10 && Math.abs(pos.getZ(i) - m.z) < m.R + 10);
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
      const kind = k++ % 5;
      if (kind === 4) this.wreck(x, z, rot, rnd);
      else if (kind === 2) this.ruinWall(x, z, rot, rnd, color);
      else {
        // kleine Häuserruine wie draußen hinter dem Zaun, aber begehbar umfahrbar
        const w = 7 + rnd() * 7, depth = 6 + rnd() * 4, floors = 1 + Math.floor(rnd() * 3);
        const base = this.ruinBlock(rnd, x, z, w, depth, floors, rot, color, false);
        this.solids.push({ kind: 'box', x, z, r: 0, hw: w / 2 + 0.3, hd: depth / 2 + 0.3, rot, y: base - 1, h: floors * 3.2 + 1 });
      }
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

  private ruinWall(x: number, z: number, rot: number, rnd: () => number, color: number) {
    const len = 9 + rnd() * 7, thick = 0.7;
    const g = new THREE.Group();
    const cols = Math.round(len / 1.5);
    let hMax = 0;
    for (let i = 0; i < cols; i++) {
      // gezackte Abbruchkante
      const h = 2.2 + Math.abs(Math.sin(i * 1.7 + rnd() * 2)) * 2.4;
      hMax = Math.max(hMax, h);
      const piece = mesh(new THREE.BoxGeometry(len / cols + 0.02, h, thick), color);
      piece.position.set(-len / 2 + (i + 0.5) * (len / cols), h / 2 - 0.4, 0);
      g.add(piece);
      if (i % 3 === 1 && h > 3) {
        const hole = mesh(new THREE.BoxGeometry(0.9, 0.9, thick + 0.05), 0x1e1b18, { edges: false, cast: false });
        hole.position.set(piece.position.x, h - 1.5, 0);
        g.add(hole);
      }
    }
    for (let i = 0; i < 6; i++) {
      const brick = mesh(new THREE.BoxGeometry(0.6 + rnd() * 0.8, 0.3 + rnd() * 0.4, 0.5 + rnd() * 0.6), color);
      brick.position.set((rnd() - 0.5) * len, 0.1, (rnd() < 0.5 ? -1 : 1) * (1 + rnd() * 1.5));
      brick.rotation.set(rnd(), rnd() * 3, rnd());
      g.add(brick);
    }
    this.placeBox(g, x, z, len, thick, hMax - 0.4, rot);
  }

  /** Zerbombter Betonblock, Fundament im Boden. Gibt die Bodenhöhe zurück. */
  private ruinBlock(rnd: () => number, x: number, z: number, w: number, depth: number, floors: number, rot: number, color: number, bigRubble: boolean) {
      const base = groundUnder(x, z, w, depth, rot);
      const b = new THREE.Group();
      // Fundament reicht in den Boden, nichts schwebt
      const plinth = mesh(new THREE.BoxGeometry(w + 0.6, 3, depth + 0.6), 0x4a4640);
      plinth.position.y = -1.2;
      b.add(plinth);
      const cols = 3, segW = w / cols;
      /** Oberkante jeder Säule: nur auf vorhandenen unteren Teilen weiterbauen, nichts schwebt */
      const colTop = new Array(cols).fill(0);
      for (let f = 0; f < floors; f++) {
        for (let c = 0; c < cols; c++) {
          if (colTop[c] < f * 3.2) continue; // darunter fehlt etwas
          if (f > 0 && rnd() < 0.15 + f * 0.1) continue;
          const hgt = f === floors - 1 ? 1 + rnd() * 2.6 : 3.2;
          const block = mesh(new THREE.BoxGeometry(segW - 0.3, hgt, depth), color);
          block.position.set(-w / 2 + segW * (c + 0.5), f * 3.2 + hgt / 2, 0);
          b.add(block);
          colTop[c] = f * 3.2 + hgt;
          if (hgt > 2) {
            for (const side of [-1, 1]) {
              const win = mesh(new THREE.BoxGeometry(segW * 0.45, 1.3, 0.2), 0x1e1b18, { edges: false, cast: false });
              win.position.set(block.position.x, f * 3.2 + 1.8, side * (depth / 2 + 0.02));
              b.add(win);
            }
          }
        }
      }
      // Schuttberg am Fuß
      if (bigRubble) {
      const rubble = mesh(new THREE.SphereGeometry(1, 8, 5), color, { edges: false });
      rubble.scale.set(w * 0.5, 2.2, 3.5);
      rubble.position.set((rnd() - 0.5) * w * 0.5, 0, depth / 2 + 1.5);
      b.add(rubble);
      }
      for (let k = 0; k < 3; k++) {
        const bh = 3 + rnd() * 4;
        const beam = mesh(new THREE.BoxGeometry(0.3, bh, 0.3), 0x3a2a20, { edges: false });
        // Bewehrung ragt aus der Oberkante einer Säule
        const c = Math.floor(rnd() * cols);
        beam.position.set(-w / 2 + segW * (c + 0.2 + rnd() * 0.6), colTop[c] + bh * 0.4, (rnd() - 0.5) * depth * 0.8);
        beam.rotation.set((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8);
        b.add(beam);
      }
      b.position.set(x, base, z);
      b.rotation.y = rot;
      this.group.add(b);
      return base;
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
  }

  private flame: THREE.Object3D | null = null;

  /** Eine einzelne Rauchsäule über einem Punkt */
  private addSmokeColumn(x: number, z: number, y: number, rnd: () => number) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const base = new THREE.Vector3(x, y, z);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1f1c1a, transparent: true, opacity: 0.5, depthWrite: false }));
      this.group.add(m);
      this.smokes.push({ mesh: m, base, t: i / 16, speed: 0.035 + rnd() * 0.02 });
    }
  }

  /** Rauchsäulen von brennenden Ruinen */
  private buildSmoke() {
    const rnd = seeded(23);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    for (let s = 0; s < 16; s++) {
      const a = rnd() * Math.PI * 2, d = (262 + rnd() * 50) * S;
      const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
      base.y = heightAt(base.x, base.z) + 6;
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2f2b28, transparent: true, opacity: 0.5, depthWrite: false }));
        this.group.add(m);
        this.smokes.push({ mesh: m, base, t: i / 16, speed: 0.04 + rnd() * 0.02 });
      }
    }
  }

  /** Asche und Staub, die um den Spieler herum durch die Luft treiben */
  private buildAsh() {
    const n = 1400;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = (Math.random() - 0.5) * 140;
      p[i * 3 + 1] = Math.random() * 40;
      p[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.ash = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9a948c, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false }));
    this.ash.frustumCulled = false;
    this.group.add(this.ash);
  }

  update(dt: number, time: number, cx = 0, cy = 0, cz = 0) {
    for (const s of this.smokes) {
      s.t = (s.t + s.speed * dt) % 1;
      const k = s.t;
      s.mesh.position.set(s.base.x + Math.sin(time * 0.2 + k * 6) * 3 + k * 25, s.base.y + k * 80, s.base.z + k * 8);
      s.mesh.scale.setScalar(3 + k * 16);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k) * Math.min(1, k * 8);
    }
    // Restflamme auf dem Fackelturm der Raffinerie flackert
    if (this.flame) {
      const f = 1 + Math.sin(time * 13) * 0.12 + Math.sin(time * 31) * 0.08;
      this.flame.scale.set(f, 1 + Math.sin(time * 9 + 1) * 0.2, f);
      this.flame.rotation.z = Math.sin(time * 1.7) * 0.15;
    }
    // Rotor quietscht im Wind hin und her
    this.rotor.rotation.z = Math.sin(time * 0.35) * 0.25 + Math.sin(time * 1.3) * 0.03;
    this.ash.position.set(cx, cy - 5, cz);
    const pos = this.ash.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + (4 + Math.sin(i) * 1.5) * dt;
      let y = pos.getY(i) - (0.6 + (i % 5) * 0.15) * dt;
      if (x > 70) x -= 140;
      if (y < -2) y += 42;
      pos.setXY(i, x, y);
    }
    pos.needsUpdate = true;
  }
}

/** Schnittpunkt eines Strahls mit dem Gelände (für die Maus-Zielhilfe). */
export function rayTerrain(origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): boolean {
  let prev = 0;
  for (let t = 1; t < 600; t += 1.5) {
    const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
    if (y < heightAt(x, z)) {
      let lo = prev, hi = t;
      for (let k = 0; k < 12; k++) {
        const m = (lo + hi) / 2;
        if (origin.y + dir.y * m < heightAt(origin.x + dir.x * m, origin.z + dir.z * m)) hi = m; else lo = m;
      }
      out.copy(dir).multiplyScalar(hi).add(origin);
      return true;
    }
    prev = t;
  }
  return false;
}
