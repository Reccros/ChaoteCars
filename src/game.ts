import { Net } from './net';
import { Remotes } from './remotes';
import { Grenades, grenadeDef, BLIND_RADIUS, BLIND_TIME, THROW_RANGE, type GrenadeId } from './grenades';
import { Nanobots, REPAIR_TIME, REPAIR_SHARE, REPAIR_COOLDOWN } from './nanobots';
import { HpBar } from './hpbar';
import * as THREE from 'three';
import { Arena, circleSolid, groundAt, groundUnder, heightAt, solidAt, toLocal, type Solid } from './arena';
import { Explosions, boomRadius, type BoomSize } from './explosions';
import { M } from './carmodels';
import { CAR_SCALE, CAR_H, Car, PITCH_MIN, PITCH_MAX, type Controls } from './car';
import { blast, hitCars, hitCircle, hitRemote, hitSolid } from './collide';
import { Tower, TOWER_RANGE } from './tower';
import { ArmyTruckAI } from './npc';
import { buildMine } from './items3d';
import { XP, levelOf, levelReward } from './level';
import { activeAmmo, ammoDef, ammoOf, weaponDef, type WeaponId } from './weapons';
import { storeSave, type SaveData } from './save';
import { clamp, mesh, wrapAngle } from './render';
import type { Hud } from './hud';
import * as sfx from './sfx';

export interface PlayerInput extends Controls { aimX: number; aimY: number; aimZ: number; }

interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; owner: Car | null; mesh: THREE.Object3D; visual?: boolean; laser?: boolean; }
/** Raketen-Zielerfassung: Turm, KI-Laster oder Mitspieler */
export type LockTarget = { kind: 'tower'; t: Tower } | { kind: 'npc'; c: Car } | { kind: 'remote'; id: number };
const LOCK_TIME = 0.7, LOCK_RANGE = 260;
interface Rocket { x: number; y: number; z: number; heading: number; pitch: number; life: number; owner: Car; target: Tower | null; lock?: LockTarget; ty: number; fuse: number; mesh: THREE.Object3D; mul: number; turn: number; big: boolean; }
interface FirePatch { x: number; z: number; r: number; life: number; owner: Car; group: THREE.Group; mul: number; }
interface Crate { x: number; z: number; y: number; mesh: THREE.Group; taken: boolean; respawn: number; }
/** Beutekiste, die ein zerstörter Turm fallen lässt (gold = bessere Kiste vom Goldturm) */
interface LootCrate { x: number; z: number; y: number; mesh: THREE.Group; gold: boolean; life: number; t: number; }
interface FuelTank { x: number; z: number; y: number; hp: number; alive: boolean; respawn: number; group: THREE.Group; solid: Solid; bar?: HpBar; }
interface Particle { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; max: number; grow: number; gravity: number; fade: boolean; }

const TOWER_RESPAWN = 40;
const TANK_HP = 140;
const TANK_RESPAWN = 75;
const TANK_RADIUS = 3.4;
/** Minen: scharf nach MINE_ARM Sekunden, lösen im Umkreis MINE_TRIGGER (plus Autogröße) aus */
const MINE_ARM = 1.5, MINE_TRIGGER = 1.6, MINE_RADIUS = 8, MINE_DMG = 70, MINE_MAX = 6;
interface Mine { id: string; x: number; y: number; z: number; t: number; mine: boolean; obj: THREE.Group; lamp: THREE.Mesh; }
/**
 * Silber in normalen Kisten: meistens wenig, mit etwas Glück deutlich mehr.
 * Chancen: 65 % normal, 22 % guter Fund, 10 % großer Fund, 3 % Jackpot.
 */
const CRATE_LOOT: { chance: number; min: number; max: number; name: string }[] = [
  { chance: 0.65, min: 3, max: 12, name: 'Kiste' },
  { chance: 0.22, min: 15, max: 30, name: 'Guter Fund' },
  { chance: 0.10, min: 40, max: 70, name: 'Großer Fund' },
  { chance: 0.03, min: 100, max: 150, name: 'JACKPOT' },
];
function rollCrate() {
  let r = Math.random();
  for (const l of CRATE_LOOT) {
    if (r < l.chance) return { silber: l.min + Math.floor(Math.random() * (l.max - l.min + 1)), name: l.name };
    r -= l.chance;
  }
  const l = CRATE_LOOT[0];
  return { silber: l.min + Math.floor(Math.random() * (l.max - l.min + 1)), name: l.name };
}
const CRATE_RESPAWN = 40;
const CRATE_SIZE = 2.4; // Kantenlänge der Kisten
/** Beutekisten von Türmen: liegen LOOT_LIFE Sekunden, dann verschwinden sie */
const LOOT_LIFE = 90;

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
/** Rakete: 30 % schneller als früher (34) */
const ROCKET_SPEED = 44;
const POPS = ['KRAWUMM!', 'BÄMM!', 'RUMMS!', 'KABUMM!'];

/** Texte im Zerstörungs-Log (gleich wie im Server) */
const LOG_TEXT = {
  turm: 'hat einen Wachturm zerstört.',
  goldturm: 'hat einen Goldturm zerstört.',
  feuerturm: 'hat einen Feuerturm auf dem Berg zerstört.',
  tank: 'hat ein Tanklager gesprengt.',
  schrott: 'wurde verschrottet.',
};

/** Knarre: Flugzeit des Schusses (0,75 s × 2,5 = 150 % mehr Reichweite) */
const RIFLE_LIFE = 1.875;

export class Game {
  nades: Grenades;
  private nadeCd = 0;
  /** gelegte Minen (eigene und die der Mitspieler) */
  mines: Mine[] = [];
  arena: Arena;
  cars: Car[] = [];
  player: Car;
  towers: Tower[] = [];
  shots: Shot[] = [];
  rockets: Rocket[] = [];
  /** erfasstes Ziel für Raketen, Kandidat unter dem Fadenkreuz und Fortschritt der Erfassung (0..1) */
  lock: LockTarget | null = null;
  private lockCand: LockTarget | null = null;
  lockProg = 0;
  private lockBeepT = 0;
  fires: FirePatch[] = [];
  particles: Particle[] = [];
  time = 0;
  sessionTowers = 0;
  crates: Crate[] = [];
  loot: LootCrate[] = [];
  tanks: FuelTank[] = [];
  booms: Explosions;
  private swarm: Nanobots;

  private pelletGeo = new THREE.SphereGeometry(0.16, 6, 4);
  private pelletMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  private ammoMats = new Map<number, THREE.MeshBasicMaterial>();
  private dryT = 0;
  private shellGeo = new THREE.SphereGeometry(0.45, 8, 6);
  private shellMat = new THREE.MeshBasicMaterial({ color: 0xff5a1a });
  // Goldturm: dicke rote Laserschüsse (heller Kern, roter Mantel, weicher Schein)
  private laserCoreGeo = new THREE.CylinderGeometry(0.2, 0.2, 3.6, 8);
  private laserBeamGeo = new THREE.CylinderGeometry(0.42, 0.42, 4.2, 10);
  private laserGlowGeo = new THREE.CylinderGeometry(0.85, 0.85, 4.8, 10);
  private laserCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe0d8 });
  private laserBeamMat = new THREE.MeshBasicMaterial({ color: 0xff1a0e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  private laserGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
  private lastGoldHitSfx = 0;
  private sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  private sparkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private v3 = new THREE.Vector3();
  npcs: ArmyTruckAI[] = [];
  private npcBar: HpBar | null = null;
  private npcLabel: HTMLDivElement | null = null;

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private hud: Hud, public save: SaveData) {
    this.arena = new Arena(scene);
    this.player = new Car('Du', true, scene, save.vehicle);
    this.player.setWeapon(save.equipped);
    this.player.setPlates(save.plates);
    this.player.setTune(save.tuning[save.vehicle]);
    this.player.hp = this.player.maxHp;
    this.cars.push(this.player);
    // KI-Laster: fährt herum und sammelt Kisten
    {
      const t = new Car('Army Truck', false, scene, 'brummbaer');
      t.npc = true;
      t.setWeapon('schrot');
      this.cars.push(t);
      this.npcs.push(new ArmyTruckAI(t));
      this.npcBar = new HpBar(scene, 4, 0.4);
      this.npcLabel = document.createElement('div');
      this.npcLabel.className = 'name-tag npc';
      document.getElementById('hud')!.appendChild(this.npcLabel);
    }
    for (const [x, z, kind] of this.arena.towerSpots) this.towers.push(new Tower(x, z, scene, kind));
    this.booms = new Explosions(scene);
    this.swarm = new Nanobots(scene);
    this.nades = new Grenades(scene);
    this.buildCrates();
    this.buildTanks();
    this.remotes = new Remotes(scene, this.net, this.arena.solids, () => this.towers);
    this.net.onMessage = (m) => this.onNet(m);
    this.reset();
  }

  // ---------- Mehrspieler ----------
  net = new Net();
  remotes: Remotes;
  private netT = 0;
  /** wer mich zuletzt getroffen hat (für die Abschussmeldung) */
  private lastHitBy = 0;
  private lastHitT = 0;

  private netTick(dt: number) {
    this.remotes.update(dt, this.time, this.camera);
    this.netT -= dt;
    if (this.net.connected && this.netT <= 0) {
      this.netT = 1 / 15;
      const p = this.player;
      this.net.send({ t: 's', s: { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), h: +p.heading.toFixed(3), vx: +p.vx.toFixed(2), vz: +p.vz.toFixed(2), vy: +p.vy.toFixed(2), veh: p.def.id, wpn: p.weapon, hp: Math.round(p.hp), maxHp: p.maxHp, alive: p.alive, aim: +p.aimAngle.toFixed(3), ap: +p.aimPitch.toFixed(3), boost: p.boosting, rep: p.repairT > 0, tb: [+p.airRoll.toFixed(2), +p.airPitch.toFixed(2), p.flipped ? 1 : 0, p.flipSide], lv: levelOf(this.save.xp).level, st: [this.sessionStats.kills, this.sessionTowers, this.sessionStats.crates, this.sessionStats.deaths] } });
    }
    this.lastHitT -= dt;
    // nicht durch Mitspieler hindurchfahren
    const p = this.player;
    if (!p.alive) return;
    for (const r of this.remotes.list.values()) {
      const c = r.car;
      if (!r.s.alive || Math.abs(c.y - p.y) > 2.5) continue;
      if (!Car.classic) {
        // neue Physik: Kästen mit Drehimpuls; nur das eigene Auto wird geschoben, Schaden meldet der Rammende
        const h = hitRemote(p, c);
        if (h && h.impact > 10) {
          this.hitRemote(r.id, (h.impact - 8) * 1.2 * p.def.ramBonus);
          sfx.crash(this.vol(p) * Math.min(1, h.impact / 22));
          this.sparks(h.px, p.y + 1, h.pz, 10, 0xffc94a);
        }
        continue;
      }
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = p.radius + c.radius;
      if (d >= min || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d;
      p.x += nx * (min - d); p.z += nz * (min - d);
      const vn = (p.vx - c.vx) * nx + (p.vz - c.vz) * nz;
      if (vn < 0) {
        p.vx -= 1.3 * vn * nx; p.vz -= 1.3 * vn * nz;
        if (-vn > 10) { this.hitRemote(r.id, (-vn - 8) * 1.2 * p.def.ramBonus); sfx.crash(this.vol(p) * Math.min(1, -vn / 22)); this.sparks(p.x - nx * p.radius, p.y + 1, p.z - nz * p.radius, 10, 0xffc94a); }
      }
    }
  }

  private hitRemote(id: number, dmg: number) {
    if (dmg > 0) this.net.send({ t: 'hit', to: id, dmg: Math.round(dmg * 10) / 10 });
  }

  /** Zerstörungs-Log: online an alle (der Server setzt den Namen ein), offline nur im eigenen Chat */
  private logDestroy(what: keyof typeof LOG_TEXT) {
    if (this.net.connected) this.net.send({ t: 'log', what });
    else this.hud.chat.log(this.net.name || 'Du', LOG_TEXT[what]);
  }

  private fx(fx: unknown) { if (this.net.connected) this.net.send({ t: 'fx', fx }); }

  private onNet(m: any) {
    if (m.t === 'hit') {
      const p = this.player;
      if (!p.alive || p.invuln > 0) return;
      this.lastHitBy = m.from; this.lastHitT = 6;
      this.damage(p, m.dmg);
      this.sparks(p.x, p.y + 1.2, p.z, 6, 0xffb04a);
      sfx.hitMetal(0.6);
    } else if (m.t === 'kill') {
      if (m.by === this.net.id) {
        this.sessionStats.kills++;
        this.addXp(XP.abschuss);
        this.save.silber += 25;
        storeSave(this.save);
        this.hud.reward(25, 0, 'Abschuss');
        this.hud.fritz(`Du hast ${m.victimName} erledigt! +25 Silber`, 3);
      }
      this.hud.chat.log(m.byName, `hat ${m.victimName} erledigt.`);
    } else if (m.t === 'chat') {
      if (m.name) this.hud.chat.add('chat', m.text, m.name);
      else this.hud.chat.add('info', m.text);
    } else if (m.t === 'log') this.hud.chat.log(m.name, m.text);
    else if (m.t === 'fx') {
      const f = m.fx;
      if (f.k === 'boom') this.boom(f.x, f.y, f.z, f.size, false);
      else if (f.k === 'nade' && (f.g === 'rauch' || f.g === 'blend')) this.nades.throw(f.g, f.x, f.y, f.z, f.tx, f.tz, false);
      else if (f.k === 'mine') this.placeMine(String(f.id), f.x, f.z, false);
      else if (f.k === 'minex') this.removeMine(String(f.id), !f.nb);
      else if (f.k === 'shots') {
        for (const v of f.v as number[][]) {
          const mm = new THREE.Mesh(this.pelletGeo, this.pelletMat);
          mm.position.set(f.x, f.y, f.z);
          this.scene.add(mm);
          this.shots.push({ x: f.x, y: f.y, z: f.z, vx: v[0], vy: v[1], vz: v[2], life: f.life, dmg: 0, owner: null, mesh: mm, visual: true });
        }
      }
    }
  }

  reset() {
    for (const s of this.shots) this.scene.remove(s.mesh);
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const f of this.fireballs) this.scene.remove(f.mesh);
    for (const f of this.fires) this.scene.remove(f.group);
    for (const p of this.particles) this.killParticle(p);
    this.booms.clear();
    this.nades.clear();
    for (const m of this.mines) this.scene.remove(m.obj);
    this.mines = [];
    for (const t of this.tanks) this.setTank(t, true);
    this.shots = []; this.fireballs = []; this.rockets = []; this.fires = []; this.particles = [];
    for (const t of this.towers) t.setAlive(true);
    this.sessionTowers = 0;
    this.sessionStats = { kills: 0, crates: 0, deaths: 0 };
    this.resetCrates();
    for (const l of this.loot) this.scene.remove(l.mesh);
    this.loot = [];
    const [x, z] = this.safeSpawn();
    this.player.respawn(x, z, Math.atan2(-x, -z));
    this.player.invuln = 0;
    for (const n of this.npcs) {
      const sp = this.arena.spawnPoints.find(([sx, sz]) => Math.hypot(sx - x, sz - z) > 150) ?? this.arena.spawnPoints[1];
      n.car.respawn(sp[0], sp[1], Math.atan2(-sp[0], -sp[1]));
      n.car.invuln = 0;
      n.crates = 0;
    }
    this.player.repairT = 0; this.player.repairCd = 0;
  }

  update(dt: number, input: PlayerInput) {
    this.time += dt;
    const p = this.player;
    if (p.alive) {
      Object.assign(p.ctl, input);
      p.aimX = input.aimX; p.aimY = input.aimY; p.aimZ = input.aimZ;
    } else {
      Object.assign(p.ctl, { throttle: 0, steer: 0, drift: false, turbo: false, jump: false, fire: false });
    }

    const world = { solids: this.arena.solids, crates: this.crates, towers: this.towers, player: p, time: this.time };
    for (const n of this.npcs) n.update(dt, world);

    for (const c of this.cars) {
      if (!c.alive) continue;
      c.step(dt);
      this.collideTowers(c);
      this.collideSolids(c);
      if (c.landing > 6) sfx.land(this.vol(c) * Math.min(1, c.landing / 18));
      c.landing = 0;
      if (c.jumped) { sfx.jump(this.vol(c)); this.jumpDust(c); }
      c.jumped = false;
      if (c.flippedNow) { sfx.crash(this.vol(c)); this.sparks(c.x, c.y + 0.5, c.z, 14, 0xffc94a); if (c.isPlayer) this.hud.fritz('Überschlagen!', 2); }
      c.flippedNow = false;
      if (c.ctl.fire && c.weapon && c.fireCd <= 0 && !c.overheated && !c.flipped) this.fire(c);
      if (c.hp < 40) this.smoke(c, dt);
      // platter Reifen: die Felge sprüht Funken
      if (!Car.classic && c.grounded && c.speed > 8) for (let i = 0; i < 4; i++) {
        if (!c.flat[i] || Math.random() > dt * 12) continue;
        const [wx, wz] = c.wheelPos(i);
        this.sparks(wx, c.y + 0.4, wz, 3, 0xffd27a);
      }
      if (c.boosting && !c.wasBoosting) sfx.nitro(this.vol(c));
      c.wasBoosting = c.boosting;
      if (c.boosting && Math.random() < dt * 40) {
        // Nitroflamme aus dem Auspuff: blau, wird orange
        const back = c.radius + 0.5, side = (Math.random() - 0.5) * 0.8;
        this.particle(c.x - c.fx * back + c.fz * side, c.y + 0.7, c.z - c.fz * back - c.fx * side, c.vx * 0.6 - c.fx * 6, 0.3, c.vz * 0.6 - c.fz * 6, 0.25, 0.45, Math.random() < 0.6 ? 0x5fc8ff : 0xffa040, -1.2, 0, true);
      }
      if (c.grounded && (c.drifting || c.boosting) && c.speed > 8 && Math.random() < dt * 25) {
        this.particle(c.x - c.fx * 2, c.y + 0.4, c.z - c.fz * 2, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 0.9, 0.6, 0x9c8a70, 2, 0, true);
      }
    }

    this.collideLocalCars();
    this.updateTowers(dt);
    this.updateShots(dt);
    this.updateLock(dt);
    this.updateRockets(dt);
    this.updateFireballs(dt);
    this.updateFires(dt);
    this.updateCrates(dt);
    this.updateLoot(dt);
    this.updateRespawns(dt);
    this.updateParticles(dt);
    this.updateTanks(dt);
    this.updateRepair(dt);
    this.nadeCd -= dt;
    this.nades.update(dt, (k, x, y, z, mine) => this.grenadeLanded(k, x, y, z, mine));
    this.updateMines(dt);
    this.updateBars();
    this.netTick(dt);
    this.booms.update(dt);
    this.arena.update(dt, this.time, this.player.x, this.player.y, this.player.z);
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
      let target: Car | null = null, best = t.def.range;
      if (this.nades.isBlind(t)) { t.update(dt, false, this.time); t.cooldown -= dt; continue; } // geblendet
      for (const c of this.cars) {
        if (!c.alive || c.invuln > 0 || c.npc) continue; // der KI-Laster wird von Türmen in Ruhe gelassen
        if (this.nades.hidden(t.x, t.z, c.x, c.z)) continue; // im Rauch nicht zu sehen
        const d = Math.hypot(c.x - t.x, c.z - t.z);
        if (d < best) { best = d; target = c; }
      }
      t.update(dt, target !== null, this.time);
      t.cooldown -= dt;
      if (!target) continue;
      if (t.kind === 'feuer') {
        if (t.cooldown > 0) continue;
        t.cooldown = t.def.cooldown + Math.random() * 0.15;
        this.launchFireball(t, target);
        continue;
      }
      const lead = best / t.def.shellSpeed * 0.55;
      const tx = target.x + target.vx * lead, tz = target.z + target.vz * lead;
      t.aimAt(tx, tz);
      if (t.cooldown > 0) continue;
      t.cooldown = t.def.cooldown + Math.random() * 0.3;
      if (t.kind === 'stark') { this.fireLasers(t, tx, tz); continue; }
      const [mx, mz] = t.muzzle();
      const my = t.baseY + t.gunY;
      const ty = heightAt(tx, tz) + 1.4;
      const dx = tx - mx, dy = ty - my, dz = tz - mz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const m = new THREE.Mesh(this.shellGeo, this.shellMat);
      m.position.set(mx, my, mz);
      this.scene.add(m);
      const v = t.def.shellSpeed;
      this.shots.push({ x: mx, y: my, z: mz, vx: (dx / len) * v, vy: (dy / len) * v, vz: (dz / len) * v, life: (t.def.range + 10) / v, dmg: t.def.dmg, owner: null, mesh: m });
      this.particle(mx, my, mz, 0, 1, 0, 0.3, 0.6, 0xffb04a, 4, 0, true);
      sfx.towerShot(this.vol(null, t.x, t.z));
    }
  }

  /** Goldturm: aus beiden Rohren je ein dicker roter Laserschuss */
  private fireLasers(t: Tower, tx: number, tz: number) {
    const my = t.baseY + t.gunY;
    const ty = heightAt(tx, tz) + 1.4;
    const v = t.def.shellSpeed;
    const up = new THREE.Vector3(0, 1, 0);
    for (const [mx, mz] of t.muzzles()) {
      const dx = tx - mx, dy = ty - my, dz = tz - mz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const bolt = new THREE.Group();
      bolt.add(new THREE.Mesh(this.laserCoreGeo, this.laserCoreMat));
      bolt.add(new THREE.Mesh(this.laserBeamGeo, this.laserBeamMat));
      bolt.add(new THREE.Mesh(this.laserGlowGeo, this.laserGlowMat));
      bolt.quaternion.setFromUnitVectors(up, this.v3.set(dx / len, dy / len, dz / len));
      bolt.position.set(mx, my, mz);
      this.scene.add(bolt);
      this.shots.push({ x: mx, y: my, z: mz, vx: (dx / len) * v, vy: (dy / len) * v, vz: (dz / len) * v, life: (t.def.range + 10) / v, dmg: t.def.dmg * 0.5, owner: null, mesh: bolt, laser: true });
      this.particle(mx, my, mz, 0, 0.5, 0, 0.18, 0.9, 0xff2a1a, 5, 0, true);
    }
    sfx.laserShot(this.vol(null, t.x, t.z));
  }

  // ---------- Feuerkugeln vom Bergturm ----------
  fireballs: { x: number; y: number; z: number; vx: number; vy: number; vz: number; mesh: THREE.Mesh; dmg: number }[] = [];
  private fireGeo = new THREE.SphereGeometry(0.7, 10, 8);
  private fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });

  /** Feuerkugel im hohen Bogen: meist irgendwo ringsum, manchmal gezielt auf den Spieler */
  private launchFireball(t: Tower, target: Car) {
    const x0 = t.x, z0 = t.z, y0 = t.baseY + t.gunY;
    let tx: number, tz: number;
    if (Math.random() < 0.35) {
      tx = target.x + target.vx * 2.2 + (Math.random() - 0.5) * 10;
      tz = target.z + target.vz * 2.2 + (Math.random() - 0.5) * 10;
    } else {
      const a = Math.random() * Math.PI * 2, d = 14 + Math.random() * (t.def.range - 14);
      tx = x0 + Math.cos(a) * d; tz = z0 + Math.sin(a) * d;
    }
    const d = Math.hypot(tx - x0, tz - z0);
    const T = 1.8 + d / 45, G = 20;
    const ty = heightAt(tx, tz);
    const m = new THREE.Mesh(this.fireGeo, this.fireMat);
    m.position.set(x0, y0, z0);
    this.scene.add(m);
    this.fireballs.push({ x: x0, y: y0, z: z0, vx: (tx - x0) / T, vz: (tz - z0) / T, vy: (ty - y0 + 0.5 * G * T * T) / T, mesh: m, dmg: t.def.dmg });
  }

  private updateFireballs(dt: number) {
    this.fireballs = this.fireballs.filter((f) => {
      f.vy -= 20 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      f.mesh.position.set(f.x, f.y, f.z);
      if (Math.random() < 0.8) this.particle(f.x, f.y, f.z, 0, 0.6, 0, 0.5, 0.5, Math.random() < 0.5 ? 0xff9a3a : 0x6a5a50, 1.4, 0, true);
      if (f.y > heightAt(f.x, f.z) && solidAt(this.arena.solids, f.x, f.y, f.z) === null) return true;
      this.scene.remove(f.mesh);
      this.boom(f.x, f.y, f.z, 'klein', false);
      for (const c of this.cars) {
        const d = Math.hypot(c.x - f.x, c.z - f.z);
        if (!c.alive || d > 6) continue;
        this.damage(c, f.dmg * (1 - d / 8), null, f);
      }
      return false;
    });
  }

  damageTower(t: Tower, amount: number, by: Car | null) {
    if (!t.alive || amount <= 0) return;
    t.hp -= amount;
    t.flash = 0.08;
    if (t.kind === 'stark' && t.hp > 0 && this.time - this.lastGoldHitSfx > 0.09) {
      this.lastGoldHitSfx = this.time;
      sfx.goldTowerHit(this.vol(null, t.x, t.z) * Math.min(1, 0.45 + amount / 20));
    }
    if (t.hp > 0) return;
    t.setAlive(false);
    t.respawnT = TOWER_RESPAWN;
    this.boom(t.x, t.baseY + t.midY, t.z, t.kind === 'schwach' ? 'gross' : 'riesig');
    this.dropLoot(t, by);
    if (by?.isPlayer) {
      this.save.silber += t.def.silber;
      this.save.gold += t.def.gold;
      this.save.towers++;
      this.sessionTowers++;
      this.addXp(t.kind === 'stark' ? XP.goldturm : t.kind === 'feuer' ? XP.feuerturm : XP.turm);
      storeSave(this.save);
      this.hud.reward(t.def.silber, t.def.gold, t.kind === 'stark' ? 'Goldturm zerstört' : t.kind === 'feuer' ? 'Feuerturm zerstört' : 'Turm zerstört');
      if (t.def.gold > 0) setTimeout(() => sfx.coins(), 250);
      this.popAt(t.x, t.baseY + t.def.height + 3, t.z, [t.def.silber ? `+${t.def.silber} Silber` : '', t.def.gold ? `+${t.def.gold} Gold` : ''].filter(Boolean).join('  '), true);
      this.hud.fritz(FRITZ_TOWER[Math.floor(Math.random() * FRITZ_TOWER.length)]);
      this.logDestroy(t.kind === 'stark' ? 'goldturm' : t.kind === 'feuer' ? 'feuerturm' : 'turm');
    }
  }

  /** Rammen: Türme sind feste Hindernisse, ein schneller Stoß beschädigt sie */
  private collideTowers(c: Car) {
    for (const t of this.towers) {
      if (!t.alive || c.y > t.baseY + t.def.height) continue;
      if (!Car.classic) {
        // neue Physik: Auto als Kasten, Stoß im Berührungspunkt (schräg getroffen dreht es sich weg)
        const h = hitCircle(c, t.x, t.z, t.radius, true);
        if (h && h.impact > 8) {
          this.damageTower(t, (h.impact - 6) * 2.2 * c.def.ramBonus * c.mass / 1.4, c);
          this.sparks(h.px, c.y + 1, h.pz, 14, 0xffc94a);
          sfx.crash(this.vol(c) * Math.min(1, h.impact / 22));
        }
        continue;
      }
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
        // kein Eigenschaden beim Dagegenfahren (Wunsch des Nutzers)
        this.sparks(c.x - nx * c.radius, c.y + 1, c.z - nz * c.radius, 14, 0xffc94a);
        sfx.crash(this.vol(c) * Math.min(1, impact / 22));
      }
    }
  }

  /** Spieler und KI-Laster stoßen sich ab; Rammen macht weiterhin Schaden (nur Hindernisse und Stürze nicht) */
  private collideLocalCars() {
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) {
      const a = this.cars[i], b = this.cars[j];
      if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 2.5) continue;
      if (!Car.classic) {
        // neue Physik: Stoß im Berührungspunkt; wer seitlich oder am Heck getroffen wird, kommt ins Drehen
        const h = hitCars(a, b);
        if (h && h.impact > 9) {
          const va = -(a.vx * h.nx + a.vz * h.nz), vb = b.vx * h.nx + b.vz * h.nz;
          const base = (h.impact - 7) * 1.2;
          const at = { x: h.px, z: h.pz };
          this.damage(b, base * a.def.ramBonus * (0.5 + Math.max(0, va) / (h.impact + 1)), a, at);
          this.damage(a, base * b.def.ramBonus * (0.5 + Math.max(0, vb) / (h.impact + 1)), b, at);
          this.sparks(h.px, (a.y + b.y) / 2 + 1, h.pz, 12, 0xffc94a);
          sfx.crash(this.vol(a) * Math.min(1, h.impact / 22));
        }
        continue;
      }
      const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), min = a.radius + b.radius;
      if (d >= min || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = (min - d) / 2;
      a.x += nx * push; a.z += nz * push; b.x -= nx * push; b.z -= nz * push;
      const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (vn >= 0) continue;
      // Impuls nach Masse aufteilen: der schwere Laster schiebt, der leichte fliegt
      const ma = a.mass, mb = b.mass, jn = -1.3 * vn / (1 / ma + 1 / mb);
      a.vx += (jn / ma) * nx; a.vz += (jn / ma) * nz; b.vx -= (jn / mb) * nx; b.vz -= (jn / mb) * nz;
      const impact = -vn;
      if (impact > 9) {
        // wer schneller auf den anderen zufährt, teilt mehr aus
        const va = -(a.vx * nx + a.vz * nz), vb = b.vx * nx + b.vz * nz;
        const base = (impact - 7) * 1.2;
        this.damage(b, base * a.def.ramBonus * (0.5 + Math.max(0, va) / (impact + 1)), a);
        this.damage(a, base * b.def.ramBonus * (0.5 + Math.max(0, vb) / (impact + 1)), b);
        this.sparks((a.x + b.x) / 2, (a.y + b.y) / 2 + 1, (a.z + b.z) / 2, 12, 0xffc94a);
        sfx.crash(this.vol(a) * Math.min(1, impact / 22));
      }
    }
  }

  /** Autos prallen an Windrad und Deckungen ab */
  private collideSolids(c: Car) {
    for (const s of this.arena.solids) {
      if (c.y > s.y + s.h + 0.3) continue;
      if (c.y + 2.2 < s.y) continue; // Auto fährt unter dem Hindernis durch (Unterwelt)
      if (!Car.classic) {
        const h = hitSolid(c, s);
        if (h && h.impact > 10) {
          this.sparks(h.px, c.y + 1, h.pz, 10, 0xffc94a);
          sfx.crash(this.vol(c) * Math.min(1, h.impact / 22));
        }
        continue;
      }
      let nx = 0, nz = 0, pen = 0;
      if (s.kind === 'circle') {
        const dx = c.x - s.x, dz = c.z - s.z, d = Math.hypot(dx, dz), min = s.r + c.radius;
        if (d >= min || d < 1e-5) continue;
        nx = dx / d; nz = dz / d; pen = min - d;
      } else {
        const [lx, lz] = toLocal(s, c.x, c.z);
        const qx = clamp(lx, -s.hw, s.hw), qz = clamp(lz, -s.hd, s.hd);
        let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
        if (d >= c.radius) continue;
        if (d < 1e-5) {
          // Mittelpunkt in der Box: zur nächsten Seite hinausschieben
          const ox = s.hw - Math.abs(lx), oz = s.hd - Math.abs(lz);
          if (ox < oz) { ex = Math.sign(lx) || 1; ez = 0; pen = ox + c.radius; } else { ex = 0; ez = Math.sign(lz) || 1; pen = oz + c.radius; }
          d = 1;
        } else pen = c.radius - d;
        ex /= d; ez /= d;
        const co = Math.cos(s.rot), si = Math.sin(s.rot);
        nx = ex * co + ez * si; nz = -ex * si + ez * co;
      }
      c.x += nx * pen; c.z += nz * pen;
      const vn = c.vx * nx + c.vz * nz;
      if (vn >= 0) continue;
      c.vx -= 1.35 * vn * nx; c.vz -= 1.35 * vn * nz;
      const impact = -vn;
      if (impact > 10) {
        // kein Eigenschaden beim Dagegenfahren (Wunsch des Nutzers)
        this.sparks(c.x - nx * c.radius, c.y + 1, c.z - nz * c.radius, 10, 0xffc94a);
        sfx.crash(this.vol(c) * Math.min(1, impact / 22));
      }
    }
  }

  /** Abstand entlang des Zielstrahls bis zum ersten Turm oder Mitspieler (Infinity = nichts getroffen) */
  /** Zielhilfe (Handy): bestes Ziel vor dem Auto, nahe und möglichst geradeaus; null = keins in Reichweite */
  autoAim(): { x: number; y: number; z: number } | null {
    const p = this.player;
    if (!p.alive) return null;
    let best: { x: number; y: number; z: number } | null = null, bestScore = Infinity;
    const consider = (x: number, y: number, z: number, maxD: number) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > maxD || d < 3) return;
      const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
      if (ang > 1.6) return; // nur, was grob vor dem Auto liegt
      const score = d * (1 + ang * 1.5);
      if (score < bestScore) { bestScore = score; best = { x, y, z }; }
    };
    for (const t of this.towers) if (t.alive) consider(t.x, t.midY, t.z, t.def.range + 10);
    for (const n of this.npcs) if (n.car.alive) consider(n.car.x, n.car.y + 1.2 * CAR_H, n.car.z, 80);
    for (const r of this.remotes.list.values()) if (r.s.alive) consider(r.car.x, r.car.y + 1.2 * CAR_H, r.car.z, 90);
    return best;
  }

  rayTargets(o: THREE.Vector3, d: THREE.Vector3, maxT: number): number {
    let best = Infinity;
    const hz = Math.hypot(d.x, d.z);
    const cyl = (x: number, z: number, r: number, y0: number, y1: number) => {
      // waagerechter Abstand des Strahls zur Achse: Kreis-Schnitt in der Draufsicht
      if (hz < 1e-6) return;
      const ux = d.x / hz, uz = d.z / hz;
      const px = x - o.x, pz = z - o.z;
      const along = px * ux + pz * uz;
      const side = px * uz - pz * ux;
      if (Math.abs(side) > r) return;
      const s = (along - Math.sqrt(r * r - side * side)) / hz; // Strahlparameter beim Eintritt
      if (s < 0 || s > maxT || s >= best) return;
      const y = o.y + d.y * s;
      if (y >= y0 && y <= y1) best = s;
    };
    for (const t of this.towers) if (t.alive) cyl(t.x, t.z, t.radius, t.baseY, t.baseY + t.def.height);
    for (const r of this.remotes.list.values()) if (r.s.alive) cyl(r.car.x, r.car.z, r.car.radius, r.car.y - 0.5, r.car.y + 4 * CAR_H);
    for (const n of this.npcs) if (n.car.alive) cyl(n.car.x, n.car.z, n.car.radius, n.car.y - 0.5, n.car.y + 4.5 * CAR_H);
    return best;
  }

  // ---------- Waffen ----------
  // ---------- Granaten ----------
  /** Wirft eine Granate dorthin, wo die Maus zielt (höchstens THROW_RANGE weit) */
  /** F: einen Nitro-Schub aus dem Lager zünden */
  fireNitro() {
    const p = this.player;
    if (!p.alive || p.turbo > 0) return;
    if (this.save.nitro <= 0) { this.hud.fritz('Kein Nitro mehr! Nachkaufen im Shop (B), Reiter Munition, für Gold.', 2.5); sfx.dryFire(); return; }
    this.save.nitro--;
    storeSave(this.save);
    p.startNitro();
    if (this.save.nitro === 0) this.hud.fritz('Das war dein letzter Nitro-Schub.', 2);
  }

  throwGrenade(kind: GrenadeId) {
    const p = this.player, def = grenadeDef(kind);
    if (!p.alive || p.flipped || this.nadeCd > 0) return;
    if (this.save.grenades[kind] <= 0) { this.hud.fritz(`Keine ${def.name}n mehr! Nachkaufen im Shop (B).`, 2.5); sfx.dryFire(); return; }
    this.save.grenades[kind]--;
    storeSave(this.save);
    if (kind === 'mine') {
      // hinter dem Auto ablegen
      this.nadeCd = 0.5;
      const back = p.radius + 1.3;
      const id = Math.random().toString(36).slice(2, 9);
      const x = p.x - p.fx * back, z = p.z - p.fz * back;
      this.placeMine(id, x, z, true);
      this.fx({ k: 'mine', id, x: +x.toFixed(2), z: +z.toFixed(2) });
      sfx.grenadeThrow(this.vol(p));
      this.hud.fritz(`Mine liegt! Noch ${this.save.grenades.mine}.`, 1.6);
      return;
    }
    this.nadeCd = 0.9;
    let dx = p.aimX - p.x, dz = p.aimZ - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 6) { dx = p.fx * 12; dz = p.fz * 12; }            // zu nah: einfach nach vorn werfen
    else if (d > THROW_RANGE) { dx *= THROW_RANGE / d; dz *= THROW_RANGE / d; }
    const x0 = p.x, y0 = p.y + 2.2 * CAR_H, z0 = p.z, tx = p.x + dx, tz = p.z + dz;
    this.nades.throw(kind, x0, y0, z0, tx, tz, true);
    sfx.grenadeThrow(this.vol(p));
    this.fx({ k: 'nade', g: kind, x: +x0.toFixed(1), y: +y0.toFixed(1), z: +z0.toFixed(1), tx: +tx.toFixed(1), tz: +tz.toFixed(1) });
    this.hud.fritz(`${def.name} fliegt! Noch ${this.save.grenades[kind]}.`, 1.6);
  }

  private placeMine(id: string, x: number, z: number, mine: boolean) {
    const obj = buildMine();
    const y = heightAt(x, z);
    obj.position.set(x, y, z);
    obj.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(obj);
    this.mines.push({ id, x, y, z, t: 0, mine, obj, lamp: obj.getObjectByName('lamp') as THREE.Mesh });
    // zu viele eigene Minen: die älteste verschwindet
    const own = this.mines.filter((m) => m.mine);
    if (mine && own.length > MINE_MAX) { this.removeMine(own[0].id, false); this.fx({ k: 'minex', id: own[0].id, nb: 1 }); }
  }

  private removeMine(id: string, boom: boolean) {
    const i = this.mines.findIndex((m) => m.id === id);
    if (i < 0) return;
    const m = this.mines[i];
    this.scene.remove(m.obj);
    this.mines.splice(i, 1);
    if (boom) this.boom(m.x, m.y + 0.5, m.z, 'mittel', false);
  }

  /** Minen blinken lassen und auslösen, wenn ein Gegner drüberfährt */
  private updateMines(dt: number) {
    const p = this.player;
    for (const m of [...this.mines]) {
      m.t += dt;
      const armed = m.t > MINE_ARM;
      (m.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = armed ? (Math.sin(m.t * 9) > 0 ? 3 : 0.2) : 0.6;
      if (!armed) continue;
      const near = (x: number, z: number, r: number) => Math.hypot(x - m.x, z - m.z) < MINE_TRIGGER + r;
      if (m.mine) {
        // eigene Mine: der Army Truck löst sie hier aus (Mitspieler lösen sie bei sich selbst aus)
        if (!this.cars.some((c) => c.npc && c.alive && near(c.x, c.z, c.radius))) continue;
        this.mines.splice(this.mines.indexOf(m), 1);
        this.scene.remove(m.obj);
        for (const c of this.cars) {
          if (!c.npc || !c.alive) continue;
          const d = Math.hypot(c.x - m.x, c.z - m.z);
          if (d < MINE_RADIUS) { const k = 1 - d / MINE_RADIUS; c.vy = Math.max(c.vy, 6 + 8 * k); c.grounded = false; }
        }
        this.explode(m.x, m.y + 0.4, m.z, p, MINE_RADIUS, MINE_DMG, 'mittel');
        this.fx({ k: 'minex', id: m.id, nb: 1 });
      } else if (p.alive && near(p.x, p.z, p.radius)) {
        // fremde Mine unter dem eigenen Auto
        this.mines.splice(this.mines.indexOf(m), 1);
        this.scene.remove(m.obj);
        this.explode(m.x, m.y + 0.4, m.z, null, MINE_RADIUS, MINE_DMG, 'mittel', true);
        this.fx({ k: 'minex', id: m.id });
        this.hud.fritz('Auf eine Mine gefahren!', 2);
      }
    }
  }

  private grenadeLanded(kind: GrenadeId, x: number, y: number, z: number, mine: boolean) {
    const v = this.vol(null, x, z);
    if (kind === 'rauch') {
      this.nades.spawnSmoke(x, z);
      sfx.smokeHiss(v);
      return;
    }
    this.nades.spawnFlash(x, y, z);
    sfx.flashBang(v);
    let blinded = 0;
    for (const t of this.towers) {
      if (t.alive && Math.hypot(t.x - x, t.z - z) < BLIND_RADIUS + t.radius) { this.nades.setBlind(t, BLIND_TIME); blinded++; }
    }
    if (mine && blinded) this.hud.fritz(blinded === 1 ? 'Der Turm ist geblendet! Jetzt drauf!' : `${blinded} Türme geblendet! Jetzt drauf!`, 2.5);
    // Blendung des eigenen Bildschirms: fremde Granaten voll, eigene nur, wenn man direkt daneben steht
    const p = this.player, d = Math.hypot(p.x - x, p.z - z);
    if (p.alive && !mine && d < 28) this.nades.blindScreen(1.2 + 3 * (1 - d / 28));
    else if (p.alive && mine && d < 8) this.nades.blindScreen(1);
  }

  private muzzleOf(c: Car): [number, number, number] {
    const a = c.aimAngle, p = c.aimPitch;
    const tx = c.x + c.fx * c.turretZ, tz = c.z + c.fz * c.turretZ;
    const L = 1.9 * CAR_SCALE, h = Math.cos(p) * L;
    return [tx + Math.sin(a) * h, c.pivotY + Math.sin(p) * L, tz + Math.cos(a) * h];
  }

  private fire(c: Car) {
    const def = weaponDef(c.weapon as WeaponId);
    // Munition: der Spieler verbraucht pro Schuss einen Schuss der aktiven Sorte
    let mul = 1, heatMul = 1, tint = 0xffe9a8, elite = false;
    if (c.isPlayer) {
      const a = activeAmmo(this.save.ammo, def.id, this.save.ammoSel);
      if (!a) {
        c.fireCd = 0.35;
        sfx.dryFire();
        if (this.time > this.dryT) { this.dryT = this.time + 4; this.hud.fritz(`Keine Munition für die ${def.name}! Nachkaufen im Shop (B).`, 3); }
        return;
      }
      ammoOf(this.save.ammo, def.id)[a]--;
      const ad = ammoDef(a);
      mul = ad.dmg; heatMul = ad.heat; tint = ad.tint; elite = a === 'elite';
      storeSave(this.save);
      if (ammoOf(this.save.ammo, def.id)[a] === 0) {
        const next = activeAmmo(this.save.ammo, def.id, this.save.ammoSel);
        this.hud.fritz(next ? `${ad.short}-Munition leer, weiter mit ${ammoDef(next).short}.` : `Letzter Schuss! Die ${def.name} ist leer.`, 2.5);
      }
    }
    mul *= def.power;
    if (c.npc) mul *= 0.55; // der Laster schießt schwächer als der Spieler
    c.fireCd = def.cooldown;
    c.heat += def.heat * heatMul;
    if (c.heat >= 1) { c.heat = 1; c.overheated = true; }
    const [mx, my, mz] = this.muzzleOf(c);
    const a = c.aimAngle;
    const dist = Math.hypot(c.aimX - mx, c.aimZ - mz) || 1;
    const pa = c.aimPitch;
    const cp = Math.cos(pa), sp0 = Math.sin(pa);
    const v = this.vol(c);

    if (def.kind === 'schrot' || def.kind === 'buechse') {
      // Büchse: ein einzelner, fast gerader Schuss, schneller und weiter als Schrot
      const rifle = def.kind === 'buechse';
      for (let i = 0; i < def.pellets; i++) {
        const sa = a + (Math.random() - 0.5) * (rifle ? 0.015 : 0.3);
        const sp = rifle ? 120 : 70 + Math.random() * 10;
        const m = new THREE.Mesh(this.pelletGeo, this.ammoMat(tint));
        m.position.set(mx, my, mz);
        this.scene.add(m);
        this.shots.push({ x: mx, y: my, z: mz, vx: Math.sin(sa) * cp * sp + c.vx * 0.3, vy: (sp0 + (Math.random() - 0.5) * (rifle ? 0.004 : 0.08)) * sp, vz: Math.cos(sa) * cp * sp + c.vz * 0.3, life: rifle ? RIFLE_LIFE : 0.36, dmg: 7 * mul, owner: c, mesh: m });
      }
      this.particle(mx, my, mz, Math.sin(a) * 4, 1, Math.cos(a) * 4, 0.12, 0.9, 0xfff1a0, 6, 0, true);
      this.particle(mx, my, mz, Math.sin(a) * 3, 1.5, Math.cos(a) * 3, 0.8, 0.7, 0x8a8075, 2.5, 0, true);
      if (rifle) sfx.rifle(v); else sfx.shotgun(v);
      if (c.isPlayer) this.fx({ k: 'shots', x: +mx.toFixed(2), y: +my.toFixed(2), z: +mz.toFixed(2), life: rifle ? RIFLE_LIFE : 0.36, v: this.shots.slice(-def.pellets).map((q) => [+q.vx.toFixed(1), +q.vy.toFixed(1), +q.vz.toFixed(1)]) });
    } else {
      // Die Rakete fliegt genau auf den Zielpunkt unter dem Fadenkreuz.
      // Nur wenn das Fadenkreuz auf (oder dicht an) einem Turm liegt, verfolgt sie diesen Turm.
      let target: Tower | null = null, best = 1e9;
      for (const t of this.towers) {
        if (!t.alive) continue;
        const dh = Math.hypot(t.x - c.aimX, t.z - c.aimZ) - t.radius;
        if (dh > 4 || c.aimY < t.baseY - 4 || c.aimY > t.baseY + t.def.height + 4) continue;
        if (dh < best) { best = dh; target = t; }
      }
      const rh = Math.atan2(c.aimX - mx, c.aimZ - mz);
      const rp = clamp(Math.atan2(c.aimY - my, Math.max(dist, 1)), PITCH_MIN, PITCH_MAX);
      const ty = target ? clamp(c.aimY, target.baseY + 1, target.baseY + target.def.height) : 0;
      // Zielt man auf den Boden, zündet die Rakete genau am Zielpunkt statt darüber hinwegzufliegen
      const onGround = c.aimY - groundAt(c.aimX, c.aimZ, c.aimY + 0.5) < 2.5;
      const lock = c.isPlayer && this.lock ? this.lock : undefined;
      const fuse = !target && !lock && onGround ? Math.hypot(dist, c.aimY - my) : Infinity;
      const g = new THREE.Group();
      const body = mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 8), def.tier === 'gold' ? 0xd4a72c : 0x3f6b3a);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const tip = mesh(new THREE.ConeGeometry(0.3, 0.6, 8), elite ? 0xffc21a : 0xb5401c);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 1.1;
      g.add(tip);
      g.position.set(mx, my, mz);
      this.scene.add(g);
      g.rotation.order = 'YXZ';
      this.rockets.push({ x: mx, y: my, z: mz, heading: rh, pitch: rp, life: (lock ? 5 : 3.2) * (def.tier === 'gold' ? 2 : 1.5), owner: c, target: lock ? null : target, lock, ty, fuse, mesh: g, mul, turn: def.tier === 'gold' ? 5.5 : 4, big: def.tier === 'gold' });
      sfx.rocket(v);
    }
  }

  /** Geschossfarbe je Munitionssorte (ein Material pro Farbe) */
  private ammoMat(tint: number) {
    if (tint === 0xffe9a8) return this.pelletMat;
    let m = this.ammoMats.get(tint);
    if (!m) { m = new THREE.MeshBasicMaterial({ color: tint }); this.ammoMats.set(tint, m); }
    return m;
  }

  private updateShots(dt: number) {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      let dead = s.life <= 0;
      if (!dead && s.owner?.isPlayer) {
        const r = this.remotes.at(s.x, s.y, s.z);
        if (r) {
          this.hitRemote(r.id, s.dmg);
          this.sparks(s.x, s.y, s.z, 4, 0xfff1a0);
          sfx.hitMetal(this.vol(null, s.x, s.z) * 0.6);
          dead = true;
        }
      }
      if (!dead && s.owner) {
        // Spieler gegen KI-Laster und umgekehrt
        for (const c of this.cars) {
          if (!c.alive || c === s.owner || !(c.npc || s.owner.npc)) continue;
          if ((c.x - s.x) ** 2 + (c.y + 1.7 * CAR_H - s.y) ** 2 + (c.z - s.z) ** 2 < (c.radius + 0.4) ** 2) {
            this.damage(c, s.dmg, s.owner, s);
            this.sparks(s.x, s.y, s.z, 4, 0xffb04a);
            sfx.hitMetal(this.vol(c) * 0.6);
            dead = true;
            break;
          }
        }
      }
      if (!dead && s.owner && !s.owner.npc) {
        // Spielergeschoss: trifft Türme
        for (const t of this.towers) {
          if (!t.alive || s.y < t.baseY || s.y > t.baseY + t.def.height + 2) continue;
          if ((t.x - s.x) ** 2 + (t.z - s.z) ** 2 < (t.radius + 0.3) ** 2) {
            this.damageTower(t, s.dmg, s.owner);
            this.sparks(s.x, s.y, s.z, 3, t.kind === 'stark' ? 0xffd27a : 0xfff1a0);
            if (t.kind !== 'stark') sfx.hitMetal(this.vol(null, s.x, s.z) * 0.5);
            dead = true;
            break;
          }
        }
      } else if (!dead && !s.visual) {
        // Turmgeschoss: trifft Spieler
        for (const c of this.cars) {
          if (!c.alive) continue;
          if ((c.x - s.x) ** 2 + (c.y + 1.7 * CAR_H - s.y) ** 2 + (c.z - s.z) ** 2 < (c.radius + 0.5) ** 2) {
            this.damage(c, s.dmg, null, s);
            if (s.laser) {
              this.sparks(s.x, s.y, s.z, 12, 0xff3a22);
              this.particle(s.x, s.y, s.z, 0, 0.4, 0, 0.22, 1.2, 0xff2a1a, 6, 0, true);
              sfx.laserHit(this.vol(c));
            } else {
              this.sparks(s.x, s.y, s.z, 8, 0xffb04a);
              sfx.hitMetal(this.vol(c));
            }
            dead = true;
            break;
          }
        }
      }
      if (!dead) {
        const tk = this.tankAt(s.x, s.y, s.z);
        if (tk) {
          this.damageTank(tk, s.dmg, s.owner);
          this.sparks(s.x, s.y, s.z, 4, 0xfff1a0);
          sfx.hitMetal(this.vol(null, s.x, s.z) * 0.6);
          dead = true;
        }
      }
      if (!dead && solidAt(this.arena.solids, s.x, s.y, s.z)) {
        // Deckung fängt das Geschoss ab
        dead = true;
        this.sparks(s.x, s.y, s.z, s.owner ? 2 : 6, s.laser ? 0xff3a22 : 0xd8c8a8);
        if (s.laser) sfx.laserImpact(this.vol(null, s.x, s.z));
        else if (!s.owner) sfx.hitSand(this.vol(null, s.x, s.z));
      }
      if (!dead && s.y < groundAt(s.x, s.z, s.y)) {
        dead = true;
        this.particle(s.x, s.y + 0.3, s.z, 0, 2, 0, 0.5, s.owner ? 0.4 : 0.9, 0x8a7a62, 2.5, 0, true);
        if (s.laser) {
          // Laser brennt einen glühenden Fleck in den Sand statt zu explodieren
          this.sparks(s.x, s.y + 0.3, s.z, 8, 0xff3a22);
          this.particle(s.x, s.y + 0.2, s.z, 0, 0.3, 0, 0.35, 1.4, 0xff2a1a, 3, 0, true);
          this.particle(s.x, s.y + 0.5, s.z, 0, 1.6, 0, 1.1, 0.8, 0x5a4a44, 3, 0, true);
          sfx.laserImpact(this.vol(null, s.x, s.z));
        } else if (!s.owner && !s.visual) this.boom(s.x, s.y, s.z, 'klein', false);
      }
      if (dead) this.scene.remove(s.mesh);
      else { s.mesh.position.set(s.x, s.y, s.z); keep.push(s); }
    }
    this.shots = keep;
  }

  /** Position eines Ziels (Mitte), oder null, wenn es nicht mehr lebt */
  lockPos(l: LockTarget): { x: number; y: number; z: number } | null {
    if (l.kind === 'tower') return l.t.alive ? { x: l.t.x, y: l.t.baseY + l.t.midY, z: l.t.z } : null;
    if (l.kind === 'npc') return l.c.alive ? { x: l.c.x, y: l.c.y + 1.7 * CAR_H, z: l.c.z } : null;
    const r = this.remotes.list.get(l.id);
    return r && r.s.alive ? { x: r.car.x, y: r.car.y + 1.2 * CAR_H, z: r.car.z } : null;
  }
  private sameLock(a: LockTarget | null, b: LockTarget | null) {
    if (!a || !b || a.kind !== b.kind) return false;
    return a.kind === 'tower' ? a.t === (b as typeof a).t : a.kind === 'npc' ? a.c === (b as typeof a).c : a.id === (b as typeof a).id;
  }
  /** Freie Sicht vom Spieler zum Ziel: kein Hügel, keine Deckung, kein anderer Turm dazwischen */
  private canSee(to: { x: number; y: number; z: number }, l: LockTarget) {
    const p = this.player, fy = p.y + 1.6 * CAR_H;
    const dx = to.x - p.x, dy = to.y - fy, dz = to.z - p.z, d = Math.hypot(dx, dz);
    const n = Math.max(4, Math.ceil(d / 2));
    for (let i = 1; i < n - 1; i++) {
      const k = i / n, x = p.x + dx * k, y = fy + dy * k, z = p.z + dz * k;
      if (y < heightAt(x, z) + 0.2) return false;
      const s = solidAt(this.arena.solids, x, y, z);
      if (s && !(l.kind === 'tower' && Math.hypot(s.x - l.t.x, s.z - l.t.z) < l.t.radius + 3)) return false;
      for (const tw of this.towers) if (tw.alive && !(l.kind === 'tower' && tw === l.t) && y < tw.baseY + tw.def.height && (tw.x - x) ** 2 + (tw.z - z) ** 2 < tw.radius ** 2) return false;
    }
    return true;
  }
  /** Raketen-Zielerfassung: Fadenkreuz kurz auf einem Gegner halten, dann ist er erfasst, bis er außer Sicht ist */
  private updateLock(dt: number) {
    const p = this.player;
    if (!p.alive || !p.weapon || weaponDef(p.weapon as WeaponId).kind !== 'rakete') { this.lock = null; this.lockCand = null; this.lockProg = 0; return; }
    // erfasstes Ziel prüfen
    if (this.lock) {
      const q = this.lockPos(this.lock);
      if (!q || Math.hypot(q.x - p.x, q.z - p.z) > LOCK_RANGE || !this.canSee(q, this.lock)) {
        this.lock = null;
        sfx.lockLost();
        this.hud.fritz(q ? 'Ziel außer Sicht, Erfassung verloren.' : 'Ziel erledigt.', 1.8);
      }
    }
    // Kandidat unter dem Fadenkreuz
    let cand: LockTarget | null = null, best = 1e9;
    const ax = p.aimX, ay = p.aimY, az = p.aimZ;
    for (const t of this.towers) {
      if (!t.alive) continue;
      const dh = Math.hypot(t.x - ax, t.z - az) - t.radius;
      if (dh > 4 || ay < t.baseY - 4 || ay > t.baseY + t.def.height + 4) continue;
      if (dh < best) { best = dh; cand = { kind: 'tower', t }; }
    }
    for (const n of this.npcs) {
      const c = n.car; if (!c.alive) continue;
      const dd = Math.hypot(c.x - ax, c.z - az) - c.radius;
      if (dd < 4 && Math.abs(ay - (c.y + CAR_H)) < 5 * CAR_H && dd < best) { best = dd; cand = { kind: 'npc', c }; }
    }
    for (const r of this.remotes.list.values()) {
      if (!r.s.alive) continue;
      const c = r.car, dd = Math.hypot(c.x - ax, c.z - az) - c.radius;
      if (dd < 4 && Math.abs(ay - (c.y + CAR_H)) < 5 * CAR_H && dd < best) { best = dd; cand = { kind: 'remote', id: r.id }; }
    }
    if (cand) { const q = this.lockPos(cand); if (!q || Math.hypot(q.x - p.x, q.z - p.z) > LOCK_RANGE || !this.canSee(q, cand)) cand = null; }
    if (!cand || this.sameLock(cand, this.lock)) { this.lockCand = null; this.lockProg = Math.max(0, this.lockProg - dt * 3); return; }
    if (!this.sameLock(cand, this.lockCand)) { this.lockCand = cand; this.lockProg = 0; }
    this.lockProg += dt / LOCK_TIME;
    this.lockBeepT -= dt;
    if (this.lockBeepT <= 0 && this.lockProg < 1) { this.lockBeepT = 0.14; sfx.lockBeep(this.lockProg); }
    if (this.lockProg >= 1) {
      this.lock = cand; this.lockCand = null; this.lockProg = 0;
      sfx.lockOn();
    }
  }
  /** Für die Anzeige: erfasstes Ziel bzw. Ziel in Erfassung */
  lockInfo(): { x: number; y: number; z: number; prog: number; locked: boolean } | null {
    const l = this.lock ?? this.lockCand;
    if (!l) return null;
    const q = this.lockPos(l);
    return q ? { ...q, prog: this.lock ? 1 : this.lockProg, locked: !!this.lock } : null;
  }

  private updateRockets(dt: number) {
    const keep: Rocket[] = [];
    for (const r of this.rockets) {
      r.life -= dt;
      const t = r.target && r.target.alive ? r.target : null;
      const lq = r.lock ? this.lockPos(r.lock) : null;
      if (lq) {
        // erfasstes Ziel verfolgen, solange es lebt
        r.heading += clamp(wrapAngle(Math.atan2(lq.x - r.x, lq.z - r.z) - r.heading), -r.turn * dt, r.turn * dt);
        const want = Math.atan2(lq.y - r.y, Math.hypot(lq.x - r.x, lq.z - r.z));
        r.pitch += clamp(want - r.pitch, -r.turn * dt, r.turn * dt);
      } else if (t) {
        // Zielsuche: seitlich und in der Höhe auf den Turm einschwenken
        r.heading += clamp(wrapAngle(Math.atan2(t.x - r.x, t.z - r.z) - r.heading), -r.turn * dt, r.turn * dt);
        const want = Math.atan2(r.ty - r.y, Math.hypot(t.x - r.x, t.z - r.z));
        r.pitch += clamp(want - r.pitch, -r.turn * dt, r.turn * dt);
      }
      // ohne Ziel fliegt die Rakete gerade in die gezielte Richtung (auch steil nach oben)
      const hs = Math.cos(r.pitch) * ROCKET_SPEED;
      r.x += Math.sin(r.heading) * hs * dt;
      r.z += Math.cos(r.heading) * hs * dt;
      r.y += Math.sin(r.pitch) * ROCKET_SPEED * dt;
      r.fuse -= ROCKET_SPEED * dt;
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.set(-r.pitch, r.heading, 0);
      if (Math.random() < 0.9) this.particle(r.x, r.y, r.z, 0, 0.5, 0, 0.7, 0.35, 0xbdb3a6, 1.6, 0, true);
      let hit = r.life <= 0 || r.fuse <= 0 || r.y < groundAt(r.x, r.z, r.y) || solidAt(this.arena.solids, r.x, r.y, r.z) !== null;
      if (!hit) {
        for (const tw of this.towers) {
          if (tw.alive && r.y >= tw.baseY && r.y <= tw.baseY + tw.def.height + 2 && (tw.x - r.x) ** 2 + (tw.z - r.z) ** 2 < (tw.radius + 0.6) ** 2) { hit = true; break; }
        }
        if (this.tankAt(r.x, r.y, r.z)) hit = true;
        if (r.owner.isPlayer && this.remotes.at(r.x, r.y, r.z, 0.8)) hit = true;
        for (const n of this.npcs) if (n.car !== r.owner && n.car.alive && r.y > n.car.y - 0.5 && r.y < n.car.y + 4 * CAR_H && (n.car.x - r.x) ** 2 + (n.car.z - r.z) ** 2 < (n.car.radius + 0.6) ** 2) hit = true;
      }
      if (hit) {
        this.scene.remove(r.mesh);
        this.explode(r.x, r.y, r.z, r.owner, r.big ? 10 : 7.5, 55 * r.mul, r.big ? 'gross' : 'mittel');
      } else keep.push(r);
    }
    this.rockets = keep;
  }

  private spawnFire(x: number, z: number, owner: Car, mul = 1) {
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
    this.fires.push({ x, z, r: 4.5, life: 4, owner, group: g, mul });
    sfx.ignite(this.vol(null, x, z));
  }

  private updateFires(dt: number) {
    this.fires = this.fires.filter((f) => {
      f.life -= dt;
      for (const t of this.towers) {
        if (t.alive && Math.hypot(t.x - f.x, t.z - f.z) < f.r + t.radius) this.damageTower(t, 22 * f.mul * dt, f.owner);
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

  explode(x: number, y: number, z: number, by: Car | null, radius: number, dmg: number, size: BoomSize = 'mittel', hurtCars = false) {
    // Schriftzug nur, wenn die Explosion wirklich etwas getroffen hat
    let hitSomething = hurtCars;
    for (const t of this.towers) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < radius + t.radius) { hitSomething = true; this.damageTower(t, dmg * (0.4 + 0.6 * (1 - d / (radius + t.radius))), by); }
    }
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < radius + TANK_RADIUS) hitSomething = true;
      if (d < radius + TANK_RADIUS) this.damageTank(t, dmg * (0.4 + 0.6 * (1 - d / (radius + TANK_RADIUS))), by);
    }
    if (by?.isPlayer) {
      for (const r of this.remotes.list.values()) {
        const d = Math.hypot(r.car.x - x, r.car.z - z);
        if (!r.s.alive || d > radius + r.car.radius) continue;
        hitSomething = true;
        this.hitRemote(r.id, dmg * 0.6 * (1 - d / (radius + r.car.radius)));
      }
      this.fx({ k: 'boom', x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), size });
    }
    if (!hurtCars && by) {
      // Raketen und Explosionen des Spielers treffen den KI-Laster (und umgekehrt)
      for (const c of this.cars) {
        if (!c.alive || c === by || !(c.npc || by.npc)) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d > radius + c.radius) continue;
        hitSomething = true;
        this.damage(c, dmg * 0.8 * (1 - d / (radius + c.radius)), by, { x, z });
      }
    }
    if (hurtCars) {
      for (const c of this.cars) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (!c.alive || d > radius) continue;
        const k = 1 - d / radius;
        this.damage(c, dmg * k, null, { x, z });
        if (!Car.classic) {
          // neue Physik: die Welle trifft die nahe Seite der Karosserie: das Auto dreht sich weg und kippt von der
          // Explosion weg (Welle von links → rollt nach rechts, vorn → Nase hoch), mit etwas Zufall
          const hit = blast(c, x, z, 26 * k);
          if (c.grounded) { c.grounded = false; c.vy = 7 + 12 * k; }
          const rnd = () => 0.8 + Math.random() * 0.4;
          c.tumble((hit.side >= 0 ? 1 : -1) * (1.5 + 2.5 * Math.abs(hit.side)) * k * rnd(), -hit.along * 2.5 * k * rnd());
          // direkt am Rad: der Reifen platzt
          if (k > 0.55 && Car.damageFx > 0 && Math.random() < 0.35 * Car.damageFx * 2) c.puncture(x, z);
          continue;
        }
        // Druckwelle schleudert das Auto weg
        const nx = (c.x - x) / (d || 1), nz = (c.z - z) / (d || 1);
        c.vx += nx * 26 * k; c.vz += nz * 26 * k;
        if (c.grounded) { c.grounded = false; c.vy = 7 + 12 * k; }
        // und bringt es ins Trudeln: nah dran landet man leicht auf dem Dach
        c.tumble((Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3.5) * k, (Math.random() - 0.5) * 3 * k);
      }
    }
    this.boom(x, y, z, size, hitSomething);
  }

  /** Sichtbare und hörbare Explosion in einer der vier Größen */
  boom(x: number, y: number, z: number, size: BoomSize, pop = true) {
    const p = this.player;
    this.booms.spawn(x, y, z, size, Math.hypot(p.x - x, p.z - z));
    if (pop && size !== 'klein') this.popAt(x, y + boomRadius(size), z, POPS[Math.floor(Math.random() * POPS.length)], size === 'mittel');
    sfx.explosion(this.vol(null, x, z), size);
  }

  private popAt(x: number, y: number, z: number, text: string, small: boolean) {
    const p = this.v3.set(x, y, z).project(this.camera);
    if (Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1) this.hud.pop(text, (p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight, small);
  }

  // ---------- Spieler ----------
  damage(c: Car, amount: number, by: Car | null = null, at?: { x: number; z: number }) {
    if (!c.alive || c.invuln > 0 || amount <= 0) return;
    c.hp -= amount;
    // neue Physik: die getroffene Zone wirkt aufs Fahren (Motor, Spur)
    if (at && !Car.classic) c.hitZone(at.x, at.z, amount);
    if (c.npc) this.npcs.find((n) => n.car === c)?.provoked(by);
    if (c.hp <= 0) {
      this.kill(c);
      if (c.npc && by?.isPlayer) {
        this.save.silber += 40;
        storeSave(this.save);
        this.sessionStats.kills++;
        this.addXp(XP.truck);
        this.hud.reward(40, 0, 'Army Truck');
        this.hud.fritz('Den Army Truck hast du verschrottet! +40 Silber', 3);
      }
    }
  }
  /** Erfahrung gutschreiben; beim Levelaufstieg gibt es Silber (und alle 5 Level ein Gold) */
  addXp(n: number) {
    const before = levelOf(this.save.xp).level;
    this.save.xp += n;
    const after = levelOf(this.save.xp).level;
    for (let l = before + 1; l <= after; l++) {
      const r = levelReward(l);
      this.save.silber += r.silber; this.save.gold += r.gold;
      this.hud.reward(r.silber, r.gold, `Level ${l}!`);
      this.hud.fritz(`LEVEL ${l}! Du wirst immer gefährlicher. +${r.silber} Silber${r.gold ? ' und 1 Gold' : ''}`, 3.5);
      sfx.buy();
    }
    storeSave(this.save);
  }

  /** Zahlen dieser Sitzung für die Rangliste */
  sessionStats = { kills: 0, crates: 0, deaths: 0 };

  // ---------- Nanobot-Reparatur ----------
  /** Taste R: Nanobot-Schwarm ausschicken. Gibt false zurück, wenn es gerade nicht geht. */
  startRepair(): boolean {
    const p = this.player;
    if (!p.alive) return false;
    if (p.repairT > 0) return false;
    if (p.repairCd > 0) { this.hud.fritz(`Die Nanobots laden noch auf – ${Math.ceil(p.repairCd)} s.`, 1.6); return false; }
    if (p.hp >= p.maxHp) { this.hud.fritz('Panzerung ist schon heil. Die Nanobots bleiben im Kasten.', 1.8); return false; }
    p.repairT = REPAIR_TIME;
    p.repairCd = REPAIR_COOLDOWN;
    sfx.nanobots(REPAIR_TIME);
    this.hud.fritz('Nanobots raus! Sie flicken dein Blech.', 2.2);
    return true;
  }

  private updateRepair(dt: number) {
    const p = this.player;
    p.repairCd = Math.max(0, p.repairCd - dt);
    if (p.repairT > 0) {
      if (!p.alive) p.repairT = 0;
      else {
        p.hp = Math.min(p.maxHp, p.hp + (p.maxHp * REPAIR_SHARE / REPAIR_TIME) * dt);
        p.repairT -= dt;
        if (p.hp >= p.maxHp || p.repairT <= 0) {
          p.repairT = 0;
          p.repairDamage(p.hp >= p.maxHp);
          sfx.repairDone();
          this.popAt(p.x, p.y + 3.5, p.z, p.hp >= p.maxHp ? 'Wie neu!' : 'Geflickt!', true);
        }
      }
    }
    for (const t of this.swarm.update(dt, p, p.repairT > 0)) this.sparks(t.x, t.y, t.z, 2, Math.random() < 0.5 ? 0x9ff8ff : 0xffffff);
  }

  private kill(c: Car) {
    c.alive = false;
    c.hp = 0;
    c.deaths++;
    c.respawnT = c.npc ? 25 : 4;
    c.group.visible = false;
    if (c.isPlayer) this.sessionStats.deaths++;
    this.boom(c.x, c.y + 0.8, c.z, 'gross');
    if (c.isPlayer) {
      if (this.lastHitT > 0 && this.lastHitBy) this.net.send({ t: 'kill', by: this.lastHitBy });
      else {
        this.hud.fritz(FRITZ_DEATH[Math.floor(Math.random() * FRITZ_DEATH.length)]);
        this.logDestroy('schrott');
      }
      this.lastHitBy = 0;
    }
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

  // ---------- Kisten ----------
  // Kisten sind die einzigen Drops. Jede gibt zufällig etwas Silber und taucht später wieder auf.
  private buildCrates() {
    const wood = 0xc9a06a, dark = 0x8f6a42;
    const S = CRATE_SIZE, h = S / 2;
    const pts: [number, number, number | null][] = [...this.arena.cratePoints.map(([x, z]) => [x, z, null] as [number, number, null]), ...this.arena.underCrates];
    for (const [x, z, uy] of pts) {
      const g = new THREE.Group();
      const box = mesh(new THREE.BoxGeometry(S, S, S), wood);
      box.position.y = h;
      g.add(box);
      for (const ry of [0, Math.PI / 2]) {
        const holder = new THREE.Group();
        holder.rotation.y = ry;
        for (const side of [h + 0.02, -h - 0.02]) {
          const brace = mesh(new THREE.BoxGeometry(0.33, S * 1.28, 0.1), dark, { edges: false });
          brace.position.set(0, h, side);
          brace.rotation.z = 0.78;
          holder.add(brace);
        }
        g.add(holder);
      }
      const y = uy ?? groundUnder(x, z, S, S);
      g.position.set(x, y, z);
      g.rotation.y = Math.random() * 3;
      this.scene.add(g);
      this.crates.push({ x, z, y, mesh: g, taken: false, respawn: 0 });
    }
  }

  private resetCrates() {
    for (const c of this.crates) { c.taken = false; c.mesh.visible = true; c.respawn = 0; }
  }

  get cratesLeft() { return this.crates.filter((c) => !c.taken).length; }

  private updateCrates(dt: number) {
    const p = this.player;
    let near: Crate | null = null, nd = Infinity;
    for (const c of this.crates) {
      if (c.taken) {
        c.respawn -= dt;
        if (c.respawn <= 0) { c.taken = false; c.mesh.visible = true; }
        continue;
      }
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < nd) { nd = d; near = c; }
    }
    // KI-Laster sammeln auch Kisten ein (ohne Silber für den Spieler)
    for (const n of this.npcs) {
      const c = n.car;
      if (!c.alive) continue;
      for (const k of this.crates) {
        if (k.taken || Math.hypot(k.x - c.x, k.z - c.z) > c.radius + 1.2 || Math.abs(c.y - k.y) > 3.5 * CAR_H) continue;
        k.taken = true; k.respawn = CRATE_RESPAWN; k.mesh.visible = false;
        n.crates++;
        for (let i = 0; i < 10; i++) this.particle(k.x, k.y + 1, k.z, (Math.random() - 0.5) * 12, 4 + Math.random() * 6, (Math.random() - 0.5) * 12, 0.9, 0.3, 0xc9a06a, 0, 22, false);
        if (this.vol(c) > 0.4) sfx.crate();
        if (k === near) near = null;
      }
    }
    if (!near || !p.alive) return;
    // Einsammelbereich wächst mit der Autogröße: Kiste zählt, sobald sie unter der Karosserie liegt
    if (nd > p.radius + 1.2 || Math.abs(p.y - near.y) > 3.5 * CAR_H) return;
    this.sessionStats.crates++;
    this.addXp(XP.kiste);
    // Kiste zerschlagen: zufällige kleine Menge Silber
    near.taken = true;
    near.respawn = CRATE_RESPAWN;
    near.mesh.visible = false;
    for (let i = 0; i < 14; i++) {
      this.particle(near.x, near.y + 1, near.z, (Math.random() - 0.5) * 12, 4 + Math.random() * 6, (Math.random() - 0.5) * 12, 0.9, 0.3, 0xc9a06a, 0, 22, false);
    }
    const { silber, name } = rollCrate();
    this.save.silber += silber;
    storeSave(this.save);
    sfx.crate();
    setTimeout(() => sfx.coins(), 120);
    this.popAt(near.x, near.y + 3, near.z, name === 'Kiste' ? `+${silber} Silber` : `${name}! +${silber} Silber`, name === 'Kiste');
    this.hud.reward(silber, 0, name);
    if (name !== 'Kiste') this.hud.fritz(name === 'JACKPOT' ? `JACKPOT! Die Kiste war randvoll: +${silber} Silber` : `${name}: +${silber} Silber`, 3);
  }

  // ---------- Beutekisten von zerstörten Türmen ----------
  // Silbertürme lassen eine Holzkiste mit Silber fallen, Goldtürme eine beschlagene Goldkiste:
  // mehr Silber (öfter große Beträge) und manchmal zusätzlich Gold.
  private dropLoot(t: Tower, by: Car | null) {
    const gold = t.kind === 'stark' || t.kind === 'feuer';
    // neben den Turm legen, auf die Seite des Angreifers (sonst zufällig)
    let a = Math.random() * Math.PI * 2;
    if (by) a = Math.atan2(by.x - t.x, by.z - t.z) + (Math.random() - 0.5) * 0.8;
    const r = t.radius + 3.5;
    const x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r;
    const S = CRATE_SIZE * (gold ? 1.15 : 1), h = S / 2;
    let y = groundUnder(x, z, S, S);
    if (!isFinite(y) || Math.abs(y - t.baseY) > 6) y = t.baseY;
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const box = mesh(new THREE.BoxGeometry(S, S, S), gold ? 0x6a4526 : 0xc9a06a);
    box.position.y = h;
    inner.add(box);
    const bandCol = gold ? 0xf2c230 : 0xb8bcc2;
    for (const ry of [0, Math.PI / 2]) {
      for (const side of [-0.3, 0.3]) {
        const band = mesh(new THREE.BoxGeometry(S + 0.08, S + 0.08, 0.22), bandCol, { cast: false });
        band.rotation.y = ry;
        band.position.set(ry ? side * S : 0, h, ry ? 0 : side * S);
        inner.add(band);
      }
    }
    // leuchtender Schein, damit man die Kiste im Getümmel findet
    const glow = new THREE.Mesh(new THREE.SphereGeometry(S * 0.95, 14, 10), new THREE.MeshBasicMaterial({ color: gold ? 0xffd24a : 0xdfe6ee, transparent: true, opacity: 0.22, depthWrite: false }));
    glow.position.y = h;
    inner.add(glow);
    g.position.set(x, y, z);
    this.scene.add(g);
    this.loot.push({ x, z, y, mesh: g, gold, life: LOOT_LIFE, t: 0 });
  }

  private updateLoot(dt: number) {
    const p = this.player;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      l.life -= dt; l.t += dt;
      const inner = l.mesh.children[0];
      // fällt kurz vom Himmel, dann sanftes Schweben und Drehen
      const fall = Math.max(0, 1 - l.t / 0.6);
      inner.position.y = fall * fall * 8 + 0.35 + Math.sin(l.t * 2.4) * 0.25;
      inner.rotation.y = l.t * 1.2;
      // in den letzten 10 Sekunden blinken
      l.mesh.visible = l.life > 10 || Math.sin(l.t * 14) > -0.3;
      if (l.life <= 0) { this.scene.remove(l.mesh); this.loot.splice(i, 1); continue; }
      if (!p.alive || l.t < 0.6) continue;
      if (Math.hypot(l.x - p.x, l.z - p.z) > p.radius + 1.5 || Math.abs(p.y - l.y) > 4 * CAR_H) continue;
      this.scene.remove(l.mesh);
      this.loot.splice(i, 1);
      this.openLoot(l);
    }
  }

  private openLoot(l: LootCrate) {
    let silber: number, gold = 0;
    if (l.gold) {
      // Goldkiste: 40..160 Silber, das bessere von zwei Würfen; 35 % Chance auf 1–2 Gold
      const roll = () => 40 + Math.floor(Math.random() * 121);
      silber = Math.max(roll(), roll());
      if (Math.random() < 0.35) gold = Math.random() < 0.25 ? 2 : 1;
    } else {
      // Silberkiste: 15..50 Silber
      silber = 15 + Math.floor(Math.random() * 36);
    }
    this.save.silber += silber;
    this.save.gold += gold;
    this.sessionStats.crates++;
    this.addXp(XP.kiste);
    storeSave(this.save);
    for (let i = 0; i < 18; i++) {
      this.particle(l.x, l.y + 1.2, l.z, (Math.random() - 0.5) * 13, 4 + Math.random() * 7, (Math.random() - 0.5) * 13, 1, 0.32, l.gold ? (i % 2 ? 0xf2c230 : 0x6a4526) : (i % 2 ? 0xdfe6ee : 0xc9a06a), 0, 22, false);
    }
    sfx.crate();
    setTimeout(() => sfx.coins(), 120);
    if (gold) setTimeout(() => sfx.coins(), 320);
    this.popAt(l.x, l.y + 3.5, l.z, [`+${silber} Silber`, gold ? `+${gold} Gold` : ''].filter(Boolean).join('  '), true);
    this.hud.reward(silber, gold, l.gold ? 'Goldkiste' : 'Turmkiste');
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

  /** Staubwolke beim Absprung */
  private jumpDust(c: Car) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, r = c.radius * (0.6 + Math.random() * 0.5);
      this.particle(c.x + Math.sin(a) * r, c.y + 0.3, c.z + Math.cos(a) * r, Math.sin(a) * 3, 0.8 + Math.random(), Math.cos(a) * 3, 0.8, 0.7, 0x9c8a70, 2.2, 0, true);
    }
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
  // ---------- Tanklager ----------
  private buildTanks() {
    for (const [x, z] of this.arena.tankSpots) {
      const g = new THREE.Group();
      const y = groundUnder(x, z, 9, 9);
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number) => {
        const o = new THREE.Mesh(geo, m);
        o.position.set(px, py, pz);
        o.castShadow = o.receiveShadow = true;
        g.add(o);
        return o;
      };
      add(new THREE.CylinderGeometry(4.6, 4.8, 0.8, 24), M.matte(0x6e6a64), 0, 0, 0);
      add(new THREE.CylinderGeometry(TANK_RADIUS, TANK_RADIUS, 7, 28), M.paint(0x8a3a22), 0, 3.9, 0);
      add(new THREE.SphereGeometry(TANK_RADIUS, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.paint(0x8a3a22), 0, 7.4, 0).scale.y = 0.35;
      for (const yy of [1.2, 3.9, 6.6]) add(new THREE.TorusGeometry(TANK_RADIUS + 0.04, 0.08, 6, 32), M.dark(), 0, yy, 0).rotation.x = Math.PI / 2;
      // Warnstreifen
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const st = add(new THREE.BoxGeometry(0.9, 0.5, 0.05), i % 2 ? M.paint(0x1c1a18) : M.paint(0xd9a21a), Math.sin(a) * (TANK_RADIUS + 0.03), 2.4, Math.cos(a) * (TANK_RADIUS + 0.03));
        st.rotation.y = a;
      }
      // Leiter und Rohre
      for (const lx of [-0.3, 0.3]) add(new THREE.BoxGeometry(0.06, 7.4, 0.06), M.steel(), lx, 3.9, TANK_RADIUS + 0.25);
      for (let i = 0; i < 14; i++) add(new THREE.BoxGeometry(0.6, 0.05, 0.05), M.steel(), 0, 0.6 + i * 0.5, TANK_RADIUS + 0.25);
      const pipe = add(new THREE.CylinderGeometry(0.25, 0.25, 5, 12), M.steel(), TANK_RADIUS + 1.6, 0.6, 0);
      pipe.rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12), M.dark(), TANK_RADIUS + 0.4, 1.0, 0).rotation.z = Math.PI / 2;
      // Fässer daneben
      for (let i = 0; i < 5; i++) {
        const bx = -TANK_RADIUS - 1.2 - (i % 2) * 0.9, bz = -1.6 + i * 0.8;
        add(new THREE.CylinderGeometry(0.42, 0.42, 1.25, 14), M.paint(i % 2 ? 0x8a2a1a : 0x3f5a64), bx, 0.62, bz);
      }
      g.position.set(x, y, z);
      this.scene.add(g);
      const solid = circleSolid(x, z, TANK_RADIUS + 0.2, 8);
      this.arena.solids.push(solid);
      this.tanks.push({ x, z, y, hp: TANK_HP, alive: true, respawn: 0, group: g, solid });
    }
  }

  private towerBars = new Map<Tower, HpBar>();
  /** Lebensleisten über Türmen und Tanks */
  private updateBars() {
    for (const n of this.npcs) {
      const c = n.car;
      this.npcBar?.set(c.hp / c.maxHp, c.x, c.y + 4.6 * CAR_H, c.z, c.alive);
      if (this.npcLabel) {
        this.v3.set(c.x, c.y + 5.6 * CAR_H, c.z).project(this.camera);
        const d = Math.hypot(c.x - this.player.x, c.z - this.player.z);
        const on = c.alive && d < 140 && this.v3.z < 1 && Math.abs(this.v3.x) < 1.1 && Math.abs(this.v3.y) < 1.1;
        this.npcLabel.style.display = on ? 'block' : 'none';
        if (on) {
          this.npcLabel.textContent = n.mode === 'wehren' ? 'Army Truck (wütend!)' : n.mode === 'kampf' ? 'Army Truck (will deine Kiste!)' : 'Army Truck';
          this.npcLabel.style.transform = `translate(-50%, -100%) translate(${((this.v3.x + 1) / 2) * innerWidth}px, ${((1 - this.v3.y) / 2) * innerHeight}px)`;
        }
      }
    }
    for (const t of this.towers) {
      let b = this.towerBars.get(t);
      if (!b) { b = new HpBar(this.scene, t.radius * 1.4, 0.9); this.towerBars.set(t, b); }
      b.set(t.hp / t.def.hp, t.x, t.baseY + t.def.height + 5, t.z, t.alive);
    }
    for (const t of this.tanks) {
      if (!t.bar) t.bar = new HpBar(this.scene, 5, 0.6);
      t.bar.set(t.hp / TANK_HP, t.x, t.y + 10.5, t.z, t.alive);
    }
  }

  private setTank(t: FuelTank, alive: boolean) {
    t.alive = alive;
    t.hp = TANK_HP;
    t.group.visible = alive;
    t.solid.h = alive ? 8.5 : -100;
  }

  private tankAt(x: number, y: number, z: number): FuelTank | null {
    for (const t of this.tanks) {
      if (t.alive && y > t.y - 0.5 && y < t.y + 8.6 && (t.x - x) ** 2 + (t.z - z) ** 2 < (TANK_RADIUS + 0.3) ** 2) return t;
    }
    return null;
  }

  damageTank(t: FuelTank, amount: number, by: Car | null) {
    if (!t.alive || amount <= 0) return;
    t.hp -= amount;
    if (t.hp > 0) return;
    this.setTank(t, false);
    t.respawn = TANK_RESPAWN;
    // riesige Explosion, trifft auch Autos in der Nähe
    this.explode(t.x, t.y + 3, t.z, by, 22, 75, 'riesig', true);
    this.spawnFire(t.x, t.z, by ?? this.player);
    if (by?.isPlayer) {
      this.hud.fritz('HEILIGE BLECHDOSE! Das ganze Tanklager ist hochgegangen!', 3);
      this.addXp(XP.tank);
      this.logDestroy('tank');
    }
  }

  private updateTanks(dt: number) {
    for (const t of this.tanks) {
      if (t.alive) {
        // brennendes Öl setzt Tanks zu
        for (const f of this.fires) if (Math.hypot(t.x - f.x, t.z - f.z) < f.r + TANK_RADIUS) this.damageTank(t, 18 * f.mul * dt, f.owner);
        continue;
      }
      t.respawn -= dt;
      if (t.respawn <= 0 && Math.hypot(this.player.x - t.x, this.player.z - t.z) > 12) this.setTank(t, true);
    }
  }

  vol(c: Car | null, x = 0, z = 0): number {
    if (c?.isPlayer) return 1;
    const px = c ? c.x : x, pz = c ? c.z : z;
    const d = Math.hypot(px - this.player.x, pz - this.player.z);
    return clamp(1.15 - d / 80, 0, 1);
  }
}
