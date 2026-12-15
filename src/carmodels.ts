import * as THREE from 'three';

// Detaillierte, realistischere Fahrzeugmodelle (eigene Entwürfe).
// Karosserien entstehen aus Seitenprofilen mit echten Radkästen, dazu PBR-Materialien
// mit Schmutz- und Rostschicht, Glas, Scheinwerfern, Felgen mit Speichen und Profilreifen.

export interface WheelRig { steer: THREE.Group; spin: THREE.Group; front: boolean; }
export interface ModelResult { wheels: WheelRig[]; turretZ: number; turretY: number; }

// ---------- Materialien ----------
let grimeTex: THREE.CanvasTexture | null = null;
function grime(): THREE.CanvasTexture {
  if (grimeTex) return grimeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 512);
  // Staub und Schlamm von unten
  const grad = g.createLinearGradient(0, 512, 0, 300);
  grad.addColorStop(0, 'rgba(150,120,85,0.55)');
  grad.addColorStop(1, 'rgba(150,120,85,0)');
  g.fillStyle = grad;
  g.fillRect(0, 300, 512, 212);
  // Rostflecken
  for (let i = 0; i < 14; i++) {
    // unregelmäßige Rostnester aus vielen kleinen Flecken
    const cx = Math.random() * 512, cy = Math.random() * 512, spread = 8 + Math.random() * 22;
    for (let k = 0; k < 40; k++) {
      const x = cx + (Math.random() - 0.5) * spread * 2, y = cy + (Math.random() - 0.5) * spread, r = 1 + Math.random() * 4;
      g.fillStyle = `rgba(${120 + Math.random() * 40},${60 + Math.random() * 25},30,${0.15 + Math.random() * 0.3})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  // Kratzer
  g.lineWidth = 1;
  for (let i = 0; i < 140; i++) {
    g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(60,45,35,0.35)';
    const x = Math.random() * 512, y = Math.random() * 512, l = 6 + Math.random() * 30, a = (Math.random() - 0.5) * 0.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // feiner Staub
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(${120 + Math.random() * 60},${100 + Math.random() * 40},${70 + Math.random() * 30},${Math.random() * 0.18})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  grimeTex = new THREE.CanvasTexture(c);
  grimeTex.colorSpace = THREE.SRGBColorSpace;
  grimeTex.wrapS = grimeTex.wrapT = THREE.RepeatWrapping;
  grimeTex.repeat.set(0.3, 0.3);
  return grimeTex;
}

const cache = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material) {
  let m = cache.get(key);
  if (!m) { m = make(); cache.set(key, m); }
  return m;
}
export const M = {
  paint: (color: number) => mat('paint' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, map: grime() })),
  matte: (color: number) => mat('matte' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.1, map: grime() })),
  rubber: () => mat('rubber', () => new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.95, metalness: 0 })),
  steel: () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0x5a5856, roughness: 0.45, metalness: 0.85 })),
  chrome: () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.18, metalness: 1 })),
  dark: () => mat('dark', () => new THREE.MeshStandardMaterial({ color: 0x232220, roughness: 0.7, metalness: 0.4 })),
  plastic: () => mat('plastic', () => new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8, metalness: 0.05 })),
  glass: () => mat('glass', () => new THREE.MeshStandardMaterial({ color: 0x16222a, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.88 })),
  head: () => mat('head', () => new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 1.3, roughness: 0.2 })),
  tail: () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0x8a0d0d, emissive: 0x7a0505, emissiveIntensity: 0.9, roughness: 0.3 })),
  amber: () => mat('amber', () => new THREE.MeshStandardMaterial({ color: 0xd98a1a, emissive: 0x6a3a05, emissiveIntensity: 0.7, roughness: 0.3 })),
  liner: () => mat('liner', () => new THREE.MeshStandardMaterial({ color: 0x151412, roughness: 1, side: THREE.DoubleSide })),
  wood: () => mat('wood', () => new THREE.MeshStandardMaterial({ color: 0x6e5236, roughness: 0.9, map: grime() })),
  canvas: () => mat('canvas', () => new THREE.MeshStandardMaterial({ color: 0x6f6a4c, roughness: 1, map: grime() })),
  seat: () => mat('seat', () => new THREE.MeshStandardMaterial({ color: 0x2b2520, roughness: 0.9 })),
  red: () => mat('red', () => new THREE.MeshStandardMaterial({ color: 0xb8231c, roughness: 0.4, metalness: 0.3 })),
  silver: () => mat('silver', () => new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.28, metalness: 0.8 })),
  gloss: (color: number) => mat('gloss' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.45 })),
  cream: () => mat('cream', () => new THREE.MeshStandardMaterial({ color: 0xeee3c8, roughness: 0.5, metalness: 0.2, map: grime() })),
};

// ---------- Bauhelfer ----------
class Builder {
  wheels: WheelRig[] = [];
  constructor(public root: THREE.Group) {}

  add(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.root) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) {
    return this.add(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  }

  /** Abgerundete Kiste (für Stoßstangen, Tanks, Sitze) */
  rbox(w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number) {
    const s = new THREE.Shape();
    const hw = w / 2 - r, hh = h / 2 - r;
    s.moveTo(-hw, -h / 2); s.lineTo(hw, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
    s.lineTo(w / 2, hh); s.quadraticCurveTo(w / 2, h / 2, hw, h / 2); s.lineTo(-hw, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh); s.lineTo(-w / 2, -hh); s.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r * 0.6, bevelThickness: r, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(d - 2 * r) / 2);
    return this.add(g, m, x, y, z);
  }

  cyl(r: number, len: number, m: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 16) {
    const c = this.add(new THREE.CylinderGeometry(r, r, len, seg), m, x, y, z);
    if (axis === 'x') c.rotation.z = Math.PI / 2;
    else if (axis === 'z') c.rotation.x = Math.PI / 2;
    return c;
  }

  /** Rohr zwischen zwei Punkten */
  tube(a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const c = this.add(new THREE.CylinderGeometry(r, r, len, 8), m);
    c.position.copy(va).add(vb).multiplyScalar(0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.sub(va).normalize());
    return c;
  }

  /**
   * Karosserie aus einem Seitenprofil (z nach vorn, y nach oben), über die Breite extrudiert.
   * Radkästen werden als Bögen aus der Unterkante geschnitten.
   */
  shell(o: { z0: number; z1: number; bottom: number; top: [number, number][]; arches?: [number, number, number][]; width: number; m: THREE.Material; bevel?: number; x?: number }) {
    const s = new THREE.Shape();
    s.moveTo(o.z0, o.bottom);
    const arches = [...(o.arches ?? [])].sort((a, b) => a[0] - b[0]);
    for (const [wz, wy, r] of arches) {
      const dy = clampN((o.bottom - wy) / r, -0.99, 0.99);
      const a0 = Math.PI - Math.asin(dy), a1 = Math.asin(dy);
      s.lineTo(wz + Math.cos(a0) * r, o.bottom);
      s.absarc(wz, wy, r, a0, a1, true);
    }
    s.lineTo(o.z1, o.bottom);
    for (const [z, y] of o.top) s.lineTo(z, y);
    s.closePath();
    const bevel = o.bevel ?? 0.07;
    const depth = o.width - 2 * bevel;
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 16 });
    g.rotateY(-Math.PI / 2);
    g.translate(depth / 2, 0, 0);
    g.computeVertexNormals();
    return this.add(g, o.m, o.x ?? 0);
  }

  /** Flache Scheibe zwischen zwei Profilpunkten (Front- oder Heckscheibe) */
  pane(z0: number, y0: number, z1: number, y1: number, width: number, inset = 0.08, m = M.glass()) {
    const len = Math.hypot(z1 - z0, y1 - y0);
    const p = this.box(width, len - inset * 2, 0.03, m, 0, (y0 + y1) / 2, (z0 + z1) / 2);
    p.rotation.x = Math.atan2(z1 - z0, y1 - y0);
    // ein Stück nach außen setzen (Normale zeigt nach oben bzw. von der Wagenmitte weg)
    let nz = -(y1 - y0) / len, ny = (z1 - z0) / len;
    if (ny < -1e-3 || (Math.abs(ny) <= 1e-3 && nz * z0 < 0)) { nz = -nz; ny = -ny; }
    p.position.z += nz * 0.11; p.position.y += ny * 0.11;
    return p;
  }

  /** Seitenfenster: Profil-Polygon, ganz leicht breiter als die Kabine */
  sideGlass(poly: [number, number][], width: number) {
    const s = new THREE.Shape();
    s.moveTo(poly[0][0], poly[0][1]);
    for (const [z, y] of poly.slice(1)) s.lineTo(z, y);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    g.translate(width / 2, 0, 0);
    return this.add(g, M.glass());
  }

  /** Radkastenverkleidung: halber offener Zylinder quer durch die Karosserie */
  liner(z: number, y: number, r: number, width: number) {
    const g = new THREE.CylinderGeometry(r, r, width, 18, 1, true, 0, Math.PI);
    const l = this.add(g, M.liner(), 0, y, z);
    l.rotation.z = Math.PI / 2;
    l.rotation.y = 0;
    l.rotation.x = -Math.PI / 2;
    l.castShadow = false;
    return l;
  }

  /**
   * Rad mit Profilreifen, Felge, Speichen, Bremsscheibe. side = -1 links, 1 rechts.
   */
  wheel(x: number, y: number, z: number, r: number, w: number, o: { front: boolean; spokes?: number; rim?: THREE.Material; offroad?: boolean; caliper?: boolean }) {
    const side = Math.sign(x) || 1;
    const steer = new THREE.Group();
    steer.position.set(x, y, z);
    const spin = new THREE.Group();
    steer.add(spin);
    this.root.add(steer);
    // Reifen als Drehkörper mit runden Flanken
    const ri = r * 0.62;
    const pts = [
      new THREE.Vector2(ri, -w / 2), new THREE.Vector2(r * 0.88, -w / 2), new THREE.Vector2(r * 0.95, -w * 0.47),
      new THREE.Vector2(r * 0.985, -w * 0.4), new THREE.Vector2(r, -w * 0.28), new THREE.Vector2(r, w * 0.28),
      new THREE.Vector2(r * 0.985, w * 0.4), new THREE.Vector2(r * 0.95, w * 0.47), new THREE.Vector2(r * 0.88, w / 2), new THREE.Vector2(ri, w / 2),
    ];
    const tire = this.add(new THREE.LatheGeometry(pts, 56), M.rubber(), 0, 0, 0, spin);
    tire.rotation.z = Math.PI / 2;
    // Profilblöcke
    // viele flache Profilblöcke, damit der Reifen von außen rund bleibt
    const n = o.offroad ? 40 : 48;
    const blockGeo = new THREE.BoxGeometry(w * (o.offroad ? 0.4 : 0.28), r * (o.offroad ? 0.07 : 0.035), r * (o.offroad ? 0.09 : 0.06));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      for (const k of [-1, 1]) {
        const b = this.add(blockGeo, M.rubber(), 0, 0, 0, spin);
        const off = (i % 2 ? 0.25 : 0.2) * w * k;
        b.position.set(off, Math.cos(a) * r, Math.sin(a) * r);
        b.rotation.x = a;
        b.castShadow = false;
      }
    }
    // Felge
    const rimM = o.rim ?? M.steel();
    const barrel = this.add(new THREE.CylinderGeometry(ri, ri, w * 0.86, 24, 1, true), M.dark(), 0, 0, 0, spin);
    barrel.rotation.z = Math.PI / 2;
    const face = this.add(new THREE.CylinderGeometry(ri * 0.98, ri * 0.98, 0.04, 24), M.liner(), side * w * 0.3, 0, 0, spin);
    face.rotation.z = Math.PI / 2;
    const lip = this.add(new THREE.TorusGeometry(ri, r * 0.035, 6, 28), rimM, side * w * 0.42, 0, 0, spin);
    lip.rotation.y = Math.PI / 2;
    // Bremsscheibe und Sattel (Sattel dreht nicht mit)
    const disc = this.add(new THREE.CylinderGeometry(ri * 0.75, ri * 0.75, 0.05, 20), M.steel(), side * w * 0.1, 0, 0, spin);
    disc.rotation.z = Math.PI / 2;
    if (o.caliper) {
      const cal = this.box(0.12, ri * 0.5, ri * 0.35, M.red(), side * w * 0.2, ri * 0.5, 0, steer);
      cal.rotation.x = 0.3;
    }
    const spokes = o.spokes ?? 6;
    const spokeGeo = new THREE.BoxGeometry(0.06, ri * 0.92, ri * 0.16);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const sp = this.add(spokeGeo, rimM, side * w * 0.36, Math.cos(a) * ri * 0.48, Math.sin(a) * ri * 0.48, spin);
      sp.rotation.x = a;
    }
    const hub = this.add(new THREE.CylinderGeometry(ri * 0.24, ri * 0.28, 0.12, 12), rimM, side * w * 0.4, 0, 0, spin);
    hub.rotation.z = Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const nut = this.add(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 6), M.chrome(), side * w * 0.46, Math.cos(a) * ri * 0.16, Math.sin(a) * ri * 0.16, spin);
      nut.rotation.z = Math.PI / 2;
    }
    this.wheels.push({ steer, spin, front: o.front });
    return steer;
  }

  /** Querlenker und Federbein von der Karosserie zum Rad */
  suspension(x: number, y: number, z: number, inner: number, top: number) {
    const s = Math.sign(x);
    this.tube([s * inner, y - 0.05, z + 0.22], [x - s * 0.15, y - 0.08, z], 0.045, M.dark());
    this.tube([s * inner, y - 0.05, z - 0.22], [x - s * 0.15, y - 0.08, z], 0.045, M.dark());
    this.tube([s * inner, top, z], [x - s * 0.2, y + 0.05, z], 0.07, M.steel());
    this.cyl(0.1, 0.35, M.red(), (s * inner + x - s * 0.2) / 2, (top + y) / 2 + 0.05, z, 'y', 10).rotation.z = s * 0.6;
  }

  mirror(x: number, y: number, z: number, m: THREE.Material) {
    const s = Math.sign(x);
    this.tube([x - s * 0.12, y - 0.08, z], [x + s * 0.12, y, z - 0.05], 0.025, M.dark());
    const h = this.box(0.08, 0.2, 0.3, m, x + s * 0.17, y + 0.02, z - 0.05);
    this.box(0.01, 0.16, 0.24, M.chrome(), x + s * 0.13, y + 0.02, z - 0.05);
    return h;
  }

  roundLight(x: number, y: number, z: number, r: number, facing: 1 | -1, m = M.head()) {
    const housing = this.cyl(r * 1.25, 0.12, M.chrome(), x, y, z, 'z', 16);
    housing.position.z -= facing * 0.03;
    this.cyl(r, 0.13, m, x, y, z + facing * 0.01, 'z', 16);
  }

  jerrycan(x: number, y: number, z: number, color: number, rot = 0) {
    const c = this.rbox(0.18, 0.46, 0.34, 0.03, M.paint(color), x, y, z);
    c.rotation.y = rot;
    this.box(0.06, 0.06, 0.16, M.dark(), x, y + 0.27, z);
  }

  spare(x: number, y: number, z: number, r: number, w: number, axis: 'x' | 'y' | 'z') {
    const pts = [new THREE.Vector2(r * 0.6, -w / 2), new THREE.Vector2(r * 0.95, -w / 2), new THREE.Vector2(r, 0), new THREE.Vector2(r * 0.95, w / 2), new THREE.Vector2(r * 0.6, w / 2)];
    const t = this.add(new THREE.LatheGeometry(pts, 22), M.rubber(), x, y, z);
    const rim = this.add(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w * 0.8, 18), M.steel(), x, y, z);
    for (const o of [t, rim]) {
      if (axis === 'x') o.rotation.z = Math.PI / 2;
      else if (axis === 'z') o.rotation.x = Math.PI / 2;
    }
  }
}

function clampN(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }

// ---------- Rostbüffel: verbrauchter Pickup mit Rammbügel ----------
export function buildRostbueffel(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const W = 2.3, wr = 0.62, wy = 0.62, fz = 1.65, rz = -1.6;
  b.shell({
    z0: -2.55, z1: 2.5, bottom: 0.55, width: W, m: paint,
    arches: [[fz, wy, wr + 0.1], [rz, wy, wr + 0.1]],
    top: [[2.6, 0.78], [2.58, 1.25], [2.4, 1.4], [0.85, 1.52], [-0.5, 1.5], [-2.55, 1.42]],
  });
  b.liner(fz, wy, wr + 0.1, W - 0.1); b.liner(rz, wy, wr + 0.1, W - 0.1);
  // Kabine
  const cab: [number, number][] = [[-0.55, 1.48], [0.85, 1.5], [0.25, 2.38], [-0.42, 2.42], [-0.6, 2.32]];
  b.shell({ z0: -0.6, z1: 0.85, bottom: 1.48, width: W - 0.12, m: paint, top: [[0.25, 2.38], [-0.42, 2.42], [-0.6, 2.32]], bevel: 0.08 });
  b.sideGlass([[-0.48, 1.68], [0.6, 1.68], [0.17, 2.28], [-0.4, 2.3]], W - 0.08);
  b.pane(0.82, 1.58, 0.26, 2.36, W - 0.3);
  b.pane(-0.6, 1.62, -0.6, 2.26, W - 0.5);
  void cab;
  // Ladefläche: Boden, Bordwände, Heckklappe
  b.box(W - 0.3, 0.04, 1.85, M.dark(), 0, 1.44, -1.55);
  for (const s of [-1, 1]) b.box(0.08, 0.14, 1.95, paint, s * (W / 2 - 0.08), 1.53, -1.55);
  b.box(W - 0.15, 0.14, 0.08, paint, 0, 1.53, -2.5);
  // Front: Grill, Scheinwerfer, Blinker, Stoßstange, Rammbügel
  b.box(1.3, 0.42, 0.06, M.plastic(), 0, 1.05, 2.68);
  for (let i = 0; i < 4; i++) b.box(1.26, 0.03, 0.04, M.chrome(), 0, 0.9 + i * 0.1, 2.71);
  for (const s of [-1, 1]) {
    b.box(0.32, 0.2, 0.06, M.head(), s * 0.85, 1.1, 2.69);
    b.box(0.36, 0.24, 0.04, M.chrome(), s * 0.85, 1.1, 2.67);
    b.box(0.18, 0.08, 0.05, M.amber(), s * 0.85, 0.9, 2.69);
  }
  b.rbox(2.35, 0.26, 0.28, 0.06, M.steel(), 0, 0.68, 2.62);
  const bar = M.dark();
  for (const s of [-0.6, 0.6]) b.tube([s, 0.7, 2.78], [s, 1.35, 2.82], 0.06, bar);
  b.tube([-0.6, 1.35, 2.82], [0.6, 1.35, 2.82], 0.06, bar);
  b.tube([-1.0, 0.8, 2.78], [1.0, 0.8, 2.78], 0.06, bar);
  b.roundLight(-0.35, 1.48, 2.85, 0.09, 1); b.roundLight(0.35, 1.48, 2.85, 0.09, 1);
  // Heck
  for (const s of [-1, 1]) b.box(0.2, 0.36, 0.06, M.tail(), s * (W / 2 - 0.2), 1.18, -2.64);
  b.rbox(2.2, 0.2, 0.22, 0.05, M.steel(), 0, 0.68, -2.62);
  b.cyl(0.05, 0.4, M.steel(), 0.7, 0.55, -2.55, 'z', 8);
  // Seitendetails: Türfuge, Griff, Spiegel, Trittbrett, Tankdeckel
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.005);
    b.box(0.01, 0.75, 0.025, M.liner(), x, 1.25, 0.82);
    b.box(0.01, 0.75, 0.025, M.liner(), x, 1.25, -0.58);
    b.box(0.03, 0.05, 0.18, M.chrome(), x + s * 0.01, 1.4, -0.35);
    b.mirror(s * (W / 2 + 0.05), 1.85, 0.6, paint);
    b.box(0.25, 0.05, 1.1, M.steel(), s * (W / 2 + 0.05), 0.55, 0.12);
    b.cyl(0.07, 0.02, M.dark(), x, 1.3, -1.9, 'x', 12);
  }
  // Dachlampen und Antenne
  b.box(1.4, 0.08, 0.14, M.dark(), 0, 2.48, -0.1);
  for (let i = 0; i < 4; i++) b.roundLight(-0.51 + i * 0.34, 2.58, -0.05, 0.065, 1, M.amber());
  b.tube([0.95, 2.3, -0.5], [0.95, 3.4, -0.6], 0.01, M.dark());
  // Ladung: Ersatzrad und Kanister
  b.spare(0.62, 1.56, -1.0, 0.42, 0.26, 'y');
  b.jerrycan(-0.82, 1.7, -2.2, 0x5a6a3a, 0.1);
  b.jerrycan(-0.82, 1.7, -1.8, 0x8a2a1a, -0.05);
  // Räder
  for (const s of [-1, 1]) {
    b.wheel(s * 0.98, wy, fz, wr, 0.4, { front: true, offroad: true, spokes: 6 });
    b.wheel(s * 0.98, wy, rz, wr, 0.4, { front: false, offroad: true, spokes: 6 });
    b.box(0.3, 0.35, 0.02, M.plastic(), s * 0.98, 0.42, rz - wr - 0.12);
  }
  return { wheels: b.wheels, turretZ: -1.55, turretY: 1.62 };
}

// ---------- Sandfloh: Rohrrahmen-Wüstenbuggy mit langem Federweg ----------
export function buildSandfloh(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const tube = M.dark();
  // Bodenwanne
  b.shell({ z0: -1.6, z1: 1.3, bottom: 0.55, width: 1.35, m: M.steel(), top: [[1.5, 0.75], [1.3, 0.85], [-1.6, 0.85]], bevel: 0.04 });
  // Fronthaube aus GFK
  b.shell({ z0: 0.9, z1: 2.25, bottom: 0.78, width: 1.5, m: paint, top: [[2.35, 0.9], [2.2, 1.05], [0.9, 1.2]], bevel: 0.06 });
  // Seitenkästen
  for (const s of [-1, 1]) b.shell({ x: s * 0.75, z0: -0.9, z1: 0.85, bottom: 0.62, width: 0.22, m: paint, top: [[0.85, 0.95], [-0.9, 1.0]], bevel: 0.03 });
  // Überrollkäfig
  const P = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  for (const s of [-1, 1]) {
    b.tube(P(s * 0.68, 0.85, -0.7), P(s * 0.6, 2.05, -0.55), 0.05, tube);   // B-Säule
    b.tube(P(s * 0.62, 2.05, -0.55), P(s * 0.55, 2.0, 0.5), 0.05, tube);    // Dachholm
    b.tube(P(s * 0.55, 2.0, 0.5), P(s * 0.7, 1.05, 1.15), 0.05, tube);      // A-Säule
    b.tube(P(s * 0.6, 2.05, -0.55), P(s * 0.62, 1.0, -1.55), 0.045, tube);  // Strebe nach hinten
    b.tube(P(s * 0.7, 1.05, 1.15), P(s * 0.6, 0.9, 2.2), 0.04, tube);       // Vorderrahmen
    b.tube(P(s * 0.85, 0.62, -0.9), P(s * 0.85, 0.62, 0.85), 0.04, tube);   // Seitenrohr
  }
  b.tube(P(-0.6, 2.05, -0.55), P(0.6, 2.05, -0.55), 0.05, tube);
  b.tube(P(-0.55, 2.0, 0.5), P(0.55, 2.0, 0.5), 0.05, tube);
  b.tube(P(-0.6, 2.05, -0.55), P(0.55, 2.0, 0.5), 0.04, tube);
  // Lichtleiste auf dem Dach
  b.box(1.1, 0.12, 0.1, M.dark(), 0, 2.12, 0.5);
  for (let i = 0; i < 5; i++) b.box(0.18, 0.09, 0.02, M.head(), -0.44 + i * 0.22, 2.12, 0.56);
  // Sitze, Lenkrad, Gurte
  for (const s of [-0.32, 0.32]) {
    b.rbox(0.48, 0.12, 0.5, 0.04, M.seat(), s, 0.95, -0.2);
    const back = b.rbox(0.48, 0.75, 0.12, 0.04, M.seat(), s, 1.35, -0.5);
    back.rotation.x = -0.18;
    b.box(0.05, 0.6, 0.02, M.red(), s - 0.12, 1.35, -0.42);
    b.box(0.05, 0.6, 0.02, M.red(), s + 0.12, 1.35, -0.42);
  }
  const sw = b.add(new THREE.TorusGeometry(0.17, 0.025, 6, 18), M.plastic(), -0.32, 1.35, 0.4);
  sw.rotation.x = -0.9;
  b.tube([-0.32, 1.3, 0.48], [-0.32, 1.05, 0.95], 0.025, M.steel());
  // Heckmotor: Block, Luftfilter, Krümmer und Auspuff
  b.rbox(0.8, 0.5, 0.7, 0.05, M.steel(), 0, 1.05, -1.3);
  b.box(0.7, 0.08, 0.6, M.red(), 0, 1.35, -1.3);
  b.cyl(0.18, 0.28, M.chrome(), 0.25, 1.48, -1.15, 'x', 14);
  for (const s of [-1, 1]) {
    b.tube([s * 0.35, 1.0, -1.4], [s * 0.45, 0.95, -1.85], 0.045, M.steel());
    b.cyl(0.07, 0.4, M.steel(), s * 0.45, 0.95, -2.05, 'z', 10);
  }
  // Ersatzrad stehend hinten
  b.spare(0, 1.25, -1.85, 0.45, 0.28, 'z');
  // Scheinwerfer vorn, Rücklichter
  for (const s of [-1, 1]) {
    b.roundLight(s * 0.45, 1.08, 2.3, 0.1, 1);
    b.box(0.12, 0.08, 0.04, M.tail(), s * 0.55, 0.85, -1.65);
  }
  // Langhub-Fahrwerk
  for (const s of [-1, 1]) {
    b.suspension(s * 1.15, 0.55, 1.6, 0.6, 1.05);
    b.suspension(s * 1.25, 0.78, -1.3, 0.55, 1.3);
  }
  for (const s of [-1, 1]) {
    b.wheel(s * 1.15, 0.55, 1.6, 0.55, 0.36, { front: true, offroad: true, spokes: 5, rim: M.chrome() });
    b.wheel(s * 1.25, 0.82, -1.3, 0.82, 0.62, { front: false, offroad: true, spokes: 8, rim: M.chrome() });
  }
  return { wheels: b.wheels, turretZ: -1.3, turretY: 1.5 };
}

// ---------- Brummbär: schwerer Dreiachser mit Pritsche ----------
export function buildBrummbaer(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.matte(color);
  const W = 2.5, wr = 0.78, wy = 0.78;
  const axles = [2.15, -0.95, -2.55];
  // Leiterrahmen
  for (const s of [-0.55, 0.55]) b.box(0.18, 0.3, 6.6, M.dark(), s, 0.95, -0.1);
  for (const z of [2.6, 1.0, -0.4, -1.8, -3.1]) b.box(1.3, 0.16, 0.14, M.dark(), 0, 0.95, z);
  // Motorhaube und Kotflügel vorn
  b.shell({ z0: 1.1, z1: 3.2, bottom: 1.0, width: 1.5, m: paint, top: [[3.3, 1.2], [3.25, 1.95], [3.05, 2.05], [1.1, 2.12]], bevel: 0.08 });
  for (const s of [-1, 1]) {
    const z0 = axles[0];
    b.shell({ x: s * 1.0, z0: z0 - 1.0, z1: z0 + 1.15, bottom: wy - 0.05, width: 0.66, m: paint, bevel: 0.05,
      arches: [[z0, wy, wr + 0.1]], top: [[z0 + 1.15, wy + 0.35], [z0 + 0.7, wy + wr + 0.22], [z0 - 0.7, wy + wr + 0.22], [z0 - 1.0, wy + 0.5]] });
  }
  // Fahrerhaus
  b.shell({ z0: -0.15, z1: 1.3, bottom: 1.05, width: W, m: paint, top: [[1.3, 2.15], [1.15, 3.1], [1.0, 3.2], [-0.15, 3.2]], bevel: 0.09 });
  b.sideGlass([[0.05, 2.3], [1.05, 2.3], [1.0, 3.0], [0.05, 3.0]], W + 0.02);
  b.pane(1.28, 2.25, 1.14, 3.05, W - 0.35);
  for (const s of [-1, 1]) {
    b.box(0.01, 1.85, 0.025, M.liner(), s * (W / 2 + 0.01), 2.1, 0.05);
    b.box(0.04, 0.05, 0.2, M.chrome(), s * (W / 2 + 0.02), 2.2, 0.3);
    b.mirror(s * (W / 2 + 0.25), 2.6, 1.1, M.dark());
    b.box(0.4, 0.05, 0.4, M.steel(), s * (W / 2 - 0.05), 1.0, 0.55);
    b.box(0.4, 0.05, 0.4, M.steel(), s * (W / 2 - 0.05), 1.5, 0.55);
  }
  // Kühlergrill, Rammschutz, Scheinwerfer
  b.box(1.3, 0.75, 0.06, M.plastic(), 0, 1.55, 3.3);
  for (let i = 0; i < 6; i++) b.box(0.05, 0.7, 0.05, M.steel(), -0.5 + i * 0.2, 1.55, 3.34);
  for (const s of [-1, 1]) b.roundLight(s * 0.95, 1.55, 3.0 + 0.32, 0.14, 1);
  b.rbox(2.6, 0.3, 0.35, 0.06, M.dark(), 0, 0.9, 3.45);
  for (const s of [-0.9, -0.3, 0.3, 0.9]) b.tube([s, 0.95, 3.6], [s, 2.0, 3.55], 0.06, M.steel());
  b.tube([-1.0, 2.0, 3.55], [1.0, 2.0, 3.55], 0.06, M.steel());
  b.tube([-1.0, 1.45, 3.62], [1.0, 1.45, 3.62], 0.06, M.steel());
  // Schnorchel und Auspuffrohr
  b.cyl(0.1, 1.6, M.dark(), 1.15, 2.6, 1.15, 'y', 10);
  b.box(0.25, 0.2, 0.3, M.dark(), 1.15, 3.42, 1.25);
  b.cyl(0.09, 2.2, M.steel(), -1.1, 2.3, -0.25, 'y', 10);
  b.cyl(0.11, 0.25, M.dark(), -1.1, 3.4, -0.25, 'y', 10);
  // Tank und Werkzeugkiste
  b.cyl(0.32, 1.1, M.steel(), 1.0, 1.15, -0.4, 'z', 16);
  b.box(0.5, 0.5, 0.9, M.dark(), -1.0, 1.2, -0.45);
  // Pritsche mit Holzboden, Bordwänden und Spriegeln
  b.box(W, 0.2, 4.1, M.dark(), 0, 1.3, -1.95);
  for (let i = 0; i < 8; i++) b.box(W - 0.1, 0.06, 0.48, M.wood(), 0, 1.43, -0.15 - i * 0.51);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.box(0.06, 0.16, 4.05, M.wood(), s * (W / 2 - 0.03), 1.58 + i * 0.18, -1.95);
    for (const z of [-0.2, -1.2, -2.2, -3.25]) b.box(0.1, 0.65, 0.1, M.dark(), s * (W / 2 - 0.02), 1.75, z);
  }
  b.box(W, 0.55, 0.08, paint, 0, 1.7, -4.0);
  // aufgerollte Plane
  b.cyl(0.18, W - 0.2, M.canvas(), 0, 2.15, -0.25, 'x', 12);
  // Heck: Lichter, Unterfahrschutz
  for (const s of [-1, 1]) {
    b.box(0.25, 0.15, 0.05, M.tail(), s * 0.95, 1.05, -4.05);
    b.box(0.08, 0.12, 0.05, M.amber(), s * 0.7, 1.05, -4.05);
  }
  b.box(W - 0.1, 0.9, 0.06, M.dark(), 0, 1.0, -3.99); // Rückwand trägt die Leuchten
  b.box(2.2, 0.12, 0.12, M.steel(), 0, 0.6, -4.0);
  for (const s of [-0.8, 0.8]) b.box(0.08, 0.45, 0.08, M.steel(), s, 0.8, -3.95);
  // Räder: Zwillingsachsen hinten
  axles.forEach((z, i) => {
    for (const s of [-1, 1]) {
      b.wheel(s * 1.12, wy, z, wr, 0.55, { front: i === 0, offroad: true, spokes: 8 });
      if (i > 0) {
        b.box(0.5, 0.45, 0.03, M.plastic(), s * 1.12, 0.55, z - wr - 0.08);
        b.box(0.62, 0.06, 0.06, M.dark(), s * 0.9, 0.8, z - wr - 0.08); // Halter zum Rahmen
        b.box(0.06, 0.22, 0.06, M.dark(), s * 0.6, 0.9, z - wr - 0.08);
      }
    }
  });
  for (const s of [-1, 1]) {
    const f = b.box(0.65, 0.06, 2.6, paint, s * 1.12, wy + wr + 0.13, -1.75);
    f.castShadow = true;
  }
  return { wheels: b.wheels, turretZ: -2.0, turretY: 1.5 };
}

// ---------- Zischer: flaches Sportcoupé mit Heckflügel ----------
export function buildZischer(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const W = 2.05, wr = 0.47, wy = 0.47, fz = 1.5, rz = -1.45;
  b.shell({
    z0: -2.35, z1: 2.35, bottom: 0.28, width: W, m: paint, bevel: 0.12,
    arches: [[fz, wy, wr + 0.08], [rz, wy, wr + 0.08]],
    top: [[2.45, 0.42], [2.42, 0.62], [2.0, 0.82], [0.85, 0.98], [0.15, 1.4], [-0.45, 1.42], [-1.6, 1.1], [-2.2, 1.0], [-2.4, 0.95], [-2.45, 0.55]],
  });
  b.liner(fz, wy, wr + 0.08, W - 0.2); b.liner(rz, wy, wr + 0.08, W - 0.2);
  b.sideGlass([[-1.25, 1.02], [0.72, 1.0], [0.12, 1.33], [-0.45, 1.35]], W + 0.03);
  b.pane(0.85, 0.99, 0.16, 1.39, W - 0.55);
  b.pane(-0.46, 1.41, -1.58, 1.1, W - 0.6);
  // Haubenhutze und Luftschlitze
  b.shell({ z0: 0.95, z1: 1.75, bottom: 0.9, width: 0.6, m: paint, top: [[1.75, 0.9], [1.65, 1.02], [0.95, 1.08]], bevel: 0.03 });
  b.box(0.45, 0.09, 0.04, M.plastic(), 0, 1.0, 1.72);
  // Front: schmale Scheinwerfer, Lufteinlass, Splitter
  for (const s of [-1, 1]) {
    const h = b.box(0.5, 0.08, 0.16, M.head(), s * 0.7, 0.68, 2.3);
    h.rotation.x = 0.35;
    b.box(0.3, 0.1, 0.05, M.plastic(), s * 0.68, 0.42, 2.45);
  }
  b.box(0.9, 0.16, 0.05, M.plastic(), 0, 0.45, 2.46);
  b.box(W + 0.05, 0.04, 0.35, M.plastic(), 0, 0.28, 2.35);
  // Seitenschweller, Türfuge, Startnummer, Spiegel
  for (const s of [-1, 1]) {
    b.box(0.08, 0.12, 2.0, M.plastic(), s * (W / 2 + 0.02), 0.34, 0.02);
    b.box(0.01, 0.55, 0.025, M.liner(), s * (W / 2 + 0.005), 0.75, 0.7);
    b.box(0.01, 0.5, 0.025, M.liner(), s * (W / 2 + 0.005), 0.75, -0.9);
    const disc = b.add(new THREE.CircleGeometry(0.24, 24), M.cream(), s * (W / 2 + 0.008), 0.68, -0.1);
    disc.rotation.y = s * Math.PI / 2;
    b.mirror(s * (W / 2 - 0.05), 1.05, 0.7, paint);
  }
  // Heckflügel
  for (const s of [-0.65, 0.65]) b.box(0.06, 0.32, 0.22, M.plastic(), s, 1.12, -2.1);
  const wing = b.rbox(1.95, 0.06, 0.45, 0.02, M.plastic(), 0, 1.3, -2.15);
  wing.rotation.x = 0.1;
  for (const s of [-1, 1]) b.box(0.04, 0.22, 0.5, M.plastic(), s * 0.98, 1.3, -2.15);
  // Heck: Leuchtband, Diffusor, Doppelrohre
  b.box(1.75, 0.08, 0.05, M.tail(), 0, 0.85, -2.58);
  b.box(W, 0.14, 0.3, M.plastic(), 0, 0.33, -2.35);
  for (const s of [-0.35, -0.18, 0.18, 0.35]) b.cyl(0.055, 0.25, M.chrome(), s, 0.36, -2.45, 'z', 12);
  // Räder mit Speichenfelgen und roten Bremssätteln
  for (const s of [-1, 1]) {
    b.wheel(s * 0.86, wy, fz, wr, 0.34, { front: true, spokes: 5, rim: M.chrome(), caliper: true });
    b.wheel(s * 0.88, wy, rz, wr + 0.02, 0.4, { front: false, spokes: 5, rim: M.chrome(), caliper: true });
  }
  return { wheels: b.wheels, turretZ: -0.55, turretY: 1.42 };
}

// ---------- Wüstenwolf: breiter, flacher Militär-Geländewagen mit Tarnlack ----------
let camoTex: THREE.CanvasTexture | null = null;
function camo(): THREE.CanvasTexture {
  if (camoTex) return camoTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c2a676';
  g.fillRect(0, 0, 512, 512);
  // unregelmäßige Tarnflecken in Braun und Oliv
  for (const [col, n] of [['#8a6a44', 16], ['#6b6a45', 12], ['#3f3528', 7]] as const) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const cx = Math.random() * 512, cy = Math.random() * 512, r = 30 + Math.random() * 50;
      g.beginPath();
      for (let k = 0; k <= 14; k++) {
        const a = (k / 14) * Math.PI * 2, rr = r * (0.6 + Math.random() * 0.6);
        const x = cx + Math.cos(a) * rr * 1.5, y = cy + Math.sin(a) * rr;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.fill();
    }
  }
  // Staub und Kratzer darüber
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(200,180,140,${Math.random() * 0.15})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  camoTex = new THREE.CanvasTexture(c);
  camoTex.colorSpace = THREE.SRGBColorSpace;
  camoTex.wrapS = camoTex.wrapT = THREE.RepeatWrapping;
  camoTex.repeat.set(0.25, 0.25);
  return camoTex;
}

export function buildWuestenwolf(root: THREE.Group): ModelResult {
  const b = new Builder(root);
  const paint = mat('camo', () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: camo(), roughness: 0.85, metalness: 0.15 }));
  const W = 2.55, wr = 0.62, wy = 0.62, fz = 1.75, rz = -1.65;
  // breite, flache Wanne mit schräger Haube und kantigem Heck
  b.shell({
    z0: -2.45, z1: 2.4, bottom: 0.7, width: W, m: paint, bevel: 0.05,
    arches: [[fz, wy, wr + 0.14], [rz, wy, wr + 0.14]],
    top: [[2.55, 0.9], [2.55, 1.32], [2.3, 1.42], [0.75, 1.62], [0.55, 1.62], [-2.45, 1.55]],
  });
  b.liner(fz, wy, wr + 0.14, W - 0.1); b.liner(rz, wy, wr + 0.14, W - 0.1);
  // Kabine: flaches Dach, steile Frontscheibe in zwei Teilen
  b.shell({ z0: -1.25, z1: 0.75, bottom: 1.55, width: W - 0.2, m: paint, bevel: 0.05, top: [[0.62, 2.42], [-1.25, 2.42]] });
  for (const s of [-1, 1]) b.pane(0.74, 1.66, 0.63, 2.34, (W - 0.6) / 2, 0.06).position.x = s * (W - 0.6) / 4 + s * 0.04;
  b.box(0.08, 0.75, 0.06, paint, 0, 2.0, 0.73);
  b.sideGlass([[-1.05, 1.82], [0.52, 1.82], [0.55, 2.3], [-1.05, 2.3]], W - 0.16);
  // Türen mit Fugen und Griffen, Türsäulen
  for (const s of [-1, 1]) {
    const x = s * ((W - 0.2) / 2 + 0.005);
    for (const z of [0.58, -0.25, -1.1]) b.box(0.01, 0.8, 0.03, M.liner(), x, 1.95, z);
    b.box(0.03, 0.05, 0.16, M.dark(), x + s * 0.01, 1.75, 0.1);
    b.box(0.03, 0.05, 0.16, M.dark(), x + s * 0.01, 1.75, -0.75);
    b.mirror(s * (W / 2 + 0.05), 2.0, 0.55, M.dark());
    // Trittstufe und Abschlepphaken
    b.box(0.25, 0.06, 1.3, M.dark(), s * (W / 2 + 0.02), 0.72, -0.3);
  }
  // Dachluke mit Ring
  b.add(new THREE.TorusGeometry(0.55, 0.06, 8, 24), M.dark(), 0, 2.47, -0.35).rotation.x = Math.PI / 2;
  // Front: Schlitzgrill, versenkte Scheinwerfer, Rammbalken, Seilwinde
  b.box(1.4, 0.38, 0.05, M.plastic(), 0, 1.12, 2.58);
  for (let i = 0; i < 7; i++) b.box(0.06, 0.34, 0.06, paint, -0.6 + i * 0.2, 1.12, 2.6);
  for (const s of [-1, 1]) {
    b.box(0.3, 0.2, 0.06, M.dark(), s * 0.95, 1.12, 2.57);
    b.cyl(0.08, 0.07, M.head(), s * 0.88, 1.12, 2.6, 'z', 14);
    b.cyl(0.08, 0.07, M.head(), s * 1.04, 1.12, 2.6, 'z', 14);
    b.box(0.12, 0.08, 0.05, M.amber(), s * 0.95, 0.96, 2.6);
    b.cyl(0.06, 0.25, M.dark(), s * 0.75, 0.78, 2.66, 'z', 8);
  }
  b.box(2.3, 0.22, 0.2, M.dark(), 0, 0.78, 2.6);
  b.cyl(0.14, 0.7, M.steel(), 0, 0.9, 2.72, 'x', 12);
  // Heck: Leuchten, Ersatzrad hochkant, Kanister
  for (const s of [-1, 1]) b.box(0.22, 0.18, 0.05, M.tail(), s * 1.0, 1.25, -2.48);
  b.spare(0.55, 1.1, -2.65, 0.48, 0.3, 'z');
  b.jerrycan(-0.6, 1.1, -2.62, 0x5a6a3a);
  b.box(2.3, 0.18, 0.18, M.dark(), 0, 0.78, -2.5);
  // Antennen hinten
  for (const s of [-1, 1]) b.tube([s * 1.05, 1.6, -2.2], [s * 1.12, 3.6, -2.3], 0.012, M.dark());
  // Räder: breite Geländereifen, Beadlock-Felgen
  for (const s of [-1, 1]) {
    b.wheel(s * 1.12, wy, fz, wr, 0.48, { front: true, offroad: true, spokes: 8, rim: M.dark() });
    b.wheel(s * 1.12, wy, rz, wr, 0.48, { front: false, offroad: true, spokes: 8, rim: M.dark() });
    b.box(0.45, 0.35, 0.03, M.plastic(), s * 1.12, 0.45, rz - wr - 0.15);
  }
  return { wheels: b.wheels, turretZ: -0.35, turretY: 2.48 };
}

// ---------- Dünenhai: langer Wüstenbuggy mit Rohrrahmen und GFK-Hülle ----------
export function buildDuenenhai(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const white = M.cream();
  const tube = M.dark();
  const fz = 1.95, rz = -1.75, wr = 0.7;
  // flache Bodenwanne und flacher Bug
  b.shell({ z0: -2.0, z1: 1.6, bottom: 0.75, width: 1.5, m: M.steel(), bevel: 0.04, top: [[1.9, 0.95], [1.6, 1.05], [-2.0, 1.05]] });
  b.shell({ z0: 1.0, z1: 2.7, bottom: 0.95, width: 1.65, m: paint, bevel: 0.06, top: [[2.85, 1.05], [2.6, 1.22], [1.0, 1.42]] });
  // Seitenhülle mit Zierstreifen
  for (const s of [-1, 1]) {
    b.shell({ x: s * 0.8, z0: -1.4, z1: 1.0, bottom: 0.85, width: 0.12, m: paint, bevel: 0.02, top: [[1.0, 1.35], [-1.4, 1.5]] });
    b.box(0.13, 0.08, 2.3, white, s * 0.8, 1.2, -0.2);
  }
  // Heckmotor unter Gitterabdeckung, große Hutze auf dem Dach
  b.rbox(1.1, 0.55, 1.0, 0.06, M.steel(), 0, 1.25, -1.55);
  for (let i = 0; i < 6; i++) b.box(1.0, 0.03, 0.05, tube, 0, 1.55, -1.95 + i * 0.16);
  b.shell({ z0: -0.9, z1: 0.6, bottom: 2.25, width: 0.7, m: paint, bevel: 0.04, top: [[0.6, 2.35], [0.45, 2.5], [-0.9, 2.45]] });
  b.box(0.5, 0.16, 0.04, M.plastic(), 0, 2.38, 0.6);
  // Käfig
  const P = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  for (const s of [-1, 1]) {
    b.tube(P(s * 0.75, 1.05, -0.9), P(s * 0.62, 2.28, -0.75), 0.055, tube);
    b.tube(P(s * 0.62, 2.28, -0.75), P(s * 0.58, 2.26, 0.55), 0.055, tube);
    b.tube(P(s * 0.58, 2.26, 0.55), P(s * 0.78, 1.38, 1.2), 0.055, tube);
    b.tube(P(s * 0.62, 2.28, -0.75), P(s * 0.6, 1.4, -2.0), 0.05, tube);
    b.tube(P(s * 0.6, 1.4, -2.0), P(s * 0.6, 0.95, -2.2), 0.05, tube);
    b.tube(P(s * 0.78, 1.38, 1.2), P(s * 0.7, 1.1, 2.6), 0.045, tube);
  }
  b.tube(P(-0.62, 2.28, -0.75), P(0.62, 2.28, -0.75), 0.055, tube);
  b.tube(P(-0.58, 2.26, 0.55), P(0.58, 2.26, 0.55), 0.055, tube);
  b.tube(P(-0.6, 1.4, -2.0), P(0.6, 1.4, -2.0), 0.05, tube);
  // Netzfenster an den Seiten
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) b.tube(P(s * 0.66, 1.5 + i * 0.14, -0.7), P(s * 0.66, 1.5 + i * 0.14, 0.45), 0.012, M.plastic());
  }
  // zwei Schalensitze hintereinander versetzt, Lenkrad
  for (const [x, z] of [[-0.3, 0.05], [0.3, 0.05]] as const) {
    b.rbox(0.45, 0.12, 0.45, 0.04, M.seat(), x, 1.12, z);
    const back = b.rbox(0.45, 0.8, 0.1, 0.04, M.seat(), x, 1.55, z - 0.28);
    back.rotation.x = -0.2;
  }
  const sw = b.add(new THREE.TorusGeometry(0.16, 0.025, 6, 18), M.plastic(), -0.3, 1.55, 0.5);
  sw.rotation.x = -1.0;
  b.tube([-0.3, 1.55, 0.5], [-0.3, 1.3, 1.05], 0.03, M.dark()); // Lenksäule
  // LED-Leiste, Scheinwerferpaar, Rücklichter
  b.box(1.1, 0.12, 0.12, M.dark(), 0, 2.36, 0.62);
  for (let i = 0; i < 6; i++) b.box(0.15, 0.08, 0.02, M.head(), -0.45 + i * 0.18, 2.36, 0.69);
  for (const s of [-1, 1]) {
    b.roundLight(s * 0.5, 1.2, 2.78, 0.11, 1);
    b.box(0.18, 0.1, 0.04, M.tail(), s * 0.5, 1.2, -2.25);
  }
  // Ersatzrad flach hinten, Auspuffrohre nach oben
  b.spare(0, 1.72, -1.55, 0.55, 0.3, 'y');
  for (const s of [-1, 1]) b.tube([s * 0.35, 1.2, -2.0], [s * 0.4, 1.55, -2.35], 0.06, M.steel());
  // Langhubfahrwerk mit Federbeinen
  for (const s of [-1, 1]) {
    b.suspension(s * 1.2, 0.7, fz, 0.6, 1.35);
    b.suspension(s * 1.25, 0.7, rz, 0.55, 1.55);
  }
  for (const s of [-1, 1]) {
    b.wheel(s * 1.2, 0.7, fz, wr, 0.5, { front: true, offroad: true, spokes: 6, rim: M.chrome() });
    b.wheel(s * 1.25, 0.7, rz, wr, 0.55, { front: false, offroad: true, spokes: 6, rim: M.chrome() });
  }
  return { wheels: b.wheels, turretZ: -1.55, turretY: 1.95 };
}

// ---------- Senfdose: großer, gelber Kombi-SUV mit langem Dach ----------
export function buildSenfdose(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const W = 2.3, wr = 0.56, wy = 0.56, fz = 1.75, rz = -1.6;
  // Unterbau mit kurzer, abfallender Haube und senkrechtem Heck
  b.shell({
    z0: -2.55, z1: 2.5, bottom: 0.48, width: W, m: paint, bevel: 0.1,
    arches: [[fz, wy, wr + 0.1], [rz, wy, wr + 0.1]],
    top: [[2.64, 0.7], [2.64, 1.3], [2.5, 1.4], [1.0, 1.48], [-2.6, 1.45]],
  });
  b.liner(fz, wy, wr + 0.1, W - 0.12); b.liner(rz, wy, wr + 0.1, W - 0.12);
  // langer Aufbau: schräge Frontscheibe, flaches Dach bis ganz nach hinten
  b.shell({ z0: -2.55, z1: 1.0, bottom: 1.4, width: W - 0.12, m: paint, bevel: 0.08, top: [[1.0, 1.48], [0.3, 2.3], [-2.5, 2.32], [-2.58, 2.22]] });
  b.pane(0.97, 1.54, 0.32, 2.25, W - 0.45);
  b.pane(-2.58, 1.6, -2.58, 2.15, W - 0.7);
  // drei Seitenfenster mit Säulen dazwischen
  b.sideGlass([[0.08, 1.62], [0.78, 1.62], [0.26, 2.2], [0.08, 2.2]], W - 0.06);
  b.sideGlass([[-1.05, 1.62], [-0.02, 1.62], [-0.02, 2.2], [-1.05, 2.2]], W - 0.06);
  b.sideGlass([[-2.25, 1.62], [-1.15, 1.62], [-1.15, 2.2], [-2.25, 2.2]], W - 0.06);
  // Dachreling
  for (const s of [-1, 1]) {
    b.box(0.05, 0.05, 2.8, M.dark(), s * 0.88, 2.45, -0.95);
    for (const z of [0.25, -0.95, -2.2]) b.box(0.06, 0.12, 0.08, M.dark(), s * 0.88, 2.38, z);
  }
  // Seitenleiste, Türfugen, Griffe, Spiegel, Schweller
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.01);
    b.box(0.03, 0.12, 4.3, M.plastic(), x, 0.78, 0.0);
    for (const z of [0.95, 0.0, -1.1]) b.box(0.01, 0.9, 0.025, M.liner(), x, 1.12, z);
    b.box(0.03, 0.05, 0.18, M.chrome(), x + s * 0.01, 1.22, 0.65);
    b.box(0.03, 0.05, 0.18, M.chrome(), x + s * 0.01, 1.22, -0.35);
    b.mirror(s * (W / 2 - 0.02), 1.65, 0.85, paint);
  }
  // Front: breiter Chromgrill, rechteckige Scheinwerfer, Stoßstange
  b.box(1.25, 0.56, 0.05, M.plastic(), 0, 1.0, 2.7);
  for (let i = 0; i < 5; i++) b.box(1.2, 0.04, 0.04, M.chrome(), 0, 0.8 + i * 0.1, 2.73);
  b.box(1.32, 0.62, 0.03, M.chrome(), 0, 1.0, 2.685);
  for (const s of [-1, 1]) {
    b.box(0.34, 0.3, 0.05, M.head(), s * 0.88, 1.08, 2.68);
    b.box(0.36, 0.32, 0.03, M.chrome(), s * 0.88, 1.08, 2.665);
    b.box(0.1, 0.3, 0.05, M.amber(), s * 1.08, 1.08, 2.66);
  }
  b.rbox(2.3, 0.26, 0.26, 0.08, M.plastic(), 0, 0.6, 2.62);
  // Heck: hohe, schmale Rückleuchten, Griffleiste, Nummernschild, Stoßstange, Auspuff
  for (const s of [-1, 1]) { b.box(0.14, 1.1, 0.05, M.tail(), s * 1.0, 1.55, -2.66); b.box(0.14, 0.12, 0.05, M.amber(), s * 1.0, 0.95, -2.66); }
  b.box(0.7, 0.06, 0.04, M.chrome(), 0, 1.25, -2.64);
  b.box(0.52, 0.14, 0.02, M.cream(), 0, 1.0, -2.65);
  b.rbox(2.3, 0.24, 0.26, 0.08, M.plastic(), 0, 0.6, -2.6);
  b.cyl(0.05, 0.3, M.steel(), -0.7, 0.45, -2.62, 'z', 10);
  // Räder mit Speichenfelgen
  for (const s of [-1, 1]) {
    b.wheel(s * 0.95, wy, fz, wr, 0.36, { front: true, spokes: 6, rim: M.chrome() });
    b.wheel(s * 0.95, wy, rz, wr, 0.36, { front: false, spokes: 6, rim: M.chrome() });
  }
  return { wheels: b.wheels, turretZ: -0.9, turretY: 2.45 };
}

// ---------- Kirschbock: kantiger Luxus-Geländewagen in Hellrot mit silbernen Anbauteilen ----------
export function buildKirschbock(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.gloss(color);
  const silver = M.silver();
  const W = 2.2, wr = 0.52, wy = 0.52, fz = 1.5, rz = -1.45;
  // Unterbau: senkrechte Seiten, flache, waagerechte Haube
  b.shell({
    z0: -2.4, z1: 2.4, bottom: 0.5, width: W, m: paint, bevel: 0.04,
    arches: [[fz, wy, wr + 0.1], [rz, wy, wr + 0.1]],
    top: [[2.46, 0.62], [2.46, 1.3], [2.38, 1.36], [0.95, 1.38], [-2.4, 1.38]],
  });
  b.liner(fz, wy, wr + 0.1, W - 0.1); b.liner(rz, wy, wr + 0.1, W - 0.1);
  // Kastenaufbau: fast senkrechte Frontscheibe, flaches Dach, senkrechtes Heck
  b.shell({ z0: -2.4, z1: 0.95, bottom: 1.32, width: W - 0.08, m: paint, bevel: 0.04, top: [[0.95, 1.38], [0.76, 2.3], [-2.34, 2.32], [-2.4, 2.26]] });
  b.pane(0.94, 1.44, 0.78, 2.24, W - 0.4, 0.05);
  // Seitenfenster: vorne, hinten, Heckfenster seitlich
  b.sideGlass([[-0.15, 1.52], [0.74, 1.52], [0.6, 2.18], [-0.15, 2.18]], W - 0.04);
  b.sideGlass([[-1.25, 1.52], [-0.27, 1.52], [-0.27, 2.18], [-1.25, 2.18]], W - 0.04);
  b.sideGlass([[-2.2, 1.52], [-1.37, 1.52], [-1.37, 2.18], [-2.2, 2.18]], W - 0.04);
  // Dachkante als Regenrinne
  for (const s of [-1, 1]) b.box(0.04, 0.04, 3.2, M.dark(), s * (W / 2 - 0.02), 2.3, -0.75);
  // eckige Kotflügelverbreiterungen und Blinker oben auf den vorderen Kotflügeln
  for (const s of [-1, 1]) {
    for (const z of [fz, rz]) {
      b.box(0.08, 0.06, 1.4, paint, s * (W / 2 + 0.03), 1.18, z);
      b.box(0.08, 0.5, 0.06, paint, s * (W / 2 + 0.03), 0.95, z + 0.68);
      b.box(0.08, 0.5, 0.06, paint, s * (W / 2 + 0.03), 0.95, z - 0.68);
    }
    b.box(0.22, 0.1, 0.2, M.amber(), s * 0.88, 1.43, 2.25);
    b.box(0.24, 0.03, 0.22, silver, s * 0.88, 1.38, 2.25);
  }
  // Türen: Fugen, außenliegende Scharniere, silberne Griffe, Spiegel
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.005);
    for (const z of [0.9, -0.21, -1.31]) b.box(0.01, 1.4, 0.025, M.liner(), x, 1.55, z);
    for (const y of [1.15, 1.95]) b.box(0.05, 0.12, 0.08, M.dark(), x + s * 0.02, y, 0.86);
    b.box(0.04, 0.06, 0.2, silver, x + s * 0.02, 1.25, 0.3);
    b.box(0.04, 0.06, 0.2, silver, x + s * 0.02, 1.25, -0.8);
    b.mirror(s * (W / 2 + 0.02), 1.72, 0.78, paint);
  }
  // Front: Grill mit drei silbernen Querstreben, runde Scheinwerfer
  b.box(1.0, 0.42, 0.05, M.plastic(), 0, 1.05, 2.47);
  for (let i = 0; i < 3; i++) b.box(0.98, 0.05, 0.05, silver, 0, 0.92 + i * 0.13, 2.5);
  b.box(1.06, 0.48, 0.03, silver, 0, 1.05, 2.455);
  for (const s of [-1, 1]) b.roundLight(s * 0.72, 1.06, 2.48, 0.15, 1);
  // silberne Frontstoßstange, um die Ecken bis zu den Radkästen gezogen
  b.rbox(2.24, 0.3, 0.32, 0.07, silver, 0, 0.66, 2.52);
  for (const s of [-1, 1]) {
    b.box(0.14, 0.3, 0.34, silver, s * 1.06, 0.66, 2.26);
    b.cyl(0.06, 0.06, M.head(), s * 0.75, 0.66, 2.69, 'z', 12); // Nebelscheinwerfer
    b.box(0.08, 0.08, 0.1, M.dark(), s * 0.5, 0.5, 2.68); // Abschleppöse
  }
  b.box(1.4, 0.05, 0.1, M.plastic(), 0, 0.78, 2.69);
  // silberne untere Seitenschürzen zwischen den Rädern mit Trittfläche
  const skirtZ0 = rz + wr + 0.14, skirtZ1 = fz - wr - 0.14;
  for (const s of [-1, 1]) {
    const len = skirtZ1 - skirtZ0, zc = (skirtZ0 + skirtZ1) / 2;
    b.rbox(0.16, 0.24, len, 0.04, silver, s * (W / 2 + 0.04), 0.64, zc);
    b.box(0.2, 0.025, len - 0.1, M.plastic(), s * (W / 2 + 0.06), 0.77, zc);
    // Schürzenstücke vor und hinter den Rädern
    b.box(0.14, 0.24, 0.16, silver, s * (W / 2 + 0.03), 0.64, fz + wr + 0.2);
    b.box(0.14, 0.24, 0.16, silver, s * (W / 2 + 0.03), 0.64, rz - wr - 0.2);
  }
  // Heck: seitlich angeschlagene Hecktür mit Ersatzrad, hohe Rückleuchten
  b.pane(-2.4, 1.55, -2.4, 2.15, W - 0.7, 0.03);
  b.box(0.01, 1.5, 0.03, M.liner(), 0.95, 1.55, -2.41);
  for (const s of [-1, 1]) {
    b.box(0.18, 0.5, 0.05, M.tail(), s * 0.96, 1.0, -2.42);
    b.box(0.18, 0.1, 0.05, M.amber(), s * 0.96, 1.3, -2.42);
  }
  b.spare(-0.05, 1.3, -2.58, 0.48, 0.28, 'z');
  b.cyl(0.36, 0.06, paint, -0.05, 1.3, -2.73, 'z', 24); // Radabdeckung in Wagenfarbe
  b.cyl(0.4, 0.02, silver, -0.05, 1.3, -2.71, 'z', 24);
  b.box(0.52, 0.14, 0.02, M.cream(), 0, 0.92, -2.43);
  // silberne Heckstoßstange mit Trittschutz und Ecken
  b.rbox(2.24, 0.3, 0.3, 0.07, silver, 0, 0.66, -2.5);
  for (const s of [-1, 1]) b.box(0.14, 0.3, 0.34, silver, s * 1.06, 0.66, -2.24);
  b.box(1.2, 0.04, 0.12, M.plastic(), 0, 0.82, -2.55);
  // Auspuff unter der Heckstoßstange
  b.cyl(0.05, 0.3, M.steel(), -0.7, 0.45, -2.6, 'z', 10);
  // Räder: grobe Geländereifen auf silbernen Felgen
  for (const s of [-1, 1]) {
    b.wheel(s * 0.98, wy, fz, wr, 0.38, { front: true, offroad: true, spokes: 5, rim: silver });
    b.wheel(s * 0.98, wy, rz, wr, 0.38, { front: false, offroad: true, spokes: 5, rim: silver });
  }
  return { wheels: b.wheels, turretZ: -0.75, turretY: 2.34 };
}
