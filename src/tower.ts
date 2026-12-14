import * as THREE from 'three';
import { mesh } from './render';
import { heightAt } from './arena';

// Wachturm: greift immer einen Spieler an, der in seiner Reichweite ist.

export const TOWER_RANGE = 28;
export const TOWER_HP = 120;

export class Tower {
  group = new THREE.Group();
  head = new THREE.Group();
  hp = TOWER_HP;
  alive = true;
  cooldown = 1;
  respawnT = 0;
  flash = 0;
  radius = 2.4;
  baseY: number;
  private headMats: THREE.MeshToonMaterial[] = [];

  constructor(public x: number, public z: number, scene: THREE.Scene) {
    this.baseY = heightAt(x, z) - 0.3;
    const base = mesh(new THREE.CylinderGeometry(2.2, 2.6, 1.2, 8), 0x5a4a3c);
    base.position.y = 0.6;
    this.group.add(base);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = mesh(new THREE.BoxGeometry(0.35, 4.2, 0.35), 0x7a4a2a, { edges: false });
      leg.position.set(Math.cos(a) * 1.2, 3.1, Math.sin(a) * 1.2);
      leg.rotation.set(Math.sin(a) * -0.12, 0, Math.cos(a) * 0.12);
      this.group.add(leg);
    }
    const deck = mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.4, 8), 0x8a4a2a);
    deck.position.y = 5.1;
    this.group.add(deck);
    const dome = mesh(new THREE.SphereGeometry(1.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xb5401c);
    this.head.add(dome);
    const gun = mesh(new THREE.BoxGeometry(0.4, 0.4, 2.2), 0x2f2a25);
    gun.position.set(0, 0.45, 1.1);
    this.head.add(gun);
    const eye = mesh(new THREE.BoxGeometry(0.9, 0.3, 0.2), 0xffd21a, { edges: false });
    eye.position.set(0, 0.75, 0.95);
    this.head.add(eye);
    for (const m of [dome, gun]) this.headMats.push(m.material as THREE.MeshToonMaterial);
    this.head.position.y = 5.3;
    this.group.add(this.head);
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
      for (const r of [TOWER_RANGE - 0.6, TOWER_RANGE]) {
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
    return [this.x + Math.sin(a) * 2.4, this.z + Math.cos(a) * 2.4];
  }

  setAlive(alive: boolean) {
    this.alive = alive;
    this.group.visible = alive;
    this.decal.visible = alive;
    if (alive) { this.hp = TOWER_HP; this.cooldown = 1.5; }
  }

  update(dt: number, alarmed: boolean, time: number) {
    this.flash = Math.max(0, this.flash - dt);
    const c = this.flash > 0 ? 0xffffff : 0;
    for (const m of this.headMats) m.emissive.setHex(c);
    const mat = this.decal.material as THREE.MeshBasicMaterial;
    mat.opacity = alarmed ? 0.35 + Math.sin(time * 10) * 0.15 : 0.18;
  }
}
