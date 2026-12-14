import './style.css';
import * as THREE from 'three';
import { Game, type PlayerInput } from './game';
import { Hud } from './hud';
import * as sfx from './sfx';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf6c98a);
scene.fog = new THREE.Fog(0xf6c98a, 110, 260);

// Grelles Mittagslicht
scene.add(new THREE.HemisphereLight(0xfff1d6, 0xb07a45, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(40, 90, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 250 });
sun.shadow.bias = -0.0005;
scene.add(sun);

const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 600);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const hud = new Hud();
const game = new Game(scene, camera, hud);

// ---------- Eingabe ----------
const keys = new Set<string>();
const mouse = new THREE.Vector2();
let lmb = false, rmb = false;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyM') hud.fritz(sfx.toggleMute() ? 'Ton aus. Funk-Fritz schmollt.' : 'Ton wieder an!', 2);
  if (e.code === 'KeyH' && state === 'play') sfx.horn();
  if (e.code === 'KeyR' && state !== 'start') startRound();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); lmb = rmb = false; });
canvas.addEventListener('mousemove', (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
});
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) lmb = true; if (e.button === 2) rmb = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) lmb = false; if (e.button === 2) rmb = false; });
addEventListener('contextmenu', (e) => e.preventDefault());

const ray = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5);
const aimPoint = new THREE.Vector3();

function readInput(): PlayerInput {
  const k = (...c: string[]) => c.some((x) => keys.has(x));
  ray.setFromCamera(mouse, camera);
  if (!ray.ray.intersectPlane(aimPlane, aimPoint)) aimPoint.set(game.player.x, 0, game.player.z - 10);
  return {
    throttle: (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0),
    steer: (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0),
    drift: k('ShiftLeft', 'ShiftRight'),
    turbo: k('Space'),
    fire: lmb,
    special: rmb,
    aimX: aimPoint.x,
    aimZ: aimPoint.z,
  };
}

// ---------- Spielablauf ----------
let state: 'start' | 'play' | 'pause' | 'end' = 'start';
hud.showStart();
hud.overlay.addEventListener('click', () => {
  sfx.init();
  if (state === 'start' || state === 'end') startRound();
  else if (state === 'pause') { state = 'play'; hud.hideOverlay(); }
});

function startRound() {
  sfx.init();
  game.reset();
  state = 'play';
  hud.hideOverlay();
  hud.center('');
  hud.fritz('Willkommen im Glutkessel! Motoren an, Hirn aus und los!', 4);
}

function togglePause() {
  if (state === 'play') { state = 'pause'; hud.showPause(); }
  else if (state === 'pause') { state = 'play'; hud.hideOverlay(); }
}

const camPos = new THREE.Vector3(0, 60, 60);
const camLook = new THREE.Vector3();
let last = performance.now();
let mapT = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const p = game.player;

  if (state === 'play') {
    game.update(dt, readInput());
    if (game.over) { state = 'end'; setTimeout(() => hud.showEnd(game.cars), 1500); }
    hud.center(p.alive ? '' : `Verschrottet! Zurück in ${Math.ceil(p.respawnT)}…`);
  }

  // Kamera folgt dem Spieler, leicht in Zielrichtung verschoben
  const lookX = p.x + (aimPoint.x - p.x) * 0.18;
  const lookZ = p.z + (aimPoint.z - p.z) * 0.18;
  camLook.lerp(new THREE.Vector3(lookX, 0, lookZ), 1 - Math.exp(-6 * dt));
  camPos.lerp(new THREE.Vector3(camLook.x, 44, camLook.z + 27), 1 - Math.exp(-6 * dt));
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  hud.bars(p);
  hud.time(game.matchLeft);
  hud.scoreLine(p.kills, game.rank(), game.cars.length);
  hud.update(dt);
  mapT -= dt;
  if (mapT <= 0) { mapT = 0.1; hud.minimap(game.arena, game.cars, game.pickups, game.devil); }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// Nur im Entwicklungsmodus: Zugriff für Tests in der Browser-Konsole
if (import.meta.env.DEV) (window as unknown as { blechbrand: Game }).blechbrand = game;
