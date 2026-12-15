import * as THREE from 'three';
import { heightAt } from './arena';
import type { Currency } from './weapons';

// Granaten: Rauchgranate (Silber) hüllt eine Stelle in dichten Rauch, in dem dich die Türme nicht sehen.
// Blendgranate (Gold) zündet einen grellen Blitz: Türme in der Nähe sind blind, Mitspieler sehen nur noch Weiß.

export type GrenadeId = 'rauch' | 'blend' | 'mine';

export interface GrenadeDef {
  id: GrenadeId;
  name: string;
  key: string;
  desc: string;
  currency: Currency;
  price: number; // pro Paket
  pack: number;
  color: number;
}

export const GRENADES: GrenadeDef[] = [
  { id: 'rauch', name: 'Rauchgranate', key: 'G', currency: 'silber', price: 60, pack: 3, color: 0x8c8c86,
    desc: 'Dichte Rauchwolke für 12 Sekunden. Türme sehen dich nicht, solange du drinsteckst oder der Rauch zwischen euch hängt.' },
  { id: 'blend', name: 'Blendgranate', key: 'Q', currency: 'gold', price: 1, pack: 2, color: 0xe8e2c8,
    desc: 'Greller Blitz: alle Türme im Umkreis von 35 m sind 8 Sekunden blind, Mitspieler in der Nähe sehen nur noch Weiß.' },
  { id: 'mine', name: 'Mine', key: 'X', currency: 'silber', price: 90, pack: 3, color: 0x4f5a3a,
    desc: 'Wird hinter dem Auto abgelegt und ist nach 1,5 Sekunden scharf. Fährt ein Gegner drüber (Mitspieler oder Army Truck), fliegt sie in die Luft. Dir selbst tut sie nichts.' },
];

export const grenadeDef = (id: GrenadeId) => GRENADES.find((g) => g.id === id)!;
export type GrenadeStock = Record<GrenadeId, number>;
export const emptyGrenades = (): GrenadeStock => ({ rauch: 0, blend: 0, mine: 0 });

export const THROW_RANGE = 45;
export const SMOKE_RADIUS = 11;
const SMOKE_TIME = 12;
export const BLIND_RADIUS = 35;
export const BLIND_TIME = 8;

interface Flying { kind: GrenadeId; x0: number; y0: number; z0: number; x1: number; z1: number; y1: number; t: number; dur: number; mine: boolean; mesh: THREE.Mesh; }
interface Puff { mesh: THREE.Mesh; ox: number; oz: number; oy: number; size: number; spin: number; }
interface Smoke { x: number; z: number; y: number; life: number; puffs: Puff[]; }
interface Flash { mesh: THREE.Mesh; light: THREE.PointLight; life: number; }

export class Grenades {
  private flying: Flying[] = [];
  smokes: Smoke[] = [];
  private flashes: Flash[] = [];
  /** Türme (oder andere Ziele), die gerade geblendet sind, mit Restzeit */
  private blind = new Map<object, number>();
  private bodyGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.42, 10);
  private puffGeo = new THREE.IcosahedronGeometry(1, 1);
  private overlay: HTMLDivElement;
  private overlayT = 0;
  private overlayMax = 1;

  constructor(private scene: THREE.Scene) {
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = 'position:fixed;inset:0;background:#fffef4;opacity:0;pointer-events:none;z-index:40;transition:none';
    document.body.appendChild(this.overlay);
  }

  /** Granate im Bogen werfen; mine = vom eigenen Spieler (zählt für Blenden von Mitspielern nicht gegen einen selbst) */
  throw(kind: GrenadeId, x0: number, y0: number, z0: number, x1: number, z1: number, mine: boolean) {
    const mat = new THREE.MeshStandardMaterial({ color: grenadeDef(kind).color, roughness: 0.6, metalness: 0.3 });
    const mesh = new THREE.Mesh(this.bodyGeo, mat);
    mesh.castShadow = true;
    mesh.position.set(x0, y0, z0);
    this.scene.add(mesh);
    const d = Math.hypot(x1 - x0, z1 - z0);
    this.flying.push({ kind, x0, y0, z0, x1, z1, y1: heightAt(x1, z1) + 0.3, t: 0, dur: 0.45 + d / 40, mine, mesh });
  }

  /** Bewegt Granaten, Rauch und Blitze; onLand wird beim Aufschlag aufgerufen */
  update(dt: number, onLand: (kind: GrenadeId, x: number, y: number, z: number, mine: boolean) => void) {
    this.flying = this.flying.filter((f) => {
      f.t += dt / f.dur;
      const k = Math.min(1, f.t);
      const y = f.y0 + (f.y1 - f.y0) * k + Math.sin(k * Math.PI) * (3 + f.dur * 5);
      f.mesh.position.set(f.x0 + (f.x1 - f.x0) * k, y, f.z0 + (f.z1 - f.z0) * k);
      f.mesh.rotation.x += dt * 9; f.mesh.rotation.z += dt * 5;
      if (k < 1) return true;
      this.scene.remove(f.mesh);
      (f.mesh.material as THREE.Material).dispose();
      onLand(f.kind, f.x1, f.y1, f.z1, f.mine);
      return false;
    });

    this.smokes = this.smokes.filter((s) => {
      s.life -= dt;
      const age = SMOKE_TIME - s.life;
      const grow = Math.min(1, age / 1.6);          // quillt schnell auf
      const fade = Math.min(1, s.life / 2.5);       // löst sich am Ende auf
      for (const p of s.puffs) {
        p.mesh.position.set(s.x + p.ox * (0.4 + 0.6 * grow), s.y + p.oy * grow + age * 0.12, s.z + p.oz * (0.4 + 0.6 * grow));
        p.mesh.scale.setScalar(p.size * (0.3 + 0.7 * grow) * (1 + age * 0.015));
        p.mesh.rotation.y += p.spin * dt;
        (p.mesh.material as THREE.MeshLambertMaterial).opacity = 0.78 * fade;
      }
      if (s.life > 0) return true;
      for (const p of s.puffs) { this.scene.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); }
      return false;
    });

    this.flashes = this.flashes.filter((f) => {
      f.life -= dt;
      const k = Math.max(0, f.life / 0.5);
      f.mesh.scale.setScalar(2 + (1 - k) * 9);
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = k;
      f.light.intensity = 900 * k;
      if (f.life > 0) return true;
      this.scene.remove(f.mesh); this.scene.remove(f.light);
      (f.mesh.material as THREE.Material).dispose();
      return false;
    });

    for (const [k, t] of this.blind) {
      if (t - dt <= 0) this.blind.delete(k); else this.blind.set(k, t - dt);
    }

    if (this.overlayT > 0) {
      this.overlayT = Math.max(0, this.overlayT - dt);
      // erst voll weiß, dann langsam wieder klar
      const k = this.overlayT / this.overlayMax;
      this.overlay.style.opacity = String(Math.min(1, k * 1.6));
    }
  }

  spawnSmoke(x: number, z: number) {
    const y = heightAt(x, z);
    const puffs: Puff[] = [];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * SMOKE_RADIUS * 0.75;
      const shade = 0.55 + Math.random() * 0.2;
      const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(shade, shade * 0.98, shade * 0.93), transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      this.scene.add(mesh);
      puffs.push({ mesh, ox: Math.cos(a) * r, oz: Math.sin(a) * r, oy: 1.5 + Math.random() * 5, size: 3.2 + Math.random() * 2.6, spin: (Math.random() - 0.5) * 0.6 });
    }
    this.smokes.push({ x, z, y, life: SMOKE_TIME, puffs });
  }

  spawnFlash(x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false }));
    mesh.position.set(x, y + 1, z);
    const light = new THREE.PointLight(0xfff6dd, 900, 70, 1.6);
    light.position.set(x, y + 3, z);
    this.scene.add(mesh, light);
    this.flashes.push({ mesh, light, life: 0.5 });
  }

  /** Bildschirm wird weiß (Blendung), stärker je näher */
  blindScreen(seconds: number) {
    if (seconds <= this.overlayT) return;
    this.overlayT = seconds;
    this.overlayMax = seconds;
  }

  setBlind(target: object, seconds: number) { this.blind.set(target, Math.max(seconds, this.blind.get(target) ?? 0)); }
  isBlind(target: object) { return (this.blind.get(target) ?? 0) > 0; }

  /** Verdeckt Rauch die Sicht von (ax,az) nach (bx,bz)? Auch wenn das Ziel selbst im Rauch steckt. */
  hidden(ax: number, az: number, bx: number, bz: number): boolean {
    for (const s of this.smokes) {
      const age = SMOKE_TIME - s.life;
      if (age < 0.8 || s.life < 1) continue; // noch nicht dicht genug / löst sich schon auf
      const r = SMOKE_RADIUS * 0.85;
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.z - az) * dz) / len2));
      const px = ax + dx * k, pz = az + dz * k;
      if ((s.x - px) ** 2 + (s.z - pz) ** 2 < r * r) return true;
    }
    return false;
  }

  clear() {
    for (const f of this.flying) this.scene.remove(f.mesh);
    for (const s of this.smokes) for (const p of s.puffs) this.scene.remove(p.mesh);
    for (const f of this.flashes) { this.scene.remove(f.mesh); this.scene.remove(f.light); }
    this.flying = []; this.smokes = []; this.flashes = [];
    this.blind.clear();
    this.overlayT = 0;
    this.overlay.style.opacity = '0';
  }
}
