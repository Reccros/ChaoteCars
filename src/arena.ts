import * as THREE from 'three';
import { chalkTexture, clamp, mesh, seeded, toon } from './render';

// Karte "Glutkessel": eine verwüstete Wüste nach dem Krieg. Dünen, Bombenkrater,
// Brandflecken, Ruinen und Rauchsäulen am Horizont, Asche in der Luft.
// In der Spielfläche gibt es keine festen Hindernisse, nur Höhen und Tiefen.
// Norden = -z (oben auf dem Bildschirm), Osten = +x. Spielfläche 160 x 160 m.

export type PickupType = 'wrench' | 'nitro' | 'silber';

export const HALF = 80;

const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Bombenkrater: x, z, Radius, Tiefe
const CRATERS: [number, number, number, number][] = [
  [-22, -8, 9, 3.2], [28, 8, 7, 2.6], [-55, -30, 8, 2.8], [18, -30, 6, 2.2], [-30, 45, 10, 3.4],
  [50, -38, 6, 2], [-8, 28, 5, 1.8], [58, 40, 8, 2.8], [-60, 60, 7, 2.4], [26, -62, 7, 2.5], [-48, 8, 5, 1.6],
];

function craterAt(x: number, z: number): number {
  let h = 0;
  for (const [cx, cz, r, d] of CRATERS) {
    const q = Math.hypot(x - cx, z - cz) / r;
    if (q < 1) h -= d * (1 - q * q) * (1 - q * q) - d * 0.25 * smooth(0.55, 1, q);
    else if (q < 1.5) h += d * 0.25 * (1 - smooth(1, 1.5, q));
  }
  return h;
}

/** Geländehöhe an einer Stelle (Meter). */
export function heightAt(x: number, z: number): number {
  let h =
    3.2 * Math.sin(x * 0.045 + Math.sin(z * 0.031) * 1.6) * Math.cos(z * 0.037 + 0.6) +
    1.9 * Math.sin((x + z) * 0.071 + 1.3) +
    0.9 * Math.sin(x * 0.13 - z * 0.094);
  h += craterAt(x, z);
  // Zum Rand hin steigt der Kessel an
  const r = Math.max(Math.abs(x), Math.abs(z));
  h += 10 * smooth(64, 82, r) + Math.max(0, r - 82) * 0.25;
  return h;
}

/** Steigung (dh/dx, dh/dz) */
export function gradAt(x: number, z: number): [number, number] {
  const e = 0.4;
  return [
    (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e),
    (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e),
  ];
}

interface Smoke { mesh: THREE.Mesh; base: THREE.Vector3; t: number; speed: number; }

export class Arena {
  group = new THREE.Group();
  private smokes: Smoke[] = [];
  private ash!: THREE.Points;

  towerSpots: [number, number][] = [
    [-40, -40], [35, -45], [-45, 30], [45, 25],
  ];
  /** Kistenroute: eine Runde um die Kesselmitte, in dieser Reihenfolge abzufahren */
  cratePoints: [number, number][] = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? 44 : 30;
    return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)] as [number, number];
  });
  spawnPoints: [number, number][] = [
    [-62, -5], [62, -5], [-25, 62], [60, -62], [-60, -62], [55, 60],
  ];
  pickupSpots: { x: number; z: number; type: PickupType }[] = [
    { x: -22, z: -8, type: 'silber' }, { x: 20, z: -20, type: 'silber' },
    { x: -20, z: 18, type: 'silber' }, { x: 20, z: 20, type: 'silber' },
    { x: 0, z: -35, type: 'silber' }, { x: 0, z: 35, type: 'silber' },
    { x: -55, z: 10, type: 'silber' }, { x: 55, z: -20, type: 'silber' },
    { x: -30, z: -60, type: 'silber' }, { x: 30, z: 62, type: 'silber' },
    { x: -60, z: 45, type: 'silber' }, { x: 58, z: 40, type: 'silber' },
    { x: -62, z: -22, type: 'wrench' }, { x: 62, z: 10, type: 'wrench' }, { x: -8, z: 64, type: 'wrench' },
    { x: 0, z: -50, type: 'nitro' }, { x: 40, z: -8, type: 'nitro' },
  ];

  constructor(scene: THREE.Scene) {
    this.buildTerrain();
    this.buildRuins();
    this.buildWrecks();
    this.buildSmoke();
    this.buildAsh();
    scene.add(this.group);
  }

  private buildTerrain() {
    const size = 300, seg = 200;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const valley = new THREE.Color(0x6f5f4d), crest = new THREE.Color(0xb3a184);
    const scorch = new THREE.Color(0x2b2622), ash = new THREE.Color(0x8a857e), tmp = new THREE.Color();
    const rnd = seeded(4);
    const burns: [number, number, number][] = [];
    for (let i = 0; i < 26; i++) burns.push([(rnd() - 0.5) * 170, (rnd() - 0.5) * 170, 3 + rnd() * 6]);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const [gx, gz] = gradAt(x, z);
      const t = clamp((h + 5) / 12, 0, 1) * 0.75 + clamp(0.5 - (gx * 0.6 + gz * 0.4), 0, 1) * 0.25;
      tmp.copy(valley).lerp(crest, t);
      // Krater sind innen verkohlt
      for (const [cx, cz, r] of CRATERS) {
        const q = Math.hypot(x - cx, z - cz) / r;
        if (q < 1.3) tmp.lerp(scorch, 0.85 * (1 - smooth(0.3, 1.3, q)));
      }
      for (const [bx, bz, br] of burns) {
        const q = Math.hypot(x - bx, z - bz) / br;
        if (q < 1) tmp.lerp(q < 0.6 ? scorch : ash, 0.55 * (1 - q));
      }
      colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tex = chalkTexture('#ffffff');
    tex.repeat.set(40, 40);
    const mat = toon(0xffffff, tex);
    mat.vertexColors = true;
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  /** Zerbombte Häuserblöcke außerhalb der Spielfläche */
  private buildRuins() {
    const rnd = seeded(99);
    const concrete = [0x6e6a64, 0x5c5853, 0x7d776e, 0x4f4b47];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rnd() * 0.15;
      const d = 112 + rnd() * 50;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const base = heightAt(x, z) - 1;
      const b = new THREE.Group();
      const w = 8 + rnd() * 14, depth = 8 + rnd() * 10, floors = 2 + Math.floor(rnd() * 5);
      const color = concrete[Math.floor(rnd() * concrete.length)];
      for (let f = 0; f < floors; f++) {
        // Jedes Stockwerk etwas kaputter: Teile fehlen, oben abgebrochen
        const cols = 3;
        for (let c = 0; c < cols; c++) {
          if (f > 0 && rnd() < 0.18 + f * 0.1) continue;
          const segW = w / cols;
          const hgt = f === floors - 1 ? 1 + rnd() * 2.6 : 3.2;
          const block = mesh(new THREE.BoxGeometry(segW - 0.3, hgt, depth), color);
          block.position.set(-w / 2 + segW * (c + 0.5), f * 3.2 + hgt / 2, 0);
          b.add(block);
          // dunkle Fensterlöcher
          if (hgt > 2) {
            const hole = mesh(new THREE.BoxGeometry(segW * 0.45, 1.3, depth + 0.1), 0x1e1b18, { edges: false, cast: false });
            hole.position.set(block.position.x, f * 3.2 + 1.8, 0);
            b.add(hole);
          }
        }
      }
      // Stahlträger, die oben herausragen
      for (let k = 0; k < 3; k++) {
        const beam = mesh(new THREE.BoxGeometry(0.3, 3 + rnd() * 4, 0.3), 0x3a2a20, { edges: false });
        beam.position.set((rnd() - 0.5) * w, floors * 3.2 + 1, (rnd() - 0.5) * depth);
        beam.rotation.set((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8);
        b.add(beam);
      }
      b.position.set(x, base, z);
      b.rotation.y = -a + Math.PI / 2 + (rnd() - 0.5) * 0.3;
      this.group.add(b);
    }
    // umgeknickte Strommasten auf dem Kesselrand
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const d = 92 + rnd() * 10;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const pole = mesh(new THREE.CylinderGeometry(0.25, 0.35, 11, 6), 0x3b2e24);
      pole.position.set(x, heightAt(x, z) + 4.5, z);
      pole.rotation.set((rnd() - 0.5) * 0.7, rnd() * 3, (rnd() - 0.5) * 0.7);
      const arm = mesh(new THREE.BoxGeometry(3.4, 0.25, 0.25), 0x3b2e24, { edges: false });
      arm.position.y = 4.5;
      pole.add(arm);
      this.group.add(pole);
    }
  }

  /** Ausgebrannte Fahrzeugwracks auf dem Rand (Kulisse, nicht im Weg) */
  private buildWrecks() {
    const rnd = seeded(17);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 88 + rnd() * 16;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const g = new THREE.Group();
      const rust = rnd() < 0.5 ? 0x4a3226 : 0x3d3a35;
      const hull = mesh(new THREE.BoxGeometry(3.2, 1.3, 6), rust);
      hull.position.y = 0.9;
      g.add(hull);
      if (rnd() < 0.5) {
        const turret = mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.9, 8), rust);
        turret.position.set(0, 1.9, -0.3);
        g.add(turret);
        const barrel = mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.5, 6), 0x2a2420);
        barrel.rotation.x = Math.PI / 2 - 0.3;
        barrel.position.set(0, 2.3, 2);
        g.add(barrel);
      } else {
        const cab = mesh(new THREE.BoxGeometry(2.8, 1.0, 2.4), rust);
        cab.position.set(0, 2.0, 0.6);
        g.add(cab);
      }
      g.position.set(x, heightAt(x, z) - 0.3, z);
      g.rotation.set((rnd() - 0.5) * 0.4, rnd() * 6, (rnd() - 0.5) * 0.6);
      this.group.add(g);
    }
  }

  /** Rauchsäulen von brennenden Ruinen */
  private buildSmoke() {
    const rnd = seeded(23);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    for (let s = 0; s < 7; s++) {
      const a = rnd() * Math.PI * 2, d = 120 + rnd() * 40;
      const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
      base.y = heightAt(base.x, base.z) + 6;
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2f2b28, transparent: true, opacity: 0.5, depthWrite: false, fog: true }));
        this.group.add(m);
        this.smokes.push({ mesh: m, base, t: i / 16, speed: 0.04 + rnd() * 0.02 });
      }
    }
  }

  /** Asche und Staub, die durch die Luft treiben */
  private buildAsh() {
    const n = 1600;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = (Math.random() - 0.5) * 200;
      p[i * 3 + 1] = Math.random() * 40;
      p[i * 3 + 2] = (Math.random() - 0.5) * 200;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.ash = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9a948c, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false }));
    this.group.add(this.ash);
  }

  update(dt: number, time: number) {
    for (const s of this.smokes) {
      s.t = (s.t + s.speed * dt) % 1;
      const k = s.t;
      s.mesh.position.set(s.base.x + Math.sin(time * 0.2 + k * 6) * 3 + k * 25, s.base.y + k * 70, s.base.z + k * 8);
      s.mesh.scale.setScalar(3 + k * 14);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k) * Math.min(1, k * 8);
    }
    const pos = this.ash.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + (4 + Math.sin(i) * 1.5) * dt;
      let y = pos.getY(i) - (0.6 + (i % 5) * 0.15) * dt;
      if (x > 100) x -= 200;
      if (y < -2) y += 42;
      pos.setXY(i, x, y);
    }
    pos.needsUpdate = true;
  }
}

/** Schnittpunkt eines Strahls mit dem Gelände (für die Maus-Zielhilfe). */
export function rayTerrain(origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): boolean {
  let prev = 0;
  for (let t = 1; t < 500; t += 1) {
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
