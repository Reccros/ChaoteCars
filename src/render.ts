import * as THREE from 'three';

// Gemeinsame Bausteine für den realistischen Look: physikalisch basierte Materialien (PBR)
// mit Verwitterung, die im Shader aus einer selbst erzeugten Rauschtextur entsteht (keine fremden Grafiken).

// ---------- Rauschtextur (kachelbar) ----------
/** Kachelbares Wert-Rauschen mit mehreren Oktaven, 0..1 */
function tileNoise(size: number, cells: number, octaves: number, rnd: () => number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const lat = new Float32Array(n * n);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = lat[(y0 % n) * n + (x0 % n)], b = lat[(y0 % n) * n + ((x0 + 1) % n)];
        const c = lat[((y0 + 1) % n) * n + (x0 % n)], d = lat[((y0 + 1) % n) * n + ((x0 + 1) % n)];
        out[y * size + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

let weatherTex: THREE.DataTexture | null = null;
/** R: feines Korn/Poren, G: grobe Flecken, B: Kratzer/Risse, A: Rost/Schmutz-Maske */
export function weatherTexture(): THREE.DataTexture {
  if (weatherTex) return weatherTex;
  const S = 256;
  const rnd = seeded(4711);
  const fine = tileNoise(S, 8, 4, rnd);
  const coarse = tileNoise(S, 3, 4, rnd);
  const stain = tileNoise(S, 6, 3, rnd);
  const cracks = new Float32Array(S * S).fill(0.5);
  // feine Risse als Zufallswege
  for (let k = 0; k < 40; k++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI * 2;
    const len = 20 + rnd() * 60;
    for (let i = 0; i < len; i++) {
      a += (rnd() - 0.5) * 0.7;
      x = (x + Math.cos(a) + S) % S; y = (y + Math.sin(a) + S) % S;
      cracks[(y | 0) * S + (x | 0)] = 0.1;
    }
  }
  const d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const f = fine[i]; // Korn/Poren
    d[i * 4] = clamp(f * 255, 0, 255);
    d[i * 4 + 1] = clamp(coarse[i] * 255, 0, 255);
    d[i * 4 + 2] = clamp(cracks[i] * 255, 0, 255);
    d[i * 4 + 3] = clamp((stain[i] - 0.35) * 2.2 * 255, 0, 255);
  }
  weatherTex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  weatherTex.wrapS = weatherTex.wrapT = THREE.RepeatWrapping;
  weatherTex.magFilter = THREE.LinearFilter;
  weatherTex.minFilter = THREE.LinearMipmapLinearFilter;
  weatherTex.generateMipmaps = true;
  weatherTex.anisotropy = 4;
  weatherTex.needsUpdate = true;
  return weatherTex;
}

export interface WeatherOpts {
  /** Kachelgröße in Metern (Welt) bzw. Modelleinheiten (Objekt) */
  scale?: number;
  /** Stärke der Farbschwankung 0..1 */
  tint?: number;
  /** Stärke der Oberflächen-Unebenheit */
  bump?: number;
  /** Schmutz/Rußfarbe, die sich in Flecken und von unten absetzt */
  dirt?: number;
  /** 'world' für feste Bauten, 'object' für bewegte Teile (Autos), damit nichts "schwimmt" */
  space?: 'world' | 'object';
}

/**
 * Hängt eine dreiachsige (triplanare) Verwitterungsschicht an ein PBR-Material:
 * Farbschwankung, Flecken, Risse, Rauheitsvariation und feine Oberflächenstruktur.
 * Braucht keine UVs und sieht auf großen und kleinen Flächen gleich dicht aus.
 */
export function weathered<T extends THREE.MeshStandardMaterial>(m: T, o: WeatherOpts = {}): T {
  const scale = o.scale ?? 3, tint = o.tint ?? 0.35, bump = o.bump ?? 0.6, space = o.space ?? 'world';
  const dirt = new THREE.Color(o.dirt ?? 0x3a2e24);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWeather = { value: weatherTexture() };
    sh.uniforms.uWScale = { value: 1 / scale };
    sh.uniforms.uWTint = { value: tint };
    sh.uniforms.uWBump = { value: bump };
    sh.uniforms.uWDirt = { value: dirt };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          vec3 wn = objectNormal;
          ${space === 'world' ? `
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
          #endif
          wp = modelMatrix * wp; wn = mat3(modelMatrix) * wn;` : ''}
          vWPos = wp.xyz; vWNrm = wn;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm;
        uniform sampler2D uWeather; uniform float uWScale; uniform float uWTint; uniform float uWBump; uniform vec3 uWDirt;
        vec4 triW(float s) {
          vec3 bw = pow(abs(normalize(vWNrm)), vec3(4.0));
          bw /= (bw.x + bw.y + bw.z);
          vec3 p = vWPos * s;
          return texture2D(uWeather, p.zy) * bw.x + texture2D(uWeather, p.xz) * bw.y + texture2D(uWeather, p.xy) * bw.z;
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 wF = triW(uWScale);
        vec4 wC = triW(uWScale * 0.17);
        float wv = mix(1.0 - uWTint * 0.25, 1.0 + uWTint * 0.12, wF.r) * mix(1.0 - uWTint * 0.55, 1.0 + uWTint * 0.25, wC.g);
        diffuseColor.rgb *= wv;
        float wDirt = clamp(wC.a * 1.2 + (1.0 - wF.b) * 0.4, 0.0, 1.0) * uWTint;
        diffuseColor.rgb = mix(diffuseColor.rgb, uWDirt, wDirt * 0.55);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (wF.r - 0.5) * 0.3 + wDirt * 0.25, 0.04, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float fade = 1.0 - smoothstep(15.0, 60.0, length(vViewPosition));
          float hh = (wF.r * 0.5 + wF.b * 0.35) * uWBump * 0.35 * fade;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          float dhx = dFdx(hh), dhy = dFdy(hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * normal - grad);
        }`);
  };
  m.customProgramCacheKey = () => `wthr-${space}`;
  return m;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Standard-Baumaterial für Welt und Bauten (Name aus der Comic-Zeit beibehalten).
 * Ohne eigene Textur wird pro Farbe zwischengespeichert, damit sich Shader und Material teilen.
 */
export function toon(color: number, map?: THREE.Texture, unique = false): THREE.MeshStandardMaterial {
  const key = map || unique ? '' : 'c' + color;
  if (key) { const c = matCache.get(key); if (c) return c; }
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  // dunkle, entsättigte Teile sind meist Stahl/Eisen: etwas metallisch und glatter
  const metalish = hsl.l < 0.25 && hsl.s < 0.35 ? 0.35 : 0;
  const m = weathered(new THREE.MeshStandardMaterial({
    color, map: map ?? null, roughness: 0.86 - metalish * 0.4, metalness: metalish,
  }), { scale: 4, tint: map ? 0.25 : 0.45, bump: 0.6 });
  if (key) matCache.set(key, m);
  return m;
}

/** Eigenes Material (nicht geteilt), z. B. wenn es einzeln aufblinken soll */
export const toonUnique = (color: number) => toon(color, undefined, true);

export interface MeshOpts { edges?: boolean; cast?: boolean; receive?: boolean; }

/** Mesh mit Schatten. Die alten Comic-Umrisslinien (edges) gibt es im realistischen Look nicht mehr. */
export function mesh(geo: THREE.BufferGeometry, color: number | THREE.Material, opts: MeshOpts = {}): THREE.Mesh {
  const mat = typeof color === 'number' ? toon(color) : color;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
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

/** Normalenkarte aus der Helligkeit eines Canvas (hell = hoch), kachelbar */
export function normalMapFrom(src: HTMLCanvasElement, strength = 2): THREE.CanvasTexture {
  const W = src.width, H = src.height;
  const data = src.getContext('2d')!.getImageData(0, 0, W, H).data;
  const h = (x: number, y: number) => {
    const i = (((y + H) % H) * W + ((x + W) % W)) * 4;
    return (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
  };
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * W + x) * 4;
      img.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Wüstensand: Körner, Windrippel, Kiesel. Liefert Farbe (hell, wird mit Geländefarbe multipliziert) und Normalen. */
export function sandTextures(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const S = 512;
  const rnd = seeded(2024);
  // Höhenfeld: Rippel + Körnung + Kiesel
  const hc = document.createElement('canvas');
  hc.width = hc.height = S;
  const hg = hc.getContext('2d')!;
  const img = hg.createImageData(S, S);
  const n1 = tileNoise(S, 8, 3, rnd);
  const n2 = tileNoise(S, 64, 2, rnd);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      // Windrippel: schiefe Wellen, durch Rauschen verbogen (Periode kachelbar: 12 Wellen je Kachel)
      const ph = ((x + y * 0.35) / S) * Math.PI * 2 * 12 + n1[i] * 9;
      const rip = Math.pow(0.5 + 0.5 * Math.sin(ph), 1.6);
      const v = rip * 0.55 + n2[i] * 0.35 + rnd() * 0.1;
      const b = clamp(v * 255, 0, 255);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
  }
  hg.putImageData(img, 0, 0);
  // Kiesel als kleine Hügel
  for (let k = 0; k < 260; k++) {
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 3.5;
    const gr = hg.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    hg.fillStyle = gr;
    hg.beginPath(); hg.arc(x, y, r, 0, 7); hg.fill();
  }
  const normalMap = normalMapFrom(hc, 2.2);
  // Farbe: fast weiß, leichte Körner in Hell/Dunkel, Kiesel etwas dunkler
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const ci = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const hv = img.data[i * 4] / 255;
    const grain = rnd();
    const v = 0.88 + hv * 0.1 + (grain - 0.5) * 0.05;
    const warm = grain < 0.02 ? 0.88 : 1; // vereinzelte dunkle Körner
    ci.data[i * 4] = clamp(255 * v * warm, 0, 255);
    ci.data[i * 4 + 1] = clamp(250 * v * warm, 0, 255);
    ci.data[i * 4 + 2] = clamp(240 * v * warm * (grain > 0.97 ? 0.9 : 1), 0, 255);
    ci.data[i * 4 + 3] = 255;
  }
  g.putImageData(ci, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, normalMap };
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
