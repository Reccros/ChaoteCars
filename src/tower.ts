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
    // massiver Sockel, tief im Boden
    const plinth = mesh(new THREE.CylinderGeometry(R * 1.15, R * 1.25, 3 + top, 12), dark);
    plinth.position.y = (3 + top) / 2 - 1.5;
    this.group.add(plinth);
    // massiver, leicht verjüngter Betonschaft
    const shaftH = H - 3;
    const shaft = mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.95, shaftH, 12), concrete);
    shaft.position.y = top + 1.5 + shaftH / 2 - 0.5;
    this.group.add(shaft);
    // Bänder, Schießscharten und Stützpfeiler sitzen direkt am Schaft
    const bandY = [0.3, 0.62].map((k) => shaft.position.y - shaftH / 2 + shaftH * k);
    for (const y of bandY) {
      const r = R * (0.95 - (0.23 * (y - (shaft.position.y - shaftH / 2))) / shaftH);
      const band = mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.25, 0.6, 12), dark);
      band.position.y = y;
      this.group.add(band);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const buttress = mesh(new THREE.BoxGeometry(1.2, shaftH * 0.55, R * 0.5), concrete);
      buttress.position.set(Math.cos(a) * R * 0.86, top + 1 + shaftH * 0.27, Math.sin(a) * R * 0.86);
      buttress.rotation.y = -a + Math.PI / 2;
      this.group.add(buttress);
      const slit = mesh(new THREE.BoxGeometry(0.5, 1.3, 0.3), 0x15120f, { edges: false, cast: false });
      const ra = a + Math.PI / 6, rr = R * 0.8;
      slit.position.set(Math.cos(ra) * rr, shaft.position.y + shaftH * 0.2, Math.sin(ra) * rr);
      slit.rotation.y = -ra + Math.PI / 2;
      this.group.add(slit);
    }
    // Plattform mit Zinnen
    const deckY = shaft.position.y + shaftH / 2;
    const deck = mesh(new THREE.CylinderGeometry(R * 0.95, R * 0.78, 1.2, 12), dark);
    deck.position.y = deckY + 0.3;
    this.group.add(deck);
    for (let i = 0; i < 12; i++) {
      if (i % 2) continue;
      const a = (i / 12) * Math.PI * 2;
      const m = mesh(new THREE.BoxGeometry(1.4, 1.1, 0.7), concrete);
      m.position.set(Math.cos(a) * R * 0.88, deckY + 1.45, Math.sin(a) * R * 0.88);
      m.rotation.y = -a + Math.PI / 2;
      this.group.add(m);
    }
    // Geschützkopf: Panzerkuppel auf Drehkranz, Doppelrohr bei starken Türmen
    const ring = mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.5, 16), 0x2f2a25);
    ring.position.y = deckY + 1.1;
    this.group.add(ring);
    const dome = mesh(new THREE.SphereGeometry(R * 0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), toonUnique(kind === 'stark' ? 0x7a1e14 : kind === 'feuer' ? 0x2a2420 : 0xb5401c));
    this.head.add(dome);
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
      // rotes Visier auf Augenhöhe: leuchtendes Band rund um die Vorderseite der Kuppel
      const vr = R * 0.45;
      const vy = R * 0.3;
      // Radius der Kuppel in einer Höhe, damit das Band ihrer Rundung folgt
      const domeR = (y: number) => Math.sqrt(Math.max(0, vr * vr - y * y));
      const band = (h: number, out: number, t0: number, tl: number) =>
        new THREE.CylinderGeometry(domeR(vy + h / 2) + out, domeR(vy - h / 2) + out, h, 24, 1, true, t0, tl);
      const frame = mesh(band(1.0, 0.1, -1.25, 2.5), toonUnique(0x14110f), { edges: false });
      (frame.material as THREE.Material).side = THREE.DoubleSide;
      frame.position.y = vy;
      this.head.add(frame);
      this.visorMat = new THREE.MeshBasicMaterial({ color: 0xff1a0e, side: THREE.DoubleSide });
      const visor = new THREE.Mesh(band(0.5, 0.2, -1.1, 2.2), this.visorMat);
      visor.position.y = vy;
      this.head.add(visor);
      this.visor = visor;
      // weicher roter Schein um das Visier
      const haze = new THREE.Mesh(
        band(1.1, 0.35, -1.2, 2.4),
        new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      haze.position.y = vy;
      this.head.add(haze);
    } else {
      const eye = mesh(new THREE.BoxGeometry(R * 0.4, 0.35, 0.2), new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffb81a, emissiveIntensity: 2.2 }), { edges: false });
      eye.position.set(0, R * 0.33, R * 0.36);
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
    this.decal.visible = alive;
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
