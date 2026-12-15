import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Car } from './car';
import type { SaveData } from './save';

// Meine Garage: das eigene Auto mit allen angebauten Teilen als drehbares 3D-Modell.
// Ein eigener kleiner Renderer, der nur läuft, solange die Garage offen ist.

export class GarageView {
  private canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 16 / 10, 0.05, 100);
  private car: Car | null = null;
  private yaw = 0.7;
  private spin = 0.25;
  private dist = 1;
  private drag: { x: number; yaw: number } | null = null;
  private running = false;
  private last = 0;

  constructor() {
    this.canvas.className = 'garage3d';
    this.canvas.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, yaw: this.yaw };
      this.spin = 0;
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* egal */ }
    });
    this.canvas.addEventListener('pointermove', (e) => { if (this.drag) this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012; });
    const up = () => { this.drag = null; };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.style.touchAction = 'none';
  }

  private init() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.shadowMap.enabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer = r;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;
    this.scene.add(new THREE.HemisphereLight(0xe8dcc8, 0x4a3c30, 1.2));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.2);
    sun.position.set(-6, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    this.scene.add(sun);
    // Werkstattboden: runde Drehscheibe mit Schattenwurf
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.8, 0.12, 64), new THREE.MeshStandardMaterial({ color: 0x3a3029, roughness: 0.8, metalness: 0.3 }));
    disc.position.y = -0.07;
    disc.receiveShadow = true;
    this.scene.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.05, 8, 80), new THREE.MeshStandardMaterial({ color: 0xe2a33a, emissive: 0x6a4410, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2;
    this.scene.add(ring);
    this.car = new Car('Garage', false, this.scene, 'rostbueffel');
  }

  /** in einen Platzhalter der Seite einsetzen und das Auto aus dem Spielstand aufbauen */
  mount(host: HTMLElement | null, save: SaveData) {
    if (!host) { this.running = false; return; }
    if (!this.renderer) this.init();
    host.appendChild(this.canvas);
    const c = this.car!;
    c.setVehicle(save.vehicle);
    c.setWeapon(save.equipped);
    c.setPlates(save.plates);
    c.setTune(save.tuning[save.vehicle]);
    c.aimX = 0; c.aimZ = 12;
    c.heading = 0;
    c.syncVisual(0, 1);
    c.group.position.set(0, 0, 0);
    c.group.quaternion.identity();
    const bb = new THREE.Box3().setFromObject(c.body);
    this.dist = Math.max(0.75, Math.max(bb.max.z - bb.min.z, (bb.max.x - bb.min.x) * 1.8) / 6.2);
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    if (!this.running || !this.canvas.isConnected) { this.running = false; return; }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.drag) { this.spin = Math.min(0.25, this.spin + dt * 0.05); this.yaw += this.spin * dt; }
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w && h) {
      const r = this.renderer!;
      const sz = r.getSize(new THREE.Vector2());
      if (sz.x !== w || sz.y !== h) { r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
      const d = 12 * this.dist;
      this.camera.position.set(Math.sin(this.yaw) * d, 3.6 * this.dist, Math.cos(this.yaw) * d);
      this.camera.lookAt(0, 0.9 * this.dist, 0);
      r.render(this.scene, this.camera);
    }
    requestAnimationFrame(this.frame);
  };
}
