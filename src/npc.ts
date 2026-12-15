import { RIM_START, gradAt, heightAt, toLocal, MAX_SLOPE, type Solid } from './arena';
import type { Car } from './car';
import { clamp, wrapAngle } from './render';

// KI-Fahrer „Army Truck“: fährt selbstständig durch den Glutkessel und sammelt Kisten.
// Er greift nie Türme an und meidet ihre Reichweite. Wird er beschossen, wehrt er sich eine Weile
// gegen den Angreifer; ist er stark beschädigt, setzt er sich ab und flickt sich langsam.

export interface NpcWorld {
  solids: Solid[];
  crates: { x: number; z: number; taken: boolean }[];
  towers: { x: number; z: number; alive: boolean; def: { range: number }; radius: number }[];
  player: Car;
  time: number;
}

type Mode = 'sammeln' | 'wehren' | 'flucht' | 'frei';

export class ArmyTruckAI {
  mode: Mode = 'sammeln';
  crates = 0;
  private goal: { x: number; z: number } | null = null;
  private goalCrate: { x: number; z: number; taken: boolean } | null = null;
  private angerT = 0;
  private stuckT = 0;
  private reverseT = 0;
  private reverseSteer = 1;
  private thinkT = 0;
  private wanderT = 0;
  private fireBurst = 0;

  constructor(public car: Car) {}

  /** vom Spiel gemeldet: jemand hat den Truck getroffen */
  provoked(by: Car | null) {
    if (by && by.isPlayer) this.angerT = 14;
  }

  update(dt: number, w: NpcWorld) {
    const c = this.car, p = w.player;
    const ctl = c.ctl;
    ctl.fire = false; ctl.jump = false; ctl.drift = false; ctl.turbo = false;
    if (!c.alive) return;
    this.angerT -= dt;
    this.thinkT -= dt;

    // Zustand wählen
    const hpFrac = c.hp / c.maxHp;
    if (hpFrac < 0.3) this.mode = 'flucht';
    else if (this.angerT > 0 && p.alive) this.mode = 'wehren';
    else if (this.mode !== 'frei') this.mode = 'sammeln';
    // in Ruhe heilt er sich langsam (Bordwerkzeug)
    if (this.mode !== 'wehren') c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.012 * dt);
    if (this.mode === 'flucht' && hpFrac > 0.75) this.mode = 'sammeln';

    // Ziel festlegen
    if (this.mode === 'wehren') {
      // Abstand halten (zu nah rammt er nicht, sondern umkreist), Waffe auf den Spieler
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      const side = Math.sin(w.time * 0.4) > 0 ? 1 : -1;
      const ang = Math.atan2(c.x - p.x, c.z - p.z) + side * 0.9;
      const want = d > 40 ? 18 : 26;
      this.goal = { x: p.x + Math.sin(ang) * want, z: p.z + Math.cos(ang) * want };
      c.aimX = p.x + p.vx * 0.25; c.aimY = p.y + 1; c.aimZ = p.z + p.vz * 0.25;
      if (d < 55 && !c.overheated) {
        // in Feuerstößen schießen, nicht im Dauerfeuer
        this.fireBurst -= dt;
        if (this.fireBurst < -0.9) this.fireBurst = 0.7;
        ctl.fire = this.fireBurst > 0;
      }
    } else if (this.mode === 'flucht') {
      // weg vom Spieler, Richtung Kesselmitte-Gegenseite
      const ax = c.x - p.x, az = c.z - p.z, l = Math.hypot(ax, az) || 1;
      this.goal = { x: c.x + (ax / l) * 60, z: c.z + (az / l) * 60 };
      this.goalCrate = null;
      c.aimX = c.x + c.fx * 20; c.aimY = c.y + 1; c.aimZ = c.z + c.fz * 20;
    } else {
      c.aimX = c.x + c.fx * 20; c.aimY = c.y + 1; c.aimZ = c.z + c.fz * 20;
      if (!this.goalCrate || this.goalCrate.taken || this.thinkT <= 0) this.pickCrate(w);
      if (this.goalCrate) this.goal = this.goalCrate;
      else {
        // keine Kiste frei: herumfahren
        this.wanderT -= dt;
        if (!this.goal || this.wanderT <= 0 || Math.hypot(this.goal.x - c.x, this.goal.z - c.z) < 10) {
          this.wanderT = 12;
          const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * RIM_START * 0.6;
          this.goal = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        }
      }
    }
    if (!this.goal) return;

    // Lenken: mehrere Richtungen vorausschauen und die beste freie wählen
    const toGoal = Math.atan2(this.goal.x - c.x, this.goal.z - c.z);
    let bestA = 0, bestScore = -Infinity;
    for (let i = -5; i <= 5; i++) {
      const rel = i * 0.3;
      const a = c.heading + rel;
      let score = Math.cos(wrapAngle(toGoal - a)) * 1.4 - Math.abs(rel) * 0.08;
      for (const dist of [6, 12, 20]) {
        const x = c.x + Math.sin(a) * dist, z = c.z + Math.cos(a) * dist;
        const b = this.blocked(x, z, w);
        if (b) { score -= b * (dist === 6 ? 4 : dist === 12 ? 2.5 : 1.2); break; }
      }
      if (score > bestScore) { bestScore = score; bestA = rel; }
    }
    const goalDist = Math.hypot(this.goal.x - c.x, this.goal.z - c.z);
    let steer = clamp(-bestA * 1.8, -1, 1);
    let throttle = 1 - Math.min(0.55, Math.abs(bestA) * 0.35);
    if (goalDist < 12 && this.mode === 'sammeln') throttle = Math.min(throttle, 0.6);

    // festgefahren? Kurz zurücksetzen und andersherum einlenken
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      throttle = -1; steer = this.reverseSteer;
    } else if (Math.abs(c.fwdSpeed) < 1.5 && throttle > 0.3) {
      this.stuckT += dt;
      if (this.stuckT > 1.6) { this.stuckT = 0; this.reverseT = 1.4; this.reverseSteer = Math.random() < 0.5 ? -1 : 1; this.thinkT = 0; }
    } else this.stuckT = Math.max(0, this.stuckT - dt);

    ctl.throttle = throttle;
    ctl.steer = steer;
    // auf langen, freien Geraden oder auf der Flucht Handbremse nie, Nitro selten
    if ((this.mode === 'flucht' || goalDist > 120) && Math.abs(bestA) < 0.2 && c.speed > 15 && Math.random() < dt * 0.15 && c.turbo <= 0) c.startNitro();
  }

  /** nächste lohnende Kiste: kurz und außerhalb aller Turmreichweiten */
  private pickCrate(w: NpcWorld) {
    this.thinkT = 2;
    const c = this.car;
    let best: typeof this.goalCrate = null, bestCost = Infinity;
    for (const k of w.crates) {
      if (k.taken) continue;
      if (this.inTowerRange(k.x, k.z, w, 8)) continue;
      // der Spieler ist näher dran? dann lieber eine andere nehmen
      const dMe = Math.hypot(k.x - c.x, k.z - c.z);
      const dP = Math.hypot(k.x - w.player.x, k.z - w.player.z);
      const cost = dMe + (dP < dMe * 0.6 ? 80 : 0) + Math.abs(heightAt(k.x, k.z) - c.y) * 1.5;
      if (cost < bestCost) { bestCost = cost; best = k; }
    }
    this.goalCrate = best;
  }

  private inTowerRange(x: number, z: number, w: NpcWorld, pad = 0) {
    return w.towers.some((t) => t.alive && Math.hypot(t.x - x, t.z - z) < t.def.range + pad);
  }

  /** 0 = frei, sonst wie stark der Punkt blockiert ist */
  private blocked(x: number, z: number, w: NpcWorld): number {
    const r = this.car.radius + 1.2;
    if (Math.abs(x) > RIM_START || Math.abs(z) > RIM_START) return 3;
    for (const t of w.towers) if (Math.hypot(t.x - x, t.z - z) < t.radius + r) return 3;
    for (const s of w.solids) {
      if (s.y + s.h < heightAt(x, z) - 0.5) continue; // weggesprengt / unter der Erde
      if (s.kind === 'circle') { if (Math.hypot(x - s.x, z - s.z) < s.r + r) return 2; }
      else {
        if (Math.abs(x - s.x) > s.hw + s.hd + r || Math.abs(z - s.z) > s.hw + s.hd + r) continue;
        const [lx, lz] = toLocal(s, x, z);
        if (Math.abs(lx) < s.hw + r && Math.abs(lz) < s.hd + r) return 2;
      }
    }
    const [gx, gz] = gradAt(x, z);
    if (Math.hypot(gx, gz) > MAX_SLOPE * 0.85) return 2;
    if (this.mode !== 'wehren' && this.inTowerRange(x, z, w, 4)) return 1.5;
    return 0;
  }
}
