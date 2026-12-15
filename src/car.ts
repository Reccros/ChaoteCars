import * as THREE from 'three';
import { clamp, mesh, toon } from './render';
import { HALF, MAX_SLOPE, gradAt, heightAt } from './arena';
import type { WeaponId } from './weapons';
import { M, buildBrummbaer, buildDuenenhai, buildSenfdose, buildWuestenwolf, buildRostbueffel, buildSandfloh, buildZischer, type WheelRig } from './carmodels';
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
  wheels: WheelRig[] = [];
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
  /** Federung (nur Autos mit travel > 0): Karosserie federt, Räder bleiben am Boden */
  travel = 0;
  suspOff = 0;
  suspVel = 0;
  droop = 0;
  private wheelBaseY: number[] = [];
  landing = 0;   // Aufprallstärke der letzten Landung (für Sound), wird vom Spiel zurückgesetzt
  smokeT = 0;
  fwdSpeed = 0;
  latSpeed = 0;
  wheelSpin = 0;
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
    const build = id === 'senfdose' ? buildSenfdose : id === 'duenenhai' ? buildDuenenhai : id === 'wuestenwolf' ? buildWuestenwolf : id === 'sandfloh' ? buildSandfloh : id === 'brummbaer' ? buildBrummbaer : id === 'zischer' ? buildZischer : buildRostbueffel;
    const res = build(this.body, d.color);
    this.wheels = res.wheels;
    this.travel = res.travel ?? 0;
    this.wheelBaseY = this.wheels.map(w => w.steer.position.y);
    this.suspOff = this.suspVel = this.droop = 0;
    this.body.position.y = 0;
    this.turretZ = res.turretZ; this.turretY = res.turretY;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.3, 16), M.steel());
    base.castShadow = true;
    base.position.y = 0.1;
    this.turret.add(base);
    this.turret.position.set(0, this.turretY, this.turretZ);
    this.body.add(this.turret);
    const w = this.weapon;
    this.gun = null;
    this.setWeapon(w);
  }

  private gun: THREE.Object3D | null = null;
  /** Baut das Waffenmodell auf dem Turm passend zur ausgerüsteten Waffe */
  setWeapon(id: WeaponId | null) {
    this.weapon = id;
    if (this.gun) this.turret.remove(this.gun);
    this.gun = null;
    if (!id) return;
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, axis: 'y' | 'z' = 'y') => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      if (axis === 'z') o.rotation.x = Math.PI / 2;
      o.castShadow = true;
      g.add(o);
      return o;
    };
    // Lafette mit Schutzschild
    add(new THREE.BoxGeometry(0.75, 0.3, 0.8), M.dark(), 0, 0.3, -0.05);
    if (id === 'schrot') {
      for (const sx of [-0.12, 0.12]) {
        add(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 12), M.steel(), sx, 0.55, 0.75, 'z');
        add(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), M.dark(), sx, 0.55, 1.45, 'z');
      }
      add(new THREE.BoxGeometry(0.5, 0.36, 0.7), M.steel(), 0, 0.55, 0.05);
      add(new THREE.BoxGeometry(0.16, 0.3, 0.42), M.wood(), 0, 0.4, -0.45);
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 10), M.dark(), 0, 0.33, 0.55, 'z');
    } else if (id === 'funken') {
      add(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 14), M.dark(), 0, 0.55, -0.1, 'z');
      for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.2, 0.05, 8, 18), M.paint(0xb87333), 0, 0.55, 0.25 + i * 0.12);
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 10), M.steel(), 0, 0.55, 0.6, 'z');
      const tip = add(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x39c8ff, emissiveIntensity: 1.4, roughness: 0.2 }), 0, 0.55, 1.25);
      tip.castShadow = false;
    } else if (id === 'oel') {
      add(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 16), M.paint(0x3a3f2a), 0, 0.75, -0.2, 'y');
      add(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 16), M.steel(), 0, 1.0, -0.2, 'y');
      add(new THREE.CylinderGeometry(0.08, 0.1, 1.3, 12), M.steel(), 0, 0.5, 0.6, 'z');
      add(new THREE.CylinderGeometry(0.13, 0.09, 0.2, 12), M.dark(), 0, 0.5, 1.3, 'z');
      add(new THREE.TorusGeometry(0.12, 0.03, 6, 14), M.dark(), 0.18, 0.75, 0.25);
    } else {
      for (const sx of [-0.25, 0.25]) {
        add(new THREE.BoxGeometry(0.42, 0.42, 1.4), M.matte(0x4a5a36), sx, 0.62, 0.3);
        for (const yy of [-0.1, 0.1]) for (const xx of [-0.1, 0.1]) add(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10), M.liner(), sx + xx, 0.62 + yy, 1.0, 'z');
      }
      add(new THREE.BoxGeometry(0.1, 0.2, 0.2), M.dark(), 0, 0.85, 0.5);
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
        // Drehmoment lässt zur Höchstgeschwindigkeit hin nach: man zieht länger durch die Gänge
        const torque = 1 - 0.7 * clamp(fwd / maxSpeed, 0, 1) ** 1.5;
        if (fwd < maxSpeed) fwd = Math.min(maxSpeed, fwd + accel * torque * c.throttle * dt);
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
    // Randberge: zu steil zum Hochfahren, das Auto rutscht zurück
    {
      const [sx, sz] = gradAt(this.x, this.z);
      const slope = Math.hypot(sx, sz);
      if (slope > MAX_SLOPE) {
        const nx = sx / slope, nz = sz / slope;
        const up = this.vx * nx + this.vz * nz;
        if (up > 0) { this.vx -= up * nx * 1.3; this.vz -= up * nz * 1.3; }
        const push = (slope - MAX_SLOPE) * 6 * dt;
        this.x -= nx * push; this.z -= nz * push;
      }
    }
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
        const nv = clamp(implied, -30, 25);
        if (this.travel > 0) this.suspVel -= clamp(nv - this.vy, -6, 6) * 0.12; // Bodenwellen federn
        this.vy = nv;
      }
    } else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y <= gh) {
        this.landing = Math.max(0, -this.vy);
        if (this.travel > 0) this.suspVel -= Math.min(9, this.landing * 0.45); // Landung einfedern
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
    if (this.travel > 0) {
      // Feder-Dämpfer: Karosserie schwingt, Räder bleiben am Boden und hängen in der Luft aus
      const t = this.travel, k = Math.min(dt, 0.05);
      this.suspVel += (-160 * this.suspOff - 11 * this.suspVel) * k;
      this.suspOff = clamp(this.suspOff + this.suspVel * k, -t, t * 0.6);
      this.droop += ((this.grounded ? 0 : t) - this.droop) * (1 - Math.exp(-8 * k));
      this.body.position.y = this.suspOff;
      this.wheels.forEach((w, i) => { w.steer.position.y = this.wheelBaseY[i] - this.suspOff - this.droop; });
    }
    for (const w of this.wheels) {
      w.spin.rotation.x = this.wheelSpin;
      if (w.front) w.steer.rotation.y += (-this.ctl.steer * 0.38 - w.steer.rotation.y) * (1 - Math.exp(-12 * dt));
    }
    const blink = this.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    this.group.visible = this.alive && !blink;
  }
}
