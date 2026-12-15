import * as THREE from 'three';

// Unterwelt unter dem Kanal: zwei Einfahrten in den Kanalböschungen führen hinab
// zu einem alten Parkhaus (Nordseite) und einer Bunkeranlage (Südseite).
// Ein langer Tunnel unter dem Kanal verbindet beide.
//
// Das Gelände oben bleibt geschlossen. Unter der Erde gilt ein eigener Boden: wer unterhalb der
// Tunneldecke ist, fährt auf dem Tunnelboden (groundAt mit Höhe). Nur an den Einfahrten ist das
// Gelände als offener Graben bis auf den Tunnelboden abgesenkt.

/** Gerades Tunnelstück. Einfahrten (portal) steigen bis zur Kanalsohle an und sind am Anfang offen. */
interface Seg {
  ax: number; az: number; bx: number; bz: number;
  ux: number; uz: number; len: number;
  hw: number; H: number;
  fa: number; fb: number;
  portal: boolean;
  open: number; // offene Graben-Länge ab a (nur Einfahrten)
  kind: 'parkhaus' | 'bunker' | 'tunnel';
}
/** Rechteckiger Raum */
interface Room { x: number; z: number; hw: number; hd: number; H: number; kind: 'parkhaus' | 'bunker' | 'knoten' | 'kommando' | 'lager'; }

export interface UnderHit { floor: number; ceil: number; gx: number; gz: number; }

const segs: Seg[] = [];
const rooms: Room[] = [];
let F = -16; // Bodenhöhe der tiefen Anlagen
let BX0 = 0, BX1 = 0, BZ0 = 0, BZ1 = 0; // Gesamtbereich (mit Rand)
/** Lampen (für die Lichter, die dem Spieler folgen) */
export const underLamps: { x: number; y: number; z: number; color: number }[] = [];
/** Kisten in der Unterwelt: x, z, Bodenhöhe */
export const underCrates: [number, number, number][] = [];

const TRENCH_SLOPE = 6;

function mkSeg(ax: number, az: number, bx: number, bz: number, hw: number, H: number, kind: Seg['kind'], portal = false): Seg {
  const len = Math.hypot(bx - ax, bz - az);
  return { ax, az, bx, bz, ux: (bx - ax) / len, uz: (bz - az) / len, len, hw, H, fa: F, fb: F, portal, open: 0, kind };
}

/** Lage eines Punkts im Segment: s entlang, d quer (links positiv) */
function local(sg: Seg, x: number, z: number): [number, number] {
  const dx = x - sg.ax, dz = z - sg.az;
  return [dx * sg.ux + dz * sg.uz, dx * sg.uz - dz * sg.ux];
}
const segFloor = (sg: Seg, s: number) => sg.fa + (sg.fb - sg.fa) * Math.min(1, Math.max(0, s / sg.len));

/**
 * Anlage festlegen. ground = Gelände ohne Unterwelt, canalZ = Kanalmitte, bedHalf = halbe Breite der Kanalsohle.
 */
export function buildUnder(ground: (x: number, z: number) => number, canalZ: (x: number) => number, bedHalf: number) {
  segs.length = 0; rooms.length = 0; underLamps.length = 0; underCrates.length = 0;
  // Räume
  const garage: Room = { x: -60, z: 70, hw: 38, hd: 28, H: 5.2, kind: 'parkhaus' };
  const knot: Room = { x: 80, z: 70, hw: 8, hd: 8, H: 6, kind: 'knoten' };
  const hall: Room = { x: 120, z: 280, hw: 22, hd: 30, H: 8, kind: 'bunker' };
  const cmd: Room = { x: 80, z: 285, hw: 14, hd: 12, H: 5.5, kind: 'kommando' };
  const store: Room = { x: 162, z: 280, hw: 12, hd: 16, H: 5.5, kind: 'lager' };
  rooms.push(garage, knot, hall, cmd, store);
  // Tunnel (Boden wird unten gesetzt)
  const nx = -60, sx = 120;
  const pN = mkSeg(nx, canalZ(nx) - bedHalf, nx, garage.z + garage.hd, 6, 6, 'parkhaus', true);
  const pS = mkSeg(sx, canalZ(sx) + bedHalf, sx, hall.z - hall.hd, 6, 7, 'bunker', true);
  segs.push(pN, pS,
    mkSeg(garage.x + garage.hw, 70, knot.x - knot.hw, 70, 5, 6, 'tunnel'),
    mkSeg(80, knot.z + knot.hd, 80, cmd.z - cmd.hd, 5, 6, 'tunnel'),
    mkSeg(cmd.x + cmd.hw, 285, hall.x - hall.hw, 285, 4, 5, 'bunker'),
    mkSeg(hall.x + hall.hw, 280, store.x - store.hw, 280, 4, 5, 'bunker'),
  );
  // Tiefe: überall mindestens 2,5 m Erde über der Decke
  let f = Infinity;
  const cover = (x: number, z: number, H: number) => { f = Math.min(f, ground(x, z) - H - 2.5); };
  for (const r of rooms) for (let x = -r.hw - 3; x <= r.hw + 3; x += 3) for (let z = -r.hd - 3; z <= r.hd + 3; z += 3) cover(r.x + x, r.z + z, r.H);
  for (const sg of segs) {
    if (sg.portal) continue;
    for (let s = 0; s <= sg.len; s += 3) for (let d = -sg.hw - 3; d <= sg.hw + 3; d += 3) cover(sg.ax + sg.ux * s + sg.uz * d, sg.az + sg.uz * s - sg.ux * d, sg.H);
  }
  F = Math.floor(f);
  for (const sg of segs) { sg.fa = sg.fb = F; }
  // Einfahrten: von der Kanalsohle hinab; offen, bis genug Erde über der Decke liegt
  for (const p of [pN, pS]) {
    p.fa = ground(p.ax, p.az);
    p.fb = F;
    let last = 0;
    for (let s = 0; s <= p.len; s += 0.5) {
      const fl = segFloor(p, s);
      let ok = true;
      for (let d = -p.hw - 3; d <= p.hw + 3; d += 1) {
        if (ground(p.ax + p.ux * s + p.uz * d, p.az + p.uz * s - p.ux * d) - fl < p.H + 2) { ok = false; break; }
      }
      if (!ok) last = s;
    }
    p.open = Math.min(p.len - 6, last + 1.5);
  }
  // Gesamtbereich
  BX0 = Infinity; BX1 = -Infinity; BZ0 = Infinity; BZ1 = -Infinity;
  const grow = (x0: number, x1: number, z0: number, z1: number) => { BX0 = Math.min(BX0, x0); BX1 = Math.max(BX1, x1); BZ0 = Math.min(BZ0, z0); BZ1 = Math.max(BZ1, z1); };
  for (const r of rooms) grow(r.x - r.hw, r.x + r.hw, r.z - r.hd, r.z + r.hd);
  for (const sg of segs) grow(Math.min(sg.ax, sg.bx) - sg.hw, Math.max(sg.ax, sg.bx) + sg.hw, Math.min(sg.az, sg.bz) - sg.hw, Math.max(sg.az, sg.bz) + sg.hw);
  BX0 -= 12; BX1 += 12; BZ0 -= 12; BZ1 += 12;
  // Kisten: je eine im Parkhaus, im Lager und im Kommandoraum
  underCrates.push([garage.x - 30, garage.z - 20, F], [store.x + 4, store.z + 10, F], [cmd.x - 8, cmd.z + 6, F]);
}

/** Tiefe der Unterwelt (für Tests und Anzeige) */
export const underFloor = () => F;

/** Liegt der Punkt in der Nähe der Unterwelt? (schnelle Vorprüfung) */
export const nearUnder = (x: number, z: number) => x > BX0 && x < BX1 && z > BZ0 && z < BZ1;

/**
 * Überdachter Teil der Unterwelt an (x, z): Boden, Decke, Bodenneigung. pad > 0 vergrößert, < 0 verkleinert die Fläche.
 * Der offene Graben der Einfahrten gehört nicht dazu (dort ist das Gelände selbst abgesenkt).
 */
export function underAt(x: number, z: number, pad = 1): UnderHit | null {
  if (!nearUnder(x, z)) return null;
  for (const r of rooms) {
    if (Math.abs(x - r.x) < r.hw + pad && Math.abs(z - r.z) < r.hd + pad) return { floor: F, ceil: F + r.H, gx: 0, gz: 0 };
  }
  for (const sg of segs) {
    const [s, d] = local(sg, x, z);
    const s0 = sg.portal ? sg.open - 1.5 : -1.5;
    if (s < s0 || s > sg.len + 1.5 || Math.abs(d) > sg.hw + pad) continue;
    const fl = segFloor(sg, s);
    const k = (sg.fb - sg.fa) / sg.len;
    return { floor: fl, ceil: fl + sg.H, gx: sg.portal && s < sg.len ? k * sg.ux : 0, gz: sg.portal && s < sg.len ? k * sg.uz : 0 };
  }
  return null;
}

/** Offener Graben der Einfahrten: Gelände dort absenken */
export function applyUnder(x: number, z: number, h: number): number {
  if (!nearUnder(x, z)) return h;
  for (const sg of segs) {
    if (!sg.portal) continue;
    const [s, d] = local(sg, x, z);
    if (s < -2 || s > sg.open) continue;
    const fl = segFloor(sg, s);
    const t = Math.abs(d) - sg.hw;
    const cut = t <= 0 ? fl : fl + t * TRENCH_SLOPE;
    if (s < 0) return Math.min(h, Math.max(cut, fl + -s * TRENCH_SLOPE)); // Grabenanfang sanft
    return Math.min(h, cut);
  }
  return h;
}

/** Bereich der Einfahrt (für Geländeflicken, Auskleidung und freie Flächen): s und d relativ zur Einfahrt */
export function portalInfo(): { x: number; z0: number; z1: number; hw: number; open: number; dir: number; az: number }[] {
  return segs.filter((s) => s.portal).map((s) => ({ x: s.ax, z0: Math.min(s.az, s.az + s.uz * (s.open + 3)), z1: Math.max(s.az, s.az + s.uz * (s.open + 3)), hw: s.hw, open: s.open, dir: Math.sign(s.uz), az: s.az }));
}

/** Gehört ein Dreieck im Geländeflicken zur Kante zwischen Graben und überdachtem Teil? (wird weggelassen) */
export function portalSeam(xs: number[], zs: number[]): boolean {
  for (const sg of segs) {
    if (!sg.portal) continue;
    let minS = Infinity, maxS = -Infinity, md = 0;
    for (let i = 0; i < 3; i++) {
      const [s, d] = local(sg, xs[i], zs[i]);
      minS = Math.min(minS, s); maxS = Math.max(maxS, s); md += d / 3;
    }
    if (Math.abs(md) < sg.hw + 1.5 && minS <= sg.open && maxS > sg.open - 0.01) return true;
  }
  return false;
}

/** Liegt der Punkt in einem Einfahrtsgraben oder knapp daneben? */
export function inPortal(x: number, z: number, pad: number): boolean {
  if (!nearUnder(x, z)) return false;
  for (const sg of segs) {
    if (!sg.portal) continue;
    const [s, d] = local(sg, x, z);
    if (s > -pad && s < sg.open + pad && Math.abs(d) < sg.hw + pad) return true;
  }
  return false;
}

// ---------------- Feuer ----------------

interface Flame { s: THREE.Sprite; x: number; y: number; z: number; size: number; ph: number; smoke: boolean; life: number; }
const flames: Flame[] = [];
let flameTex: THREE.CanvasTexture | null = null, smokeTex: THREE.CanvasTexture | null = null;
function fireTextures() {
  if (flameTex) return;
  const mk = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  flameTex = mk((g) => {
    // Flammenzunge: unten breit und gelb-weiß, oben spitz und rot
    const gr = g.createRadialGradient(32, 100, 2, 32, 90, 60);
    gr.addColorStop(0, 'rgba(255,250,210,1)'); gr.addColorStop(0.25, 'rgba(255,200,80,0.95)');
    gr.addColorStop(0.55, 'rgba(240,100,20,0.7)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(52, 50, 62, 90, 32, 126); g.bezierCurveTo(2, 90, 12, 50, 32, 2); g.fill();
  });
  smokeTex = mk((g) => {
    const gr = g.createRadialGradient(32, 64, 2, 32, 64, 32);
    gr.addColorStop(0, 'rgba(30,26,22,0.7)'); gr.addColorStop(1, 'rgba(30,26,22,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
  });
}
let fireGroup: THREE.Group | null = null;
function addFire(x: number, y: number, z: number, size: number, kind: 'oil' | 'cable') {
  fireTextures();
  const n = kind === 'oil' ? 6 : 3;
  for (let i = 0; i < n + 2; i++) {
    const smoke = i >= n;
    const m = new THREE.SpriteMaterial({ map: smoke ? smokeTex : flameTex, transparent: true, depthWrite: false, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending, fog: true });
    const sp = new THREE.Sprite(m);
    const r = kind === 'oil' ? size * 0.7 : size * 0.4;
    const fx = x + (Math.random() - 0.5) * r * 2, fz = z + (Math.random() - 0.5) * r * 2;
    flames.push({ s: sp, x: fx, y, z: fz, size: size * (0.6 + Math.random() * 0.6), ph: Math.random() * 10, smoke, life: Math.random() });
    fireGroup!.add(sp);
  }
}
/** Flammen flackern lassen und Rauch aufsteigen (nur in der Nähe der Kamera) */
export function updateUnderFire(t: number, dt: number, cx: number, cz: number) {
  for (const f of flames) {
    const near = (f.x - cx) ** 2 + (f.z - cz) ** 2 < 140 * 140;
    f.s.visible = near;
    if (!near) continue;
    if (f.smoke) {
      f.life += dt * 0.35;
      if (f.life > 1) f.life -= 1;
      const k = f.life;
      f.s.position.set(f.x + Math.sin(t + f.ph) * 0.3, f.y + 1 + k * 4, f.z);
      f.s.scale.set(f.size * (1 + k * 2), f.size * (1 + k * 2) * 1.2, 1);
      f.s.material.opacity = 0.5 * Math.sin(k * Math.PI);
    } else {
      const fl = 0.75 + 0.25 * Math.sin(t * 13 + f.ph) * Math.sin(t * 7.3 + f.ph * 2);
      const h = f.size * 2.2 * fl;
      f.s.position.set(f.x + Math.sin(t * 3 + f.ph) * 0.08, f.y + h * 0.42, f.z);
      f.s.scale.set(f.size * (0.9 + 0.2 * Math.sin(t * 9 + f.ph)), h, 1);
      f.s.material.opacity = 0.85;
    }
  }
}

// ---------------- Aussehen ----------------

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function rnd(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Alter Beton: fleckig, mit Wasserläufen und Schalungsfugen */
function concrete(base: string, seed: number, stripes = false) {
  return canvasTex(256, 256, (g) => {
    const r = rnd(seed);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const v = Math.floor(r() * 60) - 30;
      g.fillStyle = `rgba(${128 + v},${124 + v},${118 + v},0.08)`;
      g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
    }
    for (let i = 0; i < 14; i++) {
      const x = r() * 256, y = r() * 256, rad = 10 + r() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(30,24,18,0.22)'); gr.addColorStop(1, 'rgba(30,24,18,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    if (stripes) for (let i = 0; i < 10; i++) {
      const x = r() * 256;
      g.fillStyle = 'rgba(40,32,24,0.18)'; g.fillRect(x, 0, 2 + r() * 3, 256 * (0.3 + r() * 0.7));
    }
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, 256, 2); g.fillRect(0, 0, 2, 256);
  });
}

function hazard() {
  return canvasTex(128, 32, (g) => {
    g.fillStyle = '#d9a21c'; g.fillRect(0, 0, 128, 32);
    g.fillStyle = '#1b1814';
    for (let i = -2; i < 8; i++) { g.beginPath(); g.moveTo(i * 32, 32); g.lineTo(i * 32 + 16, 32); g.lineTo(i * 32 + 48, 0); g.lineTo(i * 32 + 32, 0); g.fill(); }
    g.fillStyle = 'rgba(60,40,20,0.35)';
    const r = rnd(5);
    for (let i = 0; i < 60; i++) g.fillRect(r() * 128, r() * 32, 2 + r() * 6, 1 + r() * 3);
  });
}

function sign(text: string, bg: string, fg: string, w = 512, h = 128, sub = '') {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(h * (sub ? 0.42 : 0.55))}px Impact, Arial Black, sans-serif`;
    g.fillText(text, w / 2, sub ? h * 0.4 : h / 2);
    if (sub) { g.font = `bold ${Math.round(h * 0.2)}px Arial, sans-serif`; g.fillText(sub, w / 2, h * 0.76); }
    // Rost und Kratzer
    const r = rnd(text.length * 31);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${90 + r() * 60},${50 + r() * 30},20,${0.15 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 2 + r() * 10, 1 + r() * 4); }
  }, false);
}

function std(color: number, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, map: map ?? null, roughness: 0.92, metalness: 0.05, ...extra });
}

/** Baut alle Meshes der Unterwelt. heightAt = fertiges Gelände (mit Graben), solids = Hindernisliste */
export function buildUnderMeshes(group: THREE.Group, heightAt: (x: number, z: number) => number, surface: (x: number, z: number) => number,
  solids: { kind: 'circle' | 'box'; x: number; z: number; r: number; hw: number; hd: number; rot: number; y: number; h: number }[]) {
  fireGroup = new THREE.Group();
  group.add(fireGroup);
  const wallTex = concrete('#6d6861', 3, true);
  const floorTex = concrete('#4c4945', 7);
  const ceilTex = concrete('#5a5652', 11);
  const bunkerTex = concrete('#5d6258', 13, true);
  const wallM = std(0xffffff, wallTex);
  const bunkerM = std(0xffffff, bunkerTex);
  const floorM = std(0xffffff, floorTex, { roughness: 0.85 });
  const ceilM = std(0xd8d4cc, ceilTex);
  const hazM = std(0xffffff, hazard());
  const steel = std(0x5a5e62, undefined, { metalness: 0.7, roughness: 0.5 });
  const rust = std(0x6e3f22, undefined, { roughness: 0.95, metalness: 0.3 });
  const lampM = new THREE.MeshBasicMaterial({ color: 0xfff2d0 });
  const lampRed = new THREE.MeshBasicMaterial({ color: 0xff3a24 });
  const lampOff = std(0x2a2826);
  const paint = new THREE.MeshBasicMaterial({ color: 0xd8d2b8, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const paintY = new THREE.MeshBasicMaterial({ color: 0xd9a21c, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, cast = true) => {
    const g = new THREE.BoxGeometry(w, h, d);
    // Weltkoordinaten als UV: Beton wiederholt sich gleichmäßig (4 m je Kachel)
    const uv = g.attributes.uv as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const u = ax > 0.5 ? p.getZ(i) : p.getX(i), v = ay > 0.5 ? p.getZ(i) : p.getY(i);
      uv.setXY(i, u / 4, v / 4);
    }
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z); o.rotation.y = ry;
    o.castShadow = cast; o.receiveShadow = true;
    group.add(o);
    return o;
  };
  const solidBox = (x: number, z: number, hw: number, hd: number, y: number, h: number, rot = 0) => solids.push({ kind: 'box', x, z, r: 0, hw, hd, rot, y, h });
  const plane = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, down = false) => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z); o.rotation.y = ry;
    o.receiveShadow = true;
    group.add(o);
    return o;
  };
  // Kein Strom mehr: statt Lampen brennen Öllachen und Kabel. Nur das Feuer gibt Licht.
  const puddleM = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 0.15, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -3 });
  const fr = rnd(404);
  const oilFire = (x: number, z: number, size = 1) => {
    const u = underAt(x, z, 0);
    const fl = u ? u.floor : F;
    const pg = new THREE.CircleGeometry(1.6 * size, 18);
    const pp = pg.attributes.position as THREE.BufferAttribute;
    for (let i = 1; i < pp.count; i++) { const k = 0.7 + fr() * 0.5; pp.setXY(i, pp.getX(i) * k, pp.getY(i) * k); }
    const pm = new THREE.Mesh(pg, puddleM);
    pm.rotation.x = -Math.PI / 2; pm.position.set(x, fl + 0.07, z);
    group.add(pm);
    addFire(x, fl + 0.1, z, 1.3 * size, 'oil');
    underLamps.push({ x, y: fl + 1.6, z, color: 0xff7a2a });
  };
  const cableFire = (x: number, y: number, z: number) => {
    addFire(x, y, z, 0.6, 'cable');
    underLamps.push({ x, y, z, color: 0xff8a3a });
  };
  // alte Aufrufe: an jeder früheren Lampenstelle brennt jetzt eine Öllache (nicht jede)
  const lamp = (x: number, _y: number, z: number, _along: 'x' | 'z', _color = 0, broken = false) => {
    if (broken && fr() < 0.5) return;
    oilFire(x + (fr() - 0.5) * 3, z + (fr() - 0.5) * 3, 0.9 + fr() * 0.7);
  };
  void lampM; void lampRed; void lampOff;

  // ---------- Räume ----------
  const doors = (r: Room) => {
    // Öffnungen in den vier Wänden, wo Tunnel ankommen: [Seite, Mitte, halbe Breite]
    const out: [string, number, number][] = [];
    for (const sg of segs) for (const [px, pz] of [[sg.ax, sg.az], [sg.bx, sg.bz]]) {
      if (Math.abs(px - (r.x - r.hw)) < 0.6 && Math.abs(pz - r.z) <= r.hd) out.push(['W', pz, sg.hw]);
      if (Math.abs(px - (r.x + r.hw)) < 0.6 && Math.abs(pz - r.z) <= r.hd) out.push(['E', pz, sg.hw]);
      if (Math.abs(pz - (r.z - r.hd)) < 0.6 && Math.abs(px - r.x) <= r.hw) out.push(['N', px, sg.hw]);
      if (Math.abs(pz - (r.z + r.hd)) < 0.6 && Math.abs(px - r.x) <= r.hw) out.push(['S', px, sg.hw]);
    }
    return out;
  };
  for (const r of rooms) {
    const bunker = r.kind === 'bunker' || r.kind === 'kommando' || r.kind === 'lager';
    const wm = bunker ? bunkerM : wallM;
    plane(r.hw * 2 + 1, r.hd * 2 + 1, floorM, r.x, F + 0.03, r.z);
    box(r.hw * 2 + 1.4, 0.6, r.hd * 2 + 1.4, ceilM, r.x, F + r.H + 0.3, r.z, 0, true);
    const ds = doors(r);
    const T = 0.8;
    const wall = (side: string) => {
      const horiz = side === 'N' || side === 'S';
      const half = horiz ? r.hw + T : r.hd + T;
      const c0 = horiz ? r.x : r.z;
      const fixed = side === 'N' ? r.z - r.hd - T / 2 : side === 'S' ? r.z + r.hd + T / 2 : side === 'W' ? r.x - r.hw - T / 2 : r.x + r.hw + T / 2;
      const cuts = ds.filter((d) => d[0] === side).map((d) => [d[1] - d[2], d[1] + d[2]]).sort((a, b) => a[0] - b[0]);
      let a = c0 - half;
      const piece = (p0: number, p1: number) => {
        if (p1 - p0 < 0.05) return;
        const m = (p0 + p1) / 2, L = p1 - p0;
        if (horiz) box(L, r.H + 0.6, T, wm, m, F + r.H / 2, fixed);
        else box(T, r.H + 0.6, L, wm, fixed, F + r.H / 2, m);
        // Warnstreifen unten an Bunkerwänden
        if (bunker) {
          const off = (side === 'N' || side === 'W' ? 1 : -1) * (T / 2 + 0.02);
          if (horiz) box(L, 0.5, 0.04, hazM, m, F + 0.45, fixed + off, 0, false);
          else box(0.04, 0.5, L, hazM, fixed + off, F + 0.45, m, 0, false);
        }
      };
      for (const [c0c, c1c] of cuts) {
        piece(a, c0c);
        // Sturz über der Tür (Räume sind höher als die Tunnel)
        const segH = segs.find((s) => s.hw >= (c1c - c0c) / 2 - 0.01)?.H ?? r.H;
        if (r.H > segH) {
          const m = (c0c + c1c) / 2, L = c1c - c0c, hh = r.H - segH;
          if (horiz) box(L, hh, T, wm, m, F + segH + hh / 2, fixed); else box(T, hh, L, wm, fixed, F + segH + hh / 2, m);
        }
        a = c1c;
      }
      piece(a, c0 + half);
    };
    for (const s of ['N', 'S', 'W', 'E']) wall(s);
  }

  // ---------- Tunnel ----------
  for (const sg of segs) {
    const ry = Math.atan2(sg.ux, sg.uz);
    const s0 = sg.portal ? sg.open - 1 : 0;
    const bunker = sg.kind === 'bunker';
    const wm = bunker ? bunkerM : wallM;
    const step = 4;
    for (let s = s0; s < sg.len - 0.01; s += step) {
      const L = Math.min(step, sg.len - s), sm = s + L / 2;
      const cx = sg.ax + sg.ux * sm, cz = sg.az + sg.uz * sm;
      const fl = segFloor(sg, sm);
      const tilt = Math.atan2(sg.fb - sg.fa, sg.len);
      const fo = box(sg.hw * 2 + 0.4, 0.3, L + 0.05, floorM, cx, fl - 0.12, cz, ry, false);
      fo.rotation.x = -tilt; fo.rotation.order = 'YXZ';
      const co = box(sg.hw * 2 + 1.6, 0.6, L + 0.05, ceilM, cx, fl + sg.H + 0.3, cz, ry);
      co.rotation.x = -tilt; co.rotation.order = 'YXZ';
      for (const side of [-1, 1]) {
        const wx = cx + sg.uz * side * (sg.hw + 0.4), wz = cz - sg.ux * side * (sg.hw + 0.4);
        const w = box(0.8, sg.H + 0.6, L + 0.05, wm, wx, fl + sg.H / 2, wz, ry);
        w.rotation.x = -tilt; w.rotation.order = 'YXZ';
        // Kabelkanal an der Wand
        const kx = cx + sg.uz * side * (sg.hw - 0.05), kz = cz - sg.ux * side * (sg.hw - 0.05);
        const k = box(0.12, 0.12, L + 0.05, steel, kx, fl + sg.H - 0.9, kz, ry, false);
        k.rotation.x = -tilt; k.rotation.order = 'YXZ';
        if (bunker) {
          const hx = cx + sg.uz * side * (sg.hw - 0.02), hz = cz - sg.ux * side * (sg.hw - 0.02);
          const hz2 = box(0.04, 0.5, L + 0.05, hazM, hx, fl + 0.45, hz, ry, false);
          hz2.rotation.x = -tilt; hz2.rotation.order = 'YXZ';
        }
      }
      // Mittellinie
      const ml = plane(0.18, L * 0.55, paintY, cx, fl + 0.05, cz, ry);
      ml.rotation.order = 'YXZ'; ml.rotateX(-tilt);
      const k3 = Math.round(s / step) % 5;
      if (k3 === 0) { const sd = Math.round(s / step) % 2 ? 1 : -1; oilFire(cx + sg.uz * sd * (sg.hw - 2), cz - sg.ux * sd * (sg.hw - 2), 0.6 + fr() * 0.5); }
      else if (k3 === 2 || k3 === 4) {
        const sd = k3 === 2 ? 1 : -1;
        cableFire(cx + sg.uz * sd * (sg.hw - 0.2), fl + sg.H - 0.9, cz - sg.ux * sd * (sg.hw - 0.2));
      }
    }
  }

  // ---------- Einfahrten: Graben mit Stützmauern, Portal mit Schild ----------
  for (const sg of segs) {
    if (!sg.portal) continue;
    const ry = Math.atan2(sg.ux, sg.uz);
    const bunker = sg.kind === 'bunker';
    for (let s = 0; s < sg.open - 0.01; s += 2) {
      const L = Math.min(2, sg.open - s), sm = s + L / 2;
      const cx = sg.ax + sg.ux * sm, cz = sg.az + sg.uz * sm;
      const fl = segFloor(sg, sm);
      plane(sg.hw * 2, L + 0.02, floorM, cx, fl + 0.05, cz, ry).rotateX(0);
      for (const side of [-1, 1]) {
        let top = -Infinity;
        for (let d = sg.hw; d <= sg.hw + 2.5; d += 0.5) top = Math.max(top, surface(cx + sg.uz * side * d, cz - sg.ux * side * d));
        top = Math.max(top + 0.35, fl + 0.6);
        const h = top - (fl - 0.5);
        const wx = cx + sg.uz * side * (sg.hw + 0.4), wz = cz - sg.ux * side * (sg.hw + 0.4);
        box(0.8, h, L + 0.02, wallM, wx, (fl - 0.5) + h / 2, wz, ry);
      }
    }
    // Portal
    const s = sg.open + 0.5;
    const px = sg.ax + sg.ux * s, pz = sg.az + sg.uz * s;
    const fl = segFloor(sg, s);
    let top = -Infinity;
    for (let ds = -1.5; ds <= 3; ds += 0.5) for (let d = -sg.hw - 3; d <= sg.hw + 3; d += 0.5) top = Math.max(top, surface(px + sg.ux * ds + sg.uz * d, pz + sg.uz * ds - sg.ux * d));
    top += 0.6;
    const depth = 4.5;
    const lintelH = top - (fl + sg.H);
    box(sg.hw * 2 + 0.2, lintelH, depth, wallM, px + sg.ux * 0.75, fl + sg.H + lintelH / 2, pz + sg.uz * 0.75, ry);
    for (const side of [-1, 1]) {
      const qx = px + sg.ux * 0.75 + sg.uz * side * (sg.hw + 1.6), qz = pz + sg.uz * 0.75 - sg.ux * side * (sg.hw + 1.6);
      box(3.2, top - fl + 0.5, depth, wallM, qx, (fl - 0.5 + top) / 2, qz, ry);
      solidBox(qx, qz, 1.6, depth / 2, fl - 0.5, top - fl + 0.5, ry);
    }
    // Warnstreifen über der Öffnung und Schild
    const fx = px - sg.ux * 1.52, fz = pz - sg.uz * 1.52;
    box(sg.hw * 2, 0.5, 0.06, hazM, fx, fl + sg.H + 0.3, fz, ry, false);
    const st = sign(bunker ? 'SCHUTZBUNKER' : 'PARKHAUS  P', bunker ? '#2d3a2a' : '#1d3f7a', bunker ? '#e8d9a0' : '#f2f2f2', 512, 128, bunker ? 'ZUTRITT VERBOTEN' : 'EBENE -1 · EINFAHRT');
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(sg.hw * 1.3, sg.hw * 0.33), new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
    sm.position.set(fx - sg.ux * 0.02, fl + sg.H + Math.min(lintelH * 0.6, 1.6), fz - sg.uz * 0.02);
    sm.rotation.y = ry + Math.PI;
    group.add(sm);
    // Bunker: schwere Stahltore, halb zur Seite geschoben
    if (bunker) {
      for (const side of [-1, 1]) {
        const gx = px + sg.ux * 2 + sg.uz * side * (sg.hw - 0.9), gz = pz + sg.uz * 2 - sg.ux * side * (sg.hw - 0.9);
        box(1.8, sg.H - 0.2, 0.5, rust, gx, fl + (sg.H - 0.2) / 2, gz, ry + Math.PI / 2);
        solidBox(gx, gz, 0.9, 0.25, fl, sg.H, ry + Math.PI / 2);
        for (let k = 0; k < 4; k++) box(1.82, 0.12, 0.54, steel, gx, fl + 0.8 + k * 1.4, gz, ry + Math.PI / 2, false);
      }
    }
  }

  // ---------- Parkhaus: Stützen, Parkbuchten, alte Autowracks ----------
  const garage = rooms.find((r) => r.kind === 'parkhaus')!;
  const pr = rnd(77);
  const wreckCols = [0x6e3f22, 0x4a5a6a, 0x7a6a3a, 0x5a2a22, 0x3a3a3a, 0x8a7a6a];
  for (const zz of [-1, 1]) {
    // Säulenreihen links und rechts der Fahrgasse (Fahrgasse in der Mitte, 14 m breit)
    const rowZ = garage.z + zz * 7.5;
    // Einfahrt von Süden: dort bleibt eine Gasse frei
    const lane = (x: number, w: number) => zz > 0 && Math.abs(x - garage.x) < w;
    for (let x = garage.x - garage.hw + 6; x <= garage.x + garage.hw - 6; x += 12) {
      if (lane(x, 7.5)) continue;
      box(0.9, garage.H, 0.9, wallM, x, F + garage.H / 2, rowZ);
      box(0.92, 0.6, 0.92, hazM, x, F + 0.6, rowZ, 0, false);
      solidBox(x, rowZ, 0.45, 0.45, F, garage.H);
    }
    // Parkbuchten: Linien quer zur Fahrgasse
    for (let x = garage.x - garage.hw + 3; x <= garage.x + garage.hw - 3; x += 3) {
      if (lane(x, 7)) continue;
      plane(0.12, 5, paint, x, F + 0.06, rowZ + zz * 3.5);
    }
    plane(garage.hw * 2 - 6, 0.12, paint, garage.x, F + 0.06, rowZ + zz * 0.6);
    // Wracks in einigen Buchten
    for (let x = garage.x - garage.hw + 4.5; x <= garage.x + garage.hw - 4.5; x += 3) {
      if (pr() > 0.3 || lane(x, 8)) continue;
      const wz = rowZ + zz * 3.5, col = wreckCols[Math.floor(pr() * wreckCols.length)];
      const m = std(col, undefined, { roughness: 0.95, metalness: 0.25 });
      const rot = (pr() - 0.5) * 0.25;
      const sag = pr() < 0.5 ? 0.15 : 0;
      box(1.8, 0.7, 4.2, m, x, F + 0.55 - sag, wz, rot);
      box(1.6, 0.55, 2.0, m, x, F + 1.15 - sag, wz - zz * 0.3, rot);
      box(1.5, 0.45, 1.9, std(0x1c2024, undefined, { roughness: 0.3, metalness: 0.4 }), x, F + 1.15 - sag, wz - zz * 0.3, rot, false);
      for (const [ox, oz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) {
        if (pr() < 0.25) continue; // fehlendes Rad
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 12), std(0x161616));
        w.rotation.z = Math.PI / 2;
        w.position.set(x + ox * Math.cos(rot) + oz * Math.sin(rot), F + 0.36 - sag, wz - ox * Math.sin(rot) + oz * Math.cos(rot));
        group.add(w);
      }
      solidBox(x, wz, 0.9, 2.1, F, 1.6, rot);
    }
  }
  // Lampen über der Fahrgasse und den Buchten, ein paar kaputt
  for (let x = garage.x - garage.hw + 6; x <= garage.x + garage.hw - 6; x += 12) {
    for (const zz of [0, -15, 15]) lamp(x + 6, F + garage.H - 0.05, garage.z + zz, 'x', 0xfff2d0, pr() < 0.2);
  }
  // Schilder
  const pSign = sign('P', '#1d3f7a', '#f2f2f2', 128, 128);
  const ps = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshStandardMaterial({ map: pSign, roughness: 0.8 }));
  ps.position.set(-60, F + 3.4, garage.z + garage.hd - 0.02); ps.rotation.y = Math.PI;
  group.add(ps);
  const exitS = sign('AUSFAHRT ↓', '#2a7a3a', '#f2f2f2', 512, 128);
  for (const x of [garage.x - 20, garage.x + 20]) {
    const es = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshStandardMaterial({ map: exitS, roughness: 0.8 }));
    es.position.set(x, F + garage.H - 0.6, garage.z + 0.1);
    group.add(es);
  }
  const tunS = sign('TUNNEL →', '#5a5a5a', '#f2e8c8', 512, 128, 'BUNKER');
  const ts = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshStandardMaterial({ map: tunS }));
  ts.position.set(garage.x + garage.hw - 0.02, F + 3.6, garage.z - 6.5); ts.rotation.y = -Math.PI / 2;
  group.add(ts);

  // ---------- Bunker: Halle mit Säulen, Kommandoraum, Lager ----------
  const hall = rooms.find((r) => r.kind === 'bunker')!;
  for (const xx of [-1, 1]) for (let z = hall.z - hall.hd + 8; z <= hall.z + hall.hd - 8; z += 11) {
    const x = hall.x + xx * 9;
    box(1.4, hall.H, 1.4, bunkerM, x, F + hall.H / 2, z);
    box(1.42, 0.8, 1.42, hazM, x, F + 0.4, z, 0, false);
    solidBox(x, z, 0.7, 0.7, F, hall.H);
    lamp(x - xx * 2, F + hall.H - 0.05, z, 'z', 0xff3a24);
  }
  for (let z = hall.z - hall.hd + 6; z <= hall.z + hall.hd - 6; z += 12) lamp(hall.x, F + hall.H - 0.05, z, 'z');
  // Rohre an der Hallendecke
  for (const xx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, hall.hd * 2, 12), rust);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(hall.x + xx * (hall.hw - 1.2), F + hall.H - 0.8, hall.z);
    group.add(pipe);
  }
  // Sandsack-Stellungen und Panzersperren in der Halle
  const sand = std(0x8a7a5a, undefined, { roughness: 1 });
  for (const [x, z, rot] of [[hall.x - 14, hall.z + 18, 0.2], [hall.x + 14, hall.z - 12, -0.3]] as [number, number, number][]) {
    for (let k = 0; k < 3; k++) box(4.2 - k * 0.5, 0.42, 1.1, sand, x, F + 0.21 + k * 0.42, z, rot);
    solidBox(x, z, 2.1, 0.55, F, 1.3, rot);
  }
  const hedge = (x: number, z: number) => {
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) {
      const b = box(0.25, 0.25, 2.4, steel, x, F + 0.9, z, a, true);
      b.rotation.x = 0.6; b.rotation.order = 'YXZ';
    }
    solidBox(x, z, 0.9, 0.9, F, 1.6);
  };
  hedge(hall.x - 3, hall.z + 6); hedge(hall.x + 4, hall.z - 22);
  const bunkS = sign('BUNKER 7', '#2d3a2a', '#e8d9a0', 512, 128, 'LUFTSCHUTZ · 400 PERSONEN');
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: bunkS }));
  bs.position.set(hall.x, F + 5.4, hall.z + hall.hd - 0.02); bs.rotation.y = Math.PI;
  group.add(bs);
  // Kommandoraum: Kartentisch und Pulte mit grünen Bildschirmen
  const cmd = rooms.find((r) => r.kind === 'kommando')!;
  const mapTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#c9b88a'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(80,60,30,0.5)'; g.lineWidth = 1;
    for (let i = 0; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.strokeStyle = '#6a8ab0'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 150); g.bezierCurveTo(80, 120, 170, 190, 256, 160); g.stroke();
    g.fillStyle = '#b8402a'; for (const [x, y] of [[60, 70], [190, 90], [120, 210]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
  }, false);
  box(5, 0.9, 3, std(0x4a3a2a), cmd.x, F + 0.45, cmd.z);
  plane(4.8, 2.8, new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.9 }), cmd.x, F + 0.92, cmd.z);
  solidBox(cmd.x, cmd.z, 2.5, 1.5, F, 1);
  const screen = new THREE.MeshStandardMaterial({ color: 0x101612, roughness: 0.2 }); // tote Bildschirme
  for (let k = -2; k <= 2; k++) {
    box(2, 1.2, 1, steel, cmd.x + k * 2.4, F + 0.6, cmd.z - cmd.hd + 1);
    box(1.4, 0.6, 0.05, screen, cmd.x + k * 2.4, F + 1.55, cmd.z - cmd.hd + 0.9, 0, false);
    solidBox(cmd.x + k * 2.4, cmd.z - cmd.hd + 1, 1, 0.5, F, 1.4);
  }
  lamp(cmd.x - 6, F + cmd.H - 0.05, cmd.z, 'x'); lamp(cmd.x + 6, F + cmd.H - 0.05, cmd.z, 'x', 0xff3a24);
  // Lager: Kistenstapel und Fässer
  const store = rooms.find((r) => r.kind === 'lager')!;
  const crateM = std(0x5a6a3a);
  const barrel = std(0x3a4a5a, undefined, { metalness: 0.5, roughness: 0.6 });
  for (const [x, z, n] of [[store.x - 7, store.z - 10, 3], [store.x - 7, store.z + 4, 2], [store.x + 7, store.z - 6, 2]] as [number, number, number][]) {
    for (let k = 0; k < n; k++) box(2.4, 1.2, 2.4, crateM, x, F + 0.6 + k * 1.2, z, k * 0.2);
    solidBox(x, z, 1.3, 1.3, F, n * 1.2);
  }
  for (let k = 0; k < 6; k++) {
    const x = store.x + 7 + (k % 3) * 1.1 - 1.1, z = store.z + 8 + Math.floor(k / 3) * 1.1;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.3, 14), barrel);
    b.position.set(x, F + 0.65, z); b.castShadow = true;
    group.add(b);
  }
  solidBox(store.x + 7, store.z + 8.5, 1.8, 1.2, F, 1.3);
  lamp(store.x, F + store.H - 0.05, store.z - 6, 'x'); lamp(store.x, F + store.H - 0.05, store.z + 8, 'x', 0xff3a24);
  // Knotenraum
  const knot = rooms.find((r) => r.kind === 'knoten')!;
  lamp(knot.x, F + knot.H - 0.05, knot.z, 'x');
}
