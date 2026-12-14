import * as THREE from 'three';
import { clamp, mesh, toon } from './render';
import { HALF, gradAt, heightAt } from './arena';
import type { WeaponId } from './weapons';
import { vehicleDef, type VehicleDef, type VehicleId } from './vehicles';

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

  def: VehicleDef = vehicleDef('rostbueffel');
  turretZ = -0.9;
  turretY = 2.0;

  constructor(public name: string, public isPlayer: boolean, scene: THREE.Scene, vehicle: VehicleId = 'rostbueffel') {
    this.group.add(this.body);
    this.setVehicle(vehicle);
    scene.add(this.group);
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get fx() { return Math.sin(this.heading); }
  get fz() { return Math.cos(this.heading); }
  get aimAngle() { return Math.atan2(this.aimX - this.x, this.aimZ - this.z); }
  get color() { return this.def.color; }

  /** Chassis wechseln: Werte übernehmen und Modell neu bauen */
  setVehicle(id: VehicleId) {
    const d = vehicleDef(id);
    this.def = d;
    this.maxHp = d.maxHp;
    this.hp = Math.min(this.hp, d.maxHp);
    this.mass = d.mass;
    this.radius = d.radius;
    this.body.clear();
    this.wheels = [];
    this.turret.clear();
    if (id === 'sandfloh') this.buildSandfloh();
    else if (id === 'brummbaer') this.buildBrummbaer();
    else if (id === 'zischer') this.buildZischer();
    else this.buildRostbueffel();
    const base = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.45, 10), 0x4a4038);
    this.turret.add(base);
    this.turret.position.set(0, this.turretY, this.turretZ);
    this.body.add(this.turret);
    const w = this.weapon;
    this.gun = null;
    this.setWeapon(w);
  }

  private wheel(x: number, z: number, r: number, width: number) {
    const pivot = new THREE.Group();
    pivot.position.set(x, r, z);
    const w = mesh(new THREE.CylinderGeometry(r, r, width, 14), 0x24201c);
    w.rotation.z = Math.PI / 2;
    pivot.add(w);
    const hub = mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, width + 0.05, 6), 0xbfb6a8, { edges: false });
    hub.rotation.z = Math.PI / 2;
    pivot.add(hub);
    this.body.add(pivot);
    this.wheels.push(pivot);
  }

  private part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, edges = true) {
    const m = mesh(geo, color, { edges });
    m.position.set(x, y, z);
    this.body.add(m);
    return m;
  }

  private rivets(x: number, y: number, z0: number, n: number) {
    const mat = toon(0x2a1d14);
    for (const sx of [-x, x]) {
      for (let i = 0; i < n; i++) {
        const r = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), mat);
        r.position.set(sx, y, z0 + i);
        this.body.add(r);
      }
    }
  }

  // Rostbüffel: Pickup mit dicken Reifen, kleiner Kabine, Nieten und Rammbügel
  private buildRostbueffel() {
    const c = this.def.color;
    this.wheel(-1.35, 1.4, 0.7, 0.65); this.wheel(1.35, 1.4, 0.7, 0.65);
    this.wheel(-1.35, -1.4, 0.7, 0.65); this.wheel(1.35, -1.4, 0.7, 0.65);
    this.part(new THREE.BoxGeometry(2.5, 0.9, 4.3), c, 0, 1.0, 0);
    this.part(new THREE.BoxGeometry(2.3, 0.35, 1.7), 0x6b4a35, 0, 1.6, -1.15);
    this.part(new THREE.BoxGeometry(2.0, 0.85, 1.4), 0x8a5a3c, 0, 1.85, 0.35);
    this.part(new THREE.BoxGeometry(1.7, 0.45, 0.1), 0x8fb0b5, 0, 1.95, 1.07, false);
    this.part(new THREE.BoxGeometry(2.7, 0.5, 0.5), 0x3a2e26, 0, 0.85, 2.3);
    for (const sx of [-0.8, 0.8]) this.part(new THREE.BoxGeometry(0.15, 0.9, 0.15), 0x3a2e26, sx, 1.2, 2.55, false);
    this.rivets(1.26, 1.2, -1.5, 4);
    this.turretZ = -0.9; this.turretY = 2.0;
  }

  // Sandfloh: offener Buggy mit Überrollbügel und riesigen Hinterrädern
  private buildSandfloh() {
    const c = this.def.color;
    this.wheel(-1.2, 1.5, 0.55, 0.45); this.wheel(1.2, 1.5, 0.55, 0.45);
    this.wheel(-1.3, -1.3, 0.85, 0.7); this.wheel(1.3, -1.3, 0.85, 0.7);
    this.part(new THREE.BoxGeometry(1.4, 0.35, 3.8), 0x3a2e26, 0, 0.75, 0);
    this.part(new THREE.BoxGeometry(1.7, 0.4, 1.4), c, 0, 1.0, 1.3);
    this.part(new THREE.BoxGeometry(0.9, 0.6, 0.8), 0x4a3a30, 0, 1.2, -0.1);
    const tube = 0x2f2a25;
    for (const sx of [-0.65, 0.65]) {
      this.part(new THREE.BoxGeometry(0.12, 1.3, 0.12), tube, sx, 1.65, -0.5, false);
      const diag = this.part(new THREE.BoxGeometry(0.12, 0.12, 1.6), tube, sx, 2.0, 0.25, false);
      diag.rotation.x = 0.45;
    }
    this.part(new THREE.BoxGeometry(1.42, 0.12, 0.12), tube, 0, 2.3, -0.5, false);
    this.part(new THREE.BoxGeometry(1.9, 0.45, 0.9), c, 0, 1.25, -1.6);
    this.part(new THREE.CylinderGeometry(0.18, 0.18, 0.9, 8), 0x5a5048, 0.5, 1.0, -2.2).rotation.x = Math.PI / 2;
    this.turretZ = -1.5; this.turretY = 1.65;
  }

  // Brummbär: Lastwagen mit kantiger Kabine, Pritsche und drei Achsen
  private buildBrummbaer() {
    const c = this.def.color;
    this.wheel(-1.45, 2.0, 0.85, 0.7); this.wheel(1.45, 2.0, 0.85, 0.7);
    this.wheel(-1.45, -0.9, 0.85, 0.7); this.wheel(1.45, -0.9, 0.85, 0.7);
    this.wheel(-1.45, -2.5, 0.85, 0.7); this.wheel(1.45, -2.5, 0.85, 0.7);
    this.part(new THREE.BoxGeometry(2.6, 0.7, 6.2), 0x3a2e26, 0, 1.2, 0);
    this.part(new THREE.BoxGeometry(2.7, 1.7, 1.9), c, 0, 2.35, 2.0);
    this.part(new THREE.BoxGeometry(2.3, 0.6, 0.1), 0x8fb0b5, 0, 2.7, 2.97, false);
    this.part(new THREE.BoxGeometry(2.9, 0.7, 0.5), 0x5a5048, 0, 1.2, 3.25);
    for (const sx of [-0.9, -0.3, 0.3, 0.9]) this.part(new THREE.BoxGeometry(0.12, 0.5, 0.1), 0x2a1d14, sx, 1.25, 3.52, false);
    this.part(new THREE.BoxGeometry(2.7, 0.25, 3.8), 0x6b4a35, 0, 1.7, -1.1);
    for (const sx of [-1.3, 1.3]) this.part(new THREE.BoxGeometry(0.15, 0.6, 3.8), c, sx, 2.05, -1.1);
    this.part(new THREE.CylinderGeometry(0.16, 0.16, 1.8, 8), 0x2f2a25, 1.2, 3.6, 1.2, false);
    this.rivets(1.37, 2.0, 1.3, 2);
    this.turretZ = -1.2; this.turretY = 2.1;
  }

  // Zischer: flaches Sportcoupé mit Heckflügel und Lufthutze
  private buildZischer() {
    const c = this.def.color;
    this.wheel(-1.2, 1.45, 0.55, 0.5); this.wheel(1.2, 1.45, 0.55, 0.5);
    this.wheel(-1.25, -1.4, 0.6, 0.6); this.wheel(1.25, -1.4, 0.6, 0.6);
    this.part(new THREE.BoxGeometry(2.3, 0.6, 4.5), c, 0, 0.75, 0);
    const nose = this.part(new THREE.BoxGeometry(2.2, 0.3, 1.2), c, 0, 0.95, 1.7);
    nose.rotation.x = 0.12;
    const cabin = this.part(new THREE.BoxGeometry(1.7, 0.55, 1.7), 0x2a2420, 0, 1.3, -0.2);
    cabin.rotation.x = -0.08;
    this.part(new THREE.BoxGeometry(1.5, 0.35, 0.08), 0x8fb0b5, 0, 1.3, 0.66, false);
    this.part(new THREE.BoxGeometry(0.6, 0.25, 0.9), 0x2a2420, 0, 1.15, 1.2);
    this.part(new THREE.BoxGeometry(2.2, 0.1, 0.55), 0x2a2420, 0, 1.55, -2.05);
    for (const sx of [-0.8, 0.8]) this.part(new THREE.BoxGeometry(0.1, 0.5, 0.3), 0x2a2420, sx, 1.3, -2.05, false);
    this.part(new THREE.BoxGeometry(0.5, 0.06, 4.0), 0xf4e7c9, 0, 1.06, 0.2, false);
    this.turretZ = -1.25; this.turretY = 1.25;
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
    const d = this.def;
    let grip = d.grip, drag = 0.25, accel = d.accel, maxSpeed = d.maxSpeed, steerRate = d.steer;
    this.drifting = c.drift && this.grounded;
    if (this.drifting) { grip *= 0.22; steerRate *= 1.35; }
    this.boosting = c.turbo && this.turbo > 0 && c.throttle > 0;
    if (this.boosting) {
      accel *= 1.9; maxSpeed = d.maxSpeed * 1.5;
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
      if (Math.abs(lat) > 4 && this.speed > 10) this.turbo = Math.min(1, this.turbo + 0.16 * d.turboCharge * dt);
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
