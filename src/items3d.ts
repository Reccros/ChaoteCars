import * as THREE from 'three';

// Echte 3D-Körper für Shop-Gegenstände: Granaten, Nitroflasche und Panzerplatten.
// Die Platten werden auch an die Autos geschraubt (siehe Car.updatePlateVisual).

const cache = new Map<string, THREE.Material>();
const mat = (key: string, make: () => THREE.Material) => {
  let m = cache.get(key);
  if (!m) { m = make(); cache.set(key, m); }
  return m;
};
const std = (key: string, o: THREE.MeshStandardMaterialParameters) => mat(key, () => new THREE.MeshStandardMaterial(o));

export const ITEM_MAT = {
  steel: () => std('i-steel', { color: 0x6b6862, roughness: 0.48, metalness: 0.85 }),
  steelDark: () => std('i-steeld', { color: 0x3d3b38, roughness: 0.6, metalness: 0.8 }),
  bolt: () => std('i-bolt', { color: 0x2b2926, roughness: 0.4, metalness: 0.9 }),
  weld: () => std('i-weld', { color: 0x4a3a2c, roughness: 0.75, metalness: 0.6 }),
  gold: () => mat('i-gold', () => new THREE.MeshPhysicalMaterial({ color: 0xe0a020, roughness: 0.22, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.15 })),
  ceramic: () => std('i-ceramic', { color: 0x6a645a, roughness: 0.7, metalness: 0.05 }),
  titan: () => std('i-titan', { color: 0x8d949b, roughness: 0.3, metalness: 0.95 }),
  olive: () => std('i-olive', { color: 0x4f5a3a, roughness: 0.7, metalness: 0.25 }),
  grey: () => std('i-grey', { color: 0x7a7a74, roughness: 0.55, metalness: 0.5 }),
  yellow: () => std('i-yellow', { color: 0xe2a21c, roughness: 0.45, metalness: 0.35 }),
  black: () => std('i-black', { color: 0x1c1b1a, roughness: 0.6, metalness: 0.4 }),
  white: () => std('i-white', { color: 0xe8e4da, roughness: 0.6, metalness: 0.1 }),
  blue: () => mat('i-blue', () => new THREE.MeshPhysicalMaterial({ color: 0x1f6fc8, roughness: 0.25, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 })),
  brass: () => std('i-brass', { color: 0xc49a45, roughness: 0.3, metalness: 1 }),
  glass: () => mat('i-glass', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35 })),
  red: () => std('i-red', { color: 0xb3261c, roughness: 0.45, metalness: 0.2 }),
};

function add(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  g.add(me);
  return me;
}

/** Panzerplatte, liegt in der x-y-Ebene, Vorderseite zeigt nach +z. Breite w, Höhe h. */
export function buildPlate(kind: 'silber' | 'gold', w = 0.9, h = 0.55): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'silber') {
    // dicke Stahlplatte mit abgeschrägten Kanten, Schweißnaht und sechs Schraubköpfen
    const t = 0.07;
    const shape = new THREE.Shape();
    const c = 0.07;
    shape.moveTo(-w / 2 + c, -h / 2); shape.lineTo(w / 2 - c, -h / 2); shape.lineTo(w / 2, -h / 2 + c);
    shape.lineTo(w / 2, h / 2 - c); shape.lineTo(w / 2 - c, h / 2); shape.lineTo(-w / 2 + c, h / 2);
    shape.lineTo(-w / 2, h / 2 - c); shape.lineTo(-w / 2, -h / 2 + c); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
    add(g, geo, ITEM_MAT.steel(), 0, 0, 0);
    add(g, new THREE.BoxGeometry(w * 0.9, 0.025, 0.02), ITEM_MAT.weld(), 0, h * 0.12, t + 0.02);
    for (const bx of [-1, 0, 1]) for (const by of [-1, 1]) {
      const b = add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 6), ITEM_MAT.bolt(), bx * (w / 2 - 0.08), by * (h / 2 - 0.08), t + 0.02);
      b.rotation.x = Math.PI / 2;
    }
  } else {
    // Verbundplatte: Titanrücken, Keramikkacheln, goldene Deckschicht mit Rahmen
    const t = 0.04;
    add(g, new THREE.BoxGeometry(w, h, t), ITEM_MAT.titan(), 0, 0, t / 2);
    const cols = 3, rows = 2, gap = 0.02;
    const tw = (w - 0.1 - gap * (cols - 1)) / cols, th = (h - 0.1 - gap * (rows - 1)) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      add(g, new THREE.BoxGeometry(tw, th, 0.035), ITEM_MAT.gold(), -w / 2 + 0.05 + tw / 2 + i * (tw + gap), -h / 2 + 0.05 + th / 2 + j * (th + gap), t + 0.018);
    }
    // Keramik-Schicht sichtbar an der Kante
    add(g, new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.012), ITEM_MAT.ceramic(), 0, 0, t + 0.002);
    for (const bx of [-1, 1]) for (const by of [-1, 1]) {
      const b = add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.02, 10), ITEM_MAT.brass(), bx * (w / 2 - 0.03), by * (h / 2 - 0.03), t + 0.03);
      b.rotation.x = Math.PI / 2;
    }
  }
  return g;
}

/** Rauchgranate: olivgrüne Dose mit Zünder, Sicherungsbügel und Ring */
export function buildSmokeGrenade(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.32, 0.32, 1.0, 32), ITEM_MAT.grey(), 0, 0.5, 0);
  add(g, new THREE.CylinderGeometry(0.325, 0.325, 0.12, 32), ITEM_MAT.white(), 0, 0.72, 0);
  add(g, new THREE.CylinderGeometry(0.3, 0.32, 0.05, 32), ITEM_MAT.steelDark(), 0, 1.02, 0);
  for (let i = 0; i < 4; i++) { // Ausströmlöcher oben
    const a = (i / 4) * Math.PI * 2 + 0.4;
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), ITEM_MAT.black(), Math.cos(a) * 0.2, 1.05, Math.sin(a) * 0.2);
  }
  addFuse(g, 1.05);
  return g;
}

/** Landmine: flache olivgrüne Scheibe mit Druckteller und roter Warnlampe (Lampe heißt 'lamp') */
export function buildMine(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.62, 0.7, 0.2, 36), ITEM_MAT.olive(), 0, 0.1, 0);
  add(g, new THREE.TorusGeometry(0.62, 0.05, 10, 36), ITEM_MAT.steelDark(), 0, 0.2, 0).rotation.x = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.34, 0.38, 0.1, 30), ITEM_MAT.steel(), 0, 0.25, 0);
  add(g, new THREE.CylinderGeometry(0.12, 0.14, 0.06, 20), ITEM_MAT.black(), 0, 0.32, 0);
  for (let i = 0; i < 6; i++) { // Schrauben am Rand
    const a = (i / 6) * Math.PI * 2;
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8), ITEM_MAT.bolt(), Math.cos(a) * 0.5, 0.22, Math.sin(a) * 0.5);
  }
  const lamp = add(g, new THREE.SphereGeometry(0.07, 14, 10), new THREE.MeshStandardMaterial({ color: 0x5a0a06, emissive: 0xff2010, emissiveIntensity: 2 }), 0.42, 0.24, 0);
  lamp.name = 'lamp';
  return g;
}

/** Blendgranate: gelber Zylinder mit Lochreihen, Zünder obenauf */
export function buildFlashGrenade(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.27, 0.27, 1.05, 32), ITEM_MAT.yellow(), 0, 0.53, 0);
  add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.08, 32), ITEM_MAT.black(), 0, 0.1, 0);
  add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.08, 32), ITEM_MAT.black(), 0, 0.98, 0);
  for (const y of [0.35, 0.55, 0.75]) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (y === 0.55 ? 0.39 : 0);
    const h = add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), ITEM_MAT.black(), Math.cos(a) * 0.255, y, Math.sin(a) * 0.255);
    h.rotation.set(0, -a, Math.PI / 2); // Lochachse zeigt nach außen
  }
  addFuse(g, 1.02);
  return g;
}

function addFuse(g: THREE.Group, y: number) {
  add(g, new THREE.CylinderGeometry(0.11, 0.13, 0.18, 16), ITEM_MAT.steelDark(), 0, y + 0.09, 0);
  // Sicherungsbügel: flacher Hebel am Körper entlang
  const lever = add(g, new THREE.BoxGeometry(0.1, 0.6, 0.03), ITEM_MAT.grey(), 0.18, y - 0.15, 0.0);
  lever.rotation.z = -0.25;
  add(g, new THREE.BoxGeometry(0.22, 0.05, 0.1), ITEM_MAT.grey(), 0.08, y + 0.17, 0);
  // Ring mit Splint
  const ring = add(g, new THREE.TorusGeometry(0.12, 0.018, 8, 28), ITEM_MAT.brass(), -0.2, y + 0.14, 0);
  ring.rotation.y = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), ITEM_MAT.brass(), -0.1, y + 0.12, 0).rotation.z = Math.PI / 2;
}

/** Nitroflasche: blaue Druckflasche mit Ventil, Manometer und Schlauch */
export function buildNitroBottle(): THREE.Group {
  const g = new THREE.Group();
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.34, 0.06), new THREE.Vector2(0.34, 1.15),
    new THREE.Vector2(0.3, 1.32), new THREE.Vector2(0.18, 1.42), new THREE.Vector2(0.1, 1.46), new THREE.Vector2(0, 1.46)];
  add(g, new THREE.LatheGeometry(prof, 40), ITEM_MAT.blue(), 0, 0, 0);
  add(g, new THREE.CylinderGeometry(0.345, 0.345, 0.16, 40), ITEM_MAT.white(), 0, 0.85, 0);
  add(g, new THREE.CylinderGeometry(0.345, 0.345, 0.04, 40), ITEM_MAT.red(), 0, 0.76, 0);
  add(g, new THREE.CylinderGeometry(0.07, 0.08, 0.16, 16), ITEM_MAT.brass(), 0, 1.53, 0);
  add(g, new THREE.BoxGeometry(0.2, 0.1, 0.12), ITEM_MAT.brass(), 0, 1.64, 0);
  const knob = add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20), ITEM_MAT.black(), 0, 1.73, 0);
  void knob;
  // Manometer
  const gauge = add(g, new THREE.CylinderGeometry(0.08, 0.08, 0.04, 20), ITEM_MAT.steel(), 0.17, 1.64, 0.06);
  gauge.rotation.x = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.066, 0.066, 0.01, 20), ITEM_MAT.white(), 0.17, 1.64, 0.085).rotation.x = Math.PI / 2;
  // Schlauch
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, 1.64, 0), new THREE.Vector3(-0.35, 1.6, 0.05), new THREE.Vector3(-0.45, 1.2, 0.1), new THREE.Vector3(-0.42, 0.6, 0.2)]);
  add(g, new THREE.TubeGeometry(curve, 24, 0.03, 8), ITEM_MAT.black(), 0, 0, 0);
  // Haltebänder
  for (const y of [0.35, 1.05]) add(g, new THREE.CylinderGeometry(0.352, 0.352, 0.05, 40), ITEM_MAT.steelDark(), 0, y, 0);
  return g;
}

/** Schrotpatronen: drei Hülsen (rot bzw. gold) mit Messingboden, eine liegt */
export function buildShells(elite: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = elite ? ITEM_MAT.gold() : ITEM_MAT.red();
  const shell = (x: number, z: number, lying: boolean, ry: number) => {
    const s = new THREE.Group();
    add(s, new THREE.CylinderGeometry(0.11, 0.11, 0.5, 18), body, 0, 0.33, 0);
    add(s, new THREE.CylinderGeometry(0.118, 0.118, 0.12, 18), ITEM_MAT.brass(), 0, 0.06, 0);
    add(s, new THREE.CylinderGeometry(0.125, 0.125, 0.02, 18), ITEM_MAT.brass(), 0, 0.01, 0);
    add(s, new THREE.CylinderGeometry(0.035, 0.035, 0.022, 10), ITEM_MAT.steelDark(), 0, 0, 0);
    s.position.set(x, lying ? 0.12 : 0, z);
    if (lying) s.rotation.set(0, ry, Math.PI / 2);
    else s.rotation.y = ry;
    g.add(s);
  };
  shell(-0.17, 0, false, 0.2);
  shell(0.1, -0.14, false, 1);
  shell(0.1, 0.25, true, 0.7);
  return g;
}

/** Kaktusrakete: grüner (bzw. goldener) Körper mit Stacheln, rote Spitze, Leitwerk; schräg auf einem Ständer */
export function buildRocketAmmo(elite: boolean): THREE.Group {
  const g = new THREE.Group();
  const r = new THREE.Group();
  const body = elite ? ITEM_MAT.gold() : std('i-cactus', { color: 0x3f7a38, roughness: 0.6, metalness: 0.1 });
  add(r, new THREE.CylinderGeometry(0.14, 0.14, 1.0, 16), body, 0, 0, 0);
  add(r, new THREE.ConeGeometry(0.14, 0.32, 16), elite ? ITEM_MAT.white() : ITEM_MAT.red(), 0, 0.66, 0);
  add(r, new THREE.CylinderGeometry(0.1, 0.13, 0.14, 12), ITEM_MAT.steelDark(), 0, -0.56, 0);
  for (let i = 0; i < 4; i++) {
    const f = add(r, new THREE.BoxGeometry(0.02, 0.26, 0.16), ITEM_MAT.steel(), 0, -0.42, 0);
    f.rotation.y = (i * Math.PI) / 2;
    f.translateZ(0.16);
  }
  // Kaktusstacheln
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, y = -0.35 + (i % 7) * 0.12;
    const sp = add(r, new THREE.ConeGeometry(0.012, 0.07, 4), ITEM_MAT.white(), Math.cos(a) * 0.15, y, Math.sin(a) * 0.15);
    sp.rotation.set(Math.sin(a) * 1.4, 0, -Math.cos(a) * 1.4);
  }
  r.rotation.z = -0.9;
  r.position.y = 0.42;
  g.add(r);
  add(g, new THREE.BoxGeometry(0.5, 0.06, 0.3), ITEM_MAT.steelDark(), 0.05, 0.03, 0);
  return g;
}

/** Büchsenpatronen: vier lange Patronen (Messinghülse, Spitzgeschoss), eine liegt */
export function buildRounds(elite: boolean): THREE.Group {
  const g = new THREE.Group();
  const tip = elite ? ITEM_MAT.gold() : std('i-copper', { color: 0xb5651d, roughness: 0.35, metalness: 1 });
  const round = (x: number, z: number, lying: boolean, ry: number) => {
    const r = new THREE.Group();
    add(r, new THREE.CylinderGeometry(0.06, 0.065, 0.42, 16), ITEM_MAT.brass(), 0, 0.21, 0);
    add(r, new THREE.CylinderGeometry(0.045, 0.06, 0.08, 16), ITEM_MAT.brass(), 0, 0.46, 0);
    add(r, new THREE.ConeGeometry(0.045, 0.2, 16), tip, 0, 0.6, 0);
    add(r, new THREE.CylinderGeometry(0.068, 0.068, 0.02, 16), ITEM_MAT.brass(), 0, 0.01, 0);
    r.position.set(x, lying ? 0.07 : 0, z);
    if (lying) r.rotation.set(0, ry, Math.PI / 2); else r.rotation.y = ry;
    g.add(r);
  };
  round(-0.2, 0, false, 0); round(-0.04, -0.1, false, 0); round(0.12, 0.02, false, 0);
  round(0.05, 0.3, true, 0.5);
  return g;
}
