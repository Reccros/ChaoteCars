import * as THREE from 'three';

// Gemeinsame Bausteine für den "Comic-Werkstatt"-Look: Toon-Schattierung + dunkle Umrisslinien.

let gradientTex: THREE.DataTexture | null = null;
function gradient(): THREE.DataTexture {
  if (!gradientTex) {
    const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
    gradientTex = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
    gradientTex.minFilter = THREE.NearestFilter;
    gradientTex.magFilter = THREE.NearestFilter;
    gradientTex.needsUpdate = true;
  }
  return gradientTex;
}

export function toon(color: number, map?: THREE.Texture): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradient(), map: map ?? null });
}

const edgeMat = new THREE.LineBasicMaterial({ color: 0x1e140c });

export interface MeshOpts { edges?: boolean; cast?: boolean; receive?: boolean; }

export function mesh(geo: THREE.BufferGeometry, color: number | THREE.Material, opts: MeshOpts = {}): THREE.Mesh {
  const mat = typeof color === 'number' ? toon(color) : color;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (opts.edges ?? true) {
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), edgeMat));
  }
  return m;
}

// Kreidige Sandstruktur, zur Laufzeit gemalt (keine fremden Grafiken).
export function chalkTexture(base = '#e8bd7e'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const light = Math.random() < 0.5;
    g.fillStyle = light ? 'rgba(255,240,210,0.25)' : 'rgba(150,95,45,0.18)';
    const s = Math.random() * 3 + 0.5;
    g.fillRect(Math.random() * 256, Math.random() * 256, s, s * (0.4 + Math.random()));
  }
  g.strokeStyle = 'rgba(160,105,55,0.18)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    const y = Math.random() * 256;
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 4);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Kleiner deterministischer Zufall, damit die Karte immer gleich aussieht.
export function seeded(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
