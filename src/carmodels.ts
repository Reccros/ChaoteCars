import * as THREE from 'three';
import { weathered } from './render';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Detaillierte, realistischere Fahrzeugmodelle (eigene Entwürfe).
// Karosserien entstehen aus Seitenprofilen mit echten Radkästen, dazu PBR-Materialien
// mit Schmutz- und Rostschicht, Glas, Scheinwerfern, Felgen mit Speichen und Profilreifen.

export interface WheelRig { steer: THREE.Group; spin: THREE.Group; front: boolean; }
export interface ModelResult { wheels: WheelRig[]; turretZ: number; turretY: number; travel?: number; } // travel: sichtbarer Federweg (0 = starr)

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
/** Lackflächen der Autos (werden bei voller Gold-Panzerung golden) */
export const paintMats = new WeakSet<THREE.Material>();
function mat(key: string, make: () => THREE.Material) {
  let m = cache.get(key);
  if (!m) {
    m = make();
    cache.set(key, m);
    if (/^(paint|gloss|matte|red$|cream$)/.test(key)) paintMats.add(m);
  }
  return m;
}
/** glänzender Goldlack für Autos mit 10 Gold-Platten */
export function goldPaint() {
  return mat('goldpaint', () => new THREE.MeshPhysicalMaterial({ color: 0xffc23d, roughness: 0.14, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 }));
}
/** Fahrzeug-Verwitterung im Modellraum (wandert nicht mit, wenn das Auto fährt) */
const Wx = <T extends THREE.MeshStandardMaterial>(m: T, tint = 0.15, bump = 0.1, scale = 2) =>
  weathered(m, { space: 'object', tint, bump, scale, dirt: 0x6a5238 });
/** Autolack: Grundlack mit Klarlackschicht darüber (spiegelt Himmel und Sonne) */
const lacquer = (color: number, rough: number, metal: number, coat: number, map: THREE.Texture | null = grime()) =>
  Wx(new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, map, clearcoat: coat, clearcoatRoughness: 0.18 }), 0.12, 0.03);

export const M = {
  paint: (color: number) => mat('paint' + color, () => lacquer(color, 0.5, 0.3, 0.55)),
  matte: (color: number) => mat('matte' + color, () => Wx(new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.1, map: grime() }), 0.2, 0.1)),
  rubber: () => mat('rubber', () => Wx(new THREE.MeshStandardMaterial({ color: 0x1e1d1c, roughness: 0.92, metalness: 0 }), 0.2, 0.25, 0.8)),
  steel: () => mat('steel', () => Wx(new THREE.MeshStandardMaterial({ color: 0x5f5c59, roughness: 0.42, metalness: 0.9 }), 0.25, 0.1, 1.5)),
  chrome: () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xe2e2e2, roughness: 0.12, metalness: 1 })),
  dark: () => mat('dark', () => Wx(new THREE.MeshStandardMaterial({ color: 0x252422, roughness: 0.65, metalness: 0.45 }), 0.2, 0.1)),
  plastic: () => mat('plastic', () => Wx(new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.78, metalness: 0.0 }), 0.15, 0.1)),
  // Glas: kaum eigene Farbe, durchscheinend, spiegelt je flacher man draufschaut umso stärker
  glass: () => mat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x06090b, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.93, clearcoat: 1, clearcoatRoughness: 0.01, envMapIntensity: 2.4, specularIntensity: 1 })),
  head: () => mat('head', () => new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 2.2, roughness: 0.15 })),
  tail: () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0x8a0d0d, emissive: 0xa00808, emissiveIntensity: 1.4, roughness: 0.2 })),
  amber: () => mat('amber', () => new THREE.MeshStandardMaterial({ color: 0xd98a1a, emissive: 0x8a4a05, emissiveIntensity: 1.1, roughness: 0.2 })),
  liner: () => mat('liner', () => Wx(new THREE.MeshStandardMaterial({ color: 0x161513, roughness: 1, side: THREE.DoubleSide }), 0.2, 0.15)),
  wood: () => mat('wood', () => Wx(new THREE.MeshStandardMaterial({ color: 0x6e5236, roughness: 0.9, map: grime() }), 0.3, 0.2, 1.2)),
  canvas: () => mat('canvas', () => Wx(new THREE.MeshStandardMaterial({ color: 0x6f6a4c, roughness: 1, map: grime() }), 0.25, 0.2, 1)),
  seat: () => mat('seat', () => Wx(new THREE.MeshStandardMaterial({ color: 0x2b2520, roughness: 0.9 }), 0.15, 0.1)),
  red: () => mat('red', () => lacquer(0xb8231c, 0.4, 0.3, 0.5, null)),
  silver: () => mat('silver', () => Wx(new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.26, metalness: 0.85 }), 0.12, 0.1)),
  gloss: (color: number) => mat('gloss' + color, () => lacquer(color, 0.32, 0.4, 0.9, null)),
  cream: () => mat('cream', () => lacquer(0xeee3c8, 0.5, 0.15, 0.4)),
};


// ---------- Blech wölben ----------
interface Deform { xHalf: number; yb: number; yt: number; z0: number; z1: number; bulge: number; tumble: number; crown: number; endRound: number; }
const sstep = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Macht aus einem flach extrudierten Profil ein gewölbtes Karosserieteil.
 * Die Flächen werden dafür fein unterteilt, danach verformt und weich schattiert
 * (scharfe Kanten wie Fensterrahmen und Radläufe bleiben scharf).
 */
function curve(src: THREE.BufferGeometry, d: Deform): THREE.BufferGeometry {
  let g = src.index ? src.toNonIndexed() : src;
  g.deleteAttribute('normal');
  g = new TessellateModifier(0.16, 7).modify(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const h = Math.max(0.01, d.yt - d.yb), ER = Math.min(0.6, (d.z1 - d.z0) * 0.2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(x), side = Math.min(1, ax / d.xHalf);
    const t = Math.max(0, Math.min(1, (y - d.yb) / h));
    // Seiten: in der Mitte leicht nach außen, oben zur Schulter bzw. zum Dach hin eingezogen
    let dx = d.bulge * Math.sin(Math.PI * t) - d.tumble * Math.pow(sstep(0.5, 1, t), 1.4);
    // Draufsicht: Bug und Heck an den Ecken runder
    const e = Math.max(sstep(d.z1 - ER, d.z1, z), sstep(d.z0 + ER, d.z0, z));
    dx -= d.endRound * e * e;
    const nx = x === 0 ? 0 : Math.sign(x) * Math.max(0, ax + dx * sstep(0.25, 1, side) * side);
    // Dach und Haube: in der Mitte etwas höher (Wölbung quer)
    const ny = y + d.crown * (1 - side * side) * sstep(0.75, 1, t);
    pos.setXYZ(i, nx, ny, z);
  }
  return toCreasedNormals(g, 0.55);
}

// ---------- Bauhelfer ----------
class Builder {
  wheels: WheelRig[] = [];
  /** Wölbungen der bisher gebauten Karosserieteile (für passende Seitenfenster) */
  deforms: Deform[] = [];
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
  shell(o: { z0: number; z1: number; bottom: number; top: [number, number][]; arches?: [number, number, number][]; width: number; m: THREE.Material; bevel?: number; x?: number; round?: number }) {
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
    // Große Karosserieteile wie echtes Blech wölben: Seiten leicht bauchig, oben eingezogen,
    // Dach und Haube gewölbt, Ecken in der Draufsicht gerundet. Kleine Teile bleiben eben.
    const round = (o.round ?? 1) * (o.width > 1 ? 1 : 0);
    if (round > 0) {
      const ys = o.top.map((p) => p[1]);
      const d: Deform = {
        xHalf: o.width / 2, yb: o.bottom, yt: Math.max(...ys), z0: Math.min(o.z0, ...o.top.map((p) => p[0])), z1: Math.max(o.z1, ...o.top.map((p) => p[0])),
        bulge: 0.022 * o.width * round, tumble: 0.055 * o.width * round, crown: 0.035 * o.width * round, endRound: 0.05 * o.width * round,
      };
      this.deforms.push(d);
      return this.add(curve(g, d), o.m, o.x ?? 0);
    }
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
    let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    g.translate(width / 2, 0, 0);
    // dieselbe Wölbung wie die Kabine, in der das Fenster sitzt, damit es bündig anliegt
    const cz = poly.reduce((a, p) => a + p[0], 0) / poly.length, cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    const d = [...this.deforms].reverse().find((k) => cz >= k.z0 && cz <= k.z1 && cy >= k.yb && cy <= k.yt);
    if (d) g = curve(g, { ...d, xHalf: width / 2 });
    // schwarzer Gummirahmen rund ums Fenster (etwas größer, knapp hinter dem Glas)
    const f = new THREE.Shape();
    const grow = (p: [number, number]): [number, number] => [cz + (p[0] - cz) * 1.0 + Math.sign(p[0] - cz) * 0.045, cy + (p[1] - cy) + Math.sign(p[1] - cy) * 0.045];
    const fp = poly.map(grow);
    f.moveTo(fp[0][0], fp[0][1]);
    for (const [z, y] of fp.slice(1)) f.lineTo(z, y);
    f.closePath();
    let fg: THREE.BufferGeometry = new THREE.ExtrudeGeometry(f, { depth: width - 0.012, bevelEnabled: false });
    fg.rotateY(-Math.PI / 2);
    fg.translate((width - 0.012) / 2, 0, 0);
    if (d) fg = curve(fg, { ...d, xHalf: (width - 0.012) / 2 });
    this.add(fg, M.plastic()).castShadow = false;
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

// ---------- Rostbüffel: verbeulter Wüsten-Kampfpickup mit Waffensockel auf der Ladefläche ----------
export function buildRostbueffel(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const blk = M.matte(0x1d1c1a);
  const W = 2.2, wr = 0.58, wy = 0.6, fz = 1.68, rz = -1.6;
  const bedF = -0.45, bedR = -2.75, floorY = 1.36, railY = 1.86;
  // Unterbau: Haube, Kabinenansatz, dahinter die lange Ladefläche
  b.shell({
    z0: bedR, z1: 2.55, bottom: 0.62, width: W, m: paint, bevel: 0.07,
    arches: [[fz, wy, wr + 0.08], [rz, wy, wr + 0.08]],
    top: [[2.68, 0.85], [2.68, 1.3], [2.52, 1.42], [1.0, 1.5], [bedF, 1.52], [bedF, floorY], [bedR, floorY]],
  });
  b.liner(fz, wy, wr + 0.08, W - 0.1); b.liner(rz, wy, wr + 0.08, W - 0.1);
  // kurze Einzelkabine
  b.shell({ z0: bedF, z1: 1.02, bottom: 1.48, width: W - 0.14, m: paint, bevel: 0.06, top: [[1.02, 1.52], [0.4, 2.3], [-0.3, 2.33], [bedF, 2.25]] });
  b.pane(0.99, 1.58, 0.42, 2.25, W - 0.45);
  b.pane(bedF, 1.68, bedF, 2.16, W - 0.8);
  b.sideGlass([[-0.32, 1.68], [0.82, 1.68], [0.36, 2.22], [-0.3, 2.24]], W - 0.08);
  // Ladefläche: Bordwände, Boden, Heckklappe
  const bedLen = bedF - bedR, bedMid = (bedF + bedR) / 2;
  for (const s of [-1, 1]) {
    b.box(0.09, railY - floorY, bedLen, paint, s * (W / 2 - 0.045), (floorY + railY) / 2, bedMid);
    b.box(0.13, 0.04, bedLen, M.dark(), s * (W / 2 - 0.045), railY + 0.02, bedMid);
    for (const z of [bedF - 0.6, bedMid, bedR + 0.5]) b.box(0.02, railY - floorY - 0.1, 0.05, M.dark(), s * (W / 2 + 0.005), (floorY + railY) / 2, z);
  }
  b.box(W - 0.18, 0.03, bedLen - 0.1, M.wood(), 0, floorY + 0.02, bedMid);
  b.box(W - 0.04, railY - floorY + 0.04, 0.09, paint, 0, (floorY + railY) / 2, bedR + 0.02);
  // Waffensockel: Rohrgestell mit Plattform mitten auf der Ladefläche
  const gz = -1.6, gy = 2.12;
  b.cyl(0.14, gy - floorY, M.steel(), 0, (floorY + gy) / 2, gz, 'y', 12);
  for (const [dx, dz] of [[-0.55, 0.45], [0.55, 0.45], [-0.55, -0.45], [0.55, -0.45]] as const) b.tube([dx, floorY + 0.04, gz + dz], [dx * 0.2, gy - 0.15, gz + dz * 0.2], 0.04, M.dark());
  b.box(0.9, 0.05, 0.9, M.dark(), 0, gy - 0.12, gz);
  // Überrollbügel mit Haltegriffen für die Schützen
  for (const s of [-1, 1]) {
    b.tube([s * (W / 2 - 0.1), railY, bedF - 0.12], [s * 0.82, 2.5, bedF - 0.15], 0.05, M.dark());
    b.tube([s * 0.82, 2.5, bedF - 0.15], [s * (W / 2 - 0.1), railY, bedF - 0.8], 0.045, M.dark());
  }
  b.tube([-0.82, 2.5, bedF - 0.15], [0.82, 2.5, bedF - 0.15], 0.05, M.dark());
  for (const s of [-1, 1]) b.roundLight(s * 0.45, 2.6, bedF - 0.1, 0.08, 1);
  // Ladung: Ersatzrad, Kanister, Munitionskisten, Plane
  b.spare(0.65, floorY + 0.38, -2.35, 0.36, 0.22, 'x');
  b.jerrycan(-0.82, floorY + 0.25, -0.75, 0x5a6a3a);
  b.jerrycan(-0.82, floorY + 0.25, -1.0, 0x8a2a1a, 0.05);
  b.box(0.45, 0.25, 0.3, M.matte(0x4a5232), -0.55, floorY + 0.15, -2.45);
  b.box(0.45, 0.25, 0.3, M.matte(0x4a5232), -0.5, floorY + 0.4, -2.42).rotation.y = 0.15;
  b.box(1.6, 0.12, 0.45, M.canvas(), 0, 2.4, -0.15);
  // Schnorchel an der rechten A-Säule, Antenne
  b.tube([1.1, 1.2, 1.0], [1.1, 2.3, 0.85], 0.06, blk);
  b.box(0.16, 0.12, 0.2, blk, 1.1, 2.33, 0.87);
  b.tube([-1.0, 1.55, -0.4], [-1.08, 3.3, -0.5], 0.012, M.dark());
  // Kotflügelverbreiterungen
  for (const s of [-1, 1]) for (const z of [fz, rz]) {
    const f = b.add(new THREE.TorusGeometry(wr + 0.12, 0.06, 6, 20, Math.PI), blk, s * (W / 2 + 0.01), wy, z);
    f.rotation.y = Math.PI / 2;
    f.scale.set(1, 1, 1.5);
  }
  // Seiten: Türfuge, Griff, Spiegel, Trittbrett
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.01);
    for (const z of [0.95, -0.38]) b.box(0.01, 0.9, 0.025, M.liner(), x, 1.3, z);
    b.box(0.03, 0.05, 0.16, M.dark(), x + s * 0.01, 1.4, -0.15);
    b.mirror(s * (W / 2 - 0.02), 1.75, 0.9, M.dark());
    b.box(0.22, 0.05, 1.5, M.dark(), s * (W / 2 + 0.02), 0.72, 0.28);
  }
  // Front: Gittergrill, Scheinwerfer, Stoßstange, großer Rammbügel
  b.box(1.3, 0.38, 0.05, M.plastic(), 0, 1.08, 2.76);
  for (let i = 0; i < 4; i++) b.box(1.26, 0.04, 0.04, M.dark(), 0, 0.95 + i * 0.09, 2.79);
  for (const s of [-1, 1]) {
    b.box(0.34, 0.2, 0.05, M.head(), s * 0.84, 1.12, 2.74);
    b.box(0.38, 0.24, 0.03, M.dark(), s * 0.84, 1.12, 2.72);
    b.box(0.16, 0.07, 0.05, M.amber(), s * 0.84, 0.94, 2.74);
  }
  b.rbox(2.25, 0.24, 0.26, 0.05, M.steel(), 0, 0.76, 2.7);
  const bar = blk;
  for (const s of [-0.62, 0.62]) b.tube([s, 0.72, 2.85], [s, 1.45, 2.9], 0.06, bar);
  b.tube([-0.62, 1.45, 2.9], [0.62, 1.45, 2.9], 0.06, bar);
  b.tube([-1.05, 0.85, 2.86], [1.05, 0.85, 2.86], 0.06, bar);
  for (const s of [-1, 1]) b.tube([s * 0.62, 1.45, 2.9], [s * 1.0, 1.05, 2.8], 0.05, bar);
  // Heck: Leuchten, Nummernschild, Stoßstange
  for (const s of [-1, 1]) b.box(0.16, 0.3, 0.05, M.tail(), s * 0.98, 1.55, bedR - 0.07);
  b.box(0.5, 0.13, 0.02, M.cream(), 0, 1.05, bedR - 0.07);
  b.rbox(2.2, 0.2, 0.22, 0.05, M.steel(), 0, 0.8, bedR - 0.04);
  // Räder: Geländereifen auf Stahlfelgen
  for (const s of [-1, 1]) {
    b.wheel(s * 1.0, wy, fz, wr, 0.42, { front: true, offroad: true, spokes: 6 });
    b.wheel(s * 1.0, wy, rz, wr, 0.42, { front: false, offroad: true, spokes: 6 });
    b.box(0.3, 0.32, 0.02, M.plastic(), s * 1.0, 0.45, rz - wr - 0.12);
  }
  return { wheels: b.wheels, turretZ: gz, turretY: gy };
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
  b.shell({ round: 0.7, z0: 1.1, z1: 3.2, bottom: 1.0, width: 1.5, m: paint, top: [[3.3, 1.2], [3.25, 1.95], [3.05, 2.05], [1.1, 2.12]], bevel: 0.08 });
  for (const s of [-1, 1]) {
    const z0 = axles[0];
    b.shell({ round: 0.7, x: s * 1.0, z0: z0 - 1.0, z1: z0 + 1.15, bottom: wy - 0.05, width: 0.66, m: paint, bevel: 0.05,
      arches: [[z0, wy, wr + 0.1]], top: [[z0 + 1.15, wy + 0.35], [z0 + 0.7, wy + wr + 0.22], [z0 - 0.7, wy + wr + 0.22], [z0 - 1.0, wy + 0.5]] });
  }
  // Fahrerhaus
  b.shell({ round: 0.7, z0: -0.15, z1: 1.3, bottom: 1.05, width: W, m: paint, top: [[1.3, 2.15], [1.15, 3.1], [1.0, 3.2], [-0.15, 3.2]], bevel: 0.09 });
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

// ---------- Wüstenwolf: breiter Militär-Geländewagen mit durchgehendem Aufbau und dunkelgrünem Tarnlack ----------
let camoTex: THREE.CanvasTexture | null = null;
function camo(): THREE.CanvasTexture {
  if (camoTex) return camoTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a4829';
  g.fillRect(0, 0, 512, 512);
  // unregelmäßige Tarnflecken in dunklem Wald- und Olivgrün, wenig Erdbraun, fast schwarze Schatten
  for (const [col, n] of [['#4d5c33', 16], ['#2b3620', 14], ['#45402d', 6], ['#1b2015', 8]] as const) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const cx = Math.random() * 512, cy = Math.random() * 512, r = 28 + Math.random() * 48;
      g.beginPath();
      for (let k = 0; k <= 14; k++) {
        const a = (k / 14) * Math.PI * 2, rr = r * (0.6 + Math.random() * 0.6);
        const x = cx + Math.cos(a) * rr * 1.5, y = cy + Math.sin(a) * rr;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.fill();
    }
  }
  // leichter Staub darüber
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = `rgba(150,145,110,${Math.random() * 0.1})`;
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
  const paint = mat('camo', () => Wx(new THREE.MeshStandardMaterial({ color: 0xffffff, map: camo(), roughness: 0.85, metalness: 0.15 }), 0.2, 0.1));
  const W = 2.55, wr = 0.62, wy = 0.62, fz = 1.75, rz = -1.65;
  // breite, flache Wanne mit schräger Haube und kantigem Heck
  b.shell({ round: 0.5,
    z0: -2.45, z1: 2.4, bottom: 0.7, width: W, m: paint, bevel: 0.05,
    arches: [[fz, wy, wr + 0.14], [rz, wy, wr + 0.14]],
    top: [[2.55, 0.9], [2.55, 1.32], [2.3, 1.42], [0.75, 1.62], [0.55, 1.62], [-2.45, 1.55]],
  });
  b.liner(fz, wy, wr + 0.14, W - 0.1); b.liner(rz, wy, wr + 0.14, W - 0.1);
  // Aufbau: flaches Dach, durchgehend bis ans Heck, steile Frontscheibe in zwei Teilen
  b.shell({ round: 0.5, z0: -2.45, z1: 0.75, bottom: 1.55, width: W - 0.2, m: paint, bevel: 0.05, top: [[0.62, 2.42], [-2.45, 2.42]] });
  for (const s of [-1, 1]) b.pane(0.74, 1.66, 0.63, 2.34, (W - 0.6) / 2, 0.06).position.x = s * (W - 0.6) / 4 + s * 0.04;
  b.box(0.08, 0.75, 0.06, paint, 0, 2.0, 0.73);
  b.sideGlass([[-1.05, 1.82], [0.52, 1.82], [0.55, 2.3], [-1.05, 2.3]], W - 0.16);
  b.sideGlass([[-1.9, 1.9], [-1.3, 1.9], [-1.3, 2.25], [-1.9, 2.25]], W - 0.16);
  // Türen mit Fugen und Griffen, Türsäulen
  for (const s of [-1, 1]) {
    const x = s * ((W - 0.2) / 2 + 0.005);
    for (const z of [0.58, -0.25, -1.1, -2.35]) b.box(0.01, 0.8, 0.03, M.liner(), x, 1.95, z);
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
  // Dachrippen und Dachgepäckträger auf dem langen Dach
  for (const z of [-1.2, -1.6, -2.0]) b.box(W - 0.35, 0.04, 0.06, M.dark(), 0, 2.45, z);
  for (const s of [-1, 1]) b.box(0.05, 0.1, 1.2, M.dark(), s * (W / 2 - 0.25), 2.48, -1.65);
  // Heck: Hecktür mit Fugen, Fenster, Griff, Leuchten
  // nur auf dem geraden Teil des Hecks (die Ecken sind gerundet, sonst stehen Teile in der Luft)
  b.box(0.03, 0.8, 0.02, M.liner(), 0.64, 1.95, -2.46);
  b.box(0.03, 0.8, 0.02, M.liner(), -0.64, 1.95, -2.46);
  b.box(1.28, 0.03, 0.02, M.liner(), 0, 2.33, -2.46);
  for (const s of [-1, 1]) b.box(0.36, 0.3, 0.03, M.glass(), s * 0.36, 2.12, -2.465);
  for (const s of [-1, 1]) b.box(0.22, 0.18, 0.05, M.tail(), s * 0.6, 1.25, -2.47);
  // Ersatzrad an der Hecktür: Halterung, Reifen mit Felge, Radmuttern und Schutzhaube
  const spX = 0, spY = 1.7, spZ = -2.78, spR = 0.52;
  b.box(0.12, 0.7, 0.12, M.dark(), spX, spY, -2.52);
  b.box(0.5, 0.1, 0.1, M.dark(), spX, spY + 0.25, -2.52);
  b.cyl(0.09, 0.3, M.dark(), spX, spY, -2.62, 'z', 10);
  b.spare(spX, spY, spZ, spR, 0.34, 'z');
  b.cyl(0.18, 0.06, M.dark(), spX, spY, spZ - 0.15, 'z', 16);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.cyl(0.025, 0.05, M.steel(), spX + Math.cos(a) * 0.22, spY + Math.sin(a) * 0.22, spZ - 0.15, 'z', 6);
  }
  for (const s of [-1, 1]) b.jerrycan(s * 1.33, 1.25, -1.9, 0x3e4a2a, Math.PI / 2);
  b.box(2.3, 0.18, 0.18, M.dark(), 0, 0.78, -2.5);
  // Antennen an den hinteren Dachecken
  for (const s of [-1, 1]) b.tube([s * 0.7, 2.4, -1.9], [s * 0.74, 4.0, -2.0], 0.012, M.dark());
  // Räder: breite Geländereifen, Beadlock-Felgen
  for (const s of [-1, 1]) {
    b.wheel(s * 1.12, wy, fz, wr, 0.48, { front: true, offroad: true, spokes: 8, rim: M.dark() });
    b.wheel(s * 1.12, wy, rz, wr, 0.48, { front: false, offroad: true, spokes: 8, rim: M.dark() });
    b.box(0.45, 0.35, 0.03, M.plastic(), s * 1.12, 0.45, rz - wr - 0.15);
  }
  return { wheels: b.wheels, turretZ: -0.35, turretY: 2.48 };
}

// ---------- Dünenhai: schwarzer Top-Buggy mit Rohrrahmen und Langhub-Federung ----------
export function buildDuenenhai(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.paint(color);
  const trim = M.steel(); // dünne Silberlinien auf dem schwarzen Lack
  const tube = M.dark();
  const fz = 1.95, rz = -1.75, wr = 0.7;
  // flache Bodenwanne und flacher Bug
  b.shell({ z0: -2.0, z1: 1.6, bottom: 0.72, width: 1.72, m: M.steel(), bevel: 0.04, top: [[1.9, 0.95], [1.6, 1.05], [-2.0, 1.05]] });
  b.shell({ z0: 1.0, z1: 2.7, bottom: 0.92, width: 1.8, m: paint, bevel: 0.06, top: [[2.85, 1.05], [2.6, 1.22], [1.0, 1.42]] });
  // Seitenhülle mit Zierstreifen
  for (const s of [-1, 1]) {
    b.shell({ x: s * 0.88, z0: -1.4, z1: 1.0, bottom: 0.8, width: 0.18, m: paint, bevel: 0.02, top: [[1.0, 1.35], [-1.4, 1.5]] });
    b.box(0.2, 0.05, 2.3, trim, s * 0.88, 1.2, -0.2);
  }
  // Heckmotor unter Gitterabdeckung, große Hutze auf dem Dach
  b.rbox(1.1, 0.55, 1.0, 0.06, M.steel(), 0, 1.25, -1.55);
  for (let i = 0; i < 6; i++) b.box(1.0, 0.03, 0.05, tube, 0, 1.55, -1.95 + i * 0.16);
  b.shell({ z0: -0.9, z1: 0.6, bottom: 2.25, width: 0.7, m: paint, bevel: 0.04, top: [[0.6, 2.35], [0.45, 2.5], [-0.9, 2.45]] });
  b.box(0.5, 0.16, 0.04, M.plastic(), 0, 2.38, 0.6);
  // Käfig
  const P = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  for (const s of [-1, 1]) {
    b.tube(P(s * 0.75, 1.05, -0.9), P(s * 0.62, 2.28, -0.75), 0.085, tube);
    b.tube(P(s * 0.62, 2.28, -0.75), P(s * 0.58, 2.26, 0.55), 0.085, tube);
    b.tube(P(s * 0.58, 2.26, 0.55), P(s * 0.78, 1.38, 1.2), 0.085, tube);
    b.tube(P(s * 0.62, 2.28, -0.75), P(s * 0.6, 1.4, -2.0), 0.078, tube);
    b.tube(P(s * 0.6, 1.4, -2.0), P(s * 0.6, 0.95, -2.2), 0.078, tube);
    b.tube(P(s * 0.78, 1.38, 1.2), P(s * 0.7, 1.1, 2.6), 0.07, tube);
  }
  b.tube(P(-0.62, 2.28, -0.75), P(0.62, 2.28, -0.75), 0.085, tube);
  b.tube(P(-0.58, 2.26, 0.55), P(0.58, 2.26, 0.55), 0.085, tube);
  b.tube(P(-0.6, 1.4, -2.0), P(0.6, 1.4, -2.0), 0.078, tube);
  // Kreuzstreben im Dach und hinter den Sitzen: macht den Käfig sichtbar steif
  b.tube(P(-0.62, 2.28, -0.75), P(0.58, 2.26, 0.55), 0.06, tube);
  b.tube(P(-0.62, 2.28, -0.75), P(0.75, 1.05, -0.9), 0.06, tube);
  b.tube(P(0.62, 2.28, -0.75), P(-0.75, 1.05, -0.9), 0.06, tube);
  // Knotenbleche an den Käfigecken
  for (const s of [-1, 1]) for (const z of [-0.75, 0.55]) b.box(0.08, 0.22, 0.22, trim, s * (z < 0 ? 0.62 : 0.58), 2.18, z);
  // Querlenker oben und unten zu jedem Rad (Doppel-A-Arm) aus dickem Rohr
  for (const s of [-1, 1]) {
    for (const [wx, wz] of [[1.2, fz], [1.25, rz]] as const) {
      for (const y of [0.55, 0.92]) {
        b.tube(P(s * 0.72, y, wz + 0.4), P(s * (wx - 0.28), y + 0.05, wz), 0.05, tube);
        b.tube(P(s * 0.72, y, wz - 0.4), P(s * (wx - 0.28), y + 0.05, wz), 0.05, tube);
      }
      b.box(0.14, 0.5, 0.22, M.steel(), s * (wx - 0.28), 0.75, wz); // Radträger
    }
  }
  // Rammbügel vorn und hinten, Seitenschweller-Rohre zwischen den Rädern, Unterfahrschutz
  b.tube(P(-0.85, 0.95, 2.95), P(0.85, 0.95, 2.95), 0.08, tube);
  b.tube(P(-0.7, 0.6, 3.0), P(0.7, 0.6, 3.0), 0.07, tube);
  b.tube(P(-1.0, 0.75, -2.45), P(1.0, 0.75, -2.45), 0.08, tube);
  for (const s of [-1, 1]) {
    b.tube(P(s * 0.85, 0.95, 2.95), P(s * 0.7, 1.05, 2.4), 0.07, tube);
    b.tube(P(s * 0.7, 0.6, 3.0), P(s * 0.85, 0.95, 2.95), 0.07, tube);
    b.tube(P(s * 0.5, 0.6, 3.0), P(s * 0.5, 0.75, 2.5), 0.06, tube);
    b.tube(P(s * 1.0, 0.75, -2.45), P(s * 0.75, 1.0, -2.0), 0.07, tube);
    b.tube(P(s * 1.02, 0.72, 1.05), P(s * 1.02, 0.72, -1.05), 0.075, tube);
    b.tube(P(s * 1.02, 0.72, 1.05), P(s * 0.86, 0.85, 1.05), 0.06, tube);
    b.tube(P(s * 1.02, 0.72, -1.05), P(s * 0.86, 0.85, -1.05), 0.06, tube);
  }
  b.box(1.3, 0.06, 1.0, M.steel(), 0, 0.62, 2.35);
  b.box(1.4, 0.06, 1.6, M.steel(), 0, 0.68, -0.4);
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
  return { wheels: b.wheels, turretZ: -1.55, turretY: 1.95, travel: 0.32 };
}
// ---------- Kirschbock: kantiger Luxus-Geländewagen in Hellrot mit silbernen Anbauteilen ----------
export function buildKirschbock(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.gloss(color);
  const silver = M.silver();
  const W = 2.2, wr = 0.52, wy = 0.52, fz = 1.5, rz = -1.45;
  // Unterbau: senkrechte Seiten, flache, waagerechte Haube
  b.shell({ round: 0.45,
    z0: -2.4, z1: 2.4, bottom: 0.5, width: W, m: paint, bevel: 0.04,
    arches: [[fz, wy, wr + 0.1], [rz, wy, wr + 0.1]],
    top: [[2.46, 0.62], [2.46, 1.3], [2.38, 1.36], [0.95, 1.38], [-2.4, 1.38]],
  });
  b.liner(fz, wy, wr + 0.1, W - 0.1); b.liner(rz, wy, wr + 0.1, W - 0.1);
  // Kastenaufbau: fast senkrechte Frontscheibe, flaches Dach, senkrechtes Heck
  b.shell({ round: 0.45, z0: -2.4, z1: 0.95, bottom: 1.32, width: W - 0.08, m: paint, bevel: 0.04, top: [[0.95, 1.38], [0.76, 2.3], [-2.34, 2.32], [-2.4, 2.26]] });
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
  // Ersatzrad an einem Halter fest auf der Hecktür; Abdeckung und Ring mit Abstand, damit nichts flackert
  b.box(0.5, 0.12, 0.08, M.dark(), -0.05, 1.3, -2.43);
  b.cyl(0.12, 0.08, M.dark(), -0.05, 1.3, -2.47, 'z', 14);
  b.spare(-0.05, 1.3, -2.65, 0.48, 0.28, 'z');
  b.cyl(0.42, 0.025, silver, -0.05, 1.3, -2.81, 'z', 28);
  b.cyl(0.36, 0.05, paint, -0.05, 1.3, -2.835, 'z', 28); // Radabdeckung in Wagenfarbe
  b.box(0.52, 0.14, 0.02, M.cream(), 0, 0.92, -2.43);
  // silberne Heckstoßstange mit Trittschutz und Ecken
  // dunkle Stahl-Heckstoßstange, schmaler als die Karosserie und dicht am Blech
  const bumper = M.dark();
  b.rbox(2.1, 0.26, 0.2, 0.06, bumper, 0, 0.68, -2.47);
  for (const s of [-1, 1]) b.box(0.12, 0.26, 0.3, bumper, s * 1.0, 0.68, -2.3);
  b.box(1.2, 0.03, 0.1, M.plastic(), 0, 0.82, -2.5);
  // Auspuff unter der Heckstoßstange
  b.cyl(0.05, 0.3, M.steel(), -0.7, 0.45, -2.6, 'z', 10);
  // Räder: grobe Geländereifen auf silbernen Felgen
  for (const s of [-1, 1]) {
    b.wheel(s * 0.98, wy, fz, wr, 0.38, { front: true, offroad: true, spokes: 5, rim: silver });
    b.wheel(s * 0.98, wy, rz, wr, 0.38, { front: false, offroad: true, spokes: 5, rim: silver });
  }
  return { wheels: b.wheels, turretZ: -0.75, turretY: 2.34 };
}

// ---------- Blaues Wunder (id keilblitz): kantiger Elektro-Pickup aus flachen Stahlplatten ----------
export function buildKeilblitz(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = mat('keilblech' + color, () => lacquer(color, 0.3, 0.6, 0.7));
  const W = 2.3, wr = 0.64, wy = 0.64, fz = 1.9, rz = -1.85;
  // Dachlinie: gerade Rampe vom Bug zur Spitze über den Vordersitzen, dann lang und flach zum Heck
  const peak = 2.18, noseY = 1.12, tailY = 1.5;
  const roofY = (z: number) => (z >= 0 ? peak - (peak - noseY) * (z / 2.85) : peak + (peak - tailY) * (z / 2.85));
  b.shell({ round: 0.2,
    z0: -2.85, z1: 2.85, bottom: 0.62, width: W, m: paint, bevel: 0.025,
    arches: [[fz, wy, wr + 0.14], [rz, wy, wr + 0.14]],
    top: [[2.9, 0.72], [2.9, noseY], [0, peak], [-2.85, tailY], [-2.9, 0.72]],
  });
  // Radkästen: obere Hälfte abdecken
  for (const z of [fz, rz]) b.liner(z, wy, wr + 0.14, W - 0.1).rotation.x = 0;
  // riesige, flache Frontscheibe auf der Rampe und Dachglas hinter der Spitze
  b.pane(1.2, roofY(1.2) + 0.02, 0.06, peak - 0.02, W - 0.42, 0.04);
  b.pane(-0.06, peak - 0.02, -0.95, roofY(-0.95) + 0.02, W - 0.55, 0.04);
  // Seitenfenster als Trapez unter der Dachlinie
  b.sideGlass([[1.12, 1.6], [-1.12, 1.6], [-1.12, roofY(-1.12) - 0.11], [0, peak - 0.12]], W + 0.02);
  // Abdeckung der Ladefläche: Fugen und Griffleiste
  for (const z of [-1.25, -2.05]) {
    const seam = b.box(W - 0.3, 0.015, 0.03, M.plastic(), 0, roofY(z) + 0.035, z);
    seam.rotation.x = Math.atan((peak - tailY) / 2.85);
  }
  // Seiten: schwarze Verkleidung unten, scharfe Kante, Türfugen ohne Griffe, Kameraspiegel
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.01);
    b.box(0.04, 0.2, 2.2, M.plastic(), x, 0.72, 0.02);
    b.box(0.03, 0.03, 4.75, M.dark(), x, 1.38, -0.47);
    for (const z of [1.15, 0.0, -1.15]) b.box(0.01, 0.82, 0.025, M.liner(), x, 1.2, z);
    b.box(0.08, 0.06, 0.14, M.plastic(), s * (W / 2 + 0.04), 1.62, 1.15);
  }
  // Front: durchgehende Lichtleiste statt Grill, glatte Bugplatte, Unterfahrschutz
  b.box(W - 0.05, 0.05, 0.05, M.head(), 0, noseY - 0.03, 2.94);
  b.box(W - 0.02, 0.09, 0.03, M.plastic(), 0, noseY - 0.03, 2.925);
  for (const s of [-1, 1]) b.box(0.3, 0.08, 0.04, M.head(), s * 0.85, 0.82, 2.93);
  b.box(1.5, 0.12, 0.3, M.steel(), 0, 0.62, 2.82);
  // Heck: Leuchtband über die volle Breite, glatte Klappe, Anhängerkupplung
  b.box(W - 0.05, 0.05, 0.05, M.tail(), 0, tailY - 0.07, -2.94);
  b.box(W - 0.02, 0.09, 0.03, M.plastic(), 0, tailY - 0.07, -2.925);
  b.box(W - 0.3, 0.012, 0.02, M.liner(), 0, 0.92, -2.92);
  b.box(1.8, 0.14, 0.2, M.plastic(), 0, 0.68, -2.86);
  b.cyl(0.06, 0.2, M.steel(), 0, 0.6, -3.0, 'z', 10);
  // Unterboden-Akku als flache Platte
  b.box(W - 0.4, 0.1, 2.0, M.dark(), 0, 0.56, 0);
  // Räder: große Geländereifen mit geschlossenen Aero-Felgen
  for (const s of [-1, 1]) {
    b.wheel(s * 1.0, wy, fz, wr, 0.44, { front: true, offroad: true, spokes: 6, rim: M.dark() });
    b.wheel(s * 1.0, wy, rz, wr, 0.44, { front: false, offroad: true, spokes: 6, rim: M.dark() });
  }
  return { wheels: b.wheels, turretZ: -1.75, turretY: roofY(-1.75) + 0.05 };
}

// ---------- Frostkiste: weißer Eis-Kastenwagen (Step-Van) mit Verkaufsklappe und Kühlaggregat ----------
export function buildFrostkiste(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.gloss(color);
  const pastel = M.gloss(0x67bfe6), pink = M.gloss(0xf08cb4), silver = M.silver();
  const W = 2.3, wr = 0.5, wy = 0.5, fz = 1.75, rz = -1.65;
  // hoher Kasten mit kurzer, schräger Schnauze
  b.shell({ round: 0.25, z0: -2.7, z1: 2.55, bottom: 0.48, width: W, m: paint, bevel: 0.04,
    arches: [[fz, wy, wr + 0.1], [rz, wy, wr + 0.1]],
    top: [[2.6, 0.55], [2.6, 1.25], [2.45, 1.42], [1.75, 1.52], [1.32, 2.6], [1.15, 2.74], [-2.62, 2.78], [-2.7, 2.7]] });
  b.liner(fz, wy, wr + 0.1, W - 0.1); b.liner(rz, wy, wr + 0.1, W - 0.1);
  b.pane(1.72, 1.56, 1.34, 2.56, W - 0.3, 0.05);
  // Fahrerhaus-Fenster und Schiebetür-Fuge
  for (const s of [-1, 1]) {
    b.sideGlass([[0.55, 1.6], [1.6, 1.6], [1.3, 2.48], [0.55, 2.48]], W - 0.04);
    b.box(0.01, 1.9, 0.025, M.liner(), s * (W / 2 + 0.005), 1.5, 0.45);
    b.mirror(s * (W / 2 + 0.04), 2.0, 1.45, M.dark());
    // pastellblaue Zierstreifen rundum und rosa Wellenlinie darüber
    b.box(0.02, 0.14, 5.1, pastel, s * (W / 2 + 0.01), 1.1, -0.05);
    for (let i = 0; i < 8; i++) b.box(0.02, 0.07, 0.3, pink, s * (W / 2 + 0.012), 1.28 + (i % 2) * 0.06, -2.3 + i * 0.5);
  }
  // rechte Seite: große Verkaufsklappe mit Markise und Theke
  const x = W / 2;
  b.box(0.02, 0.85, 1.7, M.plastic(), x + 0.005, 1.95, -0.85);
  b.sideGlass([[-1.62, 1.62], [-0.08, 1.62], [-0.08, 2.3], [-1.62, 2.3]], W + 0.02);
  b.box(0.36, 0.05, 1.8, silver, x + 0.18, 1.5, -0.85);
  const awning = b.box(0.7, 0.04, 1.9, pastel, x + 0.33, 2.5, -0.85);
  awning.rotation.z = -0.35;
  for (let i = 0; i < 5; i++) {
    const stripe = b.box(0.71, 0.045, 0.16, M.cream(), x + 0.33, 2.505, -1.62 + i * 0.38);
    stripe.rotation.z = -0.35;
  }
  // linke Seite: kleines Seitenfenster
  b.sideGlass([[-1.3, 1.85], [-0.4, 1.85], [-0.4, 2.35], [-1.3, 2.35]], W + 0.02);
  // Dach: Kühlaggregat mit Lüftungsrippen und ein großes Eis am Stiel als Werbeschild
  b.rbox(1.2, 0.36, 0.85, 0.06, M.steel(), 0, 2.98, 0.4);
  for (let i = 0; i < 6; i++) b.box(1.0, 0.02, 0.03, M.dark(), 0, 2.92 + i * 0.04, 0.83);
  b.rbox(0.6, 0.95, 0.2, 0.18, pink, 0, 3.55, -1.9);
  b.rbox(0.62, 0.35, 0.22, 0.12, M.cream(), 0, 3.85, -1.9);
  b.box(0.1, 0.45, 0.08, M.wood(), 0, 2.95, -1.9);
  // Front: Chromgrill, runde Scheinwerfer, dicke Stoßstange
  b.box(1.1, 0.5, 0.05, M.plastic(), 0, 1.05, 2.62);
  for (let i = 0; i < 4; i++) b.box(1.06, 0.04, 0.05, silver, 0, 0.88 + i * 0.12, 2.65);
  for (const s of [-1, 1]) { b.roundLight(s * 0.8, 1.08, 2.62, 0.16, 1); b.box(0.2, 0.08, 0.05, M.amber(), s * 0.8, 0.82, 2.63); }
  b.rbox(2.36, 0.28, 0.3, 0.07, silver, 0, 0.62, 2.62);
  // Heck: zweiflügelige Tür, hohe Rückleuchten, Trittstufe
  b.box(0.02, 1.9, 0.03, M.liner(), 0, 1.6, -2.71);
  b.pane(-2.7, 1.9, -2.7, 2.45, W - 0.9, 0.03);
  for (const s of [-1, 1]) { b.box(0.16, 0.55, 0.05, M.tail(), s * 1.0, 1.05, -2.72); b.box(0.06, 0.12, 0.08, silver, s * 0.12, 1.5, -2.74); }
  b.rbox(2.3, 0.24, 0.32, 0.06, M.dark(), 0, 0.6, -2.72);
  b.box(1.0, 0.05, 0.3, M.steel(), 0, 0.46, -2.85);
  for (const s of [-1, 1]) {
    b.wheel(s * 1.0, wy, fz, wr, 0.36, { front: true, spokes: 8, rim: silver });
    b.wheel(s * 1.0, wy, rz, wr, 0.4, { front: false, spokes: 8, rim: silver });
  }
  return { wheels: b.wheels, turretZ: -0.6, turretY: 2.8 };
}

// ---------- Feuerfohlen: kurzer roter Muscle-Pickup mit Hutze, Überrollbügel und breiten Hinterreifen ----------
export function buildFeuerfohlen(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.gloss(color), chrome = M.chrome(), white = M.cream();
  const W = 2.15, wf = 0.5, wrr = 0.56, fz = 1.45, rz = -1.35;
  b.shell({ round: 0.4, z0: -2.25, z1: 2.3, bottom: 0.5, width: W, m: paint, bevel: 0.05,
    arches: [[fz, wf, wf + 0.1], [rz, wrr, wrr + 0.1]],
    top: [[2.38, 0.58], [2.38, 1.12], [2.2, 1.26], [0.75, 1.36], [0.25, 2.0], [-0.62, 2.03], [-0.78, 1.95], [-0.82, 1.42], [-2.2, 1.42], [-2.25, 0.62]] });
  b.liner(fz, wf, wf + 0.1, W - 0.1); b.liner(rz, wrr, wrr + 0.1, W - 0.1);
  b.pane(0.73, 1.4, 0.27, 1.96, W - 0.36, 0.05);
  b.pane(-0.8, 1.48, -0.66, 1.94, W - 0.5, 0.04);
  for (const s of [-1, 1]) {
    b.sideGlass([[-0.6, 1.5], [0.6, 1.5], [0.24, 1.92], [-0.6, 1.92]], W - 0.04);
    b.mirror(s * (W / 2 + 0.03), 1.6, 0.6, chrome);
    b.box(0.01, 0.85, 0.025, M.liner(), s * (W / 2 + 0.005), 1.15, 0.7);
    // Sidepipes unter den Türen
    b.cyl(0.07, 1.7, chrome, s * (W / 2 + 0.08), 0.62, -0.05, 'z', 12);
  }
  // Ladefläche: dunkle Wanne, Überrollbügel mit Zusatzscheinwerfern
  b.box(W - 0.3, 0.05, 1.3, M.liner(), 0, 1.4, -1.5);
  for (const s of [-1, 1]) b.tube([s * 0.92, 1.42, -0.95], [s * 0.85, 2.15, -1.0], 0.05, M.dark());
  b.tube([-0.85, 2.15, -1.0], [0.85, 2.15, -1.0], 0.05, M.dark());
  for (const s of [-1, 1]) b.roundLight(s * 0.45, 2.27, -0.98, 0.1, 1);
  // Haube: große Lufthutze und zwei weiße Rennstreifen über Haube und Dach
  b.rbox(0.7, 0.18, 0.9, 0.05, paint, 0, 1.38, 1.55);
  b.box(0.55, 0.1, 0.03, M.plastic(), 0, 1.42, 2.0);
  for (const s of [-1, 1]) {
    b.box(0.16, 0.02, 1.5, white, s * 0.2, 1.33, 1.5);
    b.box(0.16, 0.02, 0.85, white, s * 0.2, 2.04, -0.2);
  }
  // Front: Chromstoßstange, eckige Scheinwerfer, schwarzer Grill
  b.box(1.5, 0.36, 0.05, M.plastic(), 0, 0.98, 2.39);
  for (let i = 0; i < 3; i++) b.box(1.46, 0.03, 0.05, chrome, 0, 0.88 + i * 0.1, 2.41);
  for (const s of [-1, 1]) { b.box(0.3, 0.16, 0.05, M.head(), s * 0.88, 1.02, 2.39); b.box(0.32, 0.2, 0.03, chrome, s * 0.88, 1.02, 2.37); }
  b.rbox(2.2, 0.24, 0.26, 0.08, chrome, 0, 0.66, 2.42);
  // Heck
  for (const s of [-1, 1]) b.box(0.3, 0.18, 0.05, M.tail(), s * 0.8, 1.2, -2.27);
  b.rbox(2.2, 0.22, 0.24, 0.07, chrome, 0, 0.66, -2.28);
  for (const s of [-1, 1]) {
    b.wheel(s * 0.98, wf, fz, wf, 0.34, { front: true, offroad: true, spokes: 5, rim: chrome });
    b.wheel(s * 1.0, wrr, rz, wrr, 0.46, { front: false, offroad: true, spokes: 5, rim: chrome });
  }
  return { wheels: b.wheels, turretZ: -1.55, turretY: 1.45 };
}

// ---------- Bergbulle: großer roter Gelände-SUV, hochgelegt, mit Monster-Reifen ----------
export function buildBergbulle(root: THREE.Group, color: number): ModelResult {
  const b = new Builder(root);
  const paint = M.gloss(color), black = M.plastic(), chrome = M.chrome();
  const W = 2.4, wr = 0.88, wy = 0.88, fz = 1.75, rz = -1.75, base = 1.25;
  b.shell({ round: 0.35, z0: -2.6, z1: 2.6, bottom: base, width: W, m: paint, bevel: 0.05,
    arches: [[fz, wy, wr + 0.08], [rz, wy, wr + 0.08]],
    top: [[2.66, base + 0.05], [2.66, 2.0], [2.5, 2.1], [1.15, 2.18], [0.62, 2.98], [-2.45, 3.02], [-2.6, 2.9], [-2.62, base + 0.1]] });
  b.pane(1.12, 2.24, 0.66, 2.92, W - 0.36, 0.05);
  b.pane(-2.6, 2.3, -2.55, 2.82, W - 0.6, 0.03);
  for (const s of [-1, 1]) {
    b.sideGlass([[-0.25, 2.3], [0.95, 2.3], [0.6, 2.85], [-0.25, 2.85]], W - 0.04);
    b.sideGlass([[-2.35, 2.3], [-0.38, 2.3], [-0.38, 2.85], [-2.35, 2.85]], W - 0.04);
    b.mirror(s * (W / 2 + 0.03), 2.45, 0.95, black);
    b.box(0.01, 1.2, 0.025, M.liner(), s * (W / 2 + 0.005), 1.95, -0.31);
    // breite schwarze Kotflügelverbreiterungen über den riesigen Rädern
    // (Bogen über dem Rad, von vorn nach hinten über die Oberseite; liegt mit der Innenkante auf dem Blech)
    for (const z of [fz, rz]) {
      const flare = b.add(new THREE.CylinderGeometry(wr + 0.16, wr + 0.16, 0.3, 24, 1, true, 0.22, Math.PI - 0.44), black, s * (W / 2 + 0.05), wy, z);
      flare.rotation.z = Math.PI / 2;
      // Schraubenreihe auf der Verbreiterung
      for (let k = 0; k < 5; k++) {
        const a = 0.4 + k * ((Math.PI - 0.8) / 4);
        b.cyl(0.03, 0.04, chrome, s * (W / 2 + 0.2), wy + Math.sin(a) * (wr + 0.1), z + Math.cos(a) * (wr + 0.1), 'x', 6);
      }
      // Schmutzfänger hinter jedem Rad
      b.box(0.04, 0.42, 0.34, black, s * (W / 2 - 0.15), wy - 0.25, z - wr - 0.12);
    }
    // Türgriffe, Tankdeckel, Felsschutz-Rohr unter den Türen
    for (const z of [0.55, -1.05]) b.box(0.04, 0.05, 0.22, chrome, s * (W / 2 + 0.02), 2.2, z);
    if (s > 0) b.cyl(0.11, 0.03, M.dark(), W / 2 + 0.01, 2.1, -2.1, 'x', 14);
    b.tube([s * (W / 2 + 0.12), base - 0.15, 0.85], [s * (W / 2 + 0.12), base - 0.15, -0.85], 0.07, M.dark());
    for (const z of [0.85, -0.85]) b.tube([s * (W / 2 + 0.12), base - 0.15, z], [s * 0.6, base - 0.15, z], 0.06, M.dark());
    // Trittbretter und sichtbare Federbeine (hochgelegt)
    b.box(0.24, 0.06, 1.6, black, s * (W / 2 + 0.1), base - 0.05, 0);
    b.suspension(s * 1.05, wy, fz, 0.45, base + 0.2);
    b.suspension(s * 1.05, wy, rz, 0.45, base + 0.2);
  }
  // Rahmen und Achsen unter dem hochgelegten Aufbau
  for (const s of [-1, 1]) b.box(0.14, 0.2, 4.6, M.dark(), s * 0.55, base - 0.2, 0);
  for (const z of [fz, rz]) { b.cyl(0.11, 2.0, M.dark(), 0, wy, z, 'x', 12); b.cyl(0.26, 0.32, M.dark(), 0, wy, z, 'x', 14); }
  // Dach: Gepäckträger mit LED-Lichtleiste
  for (const s of [-1, 1]) b.box(0.05, 0.08, 2.8, M.dark(), s * 0.95, 3.1, -0.9);
  for (let i = 0; i < 4; i++) b.box(1.95, 0.04, 0.05, M.dark(), 0, 3.14, -2.1 + i * 0.8);
  b.box(1.7, 0.12, 0.12, black, 0, 3.12, 0.62);
  for (let i = 0; i < 6; i++) b.box(0.22, 0.08, 0.03, M.head(), -0.65 + i * 0.26, 3.12, 0.69);
  // Schnorchel an der rechten A-Säule, Zusatzscheinwerfer auf der Haube, Abschlepphaken, Leiter am Heck
  b.tube([W / 2 + 0.08, 1.9, 1.3], [W / 2 + 0.08, 2.95, 0.95], 0.09, black);
  b.tube([W / 2 + 0.08, 2.95, 0.95], [W / 2 - 0.1, 3.05, 0.95], 0.09, black);
  b.box(0.22, 0.14, 0.18, black, W / 2 - 0.18, 3.08, 0.95);
  for (const s of [-1, 1]) {
    b.box(0.08, 0.3, 0.08, M.dark(), s * 0.55, 2.28, 1.8);
    b.cyl(0.15, 0.1, M.dark(), s * 0.55, 2.45, 1.85, 'z', 14);
    b.cyl(0.12, 0.02, M.head(), s * 0.55, 2.45, 1.91, 'z', 14);
    b.box(0.08, 0.16, 0.14, M.amber(), s * 0.75, 1.1, 2.88);
  }
  for (let i = 0; i < 5; i++) b.box(0.5, 0.04, 0.05, M.dark(), -0.85, 1.6 + i * 0.32, -2.66);
  for (const x of [-1.1, -0.6]) b.box(0.05, 1.5, 0.05, M.dark(), x, 2.2, -2.66);
  // Ersatzkanister und Schaufel auf dem Dachträger
  b.jerrycan(0.55, 3.38, -1.9, 0x5a4a2a, 0);
  b.jerrycan(0.15, 3.38, -1.9, 0x5a4a2a, 0);
  b.box(0.1, 0.04, 1.2, M.wood(), -0.6, 3.2, -1.4);
  b.box(0.22, 0.03, 0.28, M.steel(), -0.6, 3.2, -0.7);
  // Front: schwarzer Grill, Bullenfänger mit Seilwinde
  b.box(1.5, 0.55, 0.05, black, 0, 1.75, 2.67);
  for (let i = 0; i < 5; i++) b.box(0.05, 0.5, 0.06, chrome, -0.6 + i * 0.3, 1.75, 2.69);
  for (const s of [-1, 1]) { b.box(0.32, 0.2, 0.05, M.head(), s * 0.92, 1.88, 2.67); b.box(0.2, 0.06, 0.05, M.amber(), s * 0.92, 1.68, 2.67); }
  b.rbox(2.3, 0.3, 0.3, 0.06, M.dark(), 0, 1.25, 2.72);
  b.tube([-0.8, 1.3, 2.9], [-0.7, 2.05, 2.86], 0.06, M.dark());
  b.tube([0.8, 1.3, 2.9], [0.7, 2.05, 2.86], 0.06, M.dark());
  b.tube([-0.7, 2.05, 2.86], [0.7, 2.05, 2.86], 0.06, M.dark());
  b.cyl(0.14, 0.6, M.steel(), 0, 1.3, 2.92, 'x', 12);
  // Heck: Reserverad auf der Klappe, Rückleuchten, Anhängerkupplung
  for (const s of [-1, 1]) b.box(0.16, 0.5, 0.05, M.tail(), s * 1.05, 2.1, -2.62);
  b.spare(0, 1.95, -2.86, 0.62, 0.36, 'z');
  b.rbox(2.3, 0.26, 0.26, 0.06, M.dark(), 0, 1.25, -2.66);
  for (const s of [-1, 1]) {
    b.wheel(s * 1.12, wy, fz, wr, 0.62, { front: true, offroad: true, spokes: 6, rim: M.dark() });
    b.wheel(s * 1.12, wy, rz, wr, 0.62, { front: false, offroad: true, spokes: 6, rim: M.dark() });
  }
  return { wheels: b.wheels, turretZ: -1.2, turretY: 3.05, travel: 0.25 };
}
