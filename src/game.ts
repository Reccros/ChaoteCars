import * as THREE from 'three';
import { Arena, heightAt, type PickupType } from './arena';
import { Car, type Controls } from './car';
import { Tower, TOWER_RANGE } from './tower';
import { weaponDef, type WeaponId } from './weapons';
import { storeSave, type SaveData } from './save';
import { clamp, mesh, wrapAngle } from './render';
import type { Hud } from './hud';
import * as sfx from './sfx';

export interface PlayerInput extends Controls { aimX: number; aimY: number; aimZ: number; }

interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; owner: Car | null; mesh: THREE.Mesh; }
interface Rocket { x: number; y: number; z: number; heading: number; life: number; owner: Car; target: Tower | null; mesh: THREE.Object3D; }
interface Lob { x0: number; z0: number; y0: number; x1: number; z1: number; y1: number; t: number; dur: number; owner: Car; mesh: THREE.Mesh; }
interface FirePatch { x: number; z: number; r: number; life: number; owner: Car; group: THREE.Group; }
interface Zap { line: THREE.Line; life: number; }
interface Pickup { x: number; z: number; type: PickupType; mesh: THREE.Object3D; active: boolean; respawn: number; }
interface Crate { x: number; z: number; mesh: THREE.Group; taken: boolean; }
interface Particle { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; max: number; grow: number; gravity: number; fade: boolean; }

const TOWER_RESPAWN = 40;
const REWARD_SILBER = 40;
const REWARD_GOLD = 1;
const COIN_VALUE = 15;
const CRATE_VALUE = 10;
const LAP_BONUS = 50;

const FRITZ_TOWER = [
  'Turm umgelegt! Das gibt Silber in die Kasse!',
  'Da fällt er, der rostige Riese! Saubere Arbeit!',
  'Ein Turm weniger, ein Goldstück mehr!',
  'KRAWUMM! Der Turm ist Geschichte!',
];
const FRITZ_DEATH = [
  'Autsch! Die Türme haben dich erwischt.',
  'Verschrottet! Ab in die Werkstatt und nochmal!',
  'Das war wohl zu nah am Turm.',
];
const POPS = ['KRAWUMM!', 'BÄMM!', 'RUMMS!', 'KABUMM!'];

export class Game {
  arena: Arena;
  cars: Car[] = [];
  player: Car;
  towers: Tower[] = [];
  shots: Shot[] = [];
  rockets: Rocket[] = [];
  lobs: Lob[] = [];
  fires: FirePatch[] = [];
  zaps: Zap[] = [];
  pickups: Pickup[] = [];
  particles: Particle[] = [];
  time = 0;
  sessionTowers = 0;
  crates: Crate[] = [];
  nextCrate = 0;
  lapStart = -1;
  private beacon!: THREE.Mesh;
  private arrow!: THREE.Group;

  private pelletGeo = new THREE.SphereGeometry(0.16, 6, 4);
  private pelletMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  private shellGeo = new THREE.SphereGeometry(0.45, 8, 6);
  private shellMat = new THREE.MeshBasicMaterial({ color: 0xff5a1a });
  private sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  private sparkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private v3 = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private hud: Hud, public save: SaveData) {
    this.arena = new Arena(scene);
    this.player = new Car('Du', true, scene, save.vehicle);
    this.player.setWeapon(save.equipped);
    this.cars.push(this.player);
    for (const [x, z] of this.arena.towerSpots) this.towers.push(new Tower(x, z, scene));
    for (const s of this.arena.pickupSpots) {
      this.pickups.push({ x: s.x, z: s.z, type: s.type, mesh: this.pickupMesh(s.type), active: true, respawn: 0 });
    }
    this.buildCrates();
    this.reset();
  }

  reset() {
    for (const s of this.shots) this.scene.remove(s.mesh);
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const l of this.lobs) this.scene.remove(l.mesh);
    for (const f of this.fires) this.scene.remove(f.group);
    for (const z of this.zaps) this.scene.remove(z.line);
    for (const p of this.particles) this.killParticle(p);
    this.shots = []; this.rockets = []; this.lobs = []; this.fires = []; this.zaps = []; this.particles = [];
    for (const t of this.towers) t.setAlive(true);
    for (const p of this.pickups) { p.active = true; p.mesh.visible = true; }
    this.sessionTowers = 0;
    this.resetCrates();
    const [x, z] = this.safeSpawn();
    this.player.respawn(x, z, Math.atan2(-x, -z));
    this.player.invuln = 0;
  }

  update(dt: number, input: PlayerInput) {
    this.time += dt;
    const p = this.player;
    if (p.alive) {
      Object.assign(p.ctl, input);
      p.aimX = input.aimX; p.aimY = input.aimY; p.aimZ = input.aimZ;
    } else {
      Object.assign(p.ctl, { throttle: 0, steer: 0, drift: false, turbo: false, fire: false });
    }

    for (const c of this.cars) {
      if (!c.alive) continue;
      c.step(dt);
      this.collideTowers(c);
      if (c.landing > 6) sfx.land(this.vol(c) * Math.min(1, c.landing / 18));
      c.landing = 0;
      if (c.ctl.fire && c.weapon && c.fireCd <= 0 && !c.overheated) this.fire(c);
      if (c.hp < 40) this.smoke(c, dt);
      if (c.grounded && (c.drifting || c.boosting) && c.speed > 8 && Math.random() < dt * 25) {
        this.particle(c.x - c.fx * 2, c.y + 0.4, c.z - c.fz * 2, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 0.9, 0.6, 0x9c8a70, 2, 0, true);
      }
    }

    this.updateTowers(dt);
    this.updateShots(dt);
    this.updateRockets(dt);
    this.updateLobs(dt);
    this.updateFires(dt);
    this.updateZaps(dt);
    this.updatePickups(dt);
    this.updateCrates(dt);
    this.updateRespawns(dt);
    this.updateParticles(dt);
    this.arena.update(dt, this.time);
    for (const c of this.cars) c.syncVisual(this.time, dt);
  }

  // ---------- Türme ----------
  private updateTowers(dt: number) {
    for (const t of this.towers) {
      if (!t.alive) {
        t.respawnT -= dt;
        if (t.respawnT <= 0) {
          t.setAlive(true);
          if (Math.hypot(t.x - this.player.x, t.z - this.player.z) < 70) this.hud.fritz('Achtung, ein Turm wurde wieder aufgebaut!', 2.5);
        }
        continue;
      }
      // Greift immer den nächsten Spieler in Reichweite an
      let target: Car | null = null, best = TOWER_RANGE;
      for (const c of this.cars) {
        if (!c.alive || c.invuln > 0) continue;
        const d = Math.hypot(c.x - t.x, c.z - t.z);
        if (d < best) { best = d; target = c; }
      }
      t.update(dt, target !== null, this.time);
      t.cooldown -= dt;
      if (!target) continue;
      const lead = best / 42 * 0.55;
      const tx = target.x + target.vx * lead, tz = target.z + target.vz * lead;
      t.aimAt(tx, tz);
      if (t.cooldown > 0) continue;
      t.cooldown = 1.1 + Math.random() * 0.3;
      const [mx, mz] = t.muzzle();
      const my = t.baseY + 5.75;
      const ty = heightAt(tx, tz) + 1.4;
      const dx = tx - mx, dy = ty - my, dz = tz - mz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const m = new THREE.Mesh(this.shellGeo, this.shellMat);
      m.position.set(mx, my, mz);
      this.scene.add(m);
      this.shots.push({ x: mx, y: my, z: mz, vx: (dx / len) * 42, vy: (dy / len) * 42, vz: (dz / len) * 42, life: 1.4, dmg: 8, owner: null, mesh: m });
      this.particle(mx, my, mz, 0, 1, 0, 0.3, 0.6, 0xffb04a, 4, 0, true);
      sfx.towerShot(this.vol(null, t.x, t.z));
    }
  }

  damageTower(t: Tower, amount: number, by: Car | null) {
    if (!t.alive || amount <= 0) return;
    t.hp -= amount;
    t.flash = 0.08;
    if (t.hp > 0) return;
    t.setAlive(false);
    t.respawnT = TOWER_RESPAWN;
    this.boomFx(t.x, t.baseY + 3, t.z, 1.6);
    if (by?.isPlayer) {
      this.save.silber += REWARD_SILBER;
      this.save.gold += REWARD_GOLD;
      this.save.towers++;
      this.sessionTowers++;
      storeSave(this.save);
      this.popAt(t.x, t.baseY + 8, t.z, `+${REWARD_SILBER} Silber  +${REWARD_GOLD} Gold`, true);
      this.hud.fritz(FRITZ_TOWER[Math.floor(Math.random() * FRITZ_TOWER.length)]);
    }
  }

  /** Rammen: Türme sind feste Hindernisse, ein schneller Stoß beschädigt sie */
  private collideTowers(c: Car) {
    for (const t of this.towers) {
      if (!t.alive || c.y > t.baseY + 5) continue;
      const dx = c.x - t.x, dz = c.z - t.z;
      const d = Math.hypot(dx, dz), min = c.radius + t.radius;
      if (d >= min || d < 1e-5) continue;
      const nx = dx / d, nz = dz / d;
      c.x += nx * (min - d); c.z += nz * (min - d);
      const vn = c.vx * nx + c.vz * nz;
      if (vn >= 0) continue;
      c.vx -= 1.4 * vn * nx; c.vz -= 1.4 * vn * nz;
      const impact = -vn;
      if (impact > 8) {
        this.damageTower(t, (impact - 6) * 2.2 * c.def.ramBonus * c.mass / 1.4, c);
        this.damage(c, (impact - 8) * 0.8);
        this.sparks(c.x - nx * c.radius, c.y + 1, c.z - nz * c.radius, 14, 0xffc94a);
        sfx.crash(this.vol(c) * Math.min(1, impact / 22));
      }
    }
  }

  // ---------- Waffen ----------
  private muzzleOf(c: Car): [number, number, number] {
    const a = c.aimAngle;
    const tx = c.x + c.fx * c.turretZ, tz = c.z + c.fz * c.turretZ;
    return [tx + Math.sin(a) * 1.9, c.y + c.turretY + 0.45, tz + Math.cos(a) * 1.9];
  }

  private fire(c: Car) {
    const def = weaponDef(c.weapon as WeaponId);
    c.fireCd = def.cooldown;
    c.heat += def.heat;
    if (c.heat >= 1) { c.heat = 1; c.overheated = true; }
    const [mx, my, mz] = this.muzzleOf(c);
    const a = c.aimAngle;
    const dist = Math.hypot(c.aimX - mx, c.aimZ - mz) || 1;
    const pitch = clamp((c.aimY - my) / dist, -0.5, 0.5);
    const v = this.vol(c);

    if (def.id === 'schrot') {
      for (let i = 0; i < 8; i++) {
        const sa = a + (Math.random() - 0.5) * 0.3;
        const sp = 70 + Math.random() * 10;
        const m = new THREE.Mesh(this.pelletGeo, this.pelletMat);
        m.position.set(mx, my, mz);
        this.scene.add(m);
        this.shots.push({ x: mx, y: my, z: mz, vx: Math.sin(sa) * sp + c.vx * 0.3, vy: (pitch + (Math.random() - 0.5) * 0.08) * sp, vz: Math.cos(sa) * sp + c.vz * 0.3, life: 0.36, dmg: 7, owner: c, mesh: m });
      }
      this.particle(mx, my, mz, Math.sin(a) * 4, 1, Math.cos(a) * 4, 0.12, 0.9, 0xfff1a0, 6, 0, true);
      this.particle(mx, my, mz, Math.sin(a) * 3, 1.5, Math.cos(a) * 3, 0.8, 0.7, 0x8a8075, 2.5, 0, true);
      sfx.shotgun(v);
    } else if (def.id === 'funken') {
      let first: Tower | null = null, best = 1e9;
      for (const t of this.towers) {
        if (!t.alive) continue;
        const d = Math.hypot(t.x - c.x, t.z - c.z);
        const off = Math.abs(wrapAngle(Math.atan2(t.x - c.x, t.z - c.z) - a));
        if (d < 26 && off < 0.6 && d + off * 20 < best) { best = d + off * 20; first = t; }
      }
      if (first) {
        this.damageTower(first, 7, c);
        this.zapLine(mx, my, mz, first.x, first.baseY + 5.5, first.z);
        this.sparks(first.x, first.baseY + 5.5, first.z, 4, 0x7fe7ff);
        const second = this.towers.find((t) => t !== first && t.alive && Math.hypot(t.x - first!.x, t.z - first!.z) < 14);
        if (second) {
          this.damageTower(second, 3.5, c);
          this.zapLine(first.x, first.baseY + 5.5, first.z, second.x, second.baseY + 5.5, second.z);
        }
      } else {
        const r = Math.min(18, dist);
        this.zapLine(mx, my, mz, mx + Math.sin(a) * r, my + pitch * r, mz + Math.cos(a) * r);
      }
      sfx.zap(v);
    } else if (def.id === 'oel') {
      const r = Math.min(32, dist);
      const x1 = mx + Math.sin(a) * r, z1 = mz + Math.cos(a) * r;
      const m = mesh(new THREE.IcosahedronGeometry(0.55, 0), 0x1b1512, { edges: false });
      m.position.set(mx, my, mz);
      this.scene.add(m);
      this.lobs.push({ x0: mx, z0: mz, y0: my, x1, z1, y1: heightAt(x1, z1), t: 0, dur: 0.35 + r / 45, owner: c, mesh: m });
      sfx.oilLaunch(v);
    } else {
      let target: Tower | null = null, best = 1e9;
      for (const t of this.towers) {
        if (!t.alive) continue;
        const d = Math.hypot(t.x - c.x, t.z - c.z);
        const off = Math.abs(wrapAngle(Math.atan2(t.x - c.x, t.z - c.z) - a));
        const score = d * (off < 0.8 ? 1 : 4);
        if (d < 70 && score < best) { best = score; target = t; }
      }
      const g = new THREE.Group();
      const body = mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 8), 0x3f6b3a);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const tip = mesh(new THREE.ConeGeometry(0.3, 0.6, 8), 0xb5401c);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 1.1;
      g.add(tip);
      g.position.set(mx, my, mz);
      this.scene.add(g);
      this.rockets.push({ x: mx, y: my, z: mz, heading: a, life: 4, owner: c, target, mesh: g });
      sfx.rocket(v);
    }
  }

  private zapLine(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const pts: THREE.Vector3[] = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const k = i / n, j = i === 0 || i === n ? 0 : 0.8;
      pts.push(new THREE.Vector3(x0 + (x1 - x0) * k + (Math.random() - 0.5) * j, y0 + (y1 - y0) * k + (Math.random() - 0.5) * j, z0 + (z1 - z0) * k + (Math.random() - 0.5) * j));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true }));
    this.scene.add(line);
    this.zaps.push({ line, life: 0.09 });
  }

  private updateZaps(dt: number) {
    this.zaps = this.zaps.filter((z) => {
      z.life -= dt;
      if (z.life > 0) return true;
      this.scene.remove(z.line);
      z.line.geometry.dispose();
      return false;
    });
  }

  private updateShots(dt: number) {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      let dead = s.life <= 0;
      if (!dead && s.owner) {
        // Spielergeschoss: trifft Türme
        for (const t of this.towers) {
          if (!t.alive || s.y < t.baseY || s.y > t.baseY + 7) continue;
          if ((t.x - s.x) ** 2 + (t.z - s.z) ** 2 < (t.radius + 0.3) ** 2) {
            this.damageTower(t, s.dmg, s.owner);
            this.sparks(s.x, s.y, s.z, 3, 0xfff1a0);
            sfx.hitMetal(this.vol(null, s.x, s.z) * 0.5);
            dead = true;
            break;
          }
        }
      } else if (!dead) {
        // Turmgeschoss: trifft Spieler
        for (const c of this.cars) {
          if (!c.alive) continue;
          if ((c.x - s.x) ** 2 + (c.y + 1.2 - s.y) ** 2 + (c.z - s.z) ** 2 < (c.radius + 0.5) ** 2) {
            this.damage(c, s.dmg);
            this.sparks(s.x, s.y, s.z, 8, 0xffb04a);
            sfx.hitMetal(this.vol(c));
            dead = true;
            break;
          }
        }
      }
      if (!dead && s.y < heightAt(s.x, s.z)) {
        dead = true;
        this.particle(s.x, s.y + 0.3, s.z, 0, 2, 0, 0.5, s.owner ? 0.4 : 0.9, 0x8a7a62, 2.5, 0, true);
        if (!s.owner) sfx.hitSand(this.vol(null, s.x, s.z));
      }
      if (dead) this.scene.remove(s.mesh);
      else { s.mesh.position.set(s.x, s.y, s.z); keep.push(s); }
    }
    this.shots = keep;
  }

  private updateRockets(dt: number) {
    const keep: Rocket[] = [];
    for (const r of this.rockets) {
      r.life -= dt;
      const t = r.target && r.target.alive ? r.target : null;
      if (t) r.heading += clamp(wrapAngle(Math.atan2(t.x - r.x, t.z - r.z) - r.heading), -2.4 * dt, 2.4 * dt);
      r.x += Math.sin(r.heading) * 34 * dt;
      r.z += Math.cos(r.heading) * 34 * dt;
      const wantY = t ? t.baseY + 4 : heightAt(r.x, r.z) + 2.5;
      r.y += clamp(wantY - r.y, -8 * dt, 8 * dt);
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.y = r.heading;
      if (Math.random() < 0.9) this.particle(r.x, r.y, r.z, 0, 0.5, 0, 0.7, 0.35, 0xbdb3a6, 1.6, 0, true);
      let hit = r.life <= 0 || r.y < heightAt(r.x, r.z);
      if (!hit) {
        for (const tw of this.towers) {
          if (tw.alive && (tw.x - r.x) ** 2 + (tw.z - r.z) ** 2 < (tw.radius + 0.6) ** 2) { hit = true; break; }
        }
      }
      if (hit) {
        this.scene.remove(r.mesh);
        this.explode(r.x, r.y, r.z, r.owner, 7.5, 55);
      } else keep.push(r);
    }
    this.rockets = keep;
  }

  private updateLobs(dt: number) {
    this.lobs = this.lobs.filter((l) => {
      l.t += dt / l.dur;
      const k = Math.min(1, l.t);
      const y = l.y0 + (l.y1 - l.y0) * k + Math.sin(k * Math.PI) * 6;
      l.mesh.position.set(l.x0 + (l.x1 - l.x0) * k, y, l.z0 + (l.z1 - l.z0) * k);
      if (Math.random() < 0.6) this.particle(l.mesh.position.x, y, l.mesh.position.z, 0, 0.3, 0, 0.4, 0.3, 0xff7a1a, 2, 0, true);
      if (k < 1) return true;
      this.scene.remove(l.mesh);
      this.spawnFire(l.x1, l.z1, l.owner);
      return false;
    });
  }

  private spawnFire(x: number, z: number, owner: Car) {
    const g = new THREE.Group();
    const stain = new THREE.Mesh(new THREE.CircleGeometry(4.5, 20), new THREE.MeshBasicMaterial({ color: 0x15100c, transparent: true, opacity: 0.8, depthWrite: false }));
    stain.rotation.x = -Math.PI / 2;
    stain.position.set(x, heightAt(x, z) + 0.12, z);
    g.add(stain);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 3.8;
      const fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.7 + Math.random() * 0.5, 2.4 + Math.random() * 2, 6), new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xff7a1a : 0xffc21a, transparent: true, opacity: 0.85 }));
      f.position.set(fx, heightAt(fx, fz) + 1.2, fz);
      g.add(f);
    }
    this.scene.add(g);
    this.fires.push({ x, z, r: 4.5, life: 4, owner, group: g });
    sfx.ignite(this.vol(null, x, z));
  }

  private updateFires(dt: number) {
    this.fires = this.fires.filter((f) => {
      f.life -= dt;
      for (const t of this.towers) {
        if (t.alive && Math.hypot(t.x - f.x, t.z - f.z) < f.r + t.radius) this.damageTower(t, 22 * dt, f.owner);
      }
      f.group.children.forEach((c, i) => {
        if (i === 0) return;
        c.scale.y = (0.6 + Math.abs(Math.sin(this.time * 9 + i)) * 0.7) * Math.min(1, f.life);
      });
      if (Math.random() < dt * 8) this.particle(f.x + (Math.random() - 0.5) * 6, heightAt(f.x, f.z) + 3, f.z + (Math.random() - 0.5) * 6, 0, 3, 0, 1.5, 0.8, 0x2a2420, 2, 0, true);
      if (f.life > 0) return true;
      this.scene.remove(f.group);
      return false;
    });
  }

  explode(x: number, y: number, z: number, by: Car | null, radius: number, dmg: number) {
    for (const t of this.towers) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < radius + t.radius) this.damageTower(t, dmg * (0.4 + 0.6 * (1 - d / (radius + t.radius))), by);
    }
    this.boomFx(x, y, z, 1);
  }

  private boomFx(x: number, y: number, z: number, size: number) {
    this.particle(x, y + 1, z, 0, 2, 0, 0.45, 1.6 * size, 0xffd21a, 9 * size, 0, true);
    for (let i = 0; i < 10; i++) {
      this.particle(x + (Math.random() - 0.5) * 3, y + 1, z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8, 4 + Math.random() * 5, (Math.random() - 0.5) * 8, 0.6 + Math.random() * 0.4, size, i % 2 ? 0xff7a1a : 0xff4a1a, 3, 0, true);
    }
    for (let i = 0; i < 10; i++) {
      this.particle(x + (Math.random() - 0.5) * 4, y + 2, z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4, 2, 1.3 * size, 0x2f2b28, 2.2, 0, true);
    }
    this.sparks(x, y + 1, z, 24, 0xffe14a);
    this.popAt(x, y + 3, z, POPS[Math.floor(Math.random() * POPS.length)], false);
    sfx.explosion(this.vol(null, x, z));
  }

  private popAt(x: number, y: number, z: number, text: string, small: boolean) {
    const p = this.v3.set(x, y, z).project(this.camera);
    if (Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1) this.hud.pop(text, (p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight, small);
  }

  // ---------- Spieler ----------
  damage(c: Car, amount: number) {
    if (!c.alive || c.invuln > 0 || amount <= 0) return;
    c.hp -= amount;
    if (c.hp <= 0) this.kill(c);
  }

  private kill(c: Car) {
    c.alive = false;
    c.hp = 0;
    c.deaths++;
    c.respawnT = 4;
    c.group.visible = false;
    this.boomFx(c.x, c.y, c.z, 1.3);
    if (c.isPlayer) this.hud.fritz(FRITZ_DEATH[Math.floor(Math.random() * FRITZ_DEATH.length)]);
  }

  private safeSpawn(): [number, number] {
    let best = this.arena.spawnPoints[0], bestD = -1;
    for (const s of this.arena.spawnPoints) {
      let md = 1e9;
      for (const t of this.towers) if (t.alive) md = Math.min(md, Math.hypot(t.x - s[0], t.z - s[1]));
      md += Math.random() * 8;
      if (md > bestD) { bestD = md; best = s; }
    }
    return best;
  }

  private updateRespawns(dt: number) {
    for (const c of this.cars) {
      if (c.alive) continue;
      c.respawnT -= dt;
      if (c.respawnT > 0) continue;
      const [x, z] = this.safeSpawn();
      c.respawn(x, z, Math.atan2(-x, -z));
    }
  }

  private smoke(c: Car, dt: number) {
    c.smokeT -= dt;
    if (c.smokeT > 0) return;
    c.smokeT = c.hp < 20 ? 0.05 : 0.12;
    this.particle(c.x, c.y + 2, c.z, (Math.random() - 0.5) * 2, 3, (Math.random() - 0.5) * 2, 1.2, 0.6, c.hp < 20 ? 0x2a2420 : 0x6b625a, 1.6, 0, true);
  }

  // ---------- Einsammeln ----------
  private pickupMesh(type: PickupType): THREE.Object3D {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    if (type === 'silber') {
      for (let i = 0; i < 4; i++) {
        const coin = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 14), 0xd8dde3);
        coin.position.set((i % 2) * 0.25 - 0.12, i * 0.2, 0);
        coin.rotation.z = i === 3 ? 0.4 : 0;
        inner.add(coin);
      }
    } else if (type === 'wrench') {
      inner.add(mesh(new THREE.BoxGeometry(0.45, 2.2, 0.3), 0xbfb6a8));
      const head = mesh(new THREE.TorusGeometry(0.55, 0.22, 6, 10, Math.PI * 1.5), 0xbfb6a8);
      head.position.y = 1.3;
      head.rotation.z = Math.PI * 0.75;
      inner.add(head);
    } else {
      inner.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.8, 10), 0xb5401c));
      const band = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.35, 10), 0xe8dcc0, { edges: false });
      inner.add(band);
    }
    inner.position.y = 1.6;
    g.add(inner);
    const color = type === 'silber' ? 0xd8dde3 : type === 'wrench' ? 0x3fae4b : 0xff6a13;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.8, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.15;
    g.add(ring);
    this.scene.add(g);
    return g;
  }

  private updatePickups(dt: number) {
    for (const p of this.pickups) {
      if (!p.active) {
        p.respawn -= dt;
        if (p.respawn <= 0) { p.active = true; p.mesh.visible = true; }
        continue;
      }
      p.mesh.position.set(p.x, heightAt(p.x, p.z), p.z);
      const inner = p.mesh.children[0];
      inner.rotation.y += dt * 2;
      inner.position.y = 1.6 + Math.sin(this.time * 3 + p.x) * 0.3;
      for (const c of this.cars) {
        if (!c.alive || (c.x - p.x) ** 2 + (c.z - p.z) ** 2 > 3.2 ** 2 || c.y > heightAt(p.x, p.z) + 3) continue;
        p.active = false; p.mesh.visible = false;
        let label = '';
        if (p.type === 'silber') {
          p.respawn = 20;
          if (c.isPlayer) { this.save.silber += COIN_VALUE; storeSave(this.save); sfx.coins(); }
          label = `+${COIN_VALUE} Silber`;
        } else if (p.type === 'wrench') {
          p.respawn = 15;
          c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.3);
          if (c.isPlayer) sfx.pickup();
          label = '+30 % Panzerung';
        } else {
          p.respawn = 15;
          c.turbo = 1;
          if (c.isPlayer) sfx.pickup();
          label = 'Turbo voll!';
        }
        if (c.isPlayer) this.popAt(p.x, heightAt(p.x, p.z) + 3, p.z, label, true);
        break;
      }
    }
  }

  // ---------- Kistenroute ----------
  private buildCrates() {
    const wood = 0x9a6a3a, dark = 0x5a3a20;
    this.arena.cratePoints.forEach(([x, z], i) => {
      const g = new THREE.Group();
      const box = mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), wood);
      box.position.y = 0.9;
      g.add(box);
      for (const ry of [0, Math.PI / 2]) {
        const brace = mesh(new THREE.BoxGeometry(0.25, 2.3, 0.1), dark, { edges: false });
        brace.position.set(0, 0.9, 0.92);
        brace.rotation.z = 0.78;
        const holder = new THREE.Group();
        holder.rotation.y = ry;
        holder.add(brace);
        const back = brace.clone();
        back.position.z = -0.92;
        holder.add(back);
        g.add(holder);
      }
      const label = this.numberSprite(String(i + 1));
      label.position.y = 3;
      g.add(label);
      g.position.set(x, heightAt(x, z), z);
      g.rotation.y = i * 0.7;
      this.scene.add(g);
      this.crates.push({ x, z, mesh: g, taken: false });
    });
    // Lichtsäule über der nächsten Kiste
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd21a, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
    this.scene.add(this.beacon);
    // Richtungspfeil über dem eigenen Auto
    this.arrow = new THREE.Group();
    const head = mesh(new THREE.ConeGeometry(0.7, 1.6, 4), 0xffd21a);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.8;
    this.arrow.add(head);
    const tail = mesh(new THREE.BoxGeometry(0.4, 0.25, 1.2), 0xffd21a);
    tail.position.z = -0.4;
    this.arrow.add(tail);
    this.scene.add(this.arrow);
  }

  private numberSprite(text: string): THREE.Sprite {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f4e7c9';
    g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill();
    g.lineWidth = 5; g.strokeStyle = '#2a1d14'; g.stroke();
    g.fillStyle = '#2a1d14';
    g.font = 'bold 34px Impact, Arial Black, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 32, 35);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    s.scale.set(1.6, 1.6, 1);
    return s;
  }

  private resetCrates() {
    for (const c of this.crates) { c.taken = false; c.mesh.visible = true; }
    this.nextCrate = 0;
    this.lapStart = -1;
  }

  private updateCrates(dt: number) {
    const next = this.crates[this.nextCrate];
    const p = this.player;
    for (const [i, c] of this.crates.entries()) {
      if (c.taken) continue;
      c.mesh.children[0].scale.setScalar(i === this.nextCrate ? 1 + Math.sin(this.time * 6) * 0.05 : 0.85);
    }
    this.beacon.position.set(next.x, heightAt(next.x, next.z) + 20, next.z);
    this.arrow.visible = p.alive;
    this.arrow.position.set(p.x, p.y + p.turretY + 3.2 + Math.sin(this.time * 4) * 0.2, p.z);
    this.arrow.rotation.y = Math.atan2(next.x - p.x, next.z - p.z);
    if (!p.alive || (p.x - next.x) ** 2 + (p.z - next.z) ** 2 > 3 ** 2 || p.y > heightAt(next.x, next.z) + 3.5) return;
    // Kiste zerschlagen
    next.taken = true;
    next.mesh.visible = false;
    for (let i = 0; i < 12; i++) {
      this.particle(next.x, heightAt(next.x, next.z) + 1, next.z, (Math.random() - 0.5) * 12, 4 + Math.random() * 6, (Math.random() - 0.5) * 12, 0.9, 0.3, 0x9a6a3a, 0, 22, false);
    }
    sfx.crate();
    if (this.nextCrate === 0) this.lapStart = this.time;
    this.save.silber += CRATE_VALUE;
    let label = `Kiste ${this.nextCrate + 1}/10  +${CRATE_VALUE} Silber`;
    this.nextCrate++;
    if (this.nextCrate >= this.crates.length) {
      const lap = this.time - this.lapStart;
      const best = this.save.bestLap === null || lap < this.save.bestLap;
      if (best) this.save.bestLap = lap;
      this.save.silber += LAP_BONUS;
      label = `Runde komplett! +${LAP_BONUS} Silber`;
      this.hud.fritz(`Kistenrunde in ${lap.toFixed(1)} Sekunden${best ? ' – neue Bestzeit!' : '.'} Die Kisten liegen wieder bereit.`, 4);
      sfx.coins();
      this.resetCrates();
    }
    storeSave(this.save);
    this.popAt(next.x, heightAt(next.x, next.z) + 3, next.z, label, true);
    void dt;
  }

  // ---------- Partikel ----------
  private particle(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, grow: number, gravity: number, fade: boolean) {
    if (this.particles.length > 450) return;
    const m = new THREE.Mesh(this.sphereGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.position.set(x, y, z);
    m.scale.setScalar(size);
    this.scene.add(m);
    this.particles.push({ mesh: m, vx, vy, vz, life, max: life, grow, gravity, fade });
  }

  private sparks(x: number, y: number, z: number, n: number, color: number) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 450) return;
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
      p.mesh.position.y += p.vy * dt;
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
  vol(c: Car | null, x = 0, z = 0): number {
    if (c?.isPlayer) return 1;
    const px = c ? c.x : x, pz = c ? c.z : z;
    const d = Math.hypot(px - this.player.x, pz - this.player.z);
    return clamp(1.15 - d / 80, 0, 1);
  }
}
