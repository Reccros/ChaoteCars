import * as THREE from 'three';
import { chalkTexture, mesh, seeded, toon } from './render';
import type { Car } from './car';

// Karte "Glutkessel": ausgetrockneter Salzsee an einer verlassenen Solarfarm (160 x 160 m).
// Norden = -z (oben auf dem Bildschirm), Osten = +x.

export interface Obstacle {
  kind: 'box' | 'circle';
  x: number; z: number;
  hw: number; hd: number; // halbe Breite/Tiefe (Box)
  r: number;              // Radius (Kreis)
  h: number;              // Höhe: wer höher springt, fliegt drüber
  tag: string;
  hp: number; maxHp: number;
  alive: boolean;
  obj: THREE.Object3D | null;
  dynamic: boolean;       // zur Laufzeit entstanden (umgefallener Kaktus)
}

export interface Ramp { x: number; z: number; axis: 'x' | 'z'; len: number; width: number; h: number; }
export type Surface = 'sand' | 'salt' | 'oil' | 'quicksand';
export type PickupType = 'wrench' | 'nitro' | 'rocket';

export const HALF = 80;

export class Arena {
  group = new THREE.Group();
  obstacles: Obstacle[] = [];
  ramps: Ramp[] = [];
  salt = { x: 44, z: 2, r: 17 };
  oil = { x: -52, z: 42, r: 9 };
  quick = { x: -28, z: 63, rx: 20, rz: 8 };
  oilBurn = 0;
  oilIgniter: Car | null = null;
  fire = new THREE.Group();
  spectators: THREE.Object3D[] = [];
  cheerT = 0;
  private dynamicObjs: THREE.Object3D[] = [];

  spawnPoints: [number, number][] = [
    [-68, -30], [-68, 18], [-30, -46], [22, -70], [72, -18], [72, 20], [-10, 46], [26, 24],
  ];
  pickupSpots: { x: number; z: number; type: PickupType }[] = [
    { x: 0, z: 0, type: 'rocket' },      // Wasserturm: beste Stelle für die Kaktusrakete
    { x: -42, z: -11, type: 'wrench' },  // Kaktushain
    { x: 44, z: 2, type: 'nitro' },      // Salzpfanne
    { x: 0, z: -46, type: 'wrench' },    // vor dem Dünenkamm
    { x: -38, z: 30, type: 'nitro' },
    { x: 55, z: 47, type: 'rocket' },    // Schrottcanyon
    { x: 62, z: -28, type: 'wrench' },
    { x: -14, z: 52, type: 'rocket' },
  ];

  constructor(scene: THREE.Scene) {
    this.buildGround();
    this.buildWalls();
    this.buildWaterTower();
    this.buildSaltPan();
    this.buildSolarField();
    this.buildCactusGrove();
    this.buildOilPit();
    this.buildScrapCanyon();
    this.buildQuicksand();
    this.buildTribunes();
    this.buildDune();
    this.buildMasts();
    this.buildHorizon();
    this.group.add(this.fire);
    this.fire.visible = false;
    scene.add(this.group);
  }

  // ---------- Bausteine ----------
  private addBox(x: number, z: number, w: number, d: number, h: number, tag = 'wall', obj: THREE.Object3D | null = null, hp = Infinity): Obstacle {
    const o: Obstacle = { kind: 'box', x, z, hw: w / 2, hd: d / 2, r: 0, h, tag, hp, maxHp: hp, alive: true, obj, dynamic: false };
    this.obstacles.push(o);
    return o;
  }
  private addCircle(x: number, z: number, r: number, h: number, tag = 'wall', obj: THREE.Object3D | null = null): Obstacle {
    const o: Obstacle = { kind: 'circle', x, z, hw: 0, hd: 0, r, h, tag, hp: Infinity, maxHp: Infinity, alive: true, obj, dynamic: false };
    this.obstacles.push(o);
    return o;
  }
  private decal(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, z: number, y: number) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  private buildGround() {
    const tex = chalkTexture();
    tex.repeat.set(30, 30);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), toon(0xffffff, tex));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildWalls() {
    const L = HALF * 2 + 4;
    const defs: [number, number, number, number][] = [
      [0, -HALF - 1, L, 2], [0, HALF + 1, L, 2], [-HALF - 1, 0, 2, L], [HALF + 1, 0, 2, L],
    ];
    for (const [x, z, w, d] of defs) {
      const m = mesh(new THREE.BoxGeometry(w, 3, d), 0x9a4b2a);
      m.position.set(x, 1.5, z);
      this.group.add(m);
      this.addBox(x, z, w, d, 30);
    }
    // Warnstreifen oben auf der Mauer
    const stripeMat = toon(0xffd21a);
    for (let i = -HALF; i < HALF; i += 8) {
      for (const [x, z, rot] of [[i + 2, -HALF - 1, 0], [i + 2, HALF + 1, 0], [-HALF - 1, i + 2, 1], [HALF + 1, i + 2, 1]] as const) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(rot ? 2.1 : 4, 0.25, rot ? 4 : 2.1), stripeMat);
        s.position.set(x, 3.05, z);
        this.group.add(s);
      }
    }
  }

  private buildWaterTower() {
    const g = new THREE.Group();
    const tubeMat = toon(0x8fb3c4);
    tubeMat.side = THREE.DoubleSide;
    const tube = mesh(new THREE.CylinderGeometry(7, 7, 28, 28, 1, true), tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.y = 5.2;
    g.add(tube);
    for (const sx of [-14, 14]) {
      const rim = mesh(new THREE.TorusGeometry(7, 0.45, 8, 28), 0x5d7f8e);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(sx, 5.2, 0);
      g.add(rim);
    }
    // Rostflecken-Ringe
    for (const sx of [-6, 3, 9]) {
      const band = mesh(new THREE.CylinderGeometry(7.05, 7.05, 1.2, 28, 1, true), 0xb5602c, { edges: false });
      (band.material as THREE.Material).side = THREE.DoubleSide;
      band.rotation.z = Math.PI / 2;
      band.position.set(sx, 5.2, 0);
      g.add(band);
    }
    // Schriftzug
    const label = this.textPlane('WASSER', 10, 2.2, '#2a1d14', 'rgba(0,0,0,0)');
    label.position.set(0, 12.35, 0);
    label.rotation.x = -Math.PI / 2;
    g.add(label);
    this.group.add(g);
    // Durchfahrbar entlang x: nur die Seitenwände blockieren
    this.addBox(0, -6.1, 28, 2.8, 12);
    this.addBox(0, 6.1, 28, 2.8, 12);
    // Abgebrochene Turmbeine
    for (const [x, z, rot] of [[-22, 13, 0.4], [20, -14, -0.3]] as const) {
      const leg = mesh(new THREE.CylinderGeometry(0.8, 0.8, 11, 10), 0x6f8a95);
      leg.rotation.z = Math.PI / 2;
      leg.rotation.y = rot;
      leg.position.set(x, 0.8, z);
      this.group.add(leg);
      this.addCircle(x - 3.5, z, 1.2, 1.6);
      this.addCircle(x, z, 1.2, 1.6);
      this.addCircle(x + 3.5, z, 1.2, 1.6);
    }
    // Rampen nördlich und südlich des Turms
    this.addRamp(0, -28, 'z', 9, 8, 1.7);
    this.addRamp(0, 28, 'z', 9, 8, 1.7);
  }

  private addRamp(x: number, z: number, axis: 'x' | 'z', len: number, width: number, h: number) {
    const shape = new THREE.Shape();
    shape.moveTo(-len / 2, 0);
    shape.lineTo(0, h);
    shape.lineTo(len / 2, 0);
    shape.lineTo(-len / 2, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geo.translate(0, 0, -width / 2);
    const m = mesh(geo, 0xa86b3c);
    if (axis === 'z') m.rotation.y = Math.PI / 2;
    m.position.set(x, 0, z);
    this.group.add(m);
    // gelb-schwarze Warnkante
    const edge = mesh(new THREE.BoxGeometry(axis === 'z' ? width : 0.4, 0.15, axis === 'z' ? 0.4 : width), 0xffd21a, { edges: false });
    edge.position.set(x, h + 0.02, z);
    this.group.add(edge);
    this.ramps.push({ x, z, axis, len, width, h });
  }

  private buildSaltPan() {
    const s = this.salt;
    this.decal(new THREE.CircleGeometry(s.r, 48), toon(0xf7f3e6), s.x, s.z, 0.02);
    const crack = new THREE.LineBasicMaterial({ color: 0xc9bfa6 });
    const rnd = seeded(7);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * s.r * 0.85;
      const pts = [];
      let px = s.x + Math.cos(a) * d, pz = s.z + Math.sin(a) * d;
      for (let k = 0; k < 4; k++) {
        pts.push(new THREE.Vector3(px, 0.05, pz));
        px += (rnd() - 0.5) * 6; pz += (rnd() - 0.5) * 6;
      }
      this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crack));
    }
  }

  private buildSolarField() {
    for (const z of [-62, -52, -42]) {
      for (const x of [40, 49, 58, 67]) {
        const g = new THREE.Group();
        for (const lx of [-2.8, 2.8]) {
          const leg = mesh(new THREE.BoxGeometry(0.25, 1.6, 0.25), 0x7a7a7a, { edges: false });
          leg.position.set(lx, 0.8, 0);
          g.add(leg);
        }
        const panel = mesh(new THREE.BoxGeometry(7, 0.2, 2.6), 0x23406e);
        panel.position.y = 1.7;
        panel.rotation.x = 0.45;
        g.add(panel);
        const grid = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.4, 6, 2), new THREE.MeshBasicMaterial({ color: 0x8fb5e8, wireframe: true }));
        grid.rotation.x = -Math.PI / 2 + 0.45;
        grid.position.y = 1.82;
        g.add(grid);
        g.position.set(x, 0, z);
        this.group.add(g);
        this.addBox(x, z, 7, 2.4, 3.0, 'panel', g, 25);
      }
    }
  }

  private buildCactusGrove() {
    const spots: [number, number][] = [
      [-52, -14], [-44, -19], [-35, -13], [-55, -2], [-48, -5], [-37, -1], [-58, 8], [-49, 9], [-40, 13], [-32, -24], [-61, -21],
    ];
    const rnd = seeded(11);
    for (const [x, z] of spots) {
      const g = this.cactusModel(rnd);
      g.position.set(x, 0, z);
      g.rotation.y = rnd() * Math.PI * 2;
      this.group.add(g);
      this.addCircle(x, z, 1.15, 6.5, 'cactus', g);
    }
  }

  private cactusModel(rnd: () => number): THREE.Group {
    const g = new THREE.Group();
    const green = 0x3f8a3a;
    const trunk = mesh(new THREE.CylinderGeometry(0.9, 1.05, 6.5, 10), green);
    trunk.position.y = 3.25;
    g.add(trunk);
    const top = mesh(new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), green);
    top.position.y = 6.5;
    g.add(top);
    for (const side of [-1, 1]) {
      if (rnd() < 0.2) continue;
      const y = 2.4 + rnd() * 1.6;
      const arm = mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.6, 8), green);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(side * 1.5, y, 0);
      g.add(arm);
      const up = mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.2, 8), green);
      up.position.set(side * 2.2, y + 1.0, 0);
      g.add(up);
    }
    return g;
  }

  private buildOilPit() {
    const o = this.oil;
    const oilMat = new THREE.MeshPhongMaterial({ color: 0x15100c, shininess: 140, specular: 0x998866 });
    this.decal(new THREE.CircleGeometry(o.r, 40), oilMat, o.x, o.z, 0.03);
    this.decal(new THREE.RingGeometry(o.r, o.r + 1.2, 40), toon(0x5a3d26), o.x, o.z, 0.025);
    // Bohrturm
    const d = new THREE.Group();
    const steel = 0x6b4a35;
    for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const leg = mesh(new THREE.BoxGeometry(0.3, 11, 0.3), steel, { edges: false });
      leg.position.set(lx * 0.6, 5.5, lz * 0.6);
      leg.rotation.set(lz * 0.07, 0, -lx * 0.07);
      d.add(leg);
    }
    for (const y of [3, 6, 9]) {
      const ring = mesh(new THREE.BoxGeometry(3.2 - y * 0.18, 0.25, 3.2 - y * 0.18), steel);
      ring.position.y = y;
      d.add(ring);
    }
    d.position.set(-64, 0, 54);
    this.group.add(d);
    this.addCircle(-64, 54, 2.6, 11);
    // Feuer (unsichtbar bis zur Entzündung)
    const rnd = seeded(5);
    for (let i = 0; i < 22; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (o.r - 1);
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.9 + rnd() * 0.8, 3 + rnd() * 3, 6), new THREE.MeshBasicMaterial({ color: rnd() < 0.5 ? 0xff7a1a : 0xffd21a, transparent: true, opacity: 0.85 }));
      f.position.set(o.x + Math.cos(a) * r, 1.5, o.z + Math.sin(a) * r);
      this.fire.add(f);
    }
  }

  private buildScrapCanyon() {
    const rnd = seeded(3);
    const rust = [0x8a4a2a, 0x6e5a48, 0x9c6b3f, 0x4f5b5f, 0xa0522d];
    const pile = (cx: number, cz: number, w: number, d: number, h: number) => {
      const n = Math.floor((w * d) / 7);
      for (let i = 0; i < n; i++) {
        const sx = 1.5 + rnd() * 3, sy = 1 + rnd() * 2.5, sz = 1.5 + rnd() * 3;
        const geo = rnd() < 0.25 ? new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 8) : new THREE.BoxGeometry(sx, sy, sz);
        const m = mesh(geo, rust[Math.floor(rnd() * rust.length)]);
        m.position.set(cx + (rnd() - 0.5) * (w - 2), rnd() * (h - 1) + sy / 2, cz + (rnd() - 0.5) * (d - 1.5));
        m.rotation.set((rnd() - 0.5) * 0.6, rnd() * 3, (rnd() - 0.5) * 0.6);
        this.group.add(m);
      }
      this.addBox(cx, cz, w, d, h + 1);
    };
    pile(52, 37, 36, 6, 4.5);
    pile(54, 57, 32, 6, 4.5);
    pile(73, 68, 10, 10, 4);
  }

  private buildQuicksand() {
    const q = this.quick;
    const sandMat = toon(0xc08a50);
    const m = this.decal(new THREE.CircleGeometry(1, 48), sandMat, q.x, q.z, 0.02);
    m.scale.set(q.rx, q.rz, 1);
    const ringMat = new THREE.LineBasicMaterial({ color: 0x8f6234 });
    for (let k = 1; k <= 4; k++) {
      const pts = [];
      for (let a = 0; a <= 64; a++) {
        const t = (a / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(q.x + Math.cos(t) * q.rx * k * 0.22, 0.05, q.z + Math.sin(t) * q.rz * k * 0.22));
      }
      this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
    }
  }

  private buildTribunes() {
    const colors = [0xb5401c, 0x2f6f8f, 0x3f7f3a, 0xc98a1a, 0x7a3f6f];
    const rnd = seeded(21);
    const tribune = (cx: number, cz: number, faceNorth: boolean) => {
      const front = faceNorth ? -1 : 1; // Richtung zur Arena
      for (let i = 0; i < 5; i++) {
        const x = cx - 12 + i * 6;
        const c1 = this.container(colors[(i + 1) % 5]);
        c1.position.set(x, 1.3, cz + front * 1.5);
        this.group.add(c1);
        if (i < 4) {
          const c2 = this.container(colors[(i + 3) % 5]);
          c2.position.set(x + 3, 3.9, cz - front * 1.5);
          this.group.add(c2);
        }
      }
      // Zuschauer
      const people = [0xff6a13, 0x1fc8c0, 0xe0219a, 0x7fe01a, 0xffd21a, 0xffffff];
      for (let i = 0; i < 26; i++) {
        const upper = i % 2 === 0;
        const p = mesh(new THREE.BoxGeometry(0.6, 1.0, 0.6), people[Math.floor(rnd() * people.length)], { edges: false });
        const x = cx - 13 + rnd() * 26;
        p.position.set(upper ? Math.min(x, cx + 10) : x, upper ? 5.7 : 3.1, cz + (upper ? -front * 1.5 : front * 0.8));
        p.userData.baseY = p.position.y;
        p.userData.phase = rnd() * 10;
        this.group.add(p);
        this.spectators.push(p);
      }
      this.addBox(cx, cz, 30, 6, 6.5);
    };
    tribune(-58, -71, false); // Tribüne A (Nordwest)
    tribune(14, 72, true);    // Tribüne B (Süd)
  }

  private container(color: number): THREE.Group {
    const g = new THREE.Group();
    const body = mesh(new THREE.BoxGeometry(5.8, 2.6, 2.6), color);
    g.add(body);
    const ribMat = toon(0x2a1d14);
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 2.64), ribMat);
      rib.position.x = i * 1.1;
      g.add(rib);
    }
    return g;
  }

  private buildDune() {
    const dune = mesh(new THREE.SphereGeometry(1, 24, 10), 0xd9a463, { edges: false });
    dune.scale.set(34, 3, 6);
    dune.position.set(0, -1.2, -74);
    this.group.add(dune);
    this.addBox(0, -74, 60, 8, 1.6);
    this.addRamp(-20, -60, 'z', 9, 8, 2.1);
    this.addRamp(20, -60, 'z', 9, 8, 2.1);
  }

  private buildMasts() {
    for (const [x, z] of [[-74, -50], [74, -74], [-74, 74], [74, 74], [-24, -76], [30, -40]] as const) {
      const g = new THREE.Group();
      const pole = mesh(new THREE.CylinderGeometry(0.35, 0.45, 14, 8), 0x8a8a8a);
      pole.position.y = 7;
      g.add(pole);
      const panel = mesh(new THREE.BoxGeometry(4, 0.2, 2.6), 0x23406e);
      panel.position.y = 14;
      panel.rotation.x = 0.5;
      g.add(panel);
      const lamp = mesh(new THREE.BoxGeometry(1.6, 0.8, 0.8), 0xfff2a8);
      lamp.position.set(0, 13, 0.9);
      g.add(lamp);
      g.position.set(x, 0, z);
      this.group.add(g);
      this.addCircle(x, z, 0.7, 15);
    }
  }

  private buildHorizon() {
    const rnd = seeded(99);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
      const d = 170 + rnd() * 60;
      const w = 20 + rnd() * 40, h = 8 + rnd() * 18;
      const m = mesh(new THREE.BoxGeometry(w, h, w * 0.6), rnd() < 0.5 ? 0xc77b4a : 0xb5653c, { cast: false });
      m.position.set(Math.cos(a) * d, h / 2 - 1, Math.sin(a) * d);
      m.rotation.y = rnd() * 3;
      this.group.add(m);
    }
  }

  private textPlane(text: string, w: number, h: number, color: string, bg: string): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 512; c.height = Math.round(512 * (h / w));
    const g = c.getContext('2d')!;
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.font = `bold ${Math.round(c.height * 0.8)}px Impact, Arial Black, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
  }

  // ---------- Abfragen ----------
  surfaceAt(x: number, z: number): Surface {
    const o = this.oil;
    if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r) return 'oil';
    const s = this.salt;
    if ((x - s.x) ** 2 + (z - s.z) ** 2 < s.r * s.r) return 'salt';
    const q = this.quick;
    if (((x - q.x) / q.rx) ** 2 + ((z - q.z) / q.rz) ** 2 < 1) return 'quicksand';
    return 'sand';
  }

  groundHeight(x: number, z: number): number {
    for (const r of this.ramps) {
      const along = r.axis === 'z' ? z - r.z : x - r.x;
      const across = r.axis === 'z' ? x - r.x : z - r.z;
      if (Math.abs(along) < r.len / 2 && Math.abs(across) < r.width / 2) {
        return r.h * (1 - Math.abs(along) / (r.len / 2));
      }
    }
    return 0;
  }

  /** Für die Bots: liegt hier ein Hindernis (oder Treibsand/brennendes Öl)? */
  blocked(x: number, z: number, pad: number): boolean {
    if (Math.abs(x) > HALF - pad || Math.abs(z) > HALF - pad) return true;
    const q = this.quick;
    if (((x - q.x) / (q.rx + pad)) ** 2 + ((z - q.z) / (q.rz + pad)) ** 2 < 1) return true;
    if (this.oilBurn > 0 && (x - this.oil.x) ** 2 + (z - this.oil.z) ** 2 < (this.oil.r + pad) ** 2) return true;
    for (const ob of this.obstacles) {
      if (!ob.alive || ob.h < 2) continue;
      if (ob.kind === 'circle') {
        if ((x - ob.x) ** 2 + (z - ob.z) ** 2 < (ob.r + pad) ** 2) return true;
      } else if (Math.abs(x - ob.x) < ob.hw + pad && Math.abs(z - ob.z) < ob.hd + pad) return true;
    }
    return false;
  }

  // ---------- Ereignisse ----------
  toppleCactus(ob: Obstacle, dx: number, dz: number) {
    ob.alive = false;
    if (ob.obj) ob.obj.visible = false;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const log = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.9, 1.05, 6.5, 10), 0x3f8a3a);
    trunk.rotation.x = Math.PI / 2;
    log.add(trunk);
    log.position.set(ob.x + dx * 3.6, 0.9, ob.z + dz * 3.6);
    log.rotation.y = Math.atan2(dx, dz);
    this.group.add(log);
    this.dynamicObjs.push(log);
    for (const k of [1.2, 3.6, 6.0]) {
      const c = this.addCircle(ob.x + dx * k, ob.z + dz * k, 1.0, 1.8, 'log');
      c.dynamic = true;
    }
  }

  breakPanel(ob: Obstacle) {
    ob.alive = false;
    if (ob.obj) ob.obj.visible = false;
    const shard = mesh(new THREE.BoxGeometry(6, 0.3, 2.2), 0x1b2f52);
    shard.position.set(ob.x, 0.2, ob.z);
    shard.rotation.set(0.05, 0.3, 0.1);
    this.group.add(shard);
    this.dynamicObjs.push(shard);
  }

  igniteOil(by: Car | null) {
    if (this.oilBurn <= 0) this.oilIgniter = by;
    this.oilBurn = 10;
    this.fire.visible = true;
  }

  cheer() { this.cheerT = 2.5; }

  update(dt: number, time: number) {
    if (this.oilBurn > 0) {
      this.oilBurn -= dt;
      for (const f of this.fire.children) {
        f.scale.y = 0.7 + Math.abs(Math.sin(time * 9 + f.position.x * 3)) * 0.7;
        f.scale.x = f.scale.z = 0.8 + Math.sin(time * 7 + f.position.z) * 0.2;
      }
      if (this.oilBurn <= 0) { this.fire.visible = false; this.oilIgniter = null; }
    }
    this.cheerT = Math.max(0, this.cheerT - dt);
    const amp = this.cheerT > 0 ? 0.6 : 0.08;
    for (const p of this.spectators) {
      const speed = this.cheerT > 0 ? 14 : 2;
      p.position.y = p.userData.baseY + Math.abs(Math.sin(time * speed + p.userData.phase)) * amp;
    }
  }

  reset() {
    this.obstacles = this.obstacles.filter((o) => !o.dynamic);
    for (const o of this.obstacles) {
      o.alive = true;
      o.hp = o.maxHp;
      if (o.obj) o.obj.visible = true;
    }
    for (const d of this.dynamicObjs) this.group.remove(d);
    this.dynamicObjs = [];
    this.oilBurn = 0;
    this.oilIgniter = null;
    this.fire.visible = false;
  }
}
