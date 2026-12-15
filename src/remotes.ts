import * as THREE from 'three';
import { CAR_H, Car } from './car';
import { heightAt, solidAt, type Solid } from './arena';
import { HpBar } from './hpbar';
import { Nanobots } from './nanobots';
import type { Net, NetState } from './net';
import type { Tower } from './tower';
import type { VehicleId } from './vehicles';
import type { WeaponId } from './weapons';

// Mitspieler: Autos, die ihren Zustand vom Server bekommen, mit Lebensleiste und Namensschild.
// Der Name steht nur da, wenn man den Spieler wirklich sehen kann (nicht hinter Mauer, Berg oder Turm).

export interface RemoteCar { id: number; name: string; car: Car; bar: HpBar; label: HTMLDivElement; s: NetState; seen: boolean; losT: number; bots?: Nanobots; }

export class Remotes {
  list = new Map<number, RemoteCar>();
  private labels: HTMLDivElement;
  private v = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private net: Net, private solids: Solid[], private towers: () => Tower[]) {
    this.labels = document.createElement('div');
    this.labels.id = 'names';
    document.getElementById('hud')!.appendChild(this.labels);
  }

  update(dt: number, time: number, camera: THREE.Camera) {
    // neue und gegangene Spieler
    for (const [id, p] of this.net.peers) {
      let r = this.list.get(id);
      if (!r) {
        const car = new Car(p.name, false, this.scene, (p.s.veh as VehicleId) || 'rostbueffel');
        const label = document.createElement('div');
        label.className = 'name-tag';
        this.labels.appendChild(label);
        r = { id, name: p.name, car, bar: new HpBar(this.scene, 3.2, 0.35), label, s: p.s, seen: false, losT: 0 };
        car.placeAt(p.s.x, p.s.z, p.s.h);
        this.list.set(id, r);
      }
      r.s = p.s;
      r.name = p.name;
    }
    for (const [id, r] of this.list) {
      if (this.net.peers.has(id)) continue;
      r.car.group.removeFromParent();
      r.bar.dispose();
      r.bots?.dispose();
      r.label.remove();
      this.list.delete(id);
    }
    // weich zum gemeldeten Zustand gleiten (Zustand kommt 15-mal pro Sekunde)
    const k = 1 - Math.exp(-12 * dt);
    for (const r of this.list.values()) {
      const c = r.car, s = r.s;
      if (c.def.id !== s.veh) c.setVehicle(s.veh as VehicleId);
      if (c.weapon !== s.wpn) c.setWeapon(s.wpn as WeaponId | null);
      const px = c.x, pz = c.z;
      if (Math.hypot(s.x - c.x, s.z - c.z) > 25) { c.x = s.x; c.z = s.z; c.y = s.y; }
      // ein Stück vorausrechnen, damit das Auto nicht hinterherhinkt
      c.x += (s.x + s.vx * 0.06 - c.x) * k;
      c.z += (s.z + s.vz * 0.06 - c.z) * k;
      c.y += (s.y - c.y) * k;
      let dh = s.h - c.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      c.heading += dh * k;
      c.vx = s.vx; c.vz = s.vz; c.vy = s.vy;
      c.hp = s.hp; c.maxHp = s.maxHp; c.alive = s.alive;
      c.boosting = s.boost;
      const tb = s.tb ?? [0, 0, 0, 1];
      c.airRoll = tb[0]; c.airPitch = tb[1]; c.flipped = tb[2] === 1; c.flipSide = tb[3];
      c.grounded = c.y - heightAt(c.x, c.z) < 0.6;
      c.fwdSpeed = c.vx * c.fx + c.vz * c.fz;
      c.latSpeed = c.vx * c.fz - c.vz * c.fx;
      c.wheelSpin += (Math.hypot(c.x - px, c.z - pz) * Math.sign(c.fwdSpeed || 1)) / 0.55;
      c.aimX = c.x + Math.sin(s.aim) * 10; c.aimZ = c.z + Math.cos(s.aim) * 10;
      c.aimY = c.pivotY + Math.tan(s.ap ?? 0) * 10; // vertikaler Zielwinkel (ältere Clients senden keinen)
      c.syncVisual(time, dt);
      r.bar.set(s.hp / s.maxHp, c.x, c.y + 4.2 * CAR_H, c.z, s.alive);
      // Nanobot-Schwarm des Mitspielers (nur Anzeige, ältere Clients senden kein rep)
      if (s.rep && !r.bots) r.bots = new Nanobots(this.scene);
      if (r.bots) r.bots.update(dt, c, !!s.rep && s.alive);
      // Sichtlinie nur alle 0,1 s prüfen
      r.losT -= dt;
      if (r.losT <= 0) { r.losT = 0.1; r.seen = s.alive && this.visible(camera.position, c.x, c.y + 2.2 * CAR_H, c.z); }
      this.v.set(c.x, c.y + 5.2 * CAR_H, c.z).project(camera);
      const on = r.seen && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      r.label.style.display = on ? 'block' : 'none';
      if (on) {
        r.label.textContent = s.lv ? `${r.name}  · Lv ${s.lv}` : r.name;
        r.label.style.transform = `translate(-50%, -100%) translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px)`;
      }
    }
  }

  /** Freie Sicht von der Kamera zum Punkt? Gelände, Ruinen, Wracks, Tanks und Türme verdecken. */
  private visible(from: THREE.Vector3, x: number, y: number, z: number) {
    const dx = x - from.x, dy = y - from.y, dz = z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 350) return false;
    const n = Math.ceil(dist / 1.5);
    const towers = this.towers();
    for (let i = 2; i < n - 1; i++) {
      const t = i / n;
      const px = from.x + dx * t, py = from.y + dy * t, pz = from.z + dz * t;
      if (py < heightAt(px, pz) + 0.3) return false;
      if (solidAt(this.solids, px, py, pz)) return false;
      for (const tw of towers) if (tw.alive && py < tw.baseY + tw.def.height && (tw.x - px) ** 2 + (tw.z - pz) ** 2 < tw.radius ** 2) return false;
    }
    return true;
  }

  /** Lebender Mitspieler an dieser Stelle (für Treffer) */
  at(x: number, y: number, z: number, pad = 0.3): RemoteCar | null {
    for (const r of this.list.values()) {
      const c = r.car;
      if (!r.s.alive || y < c.y - 0.5 || y > c.y + 3 * CAR_H) continue;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < (c.radius + pad) ** 2) return r;
    }
    return null;
  }
}
