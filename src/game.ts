import * as THREE from 'three';
import { Arena, HALF, type Obstacle, type PickupType } from './arena';
import { Car, type Controls } from './car';
import { clamp, mesh, wrapAngle } from './render';
import type { Hud } from './hud';
import * as sfx from './sfx';

export interface PlayerInput extends Controls { aimX: number; aimZ: number; }

interface Bullet { x: number; y: number; z: number; vx: number; vz: number; life: number; owner: Car; mesh: THREE.Mesh; }
interface Rocket { x: number; z: number; heading: number; life: number; owner: Car; target: Car | null; mesh: THREE.Object3D; }
interface Pickup { x: number; z: number; type: PickupType; mesh: THREE.Object3D; active: boolean; respawn: number; temp: boolean; life: number; }
interface Particle { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; max: number; grow: number; gravity: number; fade: boolean; }

export const MATCH_TIME = 240;
const DEVIL_EVERY = 90;

const BOTS: [string, number][] = [
  ['Kupfer-Kalle', 0xff6a13],
  ['Salz-Suse', 0x7fe01a],
  ['Turbinen-Toni', 0xe0219a],
  ['Rost-Rita', 0xffd21a],
  ['Brumm-Bodo', 0x6a5cff],
];

const FRITZ_KILL = [
  '{k} macht aus {v} feinstes Altmetall!',
  'Das war Blech, das war Brand – {k} schnappt sich {v}!',
  'Oha! {v} wird gerade in Einzelteilen nach Hause geliefert!',
  '{k} schreibt Geschichte, {v} schreibt die Versicherung an!',
  'Die Tribüne tobt! {k} gegen {v}: eindeutig!',
];
const FRITZ_SELF = ['{v} hat sich ganz alleine verschrottet. Applaus!', '{v} und die Wand: keine Freunde mehr.'];
const POPS = ['KRAWUMM!', 'BÄMM!', 'RUMMS!', 'KABUMM!', 'SCHEPPER!'];

export class Game {
  arena: Arena;
  cars: Car[] = [];
  player: Car;
  bullets: Bullet[] = [];
  rockets: Rocket[] = [];
  pickups: Pickup[] = [];
  particles: Particle[] = [];
  time = 0;
  matchLeft = MATCH_TIME;
  over = false;
  devil = { timer: 0, active: false, announced: false, x: 0, z: 0, sx: 0, sz: 0, ex: 0, ez: 0, life: 0, dur: 15, drops: 0, obj: new THREE.Group() };

  private bulletGeo = new THREE.BoxGeometry(0.28, 0.28, 1.3);
  private bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });
  private sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  private sparkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private v3 = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private hud: Hud) {
    this.arena = new Arena(scene);
    this.player = new Car('Du', 0x1fc8c0, true, scene);
    this.cars.push(this.player);
    for (const [name, color] of BOTS) {
      const c = new Car(name, color, false, scene);
      c.bot = { thinkT: 0, target: null, goalX: 0, goalZ: 0, stuckT: 0, reverseT: 0, reverseSteer: 1, orbit: Math.random() < 0.5 ? 1 : -1, errX: 0, errZ: 0 };
      this.cars.push(c);
    }
    for (const s of this.arena.pickupSpots) {
      this.pickups.push({ x: s.x, z: s.z, type: s.type, mesh: this.pickupMesh(s.type), active: true, respawn: 0, temp: false, life: 0 });
    }
    this.buildDevil();
    this.reset();
  }

  reset() {
    this.arena.reset();
    this.time = 0;
    this.matchLeft = MATCH_TIME;
    this.over = false;
    for (const b of this.bullets) this.scene.remove(b.mesh);
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const p of this.particles) this.killParticle(p);
    this.bullets = []; this.rockets = []; this.particles = [];
    this.pickups = this.pickups.filter((p) => {
      if (p.temp) { this.scene.remove(p.mesh); return false; }
      p.active = true; p.mesh.visible = true; return true;
    });
    const spawns = [...this.arena.spawnPoints].sort(() => Math.random() - 0.5);
    this.cars.forEach((c, i) => {
      const [x, z] = spawns[i];
      c.respawn(x, z, Math.atan2(-x, -z));
      c.invuln = 0;
      c.kills = 0; c.deaths = 0;
    });
    Object.assign(this.devil, { timer: 0, active: false, announced: false });
    this.devil.obj.visible = false;
  }

  update(dt: number, input: PlayerInput) {
    this.time += dt;
    this.matchLeft -= dt;
    if (this.matchLeft <= 0 && !this.over) {
      this.over = true;
      this.hud.fritz('Abpfiff! Die Werkstätten haben Überstunden vor sich!', 6);
    }

    // Steuerung
    if (this.player.alive) {
      Object.assign(this.player.ctl, input);
      this.player.aimX = input.aimX; this.player.aimZ = input.aimZ;
    }
    for (const c of this.cars) if (c.bot && c.alive) this.botThink(c, dt);

    // Fahren + Kollisionen
    for (const c of this.cars) {
      if (!c.alive) continue;
      c.step(dt, this.arena);
      this.collideStatic(c);
      this.surfaceEffects(c, dt);
    }
    this.collideCars();

    // Schießen
    for (const c of this.cars) {
      if (!c.alive) continue;
      if (c.ctl.fire && c.fireCd <= 0 && !c.overheated) this.fire(c);
      if (c.ctl.special && c.special > 0 && c.specialCd <= 0) this.launchRocket(c);
      if (c.hp < 40) {
        c.smokeT -= dt;
        if (c.smokeT <= 0) {
          c.smokeT = c.hp < 20 ? 0.05 : 0.12;
          this.particle(c.x, c.y + 2, c.z, (Math.random() - 0.5) * 2, 3, (Math.random() - 0.5) * 2, 1.2, 0.6, c.hp < 20 ? 0x2a2420 : 0x6b625a, 1.6, 0, true);
        }
      }
    }
    this.updateBullets(dt);
    this.updateRockets(dt);
    this.updatePickups(dt);
    this.updateDevil(dt);
    this.updateRespawns(dt);
    this.updateParticles(dt);
    this.arena.update(dt, this.time);
    for (const c of this.cars) c.syncVisual(this.time);
  }

  // ---------- Bots ----------
  private botThink(c: Car, dt: number) {
    const b = c.bot!;
    b.thinkT -= dt;
    if (b.thinkT <= 0) {
      b.thinkT = 0.25 + Math.random() * 0.2;
      let best: Car | null = null, bd = 1e9;
      for (const o of this.cars) {
        if (o === c || !o.alive || o.invuln > 0.5) continue;
        const d = Math.hypot(o.x - c.x, o.z - c.z) * (o === b.target ? 0.75 : 1) * (o.isPlayer ? 0.9 : 1);
        if (d < bd) { bd = d; best = o; }
      }
      b.target = best;
      const want = (type: PickupType, range: number) => {
        let p: Pickup | null = null, pd = range;
        for (const q of this.pickups) {
          if (!q.active || q.type !== type) continue;
          const d = Math.hypot(q.x - c.x, q.z - c.z);
          if (d < pd) { pd = d; p = q; }
        }
        return p;
      };
      const pick = (c.hp < 45 ? want('wrench', 80) : null) ?? (c.special === 0 ? want('rocket', 30) : null) ?? (c.turbo < 0.3 ? want('nitro', 25) : null);
      if (pick) { b.goalX = pick.x; b.goalZ = pick.z; }
      else if (best) {
        const d = Math.hypot(best.x - c.x, best.z - c.z);
        if (d > 22) { b.goalX = best.x + best.vx * 0.6; b.goalZ = best.z + best.vz * 0.6; }
        else {
          const nx = (c.x - best.x) / (d || 1), nz = (c.z - best.z) / (d || 1);
          b.goalX = best.x + (nx * 0.4 - nz * b.orbit) * 16;
          b.goalZ = best.z + (nz * 0.4 + nx * b.orbit) * 16;
        }
        if (Math.random() < 0.05) b.orbit *= -1;
      } else {
        b.goalX = (Math.random() - 0.5) * 120; b.goalZ = (Math.random() - 0.5) * 120;
      }
      b.errX = (Math.random() - 0.5) * 7; b.errZ = (Math.random() - 0.5) * 7;
    }

    const ctl = c.ctl;
    if (b.reverseT > 0) {
      b.reverseT -= dt;
      ctl.throttle = -1; ctl.steer = b.reverseSteer; ctl.drift = false; ctl.turbo = false;
    } else {
      let diff = wrapAngle(Math.atan2(b.goalX - c.x, b.goalZ - c.z) - c.heading);
      const look = 6 + c.speed * 0.25;
      if (this.arena.blocked(c.x + c.fx * look, c.z + c.fz * look, 2)) {
        const lx = Math.sin(c.heading + 0.7), lz = Math.cos(c.heading + 0.7);
        const leftFree = !this.arena.blocked(c.x + lx * look, c.z + lz * look, 2);
        diff += leftFree ? 1.2 : -1.2;
      }
      ctl.steer = clamp(-diff * 2.2, -1, 1);
      ctl.throttle = Math.abs(diff) > 2 ? 0.5 : 1;
      ctl.drift = Math.abs(diff) > 1.1 && c.speed > 16;
      const gd = Math.hypot(b.goalX - c.x, b.goalZ - c.z);
      ctl.turbo = c.turbo > 0.45 && Math.abs(diff) < 0.25 && gd > 35;
      if (c.speed < 2.5 && c.grounded) b.stuckT += dt; else b.stuckT = 0;
      if (b.stuckT > 0.9) { b.reverseT = 0.8 + Math.random() * 0.4; b.reverseSteer = Math.random() < 0.5 ? 1 : -1; b.stuckT = 0; }
    }

    const t = b.target;
    if (t && t.alive) {
      const d = Math.hypot(t.x - c.x, t.z - c.z);
      const lead = d / 75;
      c.aimX = t.x + t.vx * lead + b.errX;
      c.aimZ = t.z + t.vz * lead + b.errZ;
      ctl.fire = d < 46 && c.heat < 0.82 && !c.overheated;
      ctl.special = c.special > 0 && d < 50 && Math.random() < dt * 0.7;
    } else {
      c.aimX = c.x + c.fx * 10; c.aimZ = c.z + c.fz * 10;
      ctl.fire = false; ctl.special = false;
    }
  }

  // ---------- Kollisionen ----------
  private collideStatic(c: Car) {
    for (const ob of this.arena.obstacles) {
      if (!ob.alive || c.y > ob.h - 0.2) continue;
      let nx = 0, nz = 0, pen = 0;
      if (ob.kind === 'circle') {
        const dx = c.x - ob.x, dz = c.z - ob.z;
        const d = Math.hypot(dx, dz), min = c.radius + ob.r;
        if (d >= min || d < 1e-5) continue;
        nx = dx / d; nz = dz / d; pen = min - d;
      } else {
        const cx = clamp(c.x, ob.x - ob.hw, ob.x + ob.hw), cz = clamp(c.z, ob.z - ob.hd, ob.z + ob.hd);
        const dx = c.x - cx, dz = c.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= c.radius * c.radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nx = dx / d; nz = dz / d; pen = c.radius - d;
        } else {
          // Mittelpunkt steckt in der Box: kürzesten Weg hinaus
          const px = ob.hw - Math.abs(c.x - ob.x), pz = ob.hd - Math.abs(c.z - ob.z);
          if (px < pz) { nx = Math.sign(c.x - ob.x) || 1; pen = px + c.radius; }
          else { nz = Math.sign(c.z - ob.z) || 1; pen = pz + c.radius; }
        }
      }
      c.x += nx * pen; c.z += nz * pen;
      const vn = c.vx * nx + c.vz * nz;
      if (vn >= 0) continue;
      const impact = -vn;
      if (ob.tag === 'cactus' && impact > 9) {
        this.arena.toppleCactus(ob, -nx, -nz);
        this.sparks(ob.x, 2, ob.z, 8, 0x3f8a3a);
        sfx.crash(this.vol(c));
        c.vx *= 0.7; c.vz *= 0.7;
        if (c.isPlayer && Math.random() < 0.5) this.hud.fritz('Kaktus gefällt! Der Weg ist jetzt dicht.');
        continue;
      }
      if (ob.tag === 'panel' && impact > 9) { this.smashPanel(ob); c.vx *= 0.75; c.vz *= 0.75; continue; }
      c.vx -= 1.35 * vn * nx; c.vz -= 1.35 * vn * nz;
      if (impact > 10) {
        this.damage(c, (impact - 10) * 1.2, null);
        this.sparks(c.x - nx * c.radius, 1, c.z - nz * c.radius, 10, 0xffc94a);
        sfx.crash(this.vol(c) * Math.min(1, impact / 25));
      }
    }
  }

  private collideCars() {
    for (let i = 0; i < this.cars.length; i++) {
      const a = this.cars[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.cars.length; j++) {
        const b = this.cars[j];
        if (!b.alive || Math.abs(a.y - b.y) > 2) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz), min = a.radius + b.radius;
        if (d >= min || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d, pen = min - d;
        const tm = a.mass + b.mass;
        a.x -= nx * pen * (b.mass / tm); a.z -= nz * pen * (b.mass / tm);
        b.x += nx * pen * (a.mass / tm); b.z += nz * pen * (a.mass / tm);
        const aInto = a.vx * nx + a.vz * nz, bInto = -(b.vx * nx + b.vz * nz);
        const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rv >= 0) continue;
        const jImp = (-(1 + 0.4) * rv) / (1 / a.mass + 1 / b.mass);
        a.vx -= (jImp / a.mass) * nx; a.vz -= (jImp / a.mass) * nz;
        b.vx += (jImp / b.mass) * nx; b.vz += (jImp / b.mass) * nz;
        const impact = -rv;
        if (impact > 7) {
          const base = (impact - 6) * 1.5;
          this.damage(b, base * (aInto > bInto ? 1.4 : 0.5), a);
          this.damage(a, base * (bInto > aInto ? 1.4 : 0.5), b);
          this.sparks(a.x + nx * a.radius, 1.2, a.z + nz * a.radius, 16, 0xffc94a);
          sfx.crash(Math.max(this.vol(a), this.vol(b)));
        }
      }
    }
  }

  private surfaceEffects(c: Car, dt: number) {
    if (c.surface === 'quicksand' && c.grounded && c.speed < 3) {
      this.damage(c, 7 * dt, null);
      if (Math.random() < dt * 6) this.particle(c.x, 0.3, c.z, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, 0.8, 0.5, 0xc08a50, 1, 0, true);
    }
    if (c.surface === 'oil' && this.arena.oilBurn > 0 && c.grounded) {
      if (c.lastHitBy === null || this.time - c.lastHitT > 3) { c.lastHitBy = this.arena.oilIgniter; c.lastHitT = this.time; }
      this.damage(c, 22 * dt, null);
    }
  }

  // ---------- Waffen ----------
  private fire(c: Car) {
    c.fireCd = 0.09;
    c.heat += 0.05;
    if (c.heat >= 1) { c.heat = 1; c.overheated = true; }
    const a = c.aimAngle + (Math.random() - 0.5) * 0.05;
    const sx = Math.sin(a), sz = Math.cos(a);
    const tx = c.x - c.fx * 0.9, tz = c.z - c.fz * 0.9; // Turm sitzt hinten auf der Ladefläche
    const m = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    const b: Bullet = { x: tx + sx * 2.2, y: c.y + 2.65, z: tz + sz * 2.2, vx: sx * 85 + c.vx * 0.4, vz: sz * 85 + c.vz * 0.4, life: 0.65, owner: c, mesh: m };
    m.rotation.y = a;
    m.position.set(b.x, b.y, b.z);
    this.scene.add(m);
    this.bullets.push(b);
    sfx.shot(this.vol(c) * (c.isPlayer ? 1 : 0.6));
  }

  private launchRocket(c: Car) {
    c.special--;
    c.specialCd = 0.7;
    const a = c.aimAngle;
    let target: Car | null = null, best = 1e9;
    for (const o of this.cars) {
      if (o === c || !o.alive) continue;
      const dx = o.x - c.x, dz = o.z - c.z;
      const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - a));
      const score = Math.hypot(dx, dz) * (off < 1 ? 1 : 4);
      if (score < best) { best = score; target = o; }
    }
    const g = new THREE.Group();
    const body = mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.8, 8), 0x3f8a3a);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const tip = mesh(new THREE.ConeGeometry(0.35, 0.7, 8), 0xff6a13);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 1.25;
    g.add(tip);
    const r: Rocket = { x: c.x + Math.sin(a) * 2.5, z: c.z + Math.cos(a) * 2.5, heading: a, life: 4, owner: c, target, mesh: g };
    g.position.set(r.x, c.y + 2.4, r.z);
    this.scene.add(g);
    this.rockets.push(r);
    sfx.rocket(this.vol(c));
    if (c.isPlayer) this.hud.fritz('Kaktusrakete unterwegs! Das piekst gleich!', 2.5);
  }

  private updateBullets(dt: number) {
    const keep: Bullet[] = [];
    for (const b of this.bullets) {
      b.life -= dt;
      b.x += b.vx * dt; b.z += b.vz * dt;
      let dead = b.life <= 0;
      if (!dead) {
        for (const c of this.cars) {
          if (c === b.owner || !c.alive || Math.abs(c.y + 1.5 - b.y) > 2.2) continue;
          if ((c.x - b.x) ** 2 + (c.z - b.z) ** 2 < (c.radius + 0.3) ** 2) {
            this.damage(c, 3.5, b.owner);
            this.sparks(b.x, b.y, b.z, 3, 0xfff1a0);
            sfx.hit(this.vol(c) * 0.7);
            dead = true;
            break;
          }
        }
      }
      if (!dead) {
        const ob = this.obstacleAt(b.x, b.z, b.y);
        if (ob) {
          dead = true;
          this.sparks(b.x, b.y, b.z, 2, 0xffc94a);
          if (ob.tag === 'panel') {
            ob.hp -= 4.5;
            if (ob.hp <= 0) this.smashPanel(ob);
          }
        }
      }
      if (dead) this.scene.remove(b.mesh);
      else { b.mesh.position.set(b.x, b.y, b.z); keep.push(b); }
    }
    this.bullets = keep;
  }

  private updateRockets(dt: number) {
    const keep: Rocket[] = [];
    for (const r of this.rockets) {
      r.life -= dt;
      if (r.target && r.target.alive) {
        const want = Math.atan2(r.target.x - r.x, r.target.z - r.z);
        r.heading += clamp(wrapAngle(want - r.heading), -2.4 * dt, 2.4 * dt);
      }
      r.x += Math.sin(r.heading) * 36 * dt;
      r.z += Math.cos(r.heading) * 36 * dt;
      r.mesh.position.set(r.x, r.mesh.position.y, r.z);
      r.mesh.rotation.y = r.heading;
      if (Math.random() < 0.8) this.particle(r.x, r.mesh.position.y, r.z, 0, 0.5, 0, 0.6, 0.35, 0xd8cfc2, 1.4, 0, true);
      let hit = r.life <= 0 || this.obstacleAt(r.x, r.z, 2) !== null;
      if (!hit) {
        for (const c of this.cars) {
          if (c !== r.owner && c.alive && (c.x - r.x) ** 2 + (c.z - r.z) ** 2 < (c.radius + 0.8) ** 2) { hit = true; break; }
        }
      }
      if (hit) {
        this.scene.remove(r.mesh);
        this.explode(r.x, 1.5, r.z, r.owner, 7.5, 48);
      } else keep.push(r);
    }
    this.rockets = keep;
  }

  private obstacleAt(x: number, z: number, y: number): Obstacle | null {
    for (const ob of this.arena.obstacles) {
      if (!ob.alive || y > ob.h) continue;
      if (ob.kind === 'circle') { if ((x - ob.x) ** 2 + (z - ob.z) ** 2 < ob.r * ob.r) return ob; }
      else if (Math.abs(x - ob.x) < ob.hw && Math.abs(z - ob.z) < ob.hd) return ob;
    }
    return null;
  }

  private smashPanel(ob: Obstacle) {
    this.arena.breakPanel(ob);
    for (let i = 0; i < 14; i++) {
      this.particle(ob.x + (Math.random() - 0.5) * 6, 1.6, ob.z, (Math.random() - 0.5) * 10, 6 + Math.random() * 6, (Math.random() - 0.5) * 10, 1, 0.3, 0x5c8fd6, 0, 25, false);
    }
    sfx.crash(this.vol(null, ob.x, ob.z));
  }

  explode(x: number, y: number, z: number, by: Car | null, radius: number, dmg: number) {
    for (const c of this.cars) {
      if (!c.alive) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < radius) {
        const f = 1 - d / radius;
        this.damage(c, dmg * (0.35 + 0.65 * f), by);
        const nx = (c.x - x) / (d || 1), nz = (c.z - z) / (d || 1);
        c.vx += nx * 18 * f; c.vz += nz * 18 * f;
        if (c.grounded) c.vy = 6 * f;
      }
    }
    for (const ob of this.arena.obstacles) {
      if (ob.alive && ob.tag === 'panel' && Math.hypot(ob.x - x, ob.z - z) < radius + 3) this.smashPanel(ob);
    }
    const o = this.arena.oil;
    if (Math.hypot(o.x - x, o.z - z) < o.r + radius) {
      this.arena.igniteOil(by);
      this.hud.fritz('Die Ölgrube brennt! Wer da durchfährt, wird knusprig!');
    }
    this.boomFx(x, y, z, 1);
  }

  private boomFx(x: number, y: number, z: number, size: number) {
    this.particle(x, y + 1, z, 0, 2, 0, 0.45, 1.6 * size, 0xffd21a, 9 * size, 0, true);
    for (let i = 0; i < 10; i++) {
      this.particle(x + (Math.random() - 0.5) * 3, y + 1, z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8, 4 + Math.random() * 5, (Math.random() - 0.5) * 8, 0.6 + Math.random() * 0.4, 1.0 * size, i % 2 ? 0xff7a1a : 0xff4a1a, 3, 0, true);
    }
    for (let i = 0; i < 8; i++) {
      this.particle(x + (Math.random() - 0.5) * 4, y + 2, z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4, 1.6, 1.2 * size, 0x4a3f38, 2.2, 0, true);
    }
    this.sparks(x, y + 1, z, 24, 0xffe14a);
    const p = this.v3.set(x, y + 3, z).project(this.camera);
    if (Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1) {
      this.hud.pop(POPS[Math.floor(Math.random() * POPS.length)], (p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight);
    }
    sfx.boom(this.vol(null, x, z));
  }

  // ---------- Schaden ----------
  damage(c: Car, amount: number, by: Car | null) {
    if (!c.alive || c.invuln > 0 || amount <= 0 || this.over) return;
    c.hp -= amount;
    if (by && by !== c) { c.lastHitBy = by; c.lastHitT = this.time; }
    if (c.hp <= 0) this.kill(c);
  }

  private kill(c: Car) {
    c.alive = false;
    c.hp = 0;
    c.deaths++;
    c.respawnT = 4;
    c.group.visible = false;
    this.boomFx(c.x, c.y, c.z, 1.3);
    const killer = c.lastHitBy && this.time - c.lastHitT < 6 && c.lastHitBy !== c ? c.lastHitBy : null;
    if (killer) {
      killer.kills++;
      this.hud.feed(`${killer.name} ➜ ${c.name}`);
      if (killer.isPlayer || c.isPlayer || Math.random() < 0.4) {
        this.hud.fritz(FRITZ_KILL[Math.floor(Math.random() * FRITZ_KILL.length)].replace('{k}', killer.name === 'Du' ? 'Unser Neuling' : killer.name).replace('{v}', c.name === 'Du' ? 'dich' : c.name));
      }
    } else {
      this.hud.feed(`${c.name} ➜ Schrott`);
      if (Math.random() < 0.6) this.hud.fritz(FRITZ_SELF[Math.floor(Math.random() * FRITZ_SELF.length)].replace('{v}', c.name === 'Du' ? 'Unser Neuling' : c.name));
    }
    this.arena.cheer();
  }

  private updateRespawns(dt: number) {
    for (const c of this.cars) {
      if (c.alive) continue;
      c.respawnT -= dt;
      if (c.respawnT > 0 || this.over) continue;
      let best = this.arena.spawnPoints[0], bestD = -1;
      for (const s of this.arena.spawnPoints) {
        let md = 1e9;
        for (const o of this.cars) if (o.alive) md = Math.min(md, Math.hypot(o.x - s[0], o.z - s[1]));
        md += Math.random() * 10;
        if (md > bestD) { bestD = md; best = s; }
      }
      c.respawn(best[0], best[1], Math.atan2(-best[0], -best[1]));
    }
  }

  // ---------- Power-ups ----------
  private pickupMesh(type: PickupType): THREE.Object3D {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    if (type === 'wrench') {
      const handle = mesh(new THREE.BoxGeometry(0.45, 2.2, 0.3), 0xbfb6a8);
      inner.add(handle);
      const head = mesh(new THREE.TorusGeometry(0.55, 0.22, 6, 10, Math.PI * 1.5), 0xbfb6a8);
      head.position.y = 1.3;
      head.rotation.z = Math.PI * 0.75;
      inner.add(head);
    } else if (type === 'nitro') {
      const can = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.8, 10), 0xd62b1f);
      inner.add(can);
      const band = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.35, 10), 0xf4e7c9, { edges: false });
      inner.add(band);
      const cap = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.35, 8), 0x3a332d);
      cap.position.y = 1.05;
      inner.add(cap);
    } else {
      const body = mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.8, 8), 0x3f8a3a);
      inner.add(body);
      const tip = mesh(new THREE.ConeGeometry(0.45, 0.8, 8), 0xff6a13);
      tip.position.y = 1.3;
      inner.add(tip);
      for (const s of [-1, 1]) {
        const fin = mesh(new THREE.BoxGeometry(1.2, 0.5, 0.12), 0xffd21a);
        fin.position.set(0, -0.7, 0);
        fin.rotation.y = s > 0 ? 0 : Math.PI / 2;
        inner.add(fin);
      }
    }
    inner.position.y = 1.8;
    g.add(inner);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 24), new THREE.MeshBasicMaterial({ color: type === 'wrench' ? 0x3fae4b : type === 'nitro' ? 0xff6a13 : 0x7fe01a, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);
    this.scene.add(g);
    return g;
  }

  private updatePickups(dt: number) {
    for (const p of this.pickups) {
      if (!p.active) {
        if (!p.temp) { p.respawn -= dt; if (p.respawn <= 0) { p.active = true; p.mesh.visible = true; } }
        continue;
      }
      p.mesh.position.set(p.x, 0, p.z);
      const inner = p.mesh.children[0];
      inner.rotation.y += dt * 2;
      inner.position.y = 1.8 + Math.sin(this.time * 3 + p.x) * 0.3;
      if (p.temp) { p.life -= dt; if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; } }
      for (const c of this.cars) {
        if (!c.alive || (c.x - p.x) ** 2 + (c.z - p.z) ** 2 > 3.2 ** 2 || c.y > 3) continue;
        if (p.type === 'wrench') c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.3);
        else if (p.type === 'nitro') c.turbo = 1;
        else c.special = Math.min(3, c.special + 2);
        p.active = false; p.mesh.visible = false; p.respawn = 15;
        if (c.isPlayer) {
          sfx.pickup();
          const label = p.type === 'wrench' ? '+30 % Panzerung' : p.type === 'nitro' ? 'Turbo voll!' : '+2 Kaktusraketen';
          const s = this.v3.set(p.x, 3, p.z).project(this.camera);
          this.hud.pop(label, (s.x * 0.5 + 0.5) * innerWidth, (-s.y * 0.5 + 0.5) * innerHeight, true);
        }
        break;
      }
    }
    this.pickups = this.pickups.filter((p) => {
      if (p.temp && !p.active) { this.scene.remove(p.mesh); return false; }
      return true;
    });
  }

  // ---------- Staubteufel ----------
  private buildDevil() {
    const g = this.devil.obj;
    for (let i = 0; i < 6; i++) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(2 + i * 1.6, 1.2 + i * 1.4, 3.2, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xc9a173, transparent: true, opacity: 0.38 - i * 0.03, side: THREE.DoubleSide, depthWrite: false }));
      cone.position.y = 1.6 + i * 3;
      cone.userData.spin = 3 + i;
      g.add(cone);
    }
    g.visible = false;
    this.scene.add(g);
  }

  private updateDevil(dt: number) {
    const d = this.devil;
    if (this.over) return;
    if (!d.active) {
      d.timer += dt;
      if (!d.announced && d.timer >= DEVIL_EVERY - 5) {
        d.announced = true;
        this.hud.fritz('Achtung, Achtung! Ein Staubteufel zieht auf! Haltet eure Radkappen fest!', 5);
        sfx.siren();
      }
      if (d.timer >= DEVIL_EVERY) {
        const a = Math.random() * Math.PI * 2;
        d.sx = Math.cos(a) * 95; d.sz = Math.sin(a) * 95;
        const b = a + Math.PI + (Math.random() - 0.5) * 0.8;
        d.ex = Math.cos(b) * 95; d.ez = Math.sin(b) * 95;
        d.life = 0; d.drops = 0; d.active = true; d.obj.visible = true;
      }
      return;
    }
    d.life += dt;
    const p = d.life / d.dur;
    d.x = d.sx + (d.ex - d.sx) * p;
    d.z = d.sz + (d.ez - d.sz) * p;
    d.obj.position.set(d.x, 0, d.z);
    for (const c of d.obj.children) c.rotation.y += c.userData.spin * dt;
    if (Math.random() < 0.7) this.particle(d.x + (Math.random() - 0.5) * 14, 0.5, d.z + (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6, 1.2, 0.9, 0xd9b483, 2, 0, true);
    // Fahrzeuge herumwirbeln
    for (const c of this.cars) {
      if (!c.alive) continue;
      const dx = c.x - d.x, dz = c.z - d.z, dist = Math.hypot(dx, dz);
      if (dist > 12) continue;
      const f = 1 - dist / 12;
      c.vx += (-dz / (dist || 1)) * 45 * f * dt;
      c.vz += (dx / (dist || 1)) * 45 * f * dt;
      c.heading += 5 * f * dt;
      if (c.grounded && Math.random() < dt * 1.5) c.vy = 6 + Math.random() * 4;
    }
    // drei Power-ups verteilen
    const dropAt = [0.3, 0.5, 0.7];
    if (d.drops < 3 && p >= dropAt[d.drops]) {
      d.drops++;
      const types: PickupType[] = ['wrench', 'nitro', 'rocket'];
      const type = types[Math.floor(Math.random() * 3)];
      const x = clamp(d.x + (Math.random() - 0.5) * 20, -HALF + 6, HALF - 6);
      const z = clamp(d.z + (Math.random() - 0.5) * 20, -HALF + 6, HALF - 6);
      if (!this.arena.blocked(x, z, 1)) {
        this.pickups.push({ x, z, type, mesh: this.pickupMesh(type), active: true, respawn: 0, temp: true, life: 25 });
      }
    }
    if (p >= 1) {
      d.active = false; d.announced = false; d.timer = 0; d.obj.visible = false;
    }
  }

  // ---------- Partikel ----------
  private particle(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, grow: number, gravity: number, fade: boolean) {
    if (this.particles.length > 400) return;
    const m = new THREE.Mesh(this.sphereGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.position.set(x, y, z);
    m.scale.setScalar(size);
    this.scene.add(m);
    this.particles.push({ mesh: m, vx, vy, vz, life, max: life, grow, gravity, fade });
  }

  private sparks(x: number, y: number, z: number, n: number, color: number) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 400) return;
      const m = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.set(x, y, z);
      this.scene.add(m);
      this.particles.push({ mesh: m, vx: (Math.random() - 0.5) * 16, vy: Math.random() * 9, vz: (Math.random() - 0.5) * 16, life: 0.4 + Math.random() * 0.3, max: 0.7, grow: 0, gravity: 30, fade: true });
    }
  }

  private updateParticles(dt: number) {
    const keep: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) { this.killParticle(p); continue; }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      if (p.grow) p.mesh.scale.multiplyScalar(1 + p.grow * dt * 0.5);
      if (p.fade) (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (p.life / p.max);
      keep.push(p);
    }
    this.particles = keep;
  }

  private killParticle(p: Particle) {
    this.scene.remove(p.mesh);
    (p.mesh.material as THREE.Material).dispose();
  }

  /** Lautstärke nach Entfernung zum Spieler */
  private vol(c: Car | null, x = 0, z = 0): number {
    if (c?.isPlayer) return 1;
    const px = c ? c.x : x, pz = c ? c.z : z;
    const d = Math.hypot(px - this.player.x, pz - this.player.z);
    return clamp(1 - d / 90, 0, 1);
  }

  rank(): number {
    return [...this.cars].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).indexOf(this.player) + 1;
  }
}
