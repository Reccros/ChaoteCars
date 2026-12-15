import { RIM_START, gradAt, heightAt, toLocal, MAX_SLOPE, type Solid } from './arena';
import type { Car } from './car';
import { clamp, wrapAngle } from './render';

// KI-Fahrer „Army Truck“: fährt selbstständig durch den Glutkessel und streitet mit dem Spieler um Kisten.
// Schwierigkeit leicht bis mittel: er reagiert verzögert, zielt ungenau, schießt in kurzen Stößen
// und fährt nur so schnell wie nötig. Türme greift er nie an (sie lassen ihn auch in Ruhe).
// Wird er beschossen, wehrt er sich eine Weile; stark beschädigt setzt er sich ab und flickt sich.

export interface NpcCrate { x: number; z: number; y?: number; taken: boolean }

export interface NpcWorld {
  solids: Solid[];
  crates: NpcCrate[];
  towers: { x: number; z: number; alive: boolean; def: { range: number }; radius: number }[];
  player: Car;
  time: number;
}

type Mode = 'sammeln' | 'kampf' | 'wehren' | 'flucht';

// Stellschrauben für die Schwierigkeit
const REACT = 0.5;        // Reaktionszeit in s, so lange „sieht“ er den Spieler verspätet
const AIM_ERR = 2.4;      // Grund-Streuung beim Zielen in m (wächst mit der Entfernung)
const AIM_TURN = 2.6;     // wie schnell der Turm nachgeführt wird (1/s)
const FIRE_RANGE = 40;    // ab hier schießt er
const FIGHT_RANGE = 32;   // so nah am Spieler wird um die Kiste gekämpft
const BURST = 0.55;       // Länge eines Feuerstoßes
const PAUSE = [1.3, 2.2]; // Pause zwischen Feuerstößen (von, bis)
const CRUISE = 0.82;      // normales Gas beim Sammeln
const RACE = 0.95;        // Gas im Wettrennen um eine Kiste

export class ArmyTruckAI {
  mode: Mode = 'sammeln';
  crates = 0;
  private goal: { x: number; z: number } | null = null;
  private goalCrate: NpcCrate | null = null;
  private crateT = 0;
  private crateLimit = 0;
  private banned = new Map<NpcCrate, number>();
  private angerT = 0;
  private stuckT = 0;
  private reverseT = 0;
  private reverseSteer = 1;
  private thinkT = 0;
  private wanderT = 0;
  private fireT = 0;
  private pauseT = 1;
  private fightT = 0;
  // verspätete Wahrnehmung des Spielers
  private seenT = 0;
  private seen = { x: 0, y: 0, z: 0, vx: 0, vz: 0, alive: false };
  // Zielfehler, wird regelmäßig neu ausgewürfelt
  private errT = 0;
  private errX = 0;
  private errZ = 0;
  private aim = { x: 0, y: 0, z: 0 };

  constructor(public car: Car) {}

  /** vom Spiel gemeldet: jemand hat den Truck getroffen */
  provoked(by: Car | null) {
    if (by && by.isPlayer) this.angerT = Math.max(this.angerT, 12);
  }

  update(dt: number, w: NpcWorld) {
    const c = this.car, p = w.player;
    const ctl = c.ctl;
    ctl.fire = false; ctl.jump = false; ctl.drift = false; ctl.turbo = false;
    if (!c.alive) { this.goalCrate = null; this.fightT = 0; return; }
    this.angerT -= dt;
    this.thinkT -= dt;

    // Spieler nur in Abständen wahrnehmen (Reaktionszeit)
    this.seenT -= dt;
    if (this.seenT <= 0) {
      this.seenT = REACT * (0.7 + Math.random() * 0.6);
      Object.assign(this.seen, { x: p.x, y: p.y, z: p.z, vx: p.vx, vz: p.vz, alive: p.alive && p.invuln <= 0 });
    }
    const s = this.seen;
    const dP = Math.hypot(s.x - c.x, s.z - c.z);

    // Zustand wählen
    const hpFrac = c.hp / c.maxHp;
    if (hpFrac < 0.28) this.mode = 'flucht';
    else if (this.mode === 'flucht' && hpFrac < 0.6) { /* weiter absetzen und flicken */ }
    else if (this.angerT > 0 && s.alive) this.mode = 'wehren';
    else if (s.alive && (dP < FIGHT_RANGE || (this.mode === 'kampf' && dP < FIGHT_RANGE * 1.7))) this.mode = 'kampf';
    else this.mode = 'sammeln';
    if (this.mode === 'kampf' || this.mode === 'wehren') this.fightT += dt; else this.fightT = 0;
    // außerhalb von Kämpfen heilt er sich langsam (Bordwerkzeug)
    if (this.mode === 'sammeln' || this.mode === 'flucht') c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.012 * dt);

    // Ziel festlegen
    let maxThrottle = CRUISE;
    if (this.mode === 'flucht') {
      const ax = c.x - s.x, az = c.z - s.z, l = Math.hypot(ax, az) || 1;
      this.goal = { x: c.x + (ax / l) * 60, z: c.z + (az / l) * 60 };
      this.goalCrate = null;
      maxThrottle = 1;
    } else if (this.mode === 'wehren' && !this.crateWorthIt(w)) {
      // Abstand halten und umkreisen, nicht rammen
      const side = Math.sin(w.time * 0.4) > 0 ? 1 : -1;
      const ang = Math.atan2(c.x - s.x, c.z - s.z) + side * 0.9;
      const want = dP > 40 ? 18 : 24;
      this.goal = { x: s.x + Math.sin(ang) * want, z: s.z + Math.cos(ang) * want };
      this.goalCrate = null;
    } else {
      // Kisten sammeln, auch wenn der Spieler in der Nähe ist: dann wird darum gestritten
      if (!this.goalCrate || this.goalCrate.taken || this.thinkT <= 0) this.pickCrate(w);
      const k = this.goalCrate;
      if (k) {
        this.goal = k;
        this.crateT += dt;
        if (this.crateT > this.crateLimit) {
          // kommt nicht hin (Hang, Mauer, Gang darunter): eine Weile sperren
          this.banned.set(k, w.time + 35);
          this.goalCrate = null;
          this.thinkT = 0;
        }
        // Wettrennen: der Spieler ist auch nah an „seiner“ Kiste
        const dPk = Math.hypot(k.x - s.x, k.z - s.z), dMk = Math.hypot(k.x - c.x, k.z - c.z);
        if (s.alive && dPk < dMk + 25) maxThrottle = RACE;
      } else if (this.mode === 'kampf') {
        // nichts zu holen: dem Spieler auf Abstand folgen
        const ang = Math.atan2(c.x - s.x, c.z - s.z) + 0.6;
        this.goal = { x: s.x + Math.sin(ang) * 16, z: s.z + Math.cos(ang) * 16 };
      } else {
        this.wanderT -= dt;
        if (!this.goal || this.wanderT <= 0 || Math.hypot(this.goal.x - c.x, this.goal.z - c.z) < 10) {
          this.wanderT = 12;
          const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * RIM_START * 0.6;
          this.goal = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        }
      }
    }

    this.aimAndShoot(dt, dP);
    if (!this.goal) return;

    // Lenken: mehrere Richtungen vorausschauen und die beste freie wählen
    const toGoal = Math.atan2(this.goal.x - c.x, this.goal.z - c.z);
    let bestA = 0, bestScore = -Infinity;
    for (let i = -6; i <= 6; i++) {
      const rel = i * 0.26;
      const a = c.heading + rel;
      let score = Math.cos(wrapAngle(toGoal - a)) * 1.4 - Math.abs(rel) * 0.06;
      for (const dist of [5, 10, 17, 26]) {
        const x = c.x + Math.sin(a) * dist, z = c.z + Math.cos(a) * dist;
        const b = this.blocked(x, z, w);
        if (b) { score -= b * (dist === 5 ? 4 : dist === 10 ? 2.6 : dist === 17 ? 1.4 : 0.7); break; }
      }
      // nicht in den Spieler hineinfahren
      const px = c.x + Math.sin(a) * 9, pz = c.z + Math.cos(a) * 9;
      if (p.alive && Math.hypot(px - p.x, pz - p.z) < p.radius + c.radius + 1) score -= 1.5;
      if (score > bestScore) { bestScore = score; bestA = rel; }
    }
    const goalDist = Math.hypot(this.goal.x - c.x, this.goal.z - c.z);
    const goalAng = Math.abs(wrapAngle(toGoal - c.heading));
    let steer = clamp(-bestA * 1.9, -1, 1);
    let throttle = maxThrottle - Math.min(0.5, Math.abs(bestA) * 0.35);
    // nicht um die Kiste herumkreisen: nah dran und quer? Langsam machen, damit er enger einlenkt
    if (goalDist < 16 && goalAng > 0.7) throttle = Math.min(throttle, 0.28);
    else if (goalDist < 10) throttle = Math.min(throttle, 0.55);
    if (goalDist < 16 && goalAng > 0.7 && c.speed > 9) throttle = -0.4; // kurz bremsen

    // festgefahren? Kurz zurücksetzen und andersherum einlenken
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      throttle = -1; steer = this.reverseSteer;
    } else if (Math.abs(c.fwdSpeed) < 1.5 && throttle > 0.2) {
      this.stuckT += dt;
      if (this.stuckT > 1.4) { this.stuckT = 0; this.reverseT = 1.3; this.reverseSteer = steer >= 0 ? -1 : 1; this.thinkT = 0; }
    } else this.stuckT = Math.max(0, this.stuckT - dt);

    ctl.throttle = throttle;
    ctl.steer = steer;
    // Nitro nur auf der Flucht oder im knappen Wettrennen auf freier Geraden, und auch dann selten
    const racing = maxThrottle === RACE && goalDist > 35;
    if ((this.mode === 'flucht' || racing) && Math.abs(bestA) < 0.15 && c.speed > 14 && c.turbo <= 0 && Math.random() < dt * 0.12) c.startNitro();
  }

  /** Turm führen und in Stößen auf den Spieler feuern – verzögert und ungenau */
  private aimAndShoot(dt: number, dP: number) {
    const c = this.car, s = this.seen;
    const fight = (this.mode === 'kampf' || this.mode === 'wehren') && s.alive && dP < FIRE_RANGE;
    let tx: number, ty: number, tz: number;
    if (fight) {
      this.errT -= dt;
      if (this.errT <= 0) {
        this.errT = 0.6 + Math.random() * 0.6;
        const r = AIM_ERR * (0.6 + dP / 25) * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
        this.errX = Math.cos(a) * r; this.errZ = Math.sin(a) * r;
      }
      const lead = 0.2; // hält nur wenig vor
      tx = s.x + s.vx * lead + this.errX; ty = s.y + 1; tz = s.z + s.vz * lead + this.errZ;
    } else {
      tx = c.x + c.fx * 20; ty = c.y + 1; tz = c.z + c.fz * 20;
    }
    const k = 1 - Math.exp(-AIM_TURN * dt);
    if (Math.hypot(this.aim.x - c.x, this.aim.z - c.z) > 200) Object.assign(this.aim, { x: tx, y: ty, z: tz });
    this.aim.x += (tx - this.aim.x) * k; this.aim.y += (ty - this.aim.y) * k; this.aim.z += (tz - this.aim.z) * k;
    c.aimX = this.aim.x; c.aimY = this.aim.y; c.aimZ = this.aim.z;

    if (!fight || this.fightT < 0.8 || c.overheated || c.heat > 0.7) { this.fireT = 0; return; }
    // nur schießen, wenn der Turm halbwegs auf den Spieler zeigt
    const off = Math.hypot(this.aim.x - s.x, this.aim.z - s.z);
    if (this.fireT > 0) { this.fireT -= dt; this.car.ctl.fire = true; return; }
    this.pauseT -= dt;
    if (this.pauseT <= 0 && off < 6 + dP * 0.15) {
      this.fireT = BURST * (0.7 + Math.random() * 0.6);
      this.pauseT = PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]) + (this.mode === 'kampf' ? 0.4 : 0);
    }
  }

  /** lohnt sich die Kiste, statt nur zurückzuschießen? (eine Kiste ganz in der Nähe) */
  private crateWorthIt(w: NpcWorld) {
    const c = this.car;
    return w.crates.some((k) => !k.taken && this.reachable(k, w) && Math.hypot(k.x - c.x, k.z - c.z) < 30);
  }

  private reachable(k: NpcCrate, w: NpcWorld) {
    if ((this.banned.get(k) ?? 0) > w.time) return false;
    if (k.y === undefined) return true;
    const g = heightAt(k.x, k.z);
    // Kisten in Gängen unter der Erde oder hoch auf Trümmern lässt er liegen
    return k.y > g - 2.5 && k.y < g + 3;
  }

  /** nächste lohnende Kiste – auch eine, auf die der Spieler zufährt, wenn er sie noch schaffen kann */
  private pickCrate(w: NpcWorld) {
    this.thinkT = 1.2 + Math.random() * 0.6;
    const c = this.car, s = this.seen;
    let best: NpcCrate | null = null, bestCost = Infinity;
    for (const k of w.crates) {
      if (k.taken || !this.reachable(k, w)) continue;
      const dMe = Math.hypot(k.x - c.x, k.z - c.z);
      // liegt die Kiste hinter ihm, kostet das Wenden etwas
      const behind = Math.abs(wrapAngle(Math.atan2(k.x - c.x, k.z - c.z) - c.heading)) > 1.8 ? 12 : 0;
      let cost = dMe + behind + Math.abs((k.y ?? heightAt(k.x, k.z)) - c.y) * 1.5;
      if (s.alive) {
        const dP = Math.hypot(k.x - s.x, k.z - s.z);
        // der Spieler ist klar näher dran: aussichtslos, lieber eine andere
        if (dP < dMe * 0.5 && dMe > 30) cost += 90;
        // knapp: um diese Kiste lohnt es sich zu kämpfen
        else if (dP < dMe + 20 && dMe < 70) cost -= 10;
      }
      if (k === this.goalCrate) cost -= 8; // nicht ständig umentscheiden
      if (cost < bestCost) { bestCost = cost; best = k; }
    }
    if (best !== this.goalCrate) {
      this.crateT = 0;
      this.crateLimit = 10 + Math.hypot(best ? best.x - c.x : 0, best ? best.z - c.z : 0) / 7;
    }
    this.goalCrate = best;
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
    return 0;
  }
}
