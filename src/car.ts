import * as THREE from 'three';
import { MAX_PLATES, emptyPlates, plateAccelMul, plateHp, plateLoad, plateSpeedMul, type PlateStock } from './plates';
import { buildPlate } from './items3d';
import { decalCanvas, emptyTune, tuneMul, type Tune } from './tuning';
import { clamp, mesh, toon } from './render';
import { HALF, MAX_SLOPE, ceilAt, gradGround, groundAt, nearUnder, onMountainRoad } from './arena';
import { weaponDef, type WeaponId } from './weapons';
import { M, goldPaint, paintMats, buildBrummbaer, buildDuenenhai, buildKirschbock, buildKeilblitz, buildFrostkiste, buildFeuerfohlen, buildBergbulle, buildWuestenwolf, buildRostbueffel, buildSandfloh, buildZischer, type WheelRig } from './carmodels';
import { gearTops, vehicleDef, type VehicleDef, type VehicleId } from './vehicles';
import { SURFACES, surfaceFor, surfaceKind, type Surface, type SurfaceKind } from './surface';
import { ENGINE_BRAKE, ROLL, SHIFT_PULL, dragFor, motorArt, oldTop, pull, type MotorArt } from './drivetrain';
import { motorData } from './motor';
import { wallHit } from './collide';

export interface Controls {
  throttle: number; // -1..1
  steer: number;    // -1 (links) .. 1 (rechts)
  drift: boolean;
  turbo: boolean;
  jump: boolean;
  fire: boolean;
}

const G = 26; // Schwerkraft
/** Sekunden auf dem Dach, bis das Auto wieder aufgestellt wird */
export const FLIP_WAIT = 3;
/** Ab dieser Schräglage (Bogenmaß, etwa 60°) kippt das Auto beim Aufsetzen ganz aufs Dach */
const FLIP_TILT = 1.05;
const NO_CTL: Controls = { throttle: 0, steer: 0, drift: false, turbo: false, jump: false, fire: false };

// ---- Fahrphysik (Zwei-Achsen-Modell) ----
/** Längster Physikschritt (s): gerechnet wird in kleinen gleichen Schritten, unabhängig von der Bildrate */
const PHYS_DT = 1 / 240;
/** Reibwert = MU_0 + Grip-Wert des Autos × MU_K (mal Schwerkraft = größte Querbeschleunigung) */
const MU_0 = 1.9, MU_K = 0.3;
/** Lenkeinschlag der Vorderräder (Bogenmaß, etwa 41°) bei voller Lenkung für ein Auto mit steer 2,7 */
const LOCK = 0.72;
/** So schnell drehen die Vorderräder ein (Bogenmaß pro Sekunde): langsam voll, bei Tempo gemächlicher;
 *  zurück zur Mitte geht es doppelt so schnell. Mit Tastatur wirkt die Lenkung dadurch nicht ruckartig. */
const STEER_SPEED = 10, STEER_SPEED_FAST = 4, STEER_BACK = 2;
/** Lenkung nach Tempo (wie bei GTA): bei voller Lenkung dreht das Auto höchstens um Lenkwert × STEER_YAW (rad/s).
 *  Darüber nimmt der Einschlag mit dem Tempo ab, so reißt es bei hohem Tempo nicht herum. */
const STEER_YAW = 0.9;
/** Lenkhilfe: COUNTER verkleinert den Spielraum um den besten Rutschwinkel (0 = genau bis zum Grip-Maximum),
 *  COUNTER_HB = Anteil des Driftwinkels, um den die Räder mit Handbremse von selbst gegenlenken */
const COUNTER = 0.3, COUNTER_HB = 0.35;
/** Driften: so schnell (rad/s bei 90° Driftwinkel) dreht die Fahrtrichtung zur Nase hin, ohne viel Tempo zu verlieren */
const DRIFT_ALIGN = 3.2;
/** Antrieb belastet die Reifen stärker als Bremsen (Heckantrieb kann beim Gasgeben ausbrechen) */
const POWER_LOAD = 1.35;
/** Handbremse: Seitenhaftung hinten × und Bremsverzögerung (m/s²) */
const HB_GRIP = 0.48, HB_BRAKE = 2.5;
/** Wie viel vom Tempoverlust beim seitlichen Rutschen übrig bleibt (Rest wird verziehen, Driften bleibt flott) */
const SLIDE_DRAG = 0.15;
/** Hinterachse hält etwas mehr Seitenkraft als vorn: am Limit schiebt das Auto leicht, statt das Heck herumzuwerfen
 *  (Driften bleibt mit Handbremse) */
const REAR_BIAS = 1.15;
/** Stabilitätshilfe: fängt zu schnelles Eindrehen ab (1/s), mit Handbremse schwächer */
const ASSIST = 5, ASSIST_HB = 2;
/** Einlenkhilfe (1/s): bringt die Drehrate schneller auf den Wert, den die Lenkung verlangt (wie die Lenkhilfen bei GTA) */
const TURN_IN = 6;
/** Räder: so schnell drehen sie bei Überschuss-Zug hoch (Verhältnis Auto- zu Radträgheit) */
const WHEEL_J = 3;
/** Ab dieser Schräglage auf zwei Rädern (Bogenmaß, etwa 54°) rollt das Auto aufs Dach */
const TIP_FLIP = 0.95;
/** Wie schnell das Kippmoment das Auto auf zwei Räder hebt (rad/s² je Überschuss) */
const TIP_K = 12;
/** Größter Driftwinkel (Bogenmaß) ohne und mit Handbremse: darüber bremst die Hilfe das weitere Eindrehen */
const BETA_MAX = 0.3, BETA_MAX_HB = 0.9;
/** Grip-Kurve über dem Rutschwinkel: steigt bis zum besten Winkel, fällt danach weich auf slide ab */
function gripCurve(al: number, peak: number, slide: number): number {
  const x = Math.abs(al) / peak;
  const y = x < 1 ? x * (2 - x) : slide + (1 - slide) * Math.exp(-(x - 1) * 1.2);
  return al < 0 ? -y : y;
}
/** Winkel auf -PI..PI bringen */
const wrapAng = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Dauer eines Nitro-Schubs in Sekunden (leichte Autos kurz und heftig, schwere lang) */
export const nitroTime = (d: VehicleDef) => 0.5 / d.nitro.burn;
/** Drehpunkt der Waffe über dem Turm und Schwenkbereich nach unten/oben (Bogenmaß) */
export const GUN_PIVOT = 0.55;
/** Alle Autos werden um diesen Faktor größer dargestellt (Modelle sind in 1:1 gebaut) */
export const CAR_SCALE = 2.254; // 1,4 × 1,15 × 1,4
/** Höhenfaktor gegenüber dem früheren Maßstab 1,61 (für Treffer-, Ziel- und Anzeigehöhen) */
export const CAR_H = CAR_SCALE / 1.61;
let goldCache: THREE.MeshStandardMaterial | null = null;
/** Poliertes Gold mit feiner Gravur (Rankenmuster) als Rauheit und Bump */
function goldMat(): THREE.MeshStandardMaterial {
  if (goldCache) return goldCache;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#303030'; g.lineWidth = 2;
  for (let k = 0; k < 10; k++) {
    const y = k * 26 + 13;
    g.beginPath();
    for (let x = 0; x <= 256; x += 4) g.lineTo(x, y + Math.sin(x * 0.1 + k) * 7);
    g.stroke();
    for (let x = 16; x < 256; x += 32) { g.beginPath(); g.arc(x, y + Math.sin(x * 0.1 + k) * 7 - 6, 5, 0, Math.PI * 1.5); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  goldCache = new THREE.MeshStandardMaterial({ color: 0xe2b23a, metalness: 1, roughness: 0.22, roughnessMap: t, bumpMap: t, bumpScale: 0.6, emissive: 0x2a1c00 });
  return goldCache;
}
export const PITCH_MIN = -0.6;  // etwa 35° nach unten
export const PITCH_MAX = 1.25;  // etwa 72° nach oben
const JUMP_CD = 0.2; // Mindestpause zwischen zwei Sprüngen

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
  /** angeschraubte Panzerplatten (nur beim eigenen Auto) */
  plates: PlateStock = emptyPlates();
  /** KI-Fahrer (Army Truck) */
  npc = false;
  private plateGroup = new THREE.Group();
  heat = 0; overheated = false;
  turbo = 0; // Rest des laufenden Nitro-Schubs (1 = gerade gezündet, 0 = aus)
  weapon: WeaponId | null = null;
  fireCd = 0;
  alive = true; respawnT = 0; invuln = 0;
  /** Nanobot-Reparatur: verbleibende Reparaturzeit und Abklingzeit (Sekunden) */
  repairT = 0; repairCd = 0;
  deaths = 0;
  aimX = 0; aimY = 0; aimZ = 0;
  grounded = true;
  drifting = false;
  boosting = false;
  /** Federung (alle Autos): Karosserie federt, Räder bleiben am Boden. travel = sichtbarer Federweg */
  travel = 0;
  suspOff = 0;
  suspVel = 0;
  droop = 0;
  /** Nicken: Bremsen drückt die Nase in die Federn, Gasgeben lässt das Heck einsinken */
  pitch = 0;
  pitchVel = 0;
  private accF = 0;
  private crestCd = 0;
  /** Drehung in der Luft (Rollen um die Längsachse, Kippen über die Nase) und Drehgeschwindigkeit */
  airRoll = 0; airPitch = 0;
  airRollVel = 0; airPitchVel = 0;
  private wasGrounded = true;
  /** Überschlagen: liegt auf dem Dach, flipT = Sekunden bis zum Zurücksetzen */
  flipped = false;
  flipT = 0;
  private stuckT = 0;
  flippedNow = false; // gerade aufs Dach gefallen (für Sound), wird vom Spiel zurückgesetzt
  flipSide = 1;
  private visRoll = 0; private visPitch = 0;
  private roofH = 2; private halfW = 1; private halfL = 2;
  /** Wie lange schon gedriftet wird (0..1): je länger, desto mehr Tempo geht verloren */
  driftLoad = 0;
  private prevFwd = 0;
  private wheelBaseY: number[] = [];
  private wheelX: number[] = [];
  private wheelZ: number[] = [];
  wasBoosting = false; // für den Zündsound des Nitros
  landing = 0;   // Aufprallstärke der letzten Landung (für Sound), wird vom Spiel zurückgesetzt
  jumped = false; // gerade abgesprungen (für Sound), wird vom Spiel zurückgesetzt
  private jumpHeld = false;
  private jumpCd = 0;
  private airJumpsLeft = 0;
  smokeT = 0;
  fwdSpeed = 0;
  /** Getriebe: aktueller Gang (0 = erster) und Schaltpause */
  gear = 0;
  shiftT = 0;
  gearTop: number[] = [];
  latSpeed = 0;
  wheelSpin = 0;
  /** Alte Fahrphysik (vor dem Zwei-Achsen-Modell), im Menü umschaltbar */
  static classic = false;
  /** Drehrate um die Hochachse (rad/s, links positiv) und Lenkwinkel der Vorderräder (links positiv) */
  yawRate = 0;
  steerAng = 0;
  /** Querbeschleunigung (links positiv, geglättet) für das Wanken der Karosserie */
  latAcc = 0;
  /** Längsbeschleunigung (geglättet) für die Gewichtsverlagerung */
  private axF = 0;
  /** Untergrund unter dem Auto */
  surface: SurfaceKind = 'sand';
  private surf: Surface = SURFACES.sand;
  /** wird hier gerechnet (eigenes Auto, KI); Mitspieler kommen nur als Positionen aus dem Netz */
  private simulated = false;
  /** Fahrwerk in Weltgröße: Abstand Mitte–Vorderachse und Mitte–Hinterachse, Drehträgheit pro Masse (m²) */
  private geoA = 3; private geoB = 3; private geoK2 = 10;
  /** Wanken der Karosserie (Feder-Dämpfer) */
  private rollVis = 0; private rollVel = 0;
  /** Antrieb: Motorart, Schaltzeit, Hochdrehen (aus dem Motorprofil), Raddrehzahl der angetriebenen Räder (m/s am Reifen) */
  private art: MotorArt = 'normal';
  private shiftTime = 0.22; private revRate = 1;
  wheelW = 0;
  /** Motordrehzahl 0..1 (Leerlauf bis Begrenzer) für den Motorsound */
  engineN = 0;
  /** Durchdrehen der Antriebsräder 0..1 und Burnout (Handbremse + Gas im Stand) */
  slip = 0; burnout = false;
  private gtS: number[] = []; private gtB: number[] = [];
  /** Luftwiderstand (1/m), geeicht aufs Höchsttempo */
  private dragC = 0;
  /** Untergrund je Achse und Rollwiderstand links/rechts (aus den vier Radpunkten) */
  private surfF: Surface = SURFACES.sand; private surfR: Surface = SURFACES.sand;
  private dragL = 0; private dragR = 0;
  /** Hang: cos der Neigung, Steigung in Fahrtrichtung (bergauf positiv), Querneigung (links höher positiv) */
  private slopeCos = 1; private slopeAlong = 0; private slopeSide = 0;
  /** Radlast durch die Federung (1 = normal, Kuppe leichter, Senke schwerer) */
  loadF = 1;
  /** Kippen auf zwei Rädern (positiv = nach rechts) und Kippgrenze, Reibwert aus dem letzten Schritt */
  tipRoll = 0; tipVel = 0;
  private aTip = 100; private muC = 4;
  /** Optisches Einsinken in Sand und Schlamm */
  private sinkVis = 0;
  /** Radumdrehungen: angetriebene Räder und Hinterräder (blockieren mit Handbremse) */
  private spinDrive = 0; private spinRear = 0;
  /** Schaden je Zone (0..1): vorn, hinten, links, rechts; platte Reifen (vorn links, vorn rechts, hinten links, hinten rechts) */
  zone = { f: 0, h: 0, l: 0, r: 0 };
  flat = [false, false, false, false];
  /** Motor stottert (Sekunden), bei wenig Lebenspunkten */
  misfire = 0; private misfireCd = 2;
  /** Wie stark Schaden aufs Fahren wirkt (Einstellung: aus 0, leicht 0,5, voll 1) */
  static damageFx = 0.5;
  /** halbe Länge und Breite der Karosserie (für Zusammenstöße) */
  get halfLen() { return this.halfL; }
  get halfWid() { return this.halfW; }
  /** Drehträgheit um die Hochachse (Masse × m²) */
  get inertia() { return this.mass * this.geoK2; }
  /** Weltposition eines Rads (0 vorn links, 1 vorn rechts, 2 hinten links, 3 hinten rechts) */
  wheelPos(i: number): [number, number] {
    const lz = i < 2 ? this.geoA : -this.geoB, lx = (i % 2 === 0 ? 1 : -1) * this.halfW * 0.8;
    return [this.x + this.fx * lz + this.fz * lx, this.z + this.fz * lz - this.fx * lx];
  }
  /** Treffer an einer Stelle: die Zone (vorn, hinten, links, rechts) bekommt Schaden fürs Fahrverhalten */
  hitZone(px: number, pz: number, amount: number) {
    if (Car.damageFx <= 0 || amount <= 0) return;
    const dx = px - this.x, dz = pz - this.z;
    const lo = dx * this.fx + dz * this.fz, la = dx * this.fz - dz * this.fx;
    const k = amount / Math.max(this.maxHp, 1) * 1.5;
    const z = this.zone;
    if (Math.abs(lo) / this.halfL > Math.abs(la) / this.halfW) { if (lo > 0) z.f = Math.min(1, z.f + k); else z.h = Math.min(1, z.h + k); }
    else if (la > 0) z.l = Math.min(1, z.l + k); else z.r = Math.min(1, z.r + k);
  }
  /** Explosion direkt am Rad: der nächste Reifen ist platt */
  puncture(px: number, pz: number) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < 4; i++) { const [x, z] = this.wheelPos(i); const dd = (x - px) ** 2 + (z - pz) ** 2; if (dd < bd) { bd = dd; best = i; } }
    this.flat[best] = true;
  }
  /** Reparatur: alles heil (ganz) oder Schaden halbiert (teilweise geflickt) */
  repairDamage(full = true) {
    const z = this.zone;
    if (full) { z.f = z.h = z.l = z.r = 0; this.flat = [false, false, false, false]; }
    else { z.f /= 2; z.h /= 2; z.l /= 2; z.r /= 2; }
  }
  /** Seitlicher Stoß (Zusammenstoß, Rempler): bringt das Auto etwas auf zwei Räder; dvLat = Tempoänderung nach links */
  kickTip(dvLat: number) {
    if (!this.grounded || this.flipped || Car.classic) return;
    this.tipVel -= dvLat * 0.15 / this.def.fw.kipp;
  }
  private up = new THREE.Vector3(0, 1, 0);
  private tmpQ = new THREE.Quaternion();
  private tmpM = new THREE.Matrix4();
  ctl: Controls = { throttle: 0, steer: 0, drift: false, turbo: false, jump: false, fire: false };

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
  /** Höhe des Waffen-Drehpunkts (um ihn kippt das Rohr nach oben/unten) */
  get pivotY() { return this.y + this.turretY + GUN_PIVOT * CAR_SCALE; }
  /** Vertikaler Zielwinkel in Bogenmaß (positiv = nach oben), begrenzt auf den Schwenkbereich der Waffe */
  get aimPitch() {
    const tx = this.x + this.fx * this.turretZ, tz = this.z + this.fz * this.turretZ;
    const d = Math.hypot(this.aimX - tx, this.aimZ - tz);
    return clamp(Math.atan2(this.aimY - this.pivotY, Math.max(d, 2)), PITCH_MIN, PITCH_MAX);
  }
  private shownPitch = 0;
  get color() { return this.def.color; }

  /** Panzerplatten setzen: Lebenspunkte und Gewicht neu berechnen, angeschlagene Panzerung bleibt anteilig */
  setPlates(p: PlateStock) {
    const frac = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.plates = { ...p };
    this.maxHp = this.def.maxHp + plateHp(this.plates);
    this.mass = this.def.mass * (1 + plateLoad(this.plates));
    this.hp = Math.max(1, Math.round(this.maxHp * frac));
    this.updatePlateVisual();
  }

  /** Tuning dieses Autos (Motor, Reifen, Federung, Lack, Aufkleber) */
  tune: Tune = emptyTune();
  private tm = tuneMul(undefined);
  setTune(t: Tune | undefined) {
    this.tune = { ...emptyTune(), ...t };
    this.tm = tuneMul(this.tune);
    this.updateLook();
  }
  updatePlateVisual() { this.updateLook(); }

  /**
   * Aussehen nach Platten und Tuning: Platten werden an feste Plätze (Seiten, Bug, Heck) auf die Blechfläche
   * geschraubt, die ein Strahl von außen findet. Gold-Platten zuerst. Bei 10 Gold-Platten glänzt der Lack golden,
   * sonst gilt die gekaufte Lackfarbe. Aufkleber sitzen auf beiden Seiten (Rennstreifen oben über Haube und Dach).
   */
  updateLook() {
    this.plateGroup.removeFromParent();
    this.plateGroup = new THREE.Group();
    const goldAll = this.plates.gold >= MAX_PLATES;
    const color = this.tune.color;
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.origMat) { m.material = m.userData.origMat; delete m.userData.origMat; }
      if (Array.isArray(m.material) || !paintMats.has(m.material)) return;
      if (goldAll) { m.userData.origMat = m.material; m.material = goldPaint(); }
      else if (color !== null) { m.userData.origMat = m.material; m.material = M.paint(color); }
    });
    const kinds: ('gold' | 'silber')[] = [...Array(this.plates.gold).fill('gold'), ...Array(this.plates.silber).fill('silber')].slice(0, MAX_PLATES);
    const decal = this.tune.decal;
    if (!kinds.length && !decal) return;
    this.group.updateWorldMatrix(true, true);
    const skip = new Set<THREE.Object3D>();
    for (const w of this.wheels) w.steer.traverse((o) => skip.add(o));
    this.turret.traverse((o) => skip.add(o));
    const targets: THREE.Mesh[] = [];
    const paintTargets: THREE.Mesh[] = [];
    const inv = this.body.matrixWorld.clone().invert();
    const box = new THREE.Box3(), tmp = new THREE.Box3(), rel = new THREE.Matrix4();
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || skip.has(m) || !m.visible) return;
      const mt = m.material as THREE.Material;
      if (Array.isArray(mt) || mt.transparent) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox!).applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
      box.union(tmp);
      // dünne Teile (Rohre, Schnorchel, Antennen) taugen nicht als Fläche
      const sz = tmp.getSize(new THREE.Vector3()), dims = [sz.x, sz.y, sz.z].sort((a, b) => a - b);
      if (dims[1] > 0.35) targets.push(m);
      // Platten nur auf lackiertes Blech (nicht auf Stoßstange, Ersatzrad oder Rahmen darunter)
      if (dims[1] > 0.35 && paintMats.has((m.userData.origMat ?? m.material) as THREE.Material)) paintTargets.push(m);
    });
    if (box.isEmpty()) return;
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const hl = (box.max.z - box.min.z) / 2, hw = (box.max.x - box.min.x) / 2;
    const yMid = box.min.y + (box.max.y - box.min.y) * 0.4;
    const yLow = box.min.y + (box.max.y - box.min.y) * 0.32;
    const ray = new THREE.Raycaster();
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    /** Strahl im Auto-Raum, gibt Punkt und Flächennormale im Auto-Raum zurück */
    const cast = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, list = targets) => {
      o.set(ox, oy, oz).applyMatrix4(this.body.matrixWorld);
      d.set(dx, dy, dz).transformDirection(this.body.matrixWorld);
      ray.set(o, d);
      const hit = ray.intersectObjects(list, false)[0];
      if (!hit || !hit.face) return null;
      const p = this.body.worldToLocal(hit.point.clone());
      nm.getNormalMatrix(rel.multiplyMatrices(inv, hit.object.matrixWorld));
      const n = hit.face.normal.clone().applyMatrix3(nm).normalize();
      return { p, n };
    };
    const Z = new THREE.Vector3(0, 0, 1);
    this.body.add(this.plateGroup);

    // Platten: [Ursprung x, y, z, Richtung x, z, Breite, Höhe]
    // Größe passend zum Blech: Seitenplatten gut ein Drittel der Wagenlänge, Front-/Heckplatten ein gutes Viertel der Breite
    const side = (s: number, k: number): number[] => [cx + s * (hw + 3), yMid, cz + k * hl, -s, 0, Math.min(1.2, hl * 0.36), 0.55];
    const end = (s: number, x: number): number[] => [cx + x * hw * 0.8, yMid, cz + s * (hl + 3), 0, -s, Math.min(0.75, hw * 0.5), 0.45];
    const slots = [side(-1, 0), side(1, 0), side(-1, -0.42), side(1, -0.42), end(1, -0.35), end(1, 0.35), end(-1, -0.35), end(-1, 0.35), side(-1, 0.42), side(1, 0.42)];
    kinds.forEach((kind, i) => {
      const [ox, oy, oz, dx, dz, w, h] = slots[i];
      // erst auf dem Lack suchen, dann etwas höher, dann auf irgendeinem Blechteil
      const hit = cast(ox, oy, oz, dx, 0, dz, paintTargets.length ? paintTargets : targets)
        ?? cast(ox, oy + (box.max.y - box.min.y) * 0.15, oz, dx, 0, dz, paintTargets.length ? paintTargets : targets)
        ?? cast(ox, oy, oz, dx, 0, dz);
      const n = new THREE.Vector3(), p = new THREE.Vector3();
      if (hit) {
        n.copy(hit.n); n.y *= 0.3; n.normalize(); // fast senkrecht, damit die Platte nicht aufs Dach kippt
        if (n.x * dx + n.z * dz > -0.2) n.set(-dx, 0, -dz);
        p.copy(hit.p);
      } else {
        n.set(-dx, 0, -dz);
        p.set(dx ? cx - dx * hw : ox, oy, dz ? cz - dz * hl : oz);
      }
      const plate = buildPlate(kind, w, h);
      plate.quaternion.setFromUnitVectors(Z, n);
      plate.position.copy(p).addScaledVector(n, 0.005);
      this.plateGroup.add(plate);
    });

    // Aufkleber
    if (decal) {
      const tex = new THREE.CanvasTexture(decalCanvas(decal));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
      const place = (p: THREE.Vector3, n: THREE.Vector3, w: number, h: number, flip: boolean, up?: THREE.Vector3) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        // Ebene: Vorderseite zeigt nach n, „rechts“ im Bild zeigt nach vorn (+z) bzw. nach up
        const right = up ?? new THREE.Vector3(0, 0, flip ? -1 : 1);
        const yAxis = new THREE.Vector3().crossVectors(n, right).normalize();
        const xAxis = new THREE.Vector3().crossVectors(yAxis, n).normalize();
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, n));
        m.position.copy(p).addScaledVector(n, 0.02);
        this.plateGroup.add(m);
      };
      if (decal === 'streifen') {
        // längs über Haube und Dach: mehrere Stücke, jedes auf seine Fläche gelegt
        for (let k = -0.9; k <= 0.9; k += 0.3) {
          const hit = cast(cx, box.max.y + 3, cz + k * hl, 0, -1, 0);
          if (!hit || hit.n.y < 0.5) continue;
          place(hit.p, hit.n, hl * 0.32, 0.9, false, new THREE.Vector3(0, 0, 1));
        }
      } else {
        // auf beide Seiten, lesbar (nicht auf dem Kopf), mit Drehung, Lage und Größe aus dem Tuning.
        // Passt der Aufkleber an der Stelle nicht ganz aufs Blech, wird er kleiner, bis alle Ecken auf dem Auto liegen.
        const t = this.tune;
        const rot = ((t.decalRot ?? 0) * Math.PI) / 180;
        const H = box.max.y - box.min.y;
        const zc = cz + (t.decalX ?? 0) * hl * 0.55;
        const yc = box.min.y + H * (0.45 + (t.decalY ?? 0) * 0.18);
        for (const s of [-1, 1]) {
          let w = Math.min(2.2, hl * 0.9) * (t.decalS ?? 1), h = w / 2;
          const right = new THREE.Vector3(0, Math.sin(rot) * (s > 0 ? 1 : -1), s > 0 ? -Math.cos(rot) : Math.cos(rot));
          const upv = new THREE.Vector3(0, Math.cos(rot), Math.sin(rot));
          let ok = false, hit = null as ReturnType<typeof cast>;
          for (let tries = 0; tries < 8 && !ok; tries++) {
            hit = cast(cx + s * (hw + 3), yc, zc, -s, 0, 0);
            if (!hit || hit.n.x * s < 0.3) { w *= 0.85; h *= 0.85; continue; }
            ok = true;
            for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
              const py = yc + right.y * a * w / 2 + upv.y * b * h / 2;
              const pz = zc + right.z * a * w / 2 + upv.z * b * h / 2;
              const c = cast(cx + s * (hw + 3), py, pz, -s, 0, 0);
              if (!c || c.n.x * s < 0.3 || Math.abs(c.p.x - hit.p.x) > 0.25) { ok = false; break; }
            }
            if (!ok) { w *= 0.85; h *= 0.85; }
          }
          if (!ok || !hit) continue;
          const n = new THREE.Vector3(s, 0, 0);
          place(new THREE.Vector3(hit.p.x, yc, zc), n, w, h, false, right);
        }
      }
    }
  }

  /** Chassis wechseln: Werte übernehmen und Modell neu bauen */
  setVehicle(id: VehicleId) {
    const d = vehicleDef(id);
    this.def = d;
    this.maxHp = d.maxHp + plateHp(this.plates);
    this.gearTop = gearTops(d);
    this.gtS = this.gearTop.slice(); this.gtB = this.gearTop.slice();
    this.gear = 0;
    {
      const m = motorData(id);
      this.art = motorArt(m); this.shiftTime = m.shiftTime; this.revRate = m.revRate;
    }
    this.repairDamage(true);
    this.hp = Math.min(this.hp, this.maxHp);
    this.mass = d.mass * (1 + plateLoad(this.plates));
    this.radius = d.radius * CAR_SCALE;
    this.body.clear();
    this.body.scale.setScalar(1);
    this.wheels = [];
    this.turret.clear();
    const build = id === 'frostkiste' ? buildFrostkiste : id === 'feuerfohlen' ? buildFeuerfohlen : id === 'bergbulle' ? buildBergbulle : id === 'keilblitz' ? buildKeilblitz : id === 'kirschbock' ? buildKirschbock : id === 'duenenhai' ? buildDuenenhai : id === 'wuestenwolf' ? buildWuestenwolf : id === 'sandfloh' ? buildSandfloh : id === 'brummbaer' ? buildBrummbaer : id === 'zischer' ? buildZischer : buildRostbueffel;
    const res = build(this.body, d.color);
    this.wheels = res.wheels;
    // Autos ohne eigenen Federweg: leichte federn weicher und tiefer, schwere straffer
    this.travel = res.travel ?? clamp(0.25 - d.mass * 0.05, 0.12, 0.2);
    this.wheelBaseY = this.wheels.map(w => w.steer.position.y);
    this.wheelX = this.wheels.map(w => w.steer.position.x);
    this.wheelZ = this.wheels.map(w => w.steer.position.z);
    // Maße der Karosserie (ohne Waffe): darauf liegt das Auto, wenn es auf dem Dach landet
    const bb = new THREE.Box3().setFromObject(this.body);
    if (!bb.isEmpty()) {
      this.roofH = bb.max.y * CAR_SCALE;
      this.halfW = Math.max(-bb.min.x, bb.max.x) * CAR_SCALE;
      this.halfL = Math.max(-bb.min.z, bb.max.z) * CAR_SCALE;
    }
    // Fahrwerk aus den echten Radpositionen (in Weltgröße): danach richtet sich der Wendekreis
    {
      const zs = this.wheelZ.map((z) => z * CAR_SCALE);
      const zf = zs.length ? Math.max(...zs) : 0, zr = zs.length ? Math.min(...zs) : 0;
      this.geoA = zf > 0.5 ? zf : this.halfL * 0.6;
      this.geoB = zr < -0.5 ? -zr : this.halfL * 0.6;
      // Drehträgheit eines Kastens (Länge × Breite); Motor, Achsen und Waffe sitzen eher in der Mitte,
      // deshalb deutlich weniger: das Auto dreht flott ein und wirkt trotzdem schwer
      this.geoK2 = (this.halfL ** 2 + this.halfW ** 2) / 3 * 0.38;
    }
    this.body.scale.setScalar(CAR_SCALE);
    this.suspOff = this.suspVel = this.droop = this.pitch = this.pitchVel = this.accF = 0;
    this.body.position.y = 0;
    this.turretZ = res.turretZ * CAR_SCALE; this.turretY = res.turretY * CAR_SCALE;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.3, 16), M.steel());
    base.castShadow = true;
    base.position.y = 0.1;
    this.turret.add(base);
    this.turret.position.set(0, res.turretY, res.turretZ);
    this.body.add(this.turret);
    const w = this.weapon;
    this.gun = null;
    this.setWeapon(w);
    this.updatePlateVisual();
  }

  private gun: THREE.Object3D | null = null;
  /** Gold-Waffen: runde, gefräste Formen statt Kästen, poliertes Gold mit Gravur und brünierter Stahl */
  private buildGoldGun(kind: string, add: (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, axis?: 'y' | 'z') => THREE.Mesh) {
    const gold = goldMat();
    const blued = new THREE.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.9, roughness: 0.35 });
    const lens = new THREE.MeshStandardMaterial({ color: 0x3a6a8a, metalness: 0.2, roughness: 0.05, emissive: 0x0a1a24 });
    const tube = (r1: number, r2: number, len: number, m: THREE.Material, x: number, y: number, z: number, seg = 20) => add(new THREE.CylinderGeometry(r1, r2, len, seg), m, x, y, z, 'z');
    const capsule = (r: number, len: number, m: THREE.Material, x: number, y: number, z: number) => add(new THREE.CapsuleGeometry(r, len, 6, 18), m, x, y, z, 'z');
    // runde Drehlafette
    add(new THREE.CylinderGeometry(0.36, 0.42, 0.26, 24), blued, 0, 0.3, 0);
    add(new THREE.TorusGeometry(0.38, 0.03, 8, 28), gold, 0, 0.43, 0).rotation.x = Math.PI / 2;
    if (kind === 'schrot') {
      // Doppellauf auf rundem Gehäuse, Trommelmagazin, Mündungsbremsen
      capsule(0.24, 0.55, gold, 0, 0.55, 0.0);
      for (const sx of [-0.12, 0.12]) {
        tube(0.085, 0.085, 1.5, gold, sx, 0.55, 0.75);
        for (const zz of [0.3, 0.65, 1.0, 1.3]) tube(0.1, 0.1, 0.05, blued, sx, 0.55, zz);
        tube(0.115, 0.1, 0.24, blued, sx, 0.55, 1.6);
        add(new THREE.TorusGeometry(0.1, 0.018, 6, 16), gold, sx, 0.55, 1.66);
      }
      const drum = add(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 26), gold, 0, 0.3, 0.15);
      drum.rotation.z = Math.PI / 2;
      const hub = add(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 16), blued, 0, 0.3, 0.15);
      hub.rotation.z = Math.PI / 2;
      tube(0.06, 0.06, 0.26, blued, 0, 0.82, 0.05);
      tube(0.05, 0.05, 0.02, lens, 0, 0.82, 0.19);
      capsule(0.07, 0.3, blued, 0, 0.38, -0.5); // Griffstück
    } else if (kind === 'buechse') {
      // langer kannelierter Lauf, runder Verschluss, Zielfernrohr, Zweibein
      capsule(0.16, 0.55, gold, 0, 0.55, 0.0);
      tube(0.065, 0.08, 1.9, gold, 0, 0.55, 0.95);
      for (let i = 0; i < 8; i++) tube(0.085, 0.085, 0.05, blued, 0, 0.55, 0.25 + i * 0.2);
      tube(0.12, 0.1, 0.34, blued, 0, 0.55, 2.0);
      add(new THREE.TorusGeometry(0.11, 0.02, 6, 16), gold, 0, 0.55, 2.1);
      tube(0.08, 0.08, 0.9, blued, 0, 0.84, 0.1);
      tube(0.12, 0.09, 0.18, gold, 0, 0.84, -0.38);
      tube(0.09, 0.12, 0.18, gold, 0, 0.84, 0.58);
      tube(0.1, 0.1, 0.02, lens, 0, 0.84, 0.68);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10), gold, 0, 0.7, 0.1);
      capsule(0.08, 0.35, blued, 0, 0.42, -0.5);
      for (const sx of [-1, 1]) {
        const leg = add(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8), blued, sx * 0.12, 0.33, 1.35);
        leg.rotation.z = sx * 0.4; leg.rotation.x = 0.5;
      }
    } else {
      // Raketenwerfer: zwei Bündel aus je vier runden Rohren, Halteringe, Zielsensor
      for (const sx of [-0.27, 0.27]) {
        for (const yy of [-0.11, 0.11]) for (const xx of [-0.11, 0.11]) {
          tube(0.1, 0.1, 1.4, gold, sx + xx, 0.62 + yy, 0.3);
          tube(0.075, 0.075, 0.03, blued, sx + xx, 0.62 + yy, 1.0);
        }
        for (const zz of [-0.3, 0.3, 0.9]) tube(0.27, 0.27, 0.07, blued, sx, 0.62, zz, 24);
      }
      capsule(0.06, 0.5, blued, 0, 0.62, 0.3); // Mittelträger
      add(new THREE.SphereGeometry(0.15, 20, 14), blued, 0, 0.95, 0.35);
      tube(0.07, 0.07, 0.03, lens, 0, 0.95, 0.49);
    }
  }

  /** Baut das Waffenmodell auf dem Turm passend zur ausgerüsteten Waffe */
  setWeapon(id: WeaponId | null) {
    this.weapon = id;
    if (this.gun) this.turret.remove(this.gun);
    this.gun = null;
    if (!id) return;
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, axis: 'y' | 'z' = 'y') => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y - GUN_PIVOT, z);
      if (axis === 'z') o.rotation.x = Math.PI / 2;
      o.castShadow = true;
      g.add(o);
      return o;
    };
    const kind = weaponDef(id).kind;
    if (weaponDef(id).tier === 'gold') {
      this.buildGoldGun(kind, add);
    } else {
      // Lafette mit Schutzschild
      add(new THREE.BoxGeometry(0.75, 0.3, 0.8), M.dark(), 0, 0.3, -0.05);
      if (kind === 'schrot') {
        for (const sx of [-0.12, 0.12]) {
          add(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 12), M.steel(), sx, 0.55, 0.75, 'z');
          add(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), M.dark(), sx, 0.55, 1.45, 'z');
        }
        add(new THREE.BoxGeometry(0.5, 0.36, 0.7), M.steel(), 0, 0.55, 0.05);
        add(new THREE.BoxGeometry(0.16, 0.3, 0.42), M.wood(), 0, 0.4, -0.45);
        add(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 10), M.dark(), 0, 0.33, 0.55, 'z');
      } else if (kind === 'buechse') {
        // Sandbüchse: ein langer Lauf mit Mündungsbremse, Verschluss, Zielfernrohr, Holzschaft
        add(new THREE.CylinderGeometry(0.07, 0.08, 1.9, 12), M.steel(), 0, 0.55, 0.95, 'z');
        add(new THREE.BoxGeometry(0.2, 0.16, 0.26), M.dark(), 0, 0.55, 1.95);
        add(new THREE.BoxGeometry(0.3, 0.3, 0.7), M.steel(), 0, 0.55, 0.0);
        add(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 12), M.dark(), 0, 0.8, 0.1, 'z');
        add(new THREE.BoxGeometry(0.16, 0.34, 0.5), M.wood(), 0, 0.45, -0.5);
      } else {
        for (const sx of [-0.25, 0.25]) {
          add(new THREE.BoxGeometry(0.42, 0.42, 1.4), M.matte(0x4a5a36), sx, 0.62, 0.3);
          for (const yy of [-0.1, 0.1]) for (const xx of [-0.1, 0.1]) add(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10), M.liner(), sx + xx, 0.62 + yy, 1.0, 'z');
        }
        add(new THREE.BoxGeometry(0.1, 0.2, 0.2), M.dark(), 0, 0.85, 0.5);
      }
    }
    g.position.y = GUN_PIVOT;
    this.gun = g;
    this.turret.add(g);
  }

  /** Einen Nitro-Schub zünden: kurzer Tritt nach vorn, dann Vollgas mit mehr Kraft und Tempo */
  startNitro() {
    if (this.flipped) return;
    this.turbo = 1;
    const kick = 3 + 1.5 * this.def.nitro.power;
    this.vx += this.fx * kick; this.vz += this.fz * kick;
  }

  placeAt(x: number, z: number, heading: number) {
    this.x = x; this.z = z; this.y = groundAt(x, z, (this.y || 0) + 1);
    this.vx = this.vz = this.vy = 0;
    this.heading = heading;
    this.grounded = true;
    this.wasGrounded = true;
    this.flipped = false; this.flipT = 0;
    this.airRoll = this.airPitch = this.airRollVel = this.airPitchVel = 0;
    this.visRoll = this.visPitch = 0;
    this.yawRate = this.steerAng = this.latAcc = this.axF = 0;
    this.wheelW = 0; this.gear = 0; this.shiftT = 0; this.slip = 0; this.burnout = false;
    this.tipRoll = this.tipVel = 0; this.loadF = 1; this.misfire = 0;
  }

  respawn(x: number, z: number, heading: number) {
    this.placeAt(x, z, heading);
    this.hp = this.maxHp;
    this.heat = 0; this.overheated = false;
    this.turbo = 0;
    this.alive = true;
    this.invuln = 2.5;
    this.repairT = 0;
    this.repairDamage(true);
    this.group.visible = true;
  }

  /** Stoß, der das Auto ins Trudeln bringt (z. B. Explosion): Drehgeschwindigkeit um Längs- und Querachse */
  tumble(roll: number, pitch: number) {
    if (this.flipped) return;
    this.airRollVel += roll;
    this.airPitchVel += pitch;
  }

  /** Ein Bild weiterrechnen: in gleich großen Schritten von höchstens PHYS_DT, damit das Fahren bei jeder Bildrate gleich ist */
  step(dt: number) {
    this.simulated = true;
    this.surface = surfaceKind(this.x, this.z, this.y + 1);
    this.surf = surfaceFor(this.surface, this.def.gelaende);
    if (!Car.classic) this.sampleGround();
    const n = Math.max(1, Math.ceil(dt / PHYS_DT - 1e-6));
    for (let i = 0; i < n; i++) this.stepOnce(dt / n);
  }

  /** Untergrund an den vier Rädern und Hangneigung (einmal pro Bild) */
  private sampleGround() {
    const d = this.def, fx = this.fx, fz = this.fz, sx = fz, sz = -fx;
    const zf = this.geoA, zr = -this.geoB, xw = this.halfW * 0.8, y = this.y + 1;
    const at = (lz: number, lx: number) => surfaceFor(surfaceKind(this.x + fx * lz + sx * lx, this.z + fz * lz + sz * lx, y), d.gelaende);
    const w = [at(zf, xw), at(zf, -xw), at(zr, xw), at(zr, -xw)];
    const mix = (p: Surface, q: Surface): Surface => ({ name: p.name,
      grip: (p.grip + q.grip) / 2, peak: (p.peak + q.peak) / 2, slide: (p.slide + q.slide) / 2,
      drag: (p.drag + q.drag) / 2, top: (p.top + q.top) / 2, accel: (p.accel + q.accel) / 2,
    });
    this.surfF = mix(w[0], w[1]); this.surfR = mix(w[2], w[3]);
    // platter Reifen: die Felge schleift und bremst auf ihrer Seite
    const fl = (i: number) => (this.flat[i] ? 0.6 * Car.damageFx : 0);
    this.dragL = (w[0].drag + w[2].drag) / 2 + fl(0) + fl(2);
    this.dragR = (w[1].drag + w[3].drag) / 2 + fl(1) + fl(3);
    const [gx, gz] = gradGround(this.x, this.z, y);
    this.slopeCos = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    this.slopeAlong = clamp(gx * fx + gz * fz, -1.2, 1.2);
    this.slopeSide = clamp(gx * sx + gz * sz, -1.2, 1.2);
  }

  private stepOnce(dt: number) {
    // Auf dem Dach geht nichts mehr: kein Gas, kein Lenken, kein Springen, keine Waffe
    const c = this.flipped ? NO_CTL : this.ctl;
    const d = this.def;
    const spMul = plateSpeedMul(this.plates);
    const tm = this.tm;
    let grip = d.grip * tm.grip, drag = 0.25, accel = d.accel * plateAccelMul(this.plates) * tm.accel, maxSpeed = d.maxSpeed * spMul * tm.speed, steerRate = d.steer * tm.steer;
    const vBase = maxSpeed; // ohne Nitro
    this.drifting = c.drift && this.grounded;
    if (this.drifting && Car.classic) { grip *= 0.22; steerRate *= 1.35; }
    // Nitro: ein gezündeter Schub läuft von selbst durch (Dauer je nach Auto) und gibt Vollgas
    this.boosting = this.turbo > 0;
    if (this.boosting) {
      accel *= d.nitro.power; maxSpeed = d.maxSpeed * spMul * tm.speed * d.nitro.top;
      this.turbo = Math.max(0, this.turbo - dt / nitroTime(d));
    }
    const throttle = this.boosting ? 1 : c.throttle;

    const fx = this.fx, fz = this.fz;
    let fwd = this.vx * fx + this.vz * fz;
    let lat = this.vx * fz - this.vz * fx;

    if (this.grounded && !Car.classic) {
      [fwd, lat] = this.axleStep(c, dt, throttle, accel, maxSpeed, vBase);
      this.slopeDrag(c, dt);
      if (!this.flipped) this.tipStep(dt);
    } else if (this.grounded) {
      if (throttle > 0) {
        // Drehmoment lässt zur Höchstgeschwindigkeit hin nach: man zieht länger durch die Gänge
        const torque = 1 - 0.7 * clamp(fwd / maxSpeed, 0, 1) ** 1.5;
        const shift = this.shiftT > 0 ? 0.35 : 1; // beim Schalten kurz kein Zug
        if (fwd < maxSpeed) fwd = Math.min(maxSpeed, fwd + accel * torque * shift * throttle * dt);
      } else if (throttle < 0) {
        fwd += throttle * accel * (fwd > 0 ? 1.5 : 0.6) * dt;
        fwd = Math.max(fwd, -13);
      } else {
        fwd *= Math.exp(-0.9 * dt);
      }
      if (fwd > maxSpeed) fwd *= Math.exp(-2 * dt);
      fwd *= Math.exp(-drag * dt);
      lat *= Math.exp(-grip * dt);
      // Driften kostet Tempo (Reifen rutschen quer): etwas sofort, je länger der Drift, desto mehr
      const st = Math.abs(c.steer);
      this.driftLoad = this.drifting && fwd > 8
        ? Math.min(1, this.driftLoad + (0.25 + 0.25 * st) * dt)
        : Math.max(0, this.driftLoad - 1.2 * dt);
      if (this.drifting && fwd > 8) fwd *= Math.exp(-(0.5 + 0.5 * st) * (0.1 + 0.35 * this.driftLoad) * clamp(fwd / 30, 0.3, 1.4) * dt);
      const sf = clamp(fwd / 7, -1, 1);
      this.heading -= c.steer * steerRate * sf * dt;
      const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
      this.vx = nfx * fwd + nfz * lat;
      this.vz = nfz * fwd - nfx * lat;
      this.slopeDrag(c, dt);
    } else {
      // in der Luft lässt sich das Auto leicht drehen; die Drehung vom Boden läuft langsam aus
      this.heading -= c.steer * steerRate * 0.35 * dt;
      this.yawRate *= Math.exp(-1.5 * dt);
      if (!Car.classic) {
        this.heading += this.yawRate * dt;
        // Luftwiderstand auch im Flug; der Motor dreht mit Gas frei hoch
        const kd = 1 / (1 + this.dragC * this.speed * dt);
        this.vx *= kd; this.vz *= kd;
        const gtG = this.gearTop[this.gear] * (maxSpeed / d.maxSpeed);
        const wT = throttle > 0 ? gtG * (0.6 + 0.4 * throttle) : fwd;
        this.wheelW += (wT - this.wheelW) * (1 - Math.exp(-3 * this.revRate * dt));
        this.slip = 0; this.burnout = false;
      }
      this.steerAng += clamp(-c.steer * LOCK - this.steerAng, -STEER_SPEED * dt, STEER_SPEED * dt);
    }
    if (this.flipped) this.yawRate = 0;
    if (this.flipped && this.grounded) {
      // Auf dem Dach rutscht das Auto schnell aus
      const k = Math.exp(-2.8 * dt);
      this.vx *= k; this.vz *= k;
      fwd *= k; lat *= k;
    }
    this.fwdSpeed = fwd;
    // Gang wählen (alte Physik): hoch kurz vorm Begrenzer, runter mit Abstand. Die neue schaltet in axleStep.
    if (Car.classic) {
      const gt = this.gearTop.length ? this.gearTop : (this.gearTop = gearTops(d));
      const sp = Math.abs(fwd);
      if (this.gear > gt.length - 1) this.gear = gt.length - 1;
      if (this.gear < gt.length - 1 && sp > gt[this.gear] * 0.985) { this.gear++; this.shiftT = 0.16; } // erst kurz vorm Begrenzer schalten: der Motor dreht hörbar aus
      else if (this.gear > 0 && sp < gt[this.gear - 1] * 0.55) { this.gear--; this.shiftT = 0.1; }
      this.shiftT = Math.max(0, this.shiftT - dt);
    } else {
      // Drehzahl für den Motorsound (Elektro: eine lange Übersetzung)
      const gs = maxSpeed / d.maxSpeed, gtL = this.gearTop[this.gearTop.length - 1] * gs;
      this.engineN = this.art === 'elektro' ? Math.abs(this.wheelW) / (gtL * 1.7) : Math.abs(this.wheelW) / (this.gearTop[this.gear] * gs);
      // kaputter Motor stottert ab und zu
      if (this.hp < this.maxHp * 0.25 && Car.damageFx > 0 && this.alive) {
        this.misfireCd -= dt;
        if (this.misfireCd <= 0) { this.misfire = 0.12 + Math.random() * 0.1; this.misfireCd = (0.8 + Math.random() * 1.8) / Car.damageFx; }
      }
      this.misfire = Math.max(0, this.misfire - dt);
    }
    this.latSpeed = lat;

    const ox = this.x, oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // Unterwelt: Tunnelwände und Grabenwände sind fest (der Boden dahinter liegt viel höher)
    if (nearUnder(ox, oz) || nearUnder(this.x, this.z)) {
      const yy = this.y + 1;
      const wall = (x: number, z: number) => groundAt(x, z, yy) > this.y + 1.3;
      let done = false;
      if (wall(this.x, this.z) && !wall(ox, oz) && !Car.classic) {
        // neue Physik: Wandrichtung aus dem Boden ringsum, Stoß mit Schrammen und Drehung wie an Deckungen
        const e = 1.5;
        const hx = groundAt(this.x + e, this.z, yy) - groundAt(this.x - e, this.z, yy);
        const hz = groundAt(this.x, this.z + e, yy) - groundAt(this.x, this.z - e, yy);
        const hn = Math.hypot(hx, hz);
        if (hn > 0.05) { this.x = ox; this.z = oz; wallHit(this, -hx / hn, -hz / hn); done = true; }
      }
      if (!done && wall(this.x, this.z) && !wall(ox, oz)) {
        if (!wall(this.x, oz)) { this.z = oz; this.vz *= -0.15; }
        else if (!wall(ox, this.z)) { this.x = ox; this.vx *= -0.15; }
        else { this.x = ox; this.z = oz; this.vx *= -0.15; this.vz *= -0.15; }
      }
    }
    // Randberge: zu steil zum Hochfahren, das Auto rutscht zurück
    {
      const [sx, sz] = gradGround(this.x, this.z, this.y + 1);
      const slope = Math.hypot(sx, sz);
      const maxSlope = MAX_SLOPE * this.tm.slope;
      if (slope > maxSlope) {
        const nx = sx / slope, nz = sz / slope;
        const up = this.vx * nx + this.vz * nz;
        if (up > 0) { this.vx -= up * nx * 1.3; this.vz -= up * nz * 1.3; }
        const push = (slope - maxSlope) * 6 * dt;
        this.x -= nx * push; this.z -= nz * push;
      }
    }
    const lim = HALF - 1;
    if (Math.abs(this.x) > lim) { this.x = Math.sign(this.x) * lim; this.vx *= -0.3; }
    if (Math.abs(this.z) > lim) { this.z = Math.sign(this.z) * lim; this.vz *= -0.3; }

    // Springen: ein Sprung pro Tastendruck, Höhe je nach Auto
    this.jumpCd = Math.max(0, this.jumpCd - dt);
    if (this.grounded) this.airJumpsLeft = d.airJumps;
    if (c.jump && !this.jumpHeld && this.jumpCd <= 0) {
      if (this.grounded) {
        this.vy = Math.max(this.vy, 0) + d.jump * this.tm.jump;
        this.grounded = false;
        this.jumped = true;
        this.jumpCd = JUMP_CD;
      } else if (this.airJumpsLeft > 0) {
        // Doppelsprung (nur leichte Buggys)
        this.airJumpsLeft--;
        this.vy = Math.max(this.vy, 0) + d.jump * this.tm.jump * 0.8;
        this.jumped = true;
        this.jumpCd = 0.2;
      }
    }
    this.jumpHeld = c.jump;

    // Höhe: dem Gelände folgen, über Kuppen abheben
    const gh = groundAt(this.x, this.z, this.y + 1);
    if (this.grounded) {
      const implied = (gh - this.y) / dt;
      const ballistic = this.y + (this.vy - G * dt) * dt;
      // Abheben, wenn der Boden schneller wegfällt, als die Reifen dem Gelände folgen können (Kuppe).
      // Je schneller man ist, desto weniger Kuppe reicht zum Schanzen.
      const spd = this.speed;
      // Auf den Bergstraßen klebt das Auto stärker am Boden: dort soll es nicht an jeder Kuppe abheben
      const road = onMountainRoad(this.x, this.z);
      const hold = G * clamp(1.6 - spd / 40, 0.7, 1.2) * dt * dt * (road ? 4 : 1);
      // Stufen im Boden (Kanten, Rampenenden, steile Hänge) dürfen kein riesiges Aufwärtstempo erzeugen
      const nv = clamp(implied, -30, 12);
      // Schanzen: wer schnell eine Welle hochfährt, hebt oben an der Kuppe ab, statt am Boden zu kleben
      const crestA = G * clamp((40 - spd) / 40, 0.02, 1);
      const crest = !road && this.crestCd <= 0 && spd > 24 && this.vy > 1.3 && (nv - this.vy) / dt < -crestA;
      if ((gh < ballistic - hold && spd > 12) || crest) {
        this.grounded = false;
        // Die eingefederte Federung entspannt sich an der Kuppe und schiebt das Auto zusätzlich hoch
        this.vy += Math.max(0, -this.suspOff) * 8 + clamp((spd - 24) * 0.06, 0, 1.8);
        // kein Gummiband-Sprung: Abhebetempo nach oben begrenzt
        this.vy = Math.min(this.vy, 11);
        this.vy -= G * dt;
        this.y += this.vy * dt;
      } else {
        this.y = gh;
        this.suspVel -= clamp(nv - this.vy, -6, 6) * 0.12; // Bodenwellen federn
        // Radlast: über Kuppen wird das Auto leicht, in Senken drückt es in die Federn (lange Federn glätten das)
        const aV = clamp((nv - this.vy) / dt, -1.5 * G, 1.5 * G); // Kanten und Stufen nicht als Riesenstoß werten
        this.loadF += (clamp(1 + aV / G, 0.3, 2.5) - this.loadF) * (1 - Math.exp(-(10 / d.fw.federweg) * dt));
        this.vy = nv;
      }
    } else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y <= gh) {
        this.landing = Math.max(0, -this.vy);
        this.suspVel -= Math.min(9, this.landing * 0.45); // Landung einfedern
        this.y = gh; this.vy = 0; this.grounded = true;
        this.crestCd = 0.5;
        this.loadF = 1 + Math.min(1.2, this.landing * 0.06) / d.fw.federweg;
        this.land();
      }
    }

    // Tunneldecke: oben anstoßen
    {
      const ceil = ceilAt(this.x, this.z, this.y + 1);
      if (this.y + 1.9 > ceil) { this.y = ceil - 1.9; if (this.vy > 0) this.vy = 0; }
    }
    // Abheben: Seitwärtsrutschen und Hangneigung bringen das Auto ins Rollen, schnelles Abheben kippt die Nase
    if (this.wasGrounded && !this.grounded && !this.flipped) {
      // auf zwei Rädern abgehoben: die Schräglage fliegt mit
      if (this.tipRoll !== 0) { this.airRoll += this.tipRoll; this.airRollVel += this.tipVel; this.tipRoll = this.tipVel = 0; }
      const [gx, gz] = gradGround(this.x, this.z, this.y + 1);
      const side = gx * this.fz - gz * this.fx; // Seitenneigung des Hangs
      // seitliches Kippen beim Abheben stark gedämpft (kleine Hügel werfen nicht mehr um), Nase kippt leichter: Saltos gehen eher
      this.airRollVel += clamp(lat * 0.05 + side * this.speed * 0.07, -2, 2);
      this.airPitchVel += clamp(this.speed * 0.014, 0, 0.9);
    }
    if (!this.grounded && !this.flipped) {
      this.airRoll += this.airRollVel * dt;
      this.airPitch += this.airPitchVel * dt;
      // in der Luft richtet sich das Auto seitlich von selbst wieder auf
      this.airRollVel -= wrapAng(this.airRoll) * 2.2 * dt;
      this.airRollVel *= Math.exp(-1.4 * dt);
      this.airPitchVel *= Math.exp(-0.3 * dt);
      // Geländeautos mit langen Federn (Sandfloh, Dünenhai, Bergbulle) richten auch die Nase in der Luft gerade
      if (!Car.classic && d.gelaende >= 1) this.airPitchVel -= wrapAng(this.airPitch) * 1.5 * dt;
    }
    // Explosion am Boden ohne Abheben: Drehimpuls verfällt
    if (this.grounded && !this.flipped) { this.airRollVel = this.airPitchVel = 0; }
    if (this.flipped) {
      this.flipT -= dt;
      if (this.flipT <= 0) {
        // nach der Wartezeit wieder auf die Räder stellen, an derselben Stelle
        this.placeAt(this.x, this.z, this.heading);
        this.invuln = Math.max(this.invuln, 1);
        this.suspVel = -3;
      }
    }
    this.wasGrounded = this.grounded;
    // Festgefahren (Loch, Spalt, zwischen Trümmern): wer 2,5 s Gas gibt und nicht vorankommt, wird herausgehoben
    if (!this.flipped && this.alive && c.throttle !== 0 && this.speed < 1.2 && !this.burnout) {
      this.stuckT += dt;
      if (this.stuckT > 2.5) {
        this.stuckT = 0;
        this.y += 2.5 * CAR_H; this.vy = 7; this.grounded = false;
        const dir = c.throttle > 0 ? -1 : 1; // zurück, wo man herkam
        this.vx = Math.sin(this.heading) * 6 * dir; this.vz = Math.cos(this.heading) * 6 * dir;
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt * 2);

    this.crestCd -= dt;
    this.fireCd -= dt;
    this.heat = Math.max(0, this.heat - (c.fire ? 0.28 : 0.55) * dt);
    if (this.overheated && this.heat < 0.35) this.overheated = false;
    this.invuln = Math.max(0, this.invuln - dt);
    this.wheelSpin += fwd * dt / 0.7;
    if (!Car.classic) {
      this.spinDrive += this.wheelW * dt / 0.7;
      // Handbremse blockiert die Hinterräder
      const locked = c.drift && this.grounded && !this.burnout && Math.abs(fwd) > 0.5;
      if (!locked) this.spinRear += (d.drive < 0.99 ? this.wheelW : fwd) * dt / 0.7;
    }
  }

  /** Hangabtrieb: bergab wird man schneller, bergauf langsamer */
  private slopeDrag(c: Controls, dt: number) {
    const [gx, gz] = gradGround(this.x, this.z, this.y + 1);
    // Allrad-Grip: bergauf zieht der Hang weniger stark, damit steile Dünen und Randberge erklimmbar sind
    const upK = (this.vx * gx + this.vz * gz) > 0 && c.throttle > 0 ? 0.45 : 0.75;
    this.vx -= gx * G * upK * dt;
    this.vz -= gz * G * upK * dt;
  }

  /**
   * Fahrphysik am Boden mit zwei Achsen (wie bei GTA): Jede Achse hat einen Rutschwinkel und eine Grip-Kurve,
   * das Auto hat Drehträgheit. Getriebe und Räder mit eigener Drehzahl liefern den Antrieb, Radlast
   * (Federung, Hang, Abtrieb, Querverlagerung), Antriebsart, Handbremse und Untergrund je Achse verändern
   * den Grip; Untersteuern, Übersteuern, Driften und Durchdrehen entstehen daraus von selbst.
   * Gibt Vorwärts- und Seitentempo zurück.
   */
  private axleStep(c: Controls, dt: number, throttle: number, accel: number, maxSpeed: number, vBase: number): [number, number] {
    const d = this.def, tm = this.tm, fw = d.fw;
    const sF = this.surfF, sR = this.surfR;     // Untergrund unter Vorder- und Hinterachse
    const fx = this.fx, fz = this.fz;
    const u = this.vx * fx + this.vz * fz;      // vorwärts
    const v = this.vx * fz - this.vz * fx;      // seitwärts (links positiv)
    const au = Math.abs(u), sgn = u < 0 ? -1 : 1;
    const sp = Math.hypot(u, v);
    const hb = c.drift;                          // Handbremse
    const sFd = d.drive, sRd = 1 - d.drive;      // Antriebsanteil vorn und hinten
    // wendige Autos (hoher Lenkwert) halten auch mehr Querkraft
    const mu0 = (MU_0 + d.grip * MU_K) * Math.sqrt(d.steer / 2.7) * tm.grip;
    const muC = mu0 * (sF.grip + sR.grip) / 2;
    // Radstand aus den echten Radpositionen: das Auto fährt einen Bogen um die Hinterachse, statt auf der Stelle zu drehen
    const a = this.geoA, b = this.geoB, L = a + b;
    // Panzerplatten sitzen außen an der Karosserie: das Auto dreht mit ihnen träger ein
    const k2 = this.geoK2 * (1 + 0.6 * plateLoad(this.plates));
    const hL = 0.14 + 0.04 * d.mass;                             // Schwerpunkthöhe / Radstand: Gewichtsverlagerung
    const topK = (sF.top + sR.top) / 2;
    maxSpeed *= topK; vBase *= topK;

    // ---- Radlast ----
    // Federung (über Kuppen leicht, in Senken satt), Abtrieb bei Tempo, Hangneigung. Der Grip wächst nicht ganz mit der Last mit.
    let load = (this.loadF + fw.abtrieb * 0.5 * (u / Math.max(vBase, 1)) ** 2) * this.slopeCos;
    if (d.gelaende >= 0.8) load *= 1 + 0.08 * clamp(Math.abs(this.slopeAlong) / 0.5, 0, 1); // Kletterhilfe der Geländewagen
    const gripL = Math.max(0.15, load) ** 0.85;
    // Querverlagerung: außen mehr Last, innen weniger; zusammen etwas weniger Seitenhalt, hohe Autos verlieren mehr.
    // Hebt das Auto auf zwei Räder ab, bleibt nur noch die Hälfte.
    const aTip = fw.kipp * muC * G;
    const tq = clamp(Math.abs(this.latAcc) / aTip, 0, 1);
    const latK = ((1 + tq) ** 0.85 + (1 - tq) ** 0.85) / 2 * (1 - 0.5 * clamp(Math.abs(this.tipRoll) / TIP_FLIP, 0, 1));
    const flatF = (this.flat[0] ? 0.8 : 1) * (this.flat[1] ? 0.8 : 1), flatR = (this.flat[2] ? 0.8 : 1) * (this.flat[3] ? 0.8 : 1);
    this.aTip = aTip; this.muC = muC;

    // ---- Lenkung ----
    // Bei Tempo stellen sich die Vorderräder höchstens auf den besten Rutschwinkel ein
    // (volle Lenkung = volle Haftung, kein Schieben über die Vorderräder). Rutscht das Heck,
    // zeigen die Räder dadurch von selbst in die Fahrtrichtung, also gegen (Gegenlenken).
    // Langsam etwas mehr Einschlag, damit man auch in engen Ecken wenden kann.
    const lock = LOCK * (0.6 + 0.4 * d.steer / 2.7) * tm.steer * (1 + 0.2 * (1 - clamp(au / 15, 0, 1)));
    const uu = Math.max(au, 0.5);
    // Rutschwinkel der Hinterachse: 0 beim sauberen Kurvenfahren, groß, wenn das Heck ausbricht
    const beta = Math.atan2(v - b * this.yawRate, Math.max(au, 2));
    // verzogene Spur nach seitlichen Treffern: das Auto zieht leicht zur beschädigten Seite
    const align = Car.damageFx * (this.zone.l - this.zone.r) * 0.035;
    const lockV = Math.min(lock, Math.atan(d.steer * tm.steer * STEER_YAW * L / uu));
    let want = -c.steer * lockV + align;
    if (!hb && u > 3) {
      const thF = Math.atan2(v + a * this.yawRate, uu);          // Richtung, in die die Vorderachse gerade fährt
      const pw = sF.peak * (1 - COUNTER * 0.3);
      want += (clamp(want, thF - pw, thF + pw) - want) * clamp((u - 3) / 5, 0, 1);
    } else if (hb && u > 0) {
      // Handbremse: voller Einschlag erlaubt, beim Driften lenken die Räder etwas mit dem Rutschwinkel gegen
      want += COUNTER_HB * Math.sign(beta) * Math.max(0, Math.abs(beta) - sR.peak) * clamp(au / 6, 0, 1);
    }
    want = clamp(want, -lock, lock);
    const back = Math.abs(want) < Math.abs(this.steerAng) || want * this.steerAng < 0;
    const sRate = (STEER_SPEED + (STEER_SPEED_FAST - STEER_SPEED) * clamp((au - 5) / 20, 0, 1)) * (back ? STEER_BACK : 1);
    this.steerAng += clamp(want - this.steerAng, -sRate * dt, sRate * dt);
    const dl = this.steerAng, cd = Math.cos(dl), sd = Math.sin(dl);

    // Gewichtsverlagerung: Bremsen und bergab belastet vorne, Gasgeben und bergauf hinten
    const nf = clamp(0.5 - hL * (this.axF / G + this.slopeAlong), 0.25, 0.75), nr = 1 - nf;
    const capF = mu0 * sF.grip * G * nf * gripL * latK * flatF;
    const capR = mu0 * sR.grip * G * nr * gripL * latK * flatR;

    // ---- Getriebe ----
    const gs = maxSpeed / d.maxSpeed, gb = vBase / d.maxSpeed;
    const gt = this.gtS, gtB = this.gtB, last = this.gearTop.length - 1;
    for (let i = 0; i <= last; i++) { gt[i] = this.gearTop[i] * gs; gtB[i] = this.gearTop[i] * gb; }
    const elektro = this.art === 'elektro';
    const wv = Math.abs(this.wheelW);
    if (elektro || u < -0.5) this.gear = 0;
    if (this.shiftT > 0) this.shiftT = Math.max(0, this.shiftT - dt);
    else if (!elektro && !this.burnout && u >= -0.5) {
      // hoch: bei Vollgas kurz vor dem Begrenzer, mit wenig Gas früher. Runter: mit Abstand, beim Bremsen früher,
      // Kickdown bei Vollgas, wenn der kleinere Gang noch Luft hat
      const n = wv / gt[this.gear];
      // (Diesel schalten früher, ihr Drehmoment fällt oben ab)
      const up = (throttle >= 0.9 ? 0.97 : 0.62 + 0.3 * Math.max(0, throttle)) * (this.art === 'diesel' ? 0.85 : 1);
      if (this.gear < last && n >= up && throttle >= 0 && u > 0) { this.gear++; this.shiftT = this.shiftTime * 0.7; }
      else if (this.gear > 0) {
        const nLow = wv / gt[this.gear - 1];
        // Kickdown unterhalb des Schaltpunkts, sonst schaltet das Auto hin und her
        const down = throttle < 0 && u > 0.5 ? 0.75 : throttle >= 0.95 ? up * 0.88 : 0.55;
        if (nLow < down) { this.gear--; this.shiftT = this.shiftTime * 0.35; }
      }
    }

    // ---- Antrieb und Bremse ----
    const sAcc = (sF.accel + sR.accel) / 2, sDrag = (this.dragL + this.dragR) / 2;
    // Luftwiderstand mit dem Quadrat des Tempos, so geeicht, dass das Höchsttempo bleibt wie vorher
    const accB = this.boosting ? accel / d.nitro.power : accel;
    this.dragC = dragFor(this.art, accB * sAcc, gtB, oldTop(accB * sAcc, vBase, 0.25 + sDrag), ROLL + sDrag);
    // Motorschaden (vorn, beim Heckmotor hinten) kostet Kraft, ein kaputter Motor stottert
    const engK = (1 - 0.25 * Car.damageFx * (fw.motorHinten ? this.zone.h : this.zone.f)) * (this.misfire > 0 ? 0.3 : 1);
    let D = 0, B = 0;
    const burn = hb && throttle > 0 && au < 2.5;
    this.burnout = burn;
    if (throttle > 0) {
      D = pull(this.art, accel * sAcc, gt, this.gear, wv, throttle) * throttle * engK;
      if (this.shiftT > 0) D *= SHIFT_PULL;
      if (!elektro && wv >= gt[this.gear] && !burn) D = 0;     // Begrenzer
    } else if (throttle < 0) {
      if (u > 0.5) B = throttle * accel * 1.5;
      else if (u > -0.3 * vBase) D = throttle * accel * 0.6 * engK; // rückwärts
    }

    // Räder mit eigener Drehzahl: greifen sie, liefern sie den Zug; ist der Zug größer als der Grip, drehen sie durch.
    // Wie bei GTA drehen sie bei kleinem Tempo leichter durch (je Auto: schlupf), in Kurven hilft die Sperre.
    const kp = sF.peak * sFd + sR.peak * sRd;
    const slideL = 0.5 + 0.5 * (sF.slide * sFd + sR.slide * sRd);
    const base = Math.max(au, 3);
    const lockK = 1 - (1 - fw.sperre) * clamp(Math.abs(this.latAcc) / (muC * G), 0, 1) * 0.5;
    const lowK = 1 / (1 + fw.schlupf * 3 * clamp(1 - au / 10, 0, 1));
    const CF = capF * lockK * lowK, CR = capR * lockK * lowK;
    // Allrad: dreht eine Achse durch, wandert ein Teil der Kraft zur anderen (bis 25 %)
    const C = sFd < 0.01 ? CR : sRd < 0.01 ? CF : Math.min(CF + CR, 1.25 * Math.min(CF / sFd, CR / sRd));
    let Fx = 0;
    let kap = (this.wheelW - u) / base;
    if (burn) {
      // Burnout: die Bremse hält das Auto, die Antriebsräder drehen bis zum Begrenzer hoch
      this.wheelW = Math.min(gt[0], this.wheelW + Math.max(D, 0) * 3 * WHEEL_J * dt);
    } else if (D > 0 || (kap > kp && u >= 0)) {
      if (kap <= kp) {
        if (D <= C) { Fx = D; this.wheelW = u + kp * (1 - Math.sqrt(Math.max(0, 1 - Fx / C))) * base; }
        else { Fx = C; this.wheelW = u + kp * base + (D - C) * WHEEL_J * dt; }
      } else {
        Fx = C * gripCurve(kap, kp, slideL);
        if (kap > kp + fw.schlupf * 0.5) D = Math.min(D, Fx * 0.9);   // Traktionskontrolle nimmt Gas weg
        this.wheelW = Math.max(u, this.wheelW + (D - Fx) * WHEEL_J * dt);
      }
    } else {
      Fx = D;              // rückwärts oder ohne Gas: die Räder rollen mit
      this.wheelW = u;
    }
    kap = (this.wheelW - u) / base;
    this.slip = burn ? 1 : clamp((kap - kp) / 0.4, 0, 1);

    let fxF = Fx * sFd, fxR = Fx * sRd;
    if (fxR > capR) { fxF = Math.min(capF, fxF + fxR - capR); fxR = capR; }
    if (fxF > capF) { fxR = Math.min(capR, fxR + fxF - capF); fxF = capF; }
    // Bremse nach Achslast verteilt, mit ABS: knapp unter der Haftgrenze, die Räder blockieren nicht und man kann weiter lenken
    fxF += clamp(B * nf, -capF * 0.98, 0);
    fxR += clamp(B * nr, -capR * 0.98, 0);
    if (hb && au > 0.5 && !burn) fxR -= sgn * HB_BRAKE; // blockierte Hinterräder
    // Mehr Zug, als die Reifen tragen: für die Seitenführung bleibt weniger (Reibkreis)
    fxF = clamp(fxF, -capF, capF); fxR = clamp(fxR, -capR, capR);
    const pk = Fx > 0 ? POWER_LOAD : 1;
    let latF = Math.sqrt(Math.max(0.1 * capF * capF, capF * capF - (fxF * pk) ** 2));
    let latR = Math.sqrt(Math.max(0.1 * capR * capR, capR * capR - (fxR * pk) ** 2));
    // durchdrehende Räder verlieren Seitenhalt: beim Hecktriebler kommt das Heck
    const lose = 0.45 * this.slip;
    if (sFd > 0.01) latF *= 1 - lose * sFd;
    if (sRd > 0.01) latR *= 1 - lose * sRd;
    latR *= hb ? REAR_BIAS * HB_GRIP : REAR_BIAS;

    // Seitenkräfte der Achsen aus ihren Rutschwinkeln
    const r = this.yawRate;
    const vf = v + a * r, vr = v - b * r;
    const alF = Math.atan2(vf, uu) - sgn * dl;
    const alR = Math.atan2(vr, uu);
    let fyF = -latF * gripCurve(alF, sF.peak, sF.slide);
    let fyR = -latR * gripCurve(alR, hb ? sR.peak * 1.3 : sR.peak, hb ? sR.slide * 0.8 : sR.slide);
    // Gegen Überschwingen: in einem Schritt höchstens die Hälfte des seitlichen Rutschens wegnehmen
    const wF = Math.abs(cd * vf - sd * u), wR = Math.abs(vr);
    const limF = 0.5 * wF / (dt * (1 + a * a / k2)), limR = 0.5 * wR / (dt * (1 + b * b / k2));
    fyF = clamp(fyF, -limF, limF); fyR = clamp(fyR, -limR, limR);

    // Rollwiderstand, Luft und Motorbremse (im kleinen Gang bremst der Motor stärker)
    let rollAcc = -(ROLL + sDrag) * u - this.dragC * u * au;
    if (throttle === 0) rollAcc -= u > 0.5 ? ENGINE_BRAKE * u * (elektro ? 1.2 : Math.sqrt(gt[last] / gt[this.gear])) : 0.9 * u;

    let axC = fxF * cd - fyF * sd + fxR + rollAcc;
    let ayC = fxF * sd + fyF * cd + fyR;
    let yawAcc = (a * (fyF * cd + fxF * sd) - b * fyR) / k2;
    // Untergrund links und rechts verschieden (Sand neben der Straße, platter Reifen): die bremsendere Seite zieht
    yawAcc += (this.dragL - this.dragR) * u * 0.5 * this.halfW * 0.8 / k2;
    // Seitlich rutschende Reifen bremsen: nur ein Teil davon wirkt, damit Drifts flott bleiben
    if (sp > 1) {
      const along = ((-fyF * sd) * u + (fyF * cd + fyR) * v) / sp;
      if (along < 0) { axC -= (u / sp) * along * (1 - SLIDE_DRAG); ayC -= (v / sp) * along * (1 - SLIDE_DRAG); }
    }

    // Weiterrechnen in Weltkoordinaten (die Drehung des Autos ist damit von selbst berücksichtigt)
    this.vx += (fx * axC + fz * ayC) * dt;
    this.vz += (fz * axC - fx * ayC) * dt;
    let nu = this.vx * fx + this.vz * fz, nv = this.vx * fz - this.vz * fx;
    if (B < 0 && nu < 0) nu = 0; // Bremsen hält an, fährt aber nicht rückwärts
    // Driften: die Fahrtrichtung folgt der Nase (wie im Arcade-Rennspiel), das Tempo bleibt größtenteils erhalten
    if (nu > 3 && (hb || Math.abs(beta) > 1.5 * sR.peak)) {
      // Ziel ist die Richtung, in der die Hinterachse nicht mehr rutscht; das Tempo bleibt gleich
      const spd = Math.hypot(nu, nv);
      const phi = Math.atan2(nv, nu), phiT = Math.asin(clamp(b * r / spd, -0.9, 0.9));
      const bNow = phi - phiT;
      const th = Math.sign(bNow) * Math.min(Math.abs(bNow), DRIFT_ALIGN * (hb ? 1.4 : 0.5) * Math.abs(Math.sin(bNow)) * dt);
      const cs = Math.cos(th), sn = Math.sin(th);
      [nu, nv] = [nu * cs + nv * sn, nv * cs - nu * sn];
    }
    let nr2 = r + yawAcc * dt;
    // Langsam: Reifen rollen einfach in Lenkrichtung (sonst zittert das Modell bei Schritttempo)
    const kS = clamp((sp - 1) / 4, 0, 1);
    const rKin = u * Math.tan(dl) / L;
    if (kS < 1) {
      nr2 = rKin + (nr2 - rKin) * kS;
      // die Hinterräder rutschen nicht seitlich: die Mitte schwenkt um die Hinterachse mit
      nv = b * nr2 + (nv - b * nr2) * Math.exp(-14 * dt * (1 - kS));
    }
    // Stabilitätshilfe: dreht das Auto deutlich schneller ein, als es die Lenkung will, wird das sanft abgefangen
    if (sp > 5) {
      const rLim = muC * G * gripL / sp;
      // Einlenkhilfe: die Drehung baut sich schneller auf, bis zu dem, was Lenkeinschlag und Grip zulassen
      const rIn = clamp(u * Math.tan(this.steerAng) / L, -rLim, rLim);
      if (!hb && u > 3 && rIn * nr2 >= 0 && Math.abs(nr2) < Math.abs(rIn)) nr2 += (rIn - nr2) * (1 - Math.exp(-TURN_IN * dt));
      const ex = nr2 - clamp(rKin, -rLim, rLim);
      const free = hb ? 0.5 + 0.4 * rLim : 0.25;
      if (Math.abs(ex) > free) nr2 -= (ex - Math.sign(ex) * free) * (1 - Math.exp(-(hb ? ASSIST_HB : ASSIST) * dt));
      // Driftwinkel begrenzen: dreht das Heck zu weit heraus, wird das weitere Eindrehen kräftig gebremst
      const bMax = hb ? BETA_MAX_HB : BETA_MAX;
      if (Math.abs(beta) > bMax && nr2 * beta < 0) nr2 *= Math.exp(-60 * (Math.abs(beta) - bMax) * dt);
    }
    if (burn) {
      // Burnout: das Auto steht, nur die Antriebsräder drehen
      const k = Math.exp(-10 * dt);
      nu *= k; nv *= k; nr2 *= k;
    }
    this.vx = fx * nu + fz * nv;
    this.vz = fz * nu - fx * nv;
    this.yawRate = nr2;
    this.heading += nr2 * dt;

    const k = 1 - Math.exp(-12 * dt);
    this.axF += (axC - this.axF) * k;
    this.latAcc += (ayC - this.latAcc) * k;
    this.driftLoad = 0;
    this.drifting = hb || (Math.abs(beta) > 0.3 && sp > 8) || this.slip > 0.3;
    return [nu, nv];
  }

  /** Kippen über die äußeren Räder: Querkraft in der Kurve und Hangneigung gegen die Kippreserve des Autos */
  private tipStep(dt: number) {
    const fw = this.def.fw;
    // positiv = nach rechts kippen (wie die Karosserie-Neigung). R = 1 heißt: Kippmoment und Standfestigkeit halten sich die Waage.
    const R = this.latAcc / Math.max(this.aTip, 1) + this.slopeSide / (0.9 * fw.kipp);
    if (this.tipRoll === 0) {
      if (Math.abs(R) > 1) this.tipVel += Math.sign(R) * (Math.abs(R) - 1) * TIP_K * dt;
    } else {
      // Standfestigkeit nimmt ab, je weiter das Auto schon auf zwei Rädern steht; etwas Kipp-Schutz (×1,15) wie die Aufrichthilfe bei GTA
      const s = Math.sign(this.tipRoll);
      const hold = 1.15 * (1 - Math.abs(this.tipRoll) / TIP_FLIP);
      this.tipVel += s * (R * s - hold) * TIP_K * dt;
    }
    this.tipVel *= Math.exp(-1.5 * dt);
    const prev = this.tipRoll;
    this.tipRoll += this.tipVel * dt;
    if (prev * this.tipRoll < 0 || (prev !== 0 && this.tipRoll === 0)) {
      // wieder auf allen Rädern: Federung fängt den Aufschlag
      this.suspVel -= Math.min(4, Math.abs(this.tipVel) * 2);
      this.tipRoll = 0; this.tipVel = 0;
    }
    if (Math.abs(this.tipRoll) > TIP_FLIP) {
      // über den Kipppunkt: das Auto rollt aufs Dach
      this.flipped = true;
      this.flippedNow = true;
      this.flipT = FLIP_WAIT;
      this.turbo = 0;
      this.flipSide = Math.sign(this.tipRoll);
      this.airRoll = this.tipRoll;
      this.vx *= 0.55; this.vz *= 0.55;
      this.tipRoll = this.tipVel = 0;
    }
  }

  /** Aufsetzen: zu schief gelandet = Überschlag aufs Dach, sonst fängt die Federung das Auto ab */
  private land() {
    if (this.flipped) return;
    const r = wrapAng(this.airRoll), p = wrapAng(this.airPitch);
    // seitlich verzeiht die Landung mehr, und ein fast fertiger Salto landet noch auf den Rädern
    if (Math.abs(r) > FLIP_TILT * 1.3 || Math.abs(p) > FLIP_TILT * 1.6) {
      this.flipped = true;
      this.flippedNow = true;
      this.flipT = FLIP_WAIT;
      this.turbo = 0; // Nitro geht aus
      this.flipSide = Math.abs(r) >= Math.abs(p) * 0.77 ? Math.sign(r || 1) : 0;
      // Überschlag frisst Tempo
      this.vx *= 0.55; this.vz *= 0.55;
    } else {
      // schief gelandet, aber noch auf den Rädern: kräftig einfedern
      this.suspVel -= (Math.abs(r) + Math.abs(p)) * 6;
      if (!Car.classic) {
        // neue Physik: erst setzen die Räder auf der tiefen Seite auf, das Auto schaukelt auf zwei Rädern nach
        this.tipRoll = r * 0.45; this.tipVel = this.airRollVel * 0.3;
        this.pitchVel += p * 8;
        // quer gelandet: die Reifen radieren Tempo ab
        const sp = this.speed;
        if (sp > 3 && this.landing > 6) {
          const s = Math.abs(Math.sin(Math.atan2(this.vx, this.vz) - this.heading));
          const k = 1 - 0.15 * Math.min(1, s * 1.5);
          this.vx *= k; this.vz *= k;
        }
      }
    }
    this.airRoll = r; this.airPitch = p;
    this.airRollVel = this.airPitchVel = 0;
    if (!this.flipped) { this.airRoll = this.airPitch = 0; }
  }

  syncVisual(time: number, dt: number) {
    this.group.position.set(this.x, this.y, this.z);
    // Fahrzeug an den Hang anlegen
    const [gx, gz] = gradGround(this.x, this.z, this.y + 1);
    let n = this.grounded ? new THREE.Vector3(-gx, 1, -gz).normalize() : this.up.set(0, 1, 0);
    if (this.grounded && !this.flipped && !Car.classic) {
      // Neue Physik: das Auto liegt auf seinen vier Rädern auf (Rampen, Kanten, Kraterränder, Bordsteine)
      const fx = this.fx, fz = this.fz, sx = fz, sz = -fx;
      const zf = this.geoA, zr = -this.geoB, xw = this.halfW * 0.8;
      const hc = this.y;
      const h = (lz: number, lx: number) => {
        const g = groundAt(this.x + fx * lz + sx * lx, this.z + fz * lz + sz * lx, hc + 1.5);
        return Math.abs(g - hc) > 2.5 ? hc : g; // Tunnelwände und Abbruchkanten nicht mitnehmen
      };
      const hFL = h(zf, xw), hFR = h(zf, -xw), hRL = h(zr, xw), hRR = h(zr, -xw);
      const dF = ((hFL + hFR) - (hRL + hRR)) / 2 / (zf - zr);
      const dS = ((hFL + hRL) - (hFR + hRR)) / 2 / (2 * xw);
      n = new THREE.Vector3(-(dF * fx + dS * sx), 1, -(dF * fz + dS * sz)).normalize();
      // liegt die Mitte in einer Mulde, tragen die Räder das Auto
      this.group.position.y += clamp((hFL + hFR + hRL + hRR) / 4 - hc, 0, 1.2);
      // in Schlamm und tiefem Sand sinkt das Auto etwas ein (Geländewagen kaum)
      const sink = (this.surface === 'schlamm' ? 0.35 : this.surface === 'sand' ? 0.1 : 0) * (1 - 0.7 * this.def.gelaende);
      this.sinkVis += (sink - this.sinkVis) * (1 - Math.exp(-3 * dt));
      this.group.position.y -= this.sinkVis;
    }
    const f = new THREE.Vector3(this.fx, 0, this.fz);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const r = new THREE.Vector3().crossVectors(n, f);
    this.tmpM.makeBasis(r, n, f);
    this.tmpQ.setFromRotationMatrix(this.tmpM);
    this.group.quaternion.slerp(this.tmpQ, 1 - Math.exp(-14 * dt));
    this.turret.rotation.y = this.aimAngle - this.heading;
    // Rohr weich nach oben/unten schwenken
    this.shownPitch += (this.aimPitch - this.shownPitch) * (1 - Math.exp(-18 * dt));
    if (this.gun) this.gun.rotation.x = -this.shownPitch;
    // Wanken: neue Physik als Feder-Dämpfer nach der Querbeschleunigung, die Karosserie legt sich
    // in der Kurve nach außen und schwingt kurz nach (rotation.z > 0 = Neigung nach rechts).
    // Mitspieler (nur Positionen aus dem Netz) und alte Physik wie bisher nach dem Seitenrutschen.
    let roll: number;
    if (this.simulated && !Car.classic) {
      const k = Math.min(dt, 0.05);
      // je Auto eigene Neigung bei voller Querlast (Sportwagen kaum, hohe Geländewagen deutlich)
      const want = this.flipped || !this.grounded ? 0 : clamp(this.latAcc / (this.muC * G), -1.2, 1.2) * this.def.fw.wanken * Math.PI / 180;
      this.rollVel += (95 * (want - this.rollVis) - 11 * this.rollVel) * k;
      this.rollVis = clamp(this.rollVis + this.rollVel * k, -0.16, 0.16);
      roll = this.rollVis + (this.grounded && !this.flipped ? this.tipRoll : 0);
    } else roll = this.flipped ? 0 : clamp(this.latSpeed * 0.012, -0.12, 0.12);
    // Drehung in der Luft und Überschlag: auf dem Dach liegt das Auto um 180° gedreht
    {
      const k = Math.min(dt, 0.05);
      let tr = this.airRoll, tp = this.airPitch;
      if (this.flipped) {
        if (this.flipSide !== 0) { tr = this.flipSide * Math.PI; tp = 0; }
        else { tr = 0; tp = Math.sign(this.airPitch || 1) * Math.PI; }
      }
      const fast = this.flipped || !this.grounded ? 9 : 14;
      // in der Luft genau folgen, sonst auf kürzestem Weg weiterrollen (nie zurückdrehen)
      if (!this.grounded && !this.flipped && this.isPlayer) { this.visRoll = tr; this.visPitch = tp; }
      else {
        this.visRoll += wrapAng(tr - this.visRoll) * (1 - Math.exp(-fast * k));
        this.visPitch += wrapAng(tp - this.visPitch) * (1 - Math.exp(-fast * k));
      }
    }
    this.body.rotation.z = roll + this.visRoll;
    {
      // Feder-Dämpfer: Karosserie schwingt, Räder bleiben am Boden und hängen in der Luft aus
      const t = this.travel, k = Math.min(dt, 0.05);
      // Längsbeschleunigung (auch für Mitspieler aus ihrer Geschwindigkeit abgeleitet)
      const acc = k > 0 ? clamp((this.fwdSpeed - this.prevFwd) / k, -60, 60) : 0;
      this.prevFwd = this.fwdSpeed;
      this.accF += (acc - this.accF) * (1 - Math.exp(-10 * k));
      // Bremsen: Nase taucht ein, Gas: Heck sinkt ein; nach dem Stillstand wippt das Auto zurück
      const want = this.grounded ? clamp(-this.accF * 0.0028, -0.06, 0.1) : 0;
      this.pitchVel += (110 * (want - this.pitch) - 9 * this.pitchVel) * k;
      this.pitch = clamp(this.pitch + this.pitchVel * k, -0.12, 0.16);
      this.suspVel += (-160 * this.suspOff - 11 * this.suspVel) * k;
      this.suspOff = clamp(this.suspOff + this.suspVel * k, -t, t * 0.6);
      this.droop += ((this.grounded && !this.flipped ? 0 : t) - this.droop) * (1 - Math.exp(-8 * k));
      const air = this.grounded ? 0 : clamp(-this.vy * 0.02, -0.3, 0.3);
      this.body.rotation.x = this.pitch + air + this.visPitch;
      // Beim Eintauchen sinkt die Karosserie insgesamt etwas tiefer in die Federn
      const sink = Math.abs(this.pitch) * 0.45;
      // Gedrehtes Auto anheben, damit es auf Seite, Nase oder Dach liegt statt im Boden
      const vr = Math.abs(wrapAng(this.visRoll)), vp = Math.abs(wrapAng(this.visPitch));
      const lift = Math.max(
        (1 - Math.cos(vr)) / 2 * this.roofH + Math.sin(Math.min(vr, Math.PI)) * this.halfW * 0.9,
        (1 - Math.cos(vp)) / 2 * this.roofH + Math.sin(Math.min(vp, Math.PI)) * this.halfL * 0.8,
      );
      // auf zwei Rädern: die Karosserie dreht sich um die äußeren Räder und hebt sich dabei
      const tipLift = !Car.classic && this.grounded ? Math.sin(Math.abs(this.tipRoll)) * this.halfW * 0.8 : 0;
      this.body.position.y = this.suspOff - sink + lift + tipLift;
      this.turret.visible = Math.cos(this.visRoll) * Math.cos(this.visPitch) > -0.3; // auf dem Dach steckt die Waffe unten
      // Räder gleichen Nicken und Wanken aus, damit sie auf dem Boden bleiben und die Karosserie sich darüber neigt
      const sp = Math.sin(this.pitch), sr = Math.sin(roll);
      this.wheels.forEach((w, i) => {
        const comp = this.grounded && !this.flipped ? this.wheelZ[i] * sp - this.wheelX[i] * sr : 0;
        // platter Reifen: das Rad sitzt tiefer auf der Felge
        const fi = (w.front ? 0 : 2) + (this.wheelX[i] > 0 ? 0 : 1);
        const flat = !Car.classic && this.flat[fi] ? 0.07 : 0;
        w.steer.position.y = this.wheelBaseY[i] - this.suspOff + sink - this.droop + clamp(comp, -t, t * 1.4) + flat;
      });
    }
    const d = this.def;
    for (const w of this.wheels) {
      // neue Physik: angetriebene Räder drehen mit ihrer eigenen Drehzahl (Durchdrehen, Burnout), Handbremse blockiert hinten
      w.spin.rotation.x = !this.simulated || Car.classic ? this.wheelSpin : w.front ? (d.drive > 0.01 ? this.spinDrive : this.wheelSpin) : this.spinRear;
      // neue Physik: Räder zeigen den echten Lenkwinkel (auch das Gegenlenken beim Driften)
      const wantSteer = this.simulated && !Car.classic ? clamp(this.steerAng, -0.8, 0.8) : -this.ctl.steer * 0.38;
      if (w.front) w.steer.rotation.y += (wantSteer - w.steer.rotation.y) * (1 - Math.exp(-12 * dt));
    }
    const blink = this.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    this.group.visible = this.alive && !blink;
  }
}
