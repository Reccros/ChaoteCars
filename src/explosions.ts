import * as THREE from 'three';
import { groundAt } from './arena';

// Realistische Explosionen in vier Größen. Je größer, desto stärker geht sie auf:
// Lichtblitz, Feuerball, der sich ausdehnt und zu Rauch abkühlt, Druckwelle am Boden,
// aufgewirbelter Staub, glühende Funken, Trümmer und ein Brandfleck. Die riesige
// Explosion steigt als Pilzwolke auf.

export type BoomSize = 'klein' | 'mittel' | 'gross' | 'riesig';

interface Cfg {
  r: number; fire: number; smoke: number; debris: number; embers: number; dust: number;
  life: number; smokeLife: number; ring: boolean; shake: number; light: number; mushroom: boolean;
}
const CFG: Record<BoomSize, Cfg> = {
  klein:  { r: 1.6, fire: 7,  smoke: 6,  debris: 4,  embers: 14, dust: 0,  life: 0.7, smokeLife: 2.6, ring: false, shake: 0.12, light: 12,  mushroom: false },
  mittel: { r: 3.8, fire: 14, smoke: 12, debris: 10, embers: 30, dust: 12, life: 1.1, smokeLife: 4.5, ring: true,  shake: 0.35, light: 30,  mushroom: false },
  gross:  { r: 7.5, fire: 24, smoke: 22, debris: 18, embers: 55, dust: 22, life: 1.7, smokeLife: 7,   ring: true,  shake: 0.8,  light: 70,  mushroom: false },
  riesig: { r: 17,  fire: 40, smoke: 40, debris: 34, embers: 110, dust: 40, life: 2.8, smokeLife: 12, ring: true,  shake: 1.8,  light: 180, mushroom: true },
};
export const boomRadius = (s: BoomSize) => CFG[s].r;

type Kind = 'flash' | 'fire' | 'smoke' | 'dust' | 'ember';
interface Puff {
  kind: Kind; sprite: THREE.Sprite; mat: THREE.SpriteMaterial;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  delay: number; t: number; life: number; s0: number; s1: number; drag: number; rise: number; alpha: number; seed: number;
}
interface Chunk { mesh: THREE.Mesh; vx: number; vy: number; vz: number; rx: number; rz: number; life: number; smokeT: number; }
interface Ring { mesh: THREE.Mesh; t: number; life: number; r: number; }
interface Scorch { mesh: THREE.Mesh; life: number; }
interface Flash { light: THREE.PointLight; t: number; life: number; power: number; }

function puffTexture(soft: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  // weicher, wolkiger Ballen aus vielen kleinen Kreisen
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 30;
    const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + Math.random() * 22;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(255,255,255,${0.22 * soft})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const FIRE_COLS = [new THREE.Color(0xfff6d8), new THREE.Color(0xffd36a), new THREE.Color(0xff8a1e), new THREE.Color(0xc83a0c), new THREE.Color(0x3a1a0c)];
const tmpC = new THREE.Color();
function fireColor(k: number) {
  const f = Math.min(0.999, Math.max(0, k)) * (FIRE_COLS.length - 1);
  const i = Math.floor(f);
  return tmpC.copy(FIRE_COLS[i]).lerp(FIRE_COLS[i + 1], f - i);
}

export class Explosions {
  shake = 0;
  private puffs: Puff[] = [];
  private chunks: Chunk[] = [];
  private rings: Ring[] = [];
  private scorches: Scorch[] = [];
  private flashes: Flash[] = [];
  private fireTex = puffTexture(1.4);
  private smokeTex = puffTexture(1);
  private chunkGeo = new THREE.BoxGeometry(1, 1, 1);
  private chunkMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9, metalness: 0.3 });
  private ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  private scorchTex: THREE.CanvasTexture;

  constructor(private scene: THREE.Scene) {
    // fester Vorrat an Lichtern, damit beim Knall keine Shader neu gebaut werden
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffa04a, 0, 1, 1.6);
      scene.add(l);
      this.flashes.push({ light: l, t: 1, life: 1, power: 0 });
    }
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(12,9,7,0.95)');
    rg.addColorStop(0.55, 'rgba(20,14,10,0.7)');
    rg.addColorStop(1, 'rgba(20,14,10,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = 'rgba(15,10,8,0.6)';
      g.lineWidth = 2 + Math.random() * 3;
      const a = Math.random() * Math.PI * 2;
      g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * (40 + Math.random() * 24), 64 + Math.sin(a) * (40 + Math.random() * 24)); g.stroke();
    }
    this.scorchTex = new THREE.CanvasTexture(c);
  }

  /** Explosion auslösen. playerDist steuert, wie stark die Kamera wackelt. */
  spawn(x: number, y: number, z: number, size: BoomSize, playerDist: number) {
    const c = CFG[size];
    const R = c.r;
    const ground = groundAt(x, z, y + 1);
    const by = Math.max(y, ground);
    const near = Math.max(0, 1 - playerDist / (R * 14 + 20));
    this.shake = Math.min(2.5, this.shake + c.shake * near);

    // Lichtblitz und Blitzkugel
    const f = this.flashes.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    f.light.position.set(x, by + R * 0.6, z);
    f.light.distance = R * 9;
    f.power = c.light; f.t = 0; f.life = 0.25 + R * 0.04;
    this.add('flash', x, by + R * 0.3, z, 0, 0, 0, 0, 0.12 + R * 0.008, R * 0.8, R * 2.6, 0, 0, 1);

    // Feuerball: viele Ballen, die schnell nach außen schießen und dann ausbremsen
    for (let i = 0; i < c.fire; i++) {
      const dir = rndDir(0.15);
      const sp = R * (1.4 + Math.random() * 1.6);
      this.add('fire', x + dir.x * R * 0.15, by + R * 0.25 + dir.y * R * 0.2, z + dir.z * R * 0.15,
        dir.x * sp, dir.y * sp * 0.8 + R * 0.6, dir.z * sp,
        Math.random() * 0.08, c.life * (0.6 + Math.random() * 0.6), R * 0.35, R * (0.7 + Math.random() * 0.5), 3.2, R * 0.25, 1);
    }
    // Rauch: kühlt aus dem Feuerball heraus ab, steigt auf und breitet sich aus
    for (let i = 0; i < c.smoke; i++) {
      const dir = rndDir(0.3);
      const sp = R * (0.5 + Math.random() * 0.9);
      this.add('smoke', x + dir.x * R * 0.4, by + R * 0.4 + Math.random() * R * 0.3, z + dir.z * R * 0.4,
        dir.x * sp, R * (0.25 + Math.random() * 0.35), dir.z * sp,
        c.life * (0.25 + Math.random() * 0.45), c.smokeLife * (0.6 + Math.random() * 0.6), R * 0.6, R * (1.4 + Math.random() * 1.0), 1.4, R * 0.12, 0.85);
    }
    // Pilzwolke: Stamm und Hut steigen hoch
    if (c.mushroom) {
      for (let i = 0; i < 22; i++) {
        const h = i / 22;
        this.add(i % 3 === 0 ? 'fire' : 'smoke', x + (Math.random() - 0.5) * R * 0.3, by + R * 0.4, z + (Math.random() - 0.5) * R * 0.3,
          0, R * (0.9 + h * 1.6), 0, 0.1 + h * 0.6, c.smokeLife * 0.9, R * 0.35, R * (0.6 + h * 0.4), 0.9, 0, i % 3 === 0 ? 0.8 : 0.9);
      }
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        this.add('smoke', x, by + R * 1.8, z, Math.cos(a) * R * 0.7, R * 0.85, Math.sin(a) * R * 0.7,
          0.5 + Math.random() * 0.4, c.smokeLife, R * 0.5, R * (1.3 + Math.random() * 0.6), 0.6, R * 0.05, 0.9);
      }
    }
    // Staubwalze am Boden
    for (let i = 0; i < c.dust; i++) {
      const a = (i / c.dust) * Math.PI * 2 + Math.random() * 0.3;
      const sp = R * (3 + Math.random() * 2);
      const px = x + Math.cos(a) * R * 0.5, pz = z + Math.sin(a) * R * 0.5;
      this.add('dust', px, groundAt(px, pz, by + 1) + R * 0.15, pz, Math.cos(a) * sp, R * 0.15, Math.sin(a) * sp,
        0.04, c.smokeLife * 0.55, R * 0.4, R * 1.1, 2.6, 0, 0.7);
    }
    // glühende Funken
    for (let i = 0; i < c.embers; i++) {
      const dir = rndDir(0.25);
      const sp = R * (2 + Math.random() * 4) + 6;
      this.add('ember', x, by + R * 0.3, z, dir.x * sp, dir.y * sp + 4, dir.z * sp,
        0, 0.6 + Math.random() * 1.4, 0.12 + R * 0.012, 0.05, 0.8, 0, 1);
    }
    // Trümmer
    for (let i = 0; i < c.debris; i++) {
      if (this.chunks.length > 160) break;
      const m = new THREE.Mesh(this.chunkGeo, this.chunkMat);
      const s = 0.12 + Math.random() * (0.15 + R * 0.04);
      m.scale.set(s * (0.6 + Math.random()), s * (0.4 + Math.random() * 0.6), s * (0.6 + Math.random()));
      m.position.set(x, by + 0.5, z);
      m.castShadow = true;
      this.scene.add(m);
      const dir = rndDir(0.35);
      const sp = 6 + R * (1.2 + Math.random() * 1.8);
      this.chunks.push({ mesh: m, vx: dir.x * sp, vy: dir.y * sp + 5, vz: dir.z * sp, rx: (Math.random() - 0.5) * 14, rz: (Math.random() - 0.5) * 14, life: 4 + Math.random() * 3, smokeT: 0 });
    }
    // Druckwelle als heller Ring über den Boden
    if (c.ring) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, ground + 0.25, z);
      this.scene.add(m);
      this.rings.push({ mesh: m, t: 0, life: 0.35 + R * 0.025, r: R * 4.5 });
    }
    // Brandfleck
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    sc.rotation.x = -Math.PI / 2;
    sc.rotation.z = Math.random() * 6;
    sc.scale.setScalar(R * 2.6);
    sc.position.set(x, ground + 0.08, z);
    this.scene.add(sc);
    this.scorches.push({ mesh: sc, life: 25 });
    if (this.scorches.length > 30) this.removeScorch(this.scorches.shift()!);
  }

  private add(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, delay: number, life: number, s0: number, s1: number, drag: number, rise: number, alpha: number) {
    if (this.puffs.length > 900) return;
    const additive = kind === 'fire' || kind === 'flash' || kind === 'ember';
    const mat = new THREE.SpriteMaterial({
      map: kind === 'ember' ? null : additive ? this.fireTex : this.smokeTex,
      color: kind === 'dust' ? 0xb89c74 : kind === 'smoke' ? 0x2e2925 : 0xffffff,
      transparent: true, opacity: 0, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.position.set(x, y, z);
    this.scene.add(sprite);
    this.puffs.push({ kind, sprite, mat, x, y, z, vx, vy, vz, delay, t: 0, life, s0, s1, drag, rise, alpha, seed: Math.random() });
  }

  update(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const keep: Puff[] = [];
    for (const p of this.puffs) {
      if (p.delay > 0) { p.delay -= dt; keep.push(p); continue; }
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { this.scene.remove(p.sprite); p.mat.dispose(); continue; }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vz *= damp;
      p.vy = p.vy * damp + p.rise * dt;
      if (p.kind === 'ember') p.vy -= 18 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 'ember' || p.kind === 'dust') {
        const g = groundAt(p.x, p.z, p.y + 1) + 0.1;
        if (p.y < g) { p.y = g; p.vy = Math.abs(p.vy) * 0.25; }
      }
      p.sprite.position.set(p.x, p.y, p.z);
      p.sprite.visible = true;
      // Ausdehnung: schnell aufgehen, dann langsam weiter quellen
      const grow = 1 - Math.pow(1 - k, 3);
      p.sprite.scale.setScalar(p.s0 + (p.s1 - p.s0) * grow);
      p.mat.rotation += dt * (p.seed - 0.5) * 0.6;
      if (p.kind === 'flash') {
        p.mat.color.setRGB(1, 0.95, 0.8);
        p.mat.opacity = (1 - k) * (1 - k);
      } else if (p.kind === 'fire') {
        p.mat.color.copy(fireColor(k * 1.1));
        p.mat.opacity = p.alpha * 0.55 * Math.min(1, p.t * 30) * (1 - k * k);
      } else if (p.kind === 'smoke') {
        // dunkler Rauch, der beim Abkühlen heller und grauer wird
        const light = 0.16 + k * 0.22;
        p.mat.color.setRGB(light, light * 0.93, light * 0.86);
        p.mat.opacity = p.alpha * Math.min(1, p.t * 3) * (1 - k);
      } else if (p.kind === 'dust') {
        p.mat.opacity = p.alpha * Math.min(1, p.t * 6) * (1 - k);
      } else {
        p.mat.color.copy(fireColor(0.15 + k * 0.7));
        p.mat.opacity = 1 - k;
      }
      keep.push(p);
    }
    this.puffs = keep;

    this.chunks = this.chunks.filter((c) => {
      c.life -= dt;
      c.vy -= 24 * dt;
      const m = c.mesh;
      m.position.x += c.vx * dt; m.position.y += c.vy * dt; m.position.z += c.vz * dt;
      m.rotation.x += c.rx * dt; m.rotation.z += c.rz * dt;
      const g = groundAt(m.position.x, m.position.z, m.position.y + 1) + m.scale.y * 0.5;
      if (m.position.y < g) {
        m.position.y = g;
        c.vy = Math.abs(c.vy) * 0.3; c.vx *= 0.55; c.vz *= 0.55; c.rx *= 0.5; c.rz *= 0.5;
      } else if (c.life > 3 && (c.smokeT -= dt) <= 0) {
        // Rauchfahne hinter fliegenden Trümmern
        c.smokeT = 0.05;
        this.add('smoke', m.position.x, m.position.y, m.position.z, 0, 0.5, 0, 0, 0.9, 0.3, 1.1, 1, 0, 0.5);
      }
      if (c.life > 0) return true;
      this.scene.remove(m);
      return false;
    });

    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const k = r.t / r.life;
      r.mesh.scale.setScalar(0.5 + r.r * (1 - Math.pow(1 - Math.min(1, k), 2)));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
      if (k < 1) return true;
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
      return false;
    });

    for (const f of this.flashes) {
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.light.intensity = f.power * (1 - k) * (1 - k) * 60;
    }

    this.scorches = this.scorches.filter((s) => {
      s.life -= dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, s.life / 5);
      if (s.life > 0) return true;
      this.removeScorch(s);
      return false;
    });
  }

  private removeScorch(s: Scorch) {
    this.scene.remove(s.mesh);
    (s.mesh.material as THREE.Material).dispose();
    s.mesh.geometry.dispose();
  }

  clear() {
    for (const p of this.puffs) { this.scene.remove(p.sprite); p.mat.dispose(); }
    for (const c of this.chunks) this.scene.remove(c.mesh);
    for (const r of this.rings) this.scene.remove(r.mesh);
    for (const s of this.scorches) this.removeScorch(s);
    this.puffs = []; this.chunks = []; this.rings = []; this.scorches = [];
  }
}

function rndDir(minUp: number) {
  const a = Math.random() * Math.PI * 2;
  const y = minUp + Math.random() * (1 - minUp);
  const r = Math.sqrt(1 - y * y);
  return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
}
