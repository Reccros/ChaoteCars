import * as THREE from 'three';
import { clamp, mesh, toon } from './render';
import { HALF, gradAt, heightAt } from './arena';
import type { WeaponId } from './weapons';

export interface Controls {
  throttle: number; // -1..1
  steer: number;    // -1 (links) .. 1 (rechts)
  drift: boolean;
  turbo: boolean;
  fire: boolean;
}

const G = 26; // Schwerkraft

export class Car {
  group = new THREE.Group();
  body = new THREE.Group();
  turret = new THREE.Group();
  wheels: THREE.Object3D[] = [];
  x = 0; z = 0; y = 0;
  vx = 0; vz = 0; vy = 0;
  heading = 0;
  radius = 1.8;
  mass = 1.4;
  hp = 100; maxHp = 100;
  heat = 0; overheated = false;
  turbo = 0.4;
  weapon: WeaponId | null = null;
  fireCd = 0;
  alive = true; respawnT = 0; invuln = 0;
  deaths = 0;
  aimX = 0; aimY = 0; aimZ = 0;
  grounded = true;
  drifting = false;
  boosting = false;
  landing = 0;   // Aufprallstärke der letzten Landung (für Sound), wird vom Spiel zurückgesetzt
  smokeT = 0;
  fwdSpeed = 0;
  latSpeed = 0;
  private wheelSpin = 0;
  private up = new THREE.Vector3(0, 1, 0);
  private tmpQ = new THREE.Quaternion();
  private tmpM = new THREE.Matrix4();
  ctl: Controls = { throttle: 0, steer: 0, drift: false, turbo: false, fire: false };

  constructor(public name: string, public color: number, public isPlayer: boolean, scene: THREE.Scene) {
    this.buildModel();
    scene.add(this.group);
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get fx() { return Math.sin(this.heading); }
  get fz() { return Math.cos(this.heading); }
  get aimAngle() { return Math.atan2(this.aimX - this.x, this.aimZ - this.z); }

  // "Rostbüffel": Pickup mit dicken Reifen, kleiner Kabine, Nieten und Rammbügel.
  private buildModel() {
    const accent = this.color;
    const chassis = mesh(new THREE.BoxGeometry(2.5, 0.9, 4.3), accent);
    chassis.position.y = 1.0;
    this.body.add(chassis);
    const bed = mesh(new THREE.BoxGeometry(2.3, 0.35, 1.7), 0x6b4a35);
    bed.position.set(0, 1.6, -1.15);
    this.body.add(bed);
    const cabin = mesh(new THREE.BoxGeometry(2.0, 0.85, 1.4), 0x8a5a3c);
    cabin.position.set(0, 1.85, 0.35);
    this.body.add(cabin);
    const glass = mesh(new THREE.BoxGeometry(1.7, 0.45, 0.1), 0x8fb0b5, { edges: false });
    glass.position.set(0, 1.95, 1.07);
    this.body.add(glass);
    const bumper = mesh(new THREE.BoxGeometry(2.7, 0.5, 0.5), 0x3a2e26);
    bumper.position.set(0, 0.85, 2.3);
    this.body.add(bumper);
    const rivetMat = toon(0x2a1d14);
    for (const sx of [-1.26, 1.26]) {
      for (let i = 0; i < 4; i++) {
        const r = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), rivetMat);
        r.position.set(sx, 1.2, -1.5 + i);
        this.body.add(r);
      }
    }
    for (const [sx, sz] of [[-1.35, 1.4], [1.35, 1.4], [-1.35, -1.4], [1.35, -1.4]]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.7, sz);
      const w = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.65, 12), 0x24201c);
      w.rotation.z = Math.PI / 2;
      pivot.add(w);
      const hub = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.7, 6), 0xbfb6a8, { edges: false });
      hub.rotation.z = Math.PI / 2;
      pivot.add(hub);
      this.body.add(pivot);
      this.wheels.push(pivot);
    }
    // Waffenhalterung auf der Ladefläche (leer, bis eine Waffe gekauft ist)
    const base = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.45, 10), 0x4a4038);
    this.turret.add(base);
    this.turret.position.set(0, 2.0, -0.9);
    this.body.add(this.turret);
    this.group.add(this.body);
  }

  private gun: THREE.Object3D | null = null;
  /** Baut das Waffenmodell auf dem Turm passend zur ausgerüsteten Waffe */
  setWeapon(id: WeaponId | null) {
    this.weapon = id;
    if (this.gun) this.turret.remove(this.gun);
    this.gun = null;
    if (!id) return;
    const g = new THREE.Group();
    if (id === 'schrot') {
      for (const sx of [-0.18, 0.18]) {
        const b = mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.8, 8), 0x2f2a25);
        b.rotation.x = Math.PI / 2;
        b.position.set(sx, 0.35, 0.9);
        g.add(b);
      }
      const stock = mesh(new THREE.BoxGeometry(0.7, 0.4, 0.8), 0x6b4a35);
      stock.position.set(0, 0.35, 0);
      g.add(stock);
    } else if (id === 'funken') {
      const coil = mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.2, 10), 0xb87333);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0, 0.45, 0.6);
      g.add(coil);
      const tip = mesh(new THREE.SphereGeometry(0.35, 10, 8), 0x7fe7ff);
      tip.position.set(0, 0.45, 1.35);
      g.add(tip);
    } else if (id === 'oel') {
      const tank = mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 10), 0x2a2420);
      tank.position.set(0, 0.8, -0.2);
      g.add(tank);
      const nozzle = mesh(new THREE.BoxGeometry(0.3, 0.3, 1.6), 0x5a5048);
      nozzle.position.set(0, 0.45, 0.8);
      g.add(nozzle);
    } else {
      for (const sx of [-0.3, 0.3]) {
        const tube = mesh(new THREE.BoxGeometry(0.5, 0.5, 1.6), 0x3f6b3a);
        tube.position.set(sx, 0.5, 0.4);
        g.add(tube);
      }
    }
    this.gun = g;
    this.turret.add(g);
  }

  placeAt(x: number, z: number, heading: number) {
    this.x = x; this.z = z; this.y = heightAt(x, z);
    this.vx = this.vz = this.vy = 0;
    this.heading = heading;
    this.grounded = true;
  }

  respawn(x: number, z: number, heading: number) {
    this.placeAt(x, z, heading);
    this.hp = this.maxHp;
    this.heat = 0; this.overheated = false;
    this.turbo = 0.4;
    this.alive = true;
    this.invuln = 2.5;
    this.group.visible = true;
  }

  step(dt: number) {
    const c = this.ctl;
    let grip = 7, drag = 0.25, accel = 30, maxSpeed = 30, steerRate = 2.7;
    this.drifting = c.drift && this.grounded;
    if (this.drifting) { grip *= 0.22; steerRate *= 1.35; }
    this.boosting = c.turbo && this.turbo > 0 && c.throttle > 0;
    if (this.boosting) {
      accel *= 1.9; maxSpeed = 46;
      this.turbo = Math.max(0, this.turbo - 0.33 * dt);
    }

    const fx = this.fx, fz = this.fz;
    let fwd = this.vx * fx + this.vz * fz;
    let lat = this.vx * fz - this.vz * fx;

    if (this.grounded) {
      if (c.throttle > 0) {
        if (fwd < maxSpeed) fwd = Math.min(maxSpeed, fwd + accel * c.throttle * dt);
      } else if (c.throttle < 0) {
        fwd += c.throttle * accel * (fwd > 0 ? 1.5 : 0.6) * dt;
        fwd = Math.max(fwd, -13);
      } else {
        fwd *= Math.exp(-0.9 * dt);
      }
      if (fwd > maxSpeed) fwd *= Math.exp(-2 * dt);
      fwd *= Math.exp(-drag * dt);
      if (Math.abs(lat) > 4 && this.speed > 10) this.turbo = Math.min(1, this.turbo + 0.16 * dt);
      lat *= Math.exp(-grip * dt);
      const sf = clamp(fwd / 7, -1, 1);
      this.heading -= c.steer * steerRate * sf * dt;
      const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
      this.vx = nfx * fwd + nfz * lat;
      this.vz = nfz * fwd - nfx * lat;
      // Hangabtrieb: bergab wird man schneller, bergauf langsamer
      const [gx, gz] = gradAt(this.x, this.z);
      this.vx -= gx * G * 0.75 * dt;
      this.vz -= gz * G * 0.75 * dt;
    }
    this.fwdSpeed = fwd;
    this.latSpeed = lat;

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const lim = HALF - 1;
    if (Math.abs(this.x) > lim) { this.x = Math.sign(this.x) * lim; this.vx *= -0.3; }
    if (Math.abs(this.z) > lim) { this.z = Math.sign(this.z) * lim; this.vz *= -0.3; }

    // Höhe: dem Gelände folgen, über Kuppen abheben
    const gh = heightAt(this.x, this.z);
    if (this.grounded) {
      const implied = (gh - this.y) / dt;
      const ballistic = this.y + (this.vy - G * dt) * dt;
      // Nur abheben, wenn der Boden deutlich schneller wegfällt, als man fallen würde (Kuppe)
      if (gh < ballistic - 0.03 && this.speed > 12) {
        this.grounded = false;
        this.vy -= G * dt;
        this.y += this.vy * dt;
      } else {
        this.y = gh;
        this.vy = clamp(implied, -30, 25);
      }
    } else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y <= gh) {
        this.landing = Math.max(0, -this.vy);
        this.y = gh; this.vy = 0; this.grounded = true;
      }
    }

    this.fireCd -= dt;
    this.heat = Math.max(0, this.heat - (c.fire ? 0.28 : 0.55) * dt);
    if (this.overheated && this.heat < 0.35) this.overheated = false;
    this.invuln = Math.max(0, this.invuln - dt);
    this.wheelSpin += fwd * dt / 0.7;
  }

  syncVisual(time: number, dt: number) {
    this.group.position.set(this.x, this.y, this.z);
    // Fahrzeug an den Hang anlegen
    const [gx, gz] = gradAt(this.x, this.z);
    const n = this.grounded ? new THREE.Vector3(-gx, 1, -gz).normalize() : this.up.set(0, 1, 0);
    const f = new THREE.Vector3(this.fx, 0, this.fz);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const r = new THREE.Vector3().crossVectors(n, f);
    this.tmpM.makeBasis(r, n, f);
    this.tmpQ.setFromRotationMatrix(this.tmpM);
    this.group.quaternion.slerp(this.tmpQ, 1 - Math.exp(-14 * dt));
    this.turret.rotation.y = this.aimAngle - this.heading;
    this.body.rotation.z = clamp(this.latSpeed * 0.012, -0.12, 0.12);
    this.body.rotation.x = this.grounded ? 0 : clamp(-this.vy * 0.02, -0.3, 0.3);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.rotation.x = this.wheelSpin;
      if (i < 2) w.rotation.y = -this.ctl.steer * 0.4;
    }
    const blink = this.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    this.group.visible = this.alive && !blink;
  }
}
