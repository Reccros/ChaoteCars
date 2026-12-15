import * as THREE from 'three';
import { MAX_PLATES, emptyPlates, plateAccelMul, plateHp, plateLoad, plateSpeedMul, type PlateStock } from './plates';
import { buildPlate } from './items3d';
import { decalCanvas, emptyTune, tuneMul, type Tune } from './tuning';
import { clamp, mesh, toon } from './render';
import { HALF, MAX_SLOPE, ceilAt, gradGround, groundAt, nearUnder, onMountainRoad } from './arena';
import { weaponDef, type WeaponId } from './weapons';
import { M, goldPaint, paintMats, buildBrummbaer, buildDuenenhai, buildKirschbock, buildKeilblitz, buildFrostkiste, buildFeuerfohlen, buildBergbulle, buildWuestenwolf, buildRostbueffel, buildSandfloh, buildZischer, type WheelRig } from './carmodels';
import { gearTops, vehicleDef, type VehicleDef, type VehicleId } from './vehicles';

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
    this.gear = 0;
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
  }

  respawn(x: number, z: number, heading: number) {
    this.placeAt(x, z, heading);
    this.hp = this.maxHp;
    this.heat = 0; this.overheated = false;
    this.turbo = 0;
    this.alive = true;
    this.invuln = 2.5;
    this.repairT = 0;
    this.group.visible = true;
  }

  /** Stoß, der das Auto ins Trudeln bringt (z. B. Explosion): Drehgeschwindigkeit um Längs- und Querachse */
  tumble(roll: number, pitch: number) {
    if (this.flipped) return;
    this.airRollVel += roll;
    this.airPitchVel += pitch;
  }

  step(dt: number) {
    // Auf dem Dach geht nichts mehr: kein Gas, kein Lenken, kein Springen, keine Waffe
    const c = this.flipped ? NO_CTL : this.ctl;
    const d = this.def;
    const spMul = plateSpeedMul(this.plates);
    const tm = this.tm;
    let grip = d.grip * tm.grip, drag = 0.25, accel = d.accel * plateAccelMul(this.plates) * tm.accel, maxSpeed = d.maxSpeed * spMul * tm.speed, steerRate = d.steer * tm.steer;
    this.drifting = c.drift && this.grounded;
    if (this.drifting) { grip *= 0.22; steerRate *= 1.35; }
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

    if (this.grounded) {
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
      // Hangabtrieb: bergab wird man schneller, bergauf langsamer
      const [gx, gz] = gradGround(this.x, this.z, this.y + 1);
      // Allrad-Grip: bergauf zieht der Hang weniger stark, damit steile Dünen und Randberge erklimmbar sind
      const upK = (this.vx * gx + this.vz * gz) > 0 && c.throttle > 0 ? 0.45 : 0.75;
      this.vx -= gx * G * upK * dt;
      this.vz -= gz * G * upK * dt;
    } else {
      // in der Luft lässt sich das Auto leicht drehen
      this.heading -= c.steer * steerRate * 0.35 * dt;
    }
    if (this.flipped && this.grounded) {
      // Auf dem Dach rutscht das Auto schnell aus
      const k = Math.exp(-2.8 * dt);
      this.vx *= k; this.vz *= k;
      fwd *= k; lat *= k;
    }
    this.fwdSpeed = fwd;
    // Gang wählen: hoch bei 93 % des Gangs, runter mit Abstand
    {
      const gt = this.gearTop.length ? this.gearTop : (this.gearTop = gearTops(d));
      const sp = Math.abs(fwd);
      if (this.gear > gt.length - 1) this.gear = gt.length - 1;
      if (this.gear < gt.length - 1 && sp > gt[this.gear] * 0.985) { this.gear++; this.shiftT = 0.16; } // erst kurz vorm Begrenzer schalten: der Motor dreht hörbar aus
      else if (this.gear > 0 && sp < gt[this.gear - 1] * 0.55) { this.gear--; this.shiftT = 0.1; }
      this.shiftT = Math.max(0, this.shiftT - dt);
    }
    this.latSpeed = lat;

    const ox = this.x, oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // Unterwelt: Tunnelwände und Grabenwände sind fest (der Boden dahinter liegt viel höher)
    if (nearUnder(ox, oz) || nearUnder(this.x, this.z)) {
      const yy = this.y + 1;
      const wall = (x: number, z: number) => groundAt(x, z, yy) > this.y + 1.3;
      if (wall(this.x, this.z) && !wall(ox, oz)) {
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
    if (!this.flipped && this.alive && c.throttle !== 0 && this.speed < 1.2) {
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
    }
    this.airRoll = r; this.airPitch = p;
    this.airRollVel = this.airPitchVel = 0;
    if (!this.flipped) { this.airRoll = this.airPitch = 0; }
  }

  syncVisual(time: number, dt: number) {
    this.group.position.set(this.x, this.y, this.z);
    // Fahrzeug an den Hang anlegen
    const [gx, gz] = gradGround(this.x, this.z, this.y + 1);
    const n = this.grounded ? new THREE.Vector3(-gx, 1, -gz).normalize() : this.up.set(0, 1, 0);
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
    const roll = this.flipped ? 0 : clamp(this.latSpeed * 0.012, -0.12, 0.12);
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
      this.body.position.y = this.suspOff - sink + lift;
      this.turret.visible = Math.cos(this.visRoll) * Math.cos(this.visPitch) > -0.3; // auf dem Dach steckt die Waffe unten
      // Räder gleichen Nicken und Wanken aus, damit sie auf dem Boden bleiben und die Karosserie sich darüber neigt
      const sp = Math.sin(this.pitch), sr = Math.sin(roll);
      this.wheels.forEach((w, i) => {
        const comp = this.grounded && !this.flipped ? this.wheelZ[i] * sp - this.wheelX[i] * sr : 0;
        w.steer.position.y = this.wheelBaseY[i] - this.suspOff + sink - this.droop + clamp(comp, -t, t * 1.4);
      });
    }
    for (const w of this.wheels) {
      w.spin.rotation.x = this.wheelSpin;
      if (w.front) w.steer.rotation.y += (-this.ctl.steer * 0.38 - w.steer.rotation.y) * (1 - Math.exp(-12 * dt));
    }
    const blink = this.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    this.group.visible = this.alive && !blink;
  }
}
