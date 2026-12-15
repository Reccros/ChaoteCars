import * as THREE from 'three';
import { mesh, toonUnique } from './render';
import { heightAt } from './arena';

// Wachturm: greift immer einen Spieler an, der in seiner Reichweite ist.

export type TowerKind = 'schwach' | 'stark' | 'feuer';
export interface TowerDef {
  hp: number; range: number; dmg: number; cooldown: number; shellSpeed: number;
  silber: number; gold: number; color: number; height: number; radius: number;
}
/** Schwache Türme stehen in der Mitte und geben nur Silber, starke Festungstürme außen geben Gold */
export const TOWER_DEFS: Record<TowerKind, TowerDef> = {
  schwach: { hp: 160, range: 72, dmg: 6, cooldown: 1.4, shellSpeed: 46, silber: 30, gold: 0, color: 0x8a7a62, height: 15, radius: 6.6 },
  /** Feuerturm auf dem Berg: lässt ringsum Feuerkugeln regnen */
  feuer: { hp: 520, range: 120, dmg: 12, cooldown: 0.2, shellSpeed: 0, silber: 40, gold: 1, color: 0x4a3c34, height: 17, radius: 7 },
  stark: { hp: 650, range: 144, dmg: 15, cooldown: 0.75, shellSpeed: 110, silber: 0, gold: 1, color: 0x5a5650, height: 19, radius: 8.2 },
};
/** größte Reichweite, für Warnungen und Spawns */
export const TOWER_RANGE = TOWER_DEFS.stark.range;

export class Tower {
  group = new THREE.Group();
  head = new THREE.Group();
  def: TowerDef;
  hp: number;
  alive = true;
  cooldown = 1;
  respawnT = 0;
  flash = 0;
  radius: number;
  baseY: number;
  /** Höhe der Geschützmündung über dem Fuß */
  gunY: number;
  /** Mitte des Turmkörpers für Treffer und Effekte */
  midY: number;
  private headMats: THREE.MeshStandardMaterial[] = [];
  glow: THREE.Mesh | null = null;
  /** rotes Visier des Goldturms */
  visor: THREE.Mesh | null = null;
  private visorMat: THREE.MeshBasicMaterial | null = null;
  /** seitlicher Abstand der Rohre (Goldturm: zwei Laserrohre) */
  barrelX: number[] = [];

  constructor(public x: number, public z: number, scene: THREE.Scene, public kind: TowerKind = 'schwach') {
    const d = (this.def = TOWER_DEFS[kind]);
    this.hp = d.hp;
    this.radius = d.radius;
    const R = d.radius, H = d.height;
    // tiefster Punkt unter dem Fuß, damit nichts in der Luft hängt
    let low = Infinity;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; low = Math.min(low, heightAt(x + Math.cos(a) * R * 1.15, z + Math.sin(a) * R * 1.15)); }
    this.baseY = Math.min(low, heightAt(x, z)) - 0.2;
    const top = heightAt(x, z) - this.baseY; // Fuß reicht vom tiefsten Punkt bis über den Boden
    const concrete = d.color, dark = 0x3e3a35;
    // kantiger Bunkerturm aus gestuften Betonblöcken
    const plinth = mesh(new THREE.BoxGeometry(R * 2.2, 3 + top, R * 2.2), dark);
    plinth.position.y = (3 + top) / 2 - 1.5;
    this.group.add(plinth);
    // Schaft: drei Blöcke, nach oben schmaler, jeder Absatz mit dunkler Kante
    const shaftH = H - 3;
    const y0 = top + 1;
    const tiers = [[0.98, 0.42], [0.82, 0.33], [0.7, 0.25]] as const;
    let ty = y0;
    let tierTop = { w: R, y: y0 };
    tiers.forEach(([wk, hk], ti) => {
      const w = R * 2 * wk, h = shaftH * hk;
      const b = mesh(new THREE.BoxGeometry(w, h, w), concrete);
      b.position.y = ty + h / 2;
      this.group.add(b);
      const lip = mesh(new THREE.BoxGeometry(w + 0.5, 0.45, w + 0.5), dark);
      lip.position.y = ty + h - 0.2;
      this.group.add(lip);
      // Schießscharten auf allen vier Seiten
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        for (const off of ti === 0 ? [-w * 0.25, w * 0.25] : [0]) {
          const slit = mesh(new THREE.BoxGeometry(ti === 2 ? 1.6 : 0.5, ti === 2 ? 0.45 : 1.2, 0.3), 0x15120f, { edges: false, cast: false });
          slit.position.set(Math.sin(a) * (w / 2 + 0.02) + Math.cos(a) * off, ty + h * 0.55, Math.cos(a) * (w / 2 + 0.02) - Math.sin(a) * off);
          slit.rotation.y = a;
          this.group.add(slit);
        }
      }
      // Eckpfeiler am unteren Block
      if (ti === 0) for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const c = mesh(new THREE.BoxGeometry(1.3, h * 0.85, 1.3), dark);
        c.position.set(cx * (w / 2), ty + h * 0.42, cz * (w / 2));
        this.group.add(c);
      }
      ty += h;
      tierTop = { w, y: ty };
    });
    // Plattform mit eckigen Zinnen
    const deckY = tierTop.y - 0.6;
    const dw = R * 1.75;
    const deck = mesh(new THREE.BoxGeometry(dw, 1.2, dw), dark);
    deck.position.y = deckY + 0.3;
    this.group.add(deck);
    for (let i = -2; i <= 2; i++) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (i % 2) continue;
      const m = mesh(new THREE.BoxGeometry(sx ? 0.7 : 1.3, 1.1, sx ? 1.3 : 0.7), concrete);
      m.position.set(sx * (dw / 2 - 0.35) + (sx ? 0 : i * dw * 0.2), deckY + 1.45, sz * (dw / 2 - 0.35) + (sz ? 0 : i * dw * 0.2));
      this.group.add(m);
    }
    // Geschützkopf: eckiger Panzerkasten mit schräger Front auf Drehkranz
    const ring = mesh(new THREE.BoxGeometry(R * 1, 0.5, R * 1), 0x2f2a25);
    ring.position.y = deckY + 1.1;
    this.group.add(ring);
    const hw = R * 0.42, hh = R * 0.42;
    const domeGeo = new THREE.BoxGeometry(hw * 2, hh, hw * 2.1);
    {
      // Oberkante vorn nach hinten ziehen: schräge Panzerfront
      const pp = domeGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0 && pp.getZ(i) > 0) pp.setZ(i, pp.getZ(i) - hh * 0.5);
      domeGeo.translate(0, hh / 2, 0);
      domeGeo.computeVertexNormals();
    }
    const dome = mesh(domeGeo, toonUnique(kind === 'stark' ? 0x7a1e14 : kind === 'feuer' ? 0x2a2420 : 0xb5401c));
    this.head.add(dome);
    const hatch = mesh(new THREE.BoxGeometry(hw * 0.8, 0.3, hw * 0.8), 0x2f2a25);
    hatch.position.set(0, hh + 0.15, -hw * 0.3);
    this.head.add(hatch);
    if (kind === 'feuer') {
      // glühende Feuerschale statt Rohr
      const bowl = mesh(new THREE.CylinderGeometry(R * 0.38, R * 0.2, 1.2, 14), 0x2f2a25);
      bowl.position.y = R * 0.45;
      this.head.add(bowl);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(R * 0.3, 14, 8), new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
      glow.position.y = R * 0.55;
      glow.scale.y = 0.6;
      this.head.add(glow);
      this.glow = glow;
    }
    const barrels = kind === 'stark' ? [-0.7, 0.7] : kind === 'feuer' ? [] : [0];
    this.barrelX = barrels;
    for (const bx of barrels) {
      const thick = kind === 'stark' ? 1.45 : 1;
      const gun = mesh(new THREE.CylinderGeometry(0.3 * thick, 0.38 * thick, R * 0.9, 10), toonUnique(0x2f2a25));
      gun.rotation.x = Math.PI / 2;
      gun.position.set(bx, R * 0.18, R * 0.3 + R * 0.45);
      this.head.add(gun);
      this.headMats.push(gun.material as THREE.MeshStandardMaterial);
      if (kind === 'stark') {
        // Laserrohr: Kühlringe und eine rot glühende Linse an der Spitze
        for (const k of [0.35, 0.6, 0.85]) {
          const fin = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 10), 0x1e1a17, { edges: false });
          fin.rotation.x = Math.PI / 2;
          fin.position.set(bx, R * 0.18, R * 0.3 + R * 0.9 * k);
          this.head.add(fin);
        }
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14), new THREE.MeshBasicMaterial({ color: 0xff2414 }));
        lens.position.set(bx, R * 0.18, R * 0.3 + R * 0.9 + 0.01);
        this.head.add(lens);
      }
    }
    if (kind === 'stark') {
      // rotes Visier: leuchtende Leiste quer über die Front des Panzerkastens
      const vy = R * 0.3;
      const frame = mesh(new THREE.BoxGeometry(R * 0.86, 0.9, 0.2), toonUnique(0x14110f), { edges: false });
      frame.position.set(0, vy, R * 0.42 * 1.05 + 0.02);
      this.head.add(frame);
      this.visorMat = new THREE.MeshBasicMaterial({ color: 0xff1a0e });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(R * 0.78, 0.42, 0.12), this.visorMat);
      visor.position.set(0, vy, R * 0.42 * 1.05 + 0.1);
      this.head.add(visor);
      this.visor = visor;
      const haze = new THREE.Mesh(new THREE.BoxGeometry(R * 0.95, 0.9, 0.3),
        new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      haze.position.set(0, vy, R * 0.42 * 1.05 + 0.15);
      this.head.add(haze);
    } else {
      const eye = mesh(new THREE.BoxGeometry(R * 0.4, 0.35, 0.2), new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffb81a, emissiveIntensity: 2.2 }), { edges: false });
      eye.position.set(0, R * 0.3, R * 0.42 * 1.05 - R * 0.42 * 0.25 + 0.05);
      this.head.add(eye);
    }
    this.headMats.push(dome.material as THREE.MeshStandardMaterial);
    this.head.position.y = deckY + 1.35;
    this.group.add(this.head);
    this.gunY = this.head.position.y + (kind === 'feuer' ? R * 0.6 : R * 0.18);
    this.midY = H * 0.55;
    this.group.position.set(x, this.baseY, z);
    scene.add(this.group);

    this.buildRangeDecal(scene);
  }

  decal!: THREE.Mesh;
  /** Reichweitenkreis, der sich an die Dünen anschmiegt */
  private buildRangeDecal(scene: THREE.Scene) {
    const n = 96, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      for (const r of [this.def.range - 0.8, this.def.range]) {
        const px = this.x + Math.cos(a) * r, pz = this.z + Math.sin(a) * r;
        pos.push(px, heightAt(px, pz) + 0.15, pz);
      }
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.decal = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xd62b1f, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
    this.decal.visible = false;
    scene.add(this.decal);
  }

  aimAt(tx: number, tz: number) {
    this.head.rotation.y = Math.atan2(tx - this.x, tz - this.z);
  }

  /** Mündung des Geschützes in Weltkoordinaten */
  muzzle(): [number, number] {
    const a = this.head.rotation.y;
    const l = this.radius * 1.2;
    return [this.x + Math.sin(a) * l, this.z + Math.cos(a) * l];
  }

  /** Mündungen beider Laserrohre (oder des einen Rohrs) in Weltkoordinaten */
  muzzles(): [number, number][] {
    const a = this.head.rotation.y;
    const l = this.radius * 1.2;
    const fx = Math.sin(a), fz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
    const xs = this.barrelX.length ? this.barrelX : [0];
    return xs.map((bx) => [this.x + fx * l + rx * bx, this.z + fz * l + rz * bx]);
  }

  setAlive(alive: boolean) {
    this.alive = alive;
    this.group.visible = alive;
    this.decal.visible = false; // kein Reichweitenkreis: die Reichweite schätzt man selbst ein
    if (alive) { this.hp = this.def.hp; this.cooldown = 1.5; }
  }

  update(dt: number, alarmed: boolean, time: number) {
    this.flash = Math.max(0, this.flash - dt);
    const c = this.flash > 0 ? 0xffffff : 0;
    for (const m of this.headMats) m.emissive.setHex(c);
    const mat = this.decal.material as THREE.MeshBasicMaterial;
    mat.opacity = alarmed ? 0.35 + Math.sin(time * 10) * 0.15 : 0.18;
    if (this.visorMat) {
      // Visier pulsiert ruhig, im Alarm schnell und grell
      const k = alarmed ? 0.75 + Math.sin(time * 14) * 0.25 : 0.55 + Math.sin(time * 2) * 0.12;
      this.visorMat.color.setRGB(0.55 + 0.45 * k, 0.03 * k, 0.02 * k);
    }
    if (this.glow) {
      this.head.rotation.y += dt * (alarmed ? 2.5 : 0.4);
      this.glow.scale.setScalar(1 + Math.sin(time * 9) * 0.08);
      this.glow.scale.y *= 0.6;
    }
  }
}
