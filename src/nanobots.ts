import * as THREE from 'three';
import { CAR_H, type Car } from './car';

// Nanobot-Schwarm: winzige leuchtende Reparatur-Roboter, die um ein Auto kreisen,
// immer wieder auf die Karosserie herabstoßen und dort kleine Schweißfunken setzen.
// Wird für den eigenen Wagen und für Mitspieler benutzt (rein optisch).

/** Nanobot-Reparatur (Taste R): dauert REPAIR_TIME Sekunden, heilt REPAIR_SHARE der vollen Panzerung, danach Abklingzeit */
export const REPAIR_TIME = 4;
export const REPAIR_SHARE = 0.5;
export const REPAIR_COOLDOWN = 20;

const COUNT = 72;

interface Bot { phase: number; speed: number; radius: number; height: number; dive: number; diveSpeed: number; tilt: number; spin: number; }

export class Nanobots {
  private mesh: THREE.InstancedMesh;
  private glow: THREE.Mesh;
  private bots: Bot[] = [];
  private dummy = new THREE.Object3D();
  /** 0 = unsichtbar, 1 = voller Schwarm (blendet weich ein und aus) */
  level = 0;
  private t = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.OctahedronGeometry(0.13, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0x8ff7ff, transparent: true, opacity: 0.95, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const col = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      this.bots.push({
        phase: Math.random() * Math.PI * 2,
        speed: (1.6 + Math.random() * 2.2) * (Math.random() < 0.5 ? -1 : 1),
        radius: (2.2 + Math.random() * 1.6) * CAR_H,
        height: (0.3 + Math.random() * 2.6) * CAR_H,
        dive: Math.random() * Math.PI * 2,
        diveSpeed: 1.5 + Math.random() * 2.5,
        tilt: (Math.random() - 0.5) * 0.9,
        spin: Math.random() * 10,
      });
      // Mischung aus Türkis und Silber, ein paar hellblaue Ausreißer
      const r = Math.random();
      this.mesh.setColorAt(i, col.set(r < 0.55 ? 0x7ff3ff : r < 0.85 ? 0xd8e4ea : 0x5aa8ff));
    }
    // schwacher Leuchtschimmer um das Auto, solange der Schwarm arbeitet
    this.glow = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x5fe8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.glow.scale.set(3.2 * CAR_H, 1.8 * CAR_H, 3.6 * CAR_H);
    this.glow.visible = false;
    scene.add(this.mesh, this.glow);
  }

  /** active: Schwarm soll arbeiten. Gibt Punkte zurück, an denen gerade ein Bot die Karosserie berührt (für Funken). */
  update(dt: number, car: Car, active: boolean): THREE.Vector3[] {
    this.t += dt;
    this.level += ((active ? 1 : 0) - this.level) * Math.min(1, dt * (active ? 5 : 2.5));
    const on = this.level > 0.02 && car.alive;
    this.mesh.visible = on;
    this.glow.visible = on;
    if (!on) return [];
    const touches: THREE.Vector3[] = [];
    const L = this.level;
    const cy = car.y + 1.1 * CAR_H;
    for (let i = 0; i < COUNT; i++) {
      const b = this.bots[i];
      const a = b.phase + this.t * b.speed;
      // Abtauchen: Radius schrumpft zeitweise fast bis auf die Karosserie
      const d = Math.sin(this.t * b.diveSpeed + b.dive);
      const dive = d > 0.75 ? (d - 0.75) * 4 : 0;
      // beim Ein- und Ausblenden ziehen die Bots von weiter außen heran
      const r = (b.radius + (1 - L) * 4) * (1 - dive * 0.55);
      const x = car.x + Math.cos(a) * r;
      const z = car.z + Math.sin(a) * r * 1.15;
      const y = cy + (b.height - 1.1 * CAR_H) * (1 - dive * 0.6) + Math.sin(a * 2 + b.tilt * 5) * 0.35 + b.tilt * Math.cos(a);
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(this.t * b.spin, this.t * b.spin * 0.7, 0);
      this.dummy.scale.setScalar(L * (0.8 + 0.5 * Math.sin(this.t * 9 + i)));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      if (dive > 0.9 && Math.random() < dt * 6) touches.push(new THREE.Vector3(x, y, z));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.glow.position.set(car.x, cy, car.z);
    this.glow.rotation.y = car.heading;
    (this.glow.material as THREE.MeshBasicMaterial).opacity = L * (0.1 + 0.05 * Math.sin(this.t * 7));
    return touches;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.glow.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.glow.geometry.dispose();
    (this.glow.material as THREE.Material).dispose();
  }
}
