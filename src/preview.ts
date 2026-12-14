import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Car } from './car';
import { VEHICLES, type VehicleId } from './vehicles';
import { WEAPONS, type WeaponId } from './weapons';

// Vorschaubilder für die Shop-Seite: jedes Auto und jede Waffe einmal fotografiert.

export interface Thumbs { cars: Record<VehicleId, string>; weapons: Record<WeaponId, string>; }
let cached: Thumbs | null = null;

export function shopThumbs(): Thumbs {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(420, 250, false);
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xe8dcc8, 0x4a3c30, 1.2));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.2);
  sun.position.set(-6, 10, 6);
  sun.castShadow = true;
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(32, 420 / 250, 0.1, 100);
  const shot = () => { renderer.render(scene, camera); return canvas.toDataURL('image/png'); };

  const car = new Car('Vorschau', false, scene, 'rostbueffel');
  car.heading = 0;
  const cars = {} as Record<VehicleId, string>;
  for (const v of VEHICLES) {
    car.setVehicle(v.id);
    car.setWeapon(null);
    car.syncVisual(0, 1);
    car.group.position.set(0, 0, 0);
    car.group.quaternion.identity();
    car.group.visible = true;
    const len = v.id === 'brummbaer' ? 0.95 : 0.72;
    camera.position.set(7.2 * len, 3.4 * len, 7.6 * len);
    camera.lookAt(0, 0.9, 0);
    cars[v.id] = shot();
  }
  const weapons = {} as Record<WeaponId, string>;
  car.setVehicle('rostbueffel');
  car.group.quaternion.identity();
  for (const w of WEAPONS) {
    car.setWeapon(w.id);
    car.aimX = 0; car.aimZ = 10;
    car.syncVisual(0, 1);
    car.group.quaternion.identity();
    // nur die Waffe auf ihrer Lafette zeigen
    for (const ch of car.body.children) ch.visible = ch === car.turret;
    const t = new THREE.Vector3();
    car.turret.getWorldPosition(t);
    floor.position.y = t.y - 0.05;
    camera.position.set(t.x + 2.3, t.y + 1.15, t.z + 1.4);
    camera.lookAt(t.x, t.y + 0.45, t.z + 0.4);
    weapons[w.id] = shot();
  }
  renderer.dispose();
  cached = { cars, weapons };
  return cached;
}
