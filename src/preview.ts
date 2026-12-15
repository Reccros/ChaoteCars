import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CAR_SCALE, Car } from './car';
import { VEHICLES, type VehicleId } from './vehicles';
import { WEAPONS, type WeaponId } from './weapons';
import { buildFlashGrenade, buildMine, buildNitroBottle, buildPlate, buildRocketAmmo, buildRounds, buildShells, buildSmokeGrenade } from './items3d';

// Vorschaubilder für die Shop-Seite: jedes Auto, jede Waffe und jeder Gegenstand einmal als 3D-Modell fotografiert.
// Die Bilder entstehen nach und nach im Hintergrund (ein Bild pro Häppchen), damit das Spiel nie hängt,
// und liegen als Blob-Adressen vor: so bleibt das HTML der Shop-Seite klein und baut sich sofort auf.

export type ItemThumb = 'rauch' | 'blend' | 'mine' | 'nitro' | 'plate_silber' | 'plate_gold' | 'ammo_buechse_standard' | 'ammo_buechse_elite' | 'ammo_schrot_standard' | 'ammo_schrot_elite' | 'ammo_rakete_standard' | 'ammo_rakete_elite';
export interface Thumbs {
  cars: Partial<Record<VehicleId, string>>;
  weapons: Partial<Record<WeaponId, string>>;
  items: Partial<Record<ItemThumb, string>>;
}

const thumbs: Thumbs = { cars: {}, weapons: {}, items: {} };
let started = false;
let finished = false;

export function shopThumbs(): Thumbs { return thumbs; }
export const thumbsReady = () => finished;

/** Bilder im Hintergrund erzeugen; onProgress wird nach jedem fertigen Bild aufgerufen */
export function warmThumbs(onProgress?: () => void) {
  if (started) return;
  started = true;
  const W = 420, H = 250;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xe8dcc8, 0x4a3c30, 1.2));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.2);
  sun.position.set(-6, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(32, W / H, 0.05, 100);

  const shot = () => new Promise<string>((res) => {
    renderer.render(scene, camera);
    canvas.toBlob((b) => res(b ? URL.createObjectURL(b) : canvas.toDataURL('image/png')), 'image/png');
  });

  const car = new Car('Vorschau', false, scene, 'rostbueffel');
  car.heading = 0;
  car.group.visible = false;
  const jobs: (() => Promise<void>)[] = [];

  for (const v of VEHICLES) jobs.push(async () => {
    car.group.visible = true;
    car.setVehicle(v.id);
    car.setWeapon(null);
    car.syncVisual(0, 1);
    car.group.position.set(0, 0, 0);
    car.group.quaternion.identity();
    floor.position.y = 0;
    const bb = new THREE.Box3().setFromObject(car.body);
    const len = Math.max(0.72, Math.max(bb.max.z - bb.min.z, (bb.max.x - bb.min.x) * 1.8) / 6.2);
    camera.position.set(7.2 * len, 3.4 * len, 7.6 * len);
    camera.lookAt(0, (bb.min.y + bb.max.y) * 0.45, 0);
    thumbs.cars[v.id] = await shot();
  });
  for (const w of WEAPONS) jobs.push(async () => {
    car.group.visible = true;
    car.setVehicle('rostbueffel');
    car.group.quaternion.identity();
    car.setWeapon(w.id);
    car.aimX = 0; car.aimZ = 10;
    car.syncVisual(0, 1);
    car.group.quaternion.identity();
    // nur die Waffe auf ihrer Lafette zeigen
    for (const ch of car.body.children) ch.visible = ch === car.turret;
    const t = new THREE.Vector3();
    car.turret.getWorldPosition(t);
    floor.position.y = t.y - 0.05;
    // Abstand wächst mit der Autogröße (die Waffe sitzt auf der skalierten Karosserie)
    const k = CAR_SCALE * 1.5;
    camera.position.set(t.x + 2.3 * k, t.y + 1.15 * k, t.z + 1.4 * k);
    camera.lookAt(t.x, t.y + 0.45 * CAR_SCALE, t.z + 0.4 * CAR_SCALE);
    thumbs.weapons[w.id] = await shot();
    for (const ch of car.body.children) ch.visible = true;
  });

  /** einzelnen Gegenstand auf den Boden stellen und fotografieren */
  const item = (key: ItemThumb, make: () => THREE.Object3D, cam: [number, number, number], look: [number, number, number], setup?: (o: THREE.Object3D) => void) =>
    jobs.push(async () => {
      car.group.visible = false;
      floor.position.y = 0;
      const o = make();
      setup?.(o);
      scene.add(o);
      camera.position.set(...cam);
      camera.lookAt(...look);
      thumbs.items[key] = await shot();
      scene.remove(o);
    });
  for (const elite of [false, true]) {
    const sfx = elite ? 'elite' : 'standard';
    item(`ammo_buechse_${sfx}`, () => buildRounds(elite), [0.95, 0.8, 1.2], [0, 0.28, 0], (o) => { o.rotation.y = 0.4; });
    item(`ammo_schrot_${sfx}`, () => buildShells(elite), [0.9, 0.75, 1.15], [0, 0.2, 0], (o) => { o.rotation.y = 0.3; });
    item(`ammo_rakete_${sfx}`, () => buildRocketAmmo(elite), [1.2, 0.9, 1.6], [0, 0.4, 0], (o) => { o.rotation.y = 0.5; });
  }
  item('rauch', buildSmokeGrenade, [1.9, 1.5, 2.6], [0, 0.62, 0], (o) => { o.rotation.y = 0.5; });
  item('blend', buildFlashGrenade, [1.9, 1.5, 2.6], [0, 0.62, 0], (o) => { o.rotation.y = 0.3; });
  item('mine', buildMine, [1.3, 1.25, 1.7], [0, 0.12, 0], (o) => { o.rotation.y = 0.6; });
  item('nitro', () => {
    // zwei Flaschen nebeneinander, eine leicht gedreht
    const g = new THREE.Group();
    const a = buildNitroBottle(); a.position.x = -0.42; a.rotation.y = 0.6;
    const b = buildNitroBottle(); b.position.set(0.42, 0, -0.25); b.rotation.y = -0.4;
    g.add(a, b);
    return g;
  }, [2.4, 1.9, 3.2], [0, 0.8, 0]);
  for (const kind of ['silber', 'gold'] as const) {
    item(`plate_${kind}`, () => {
      // zwei Platten schräg aneinander gelehnt, eine liegt davor
      const g = new THREE.Group();
      const a = buildPlate(kind, 1.1, 0.7); a.position.set(-0.25, 0.34, -0.1); a.rotation.set(-0.35, 0.35, 0);
      const b = buildPlate(kind, 1.1, 0.7); b.position.set(0.35, 0.05, 0.35); b.rotation.set(-Math.PI / 2, 0, 0.3);
      g.add(a, b);
      return g;
    }, [1.5, 1.35, 1.9], [0.05, 0.22, 0.1]);
  }

  let i = 0;
  const next = async () => {
    if (i >= jobs.length) {
      scene.remove(car.group);
      renderer.dispose();
      pmrem.dispose();
      finished = true;
      onProgress?.();
      return;
    }
    await jobs[i++]();
    onProgress?.();
    // Pause zwischen den Bildern, damit das Spiel flüssig weiterläuft
    setTimeout(() => { void next(); }, 60);
  };
  setTimeout(() => { void next(); }, 300);
}
