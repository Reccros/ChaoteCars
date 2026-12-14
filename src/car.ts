import * as THREE from 'three';
import { clamp, mesh, toon } from './render';
import type { Arena, Surface } from './arena';

export interface Controls {
  throttle: number; // -1..1
  steer: number;    // -1 (links) .. 1 (rechts)
  drift: boolean;
  turbo: boolean;
  fire: boolean;
  special: boolean;
}

export interface BotState {
  thinkT: number;
  target: Car | null;
  goalX: number; goalZ: number;
  stuckT: number; reverseT: number; reverseSteer: number;
  orbit: number;
  errX: number; errZ: number;
}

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
  special = 0;
  fireCd = 0; specialCd = 0; jumpCd = 0;
  alive = true; respawnT = 0; invuln = 0;
  kills = 0; deaths = 0;
  lastHitBy: Car | null = null; lastHitT = -99;
  aimX = 0; aimZ = 0;
  surface: Surface = 'sand';
  grounded = true;
  drifting = false;
  smokeT = 0;
  private lastGh = 0;
  private wheelSpin = 0;
  ctl: Controls = { throttle: 0, steer: 0, drift: false, turbo: false, fire: false, special: false };
  bot: BotState | null = null;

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
    const bed = mesh(new THREE.BoxGeometry(2.3, 0.35, 1.7), 0x8a4a2a);
    bed.position.set(0, 1.6, -1.15);
    this.body.add(bed);
    const cabin = mesh(new THREE.BoxGeometry(2.0, 0.85, 1.4), 0xb5653c);
    cabin.position.set(0, 1.85, 0.35);
    this.body.add(cabin);
    const glass = mesh(new THREE.BoxGeometry(1.7, 0.45, 0.1), 0x9ad7e0, { edges: false });
    glass.position.set(0, 1.95, 1.07);
    this.body.add(glass);
    const bumper = mesh(new THREE.BoxGeometry(2.7, 0.5, 0.5), 0x4a3a2e);
    bumper.position.set(0, 0.85, 2.3);
    this.body.add(bumper);
    const stripe = mesh(new THREE.BoxGeometry(0.5, 0.05, 2.0), 0xf4e7c9, { edges: false });
    stripe.position.set(0, 1.47, 1.2);
    this.body.add(stripe);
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
    // Geschützturm mit Nietenkanone
    const base = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.45, 10), 0x5a5048);
    this.turret.add(base);
    const barrel = mesh(new THREE.BoxGeometry(0.32, 0.32, 2.0), 0x3a332d);
    barrel.position.set(0, 0.12, 1.0);
    this.turret.add(barrel);
    const tip = mesh(new THREE.BoxGeometry(0.45, 0.45, 0.25), accent);
    tip.position.set(0, 0.12, 2.0);
    this.turret.add(tip);
    this.turret.position.set(0, 2.55, -0.9);
    this.body.add(this.turret);
    this.group.add(this.body);
  }

  placeAt(x: number, z: number, heading: number) {
    this.x = x; this.z = z; this.y = 0;
    this.vx = this.vz = this.vy = 0;
    this.heading = heading;
    this.lastGh = 0;
  }

  respawn(x: number, z: number, heading: number) {
    this.placeAt(x, z, heading);
    this.hp = this.maxHp;
    this.heat = 0; this.overheated = false;
    this.turbo = 0.4; this.special = 0;
    this.alive = true;
    this.invuln = 2;
    this.lastHitBy = null;
    this.group.visible = true;
  }

  step(dt: number, arena: Arena) {
    const c = this.ctl;
    this.surface = arena.surfaceAt(this.x, this.z);
    let grip = 7.5, drag = 0.25, accel = 32, maxSpeed = 30, steerRate = 2.7;
    if (this.surface === 'salt') { grip = 1.4; }
    if (this.surface === 'oil') { grip = 0.6; accel *= 0.8; }
    if (this.surface === 'quicksand') { drag = 2.6; accel *= 0.45; maxSpeed = 11; }
    this.drifting = c.drift && this.grounded;
    if (this.drifting) { grip *= 0.22; steerRate *= 1.35; }
    const boosting = c.turbo && this.turbo > 0 && c.throttle > 0;
    if (boosting) {
      accel *= 1.9; maxSpeed = 46;
      this.turbo = Math.max(0, this.turbo - 0.33 * dt);
    }

    const fx = this.fx, fz = this.fz;
    const rx = fz, rz = -fx; // Seitenrichtung
    let fwd = this.vx * fx + this.vz * fz;
    let lat = this.vx * rx + this.vz * rz;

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
      // Driften lädt den Turbo
      if (Math.abs(lat) > 4 && this.speed > 10) this.turbo = Math.min(1, this.turbo + 0.16 * dt * (this.surface === 'salt' ? 1.8 : 1));
      lat *= Math.exp(-grip * dt);
      const sf = clamp(fwd / 7, -1, 1);
      this.heading -= c.steer * steerRate * sf * dt;
      const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
      this.vx = nfx * fwd + nfz * lat;
      this.vz = nfz * fwd - nfx * lat;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Rampen und Sprünge
    this.jumpCd -= dt;
    const gh = arena.groundHeight(this.x, this.z);
    if (this.y > gh + 0.05 || this.vy > 0) {
      this.grounded = false;
      this.vy -= 30 * dt;
      this.y += this.vy * dt;
      if (this.y <= gh) { this.y = gh; this.vy = 0; this.grounded = true; }
    } else {
      this.grounded = true;
      if (gh < this.lastGh - 0.001 && this.speed > 10 && this.jumpCd <= 0) {
        this.vy = 3 + this.speed * 0.33;
        this.jumpCd = 0.5;
        this.grounded = false;
      } else {
        this.y = gh;
      }
    }
    this.lastGh = gh;

    // Waffen kühlen ab
    this.fireCd -= dt; this.specialCd -= dt;
    this.heat = Math.max(0, this.heat - (c.fire ? 0.28 : 0.55) * dt);
    if (this.overheated && this.heat < 0.35) this.overheated = false;
    this.invuln = Math.max(0, this.invuln - dt);
    this.wheelSpin += fwd * dt / 0.7;
  }

  syncVisual(time: number) {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.heading;
    this.turret.rotation.y = this.aimAngle - this.heading;
    const lat = this.vx * this.fz - this.vz * this.fx;
    this.body.rotation.z = clamp(lat * 0.012, -0.12, 0.12);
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
