import './style.css';
import * as THREE from 'three';
import { Game, type PlayerInput } from './game';
import { Car } from './car';
import { Hud, type MenuPage, type ShopTab } from './hud';
import { DECAL_PRICE, PAINT_PRICE, TUNE_PRICE, emptyTune, ownedLevel, type DecalId, type TunePart } from './tuning';
import { underLamps, updateUnderFire } from './underground';
import { OLD_ROAD_HALF, ringQuery, ceilAt, groundAt, canalAt, gradAt, heightAt, oldRoadX, rayTerrain, roadAt, streetAt, zoneAt, CITY, REFINERY } from './arena';
import { loadSave, resetSave, storeSave } from './save';
import { grenadeDef, type GrenadeId } from './grenades';
import { AMMO, WEAPONS, ammoDef, ammoOf, ammoPrice, weaponDef, type AmmoId, type WeaponId } from './weapons';
import { NITRO_PACKS, vehicleDef, type VehicleId } from './vehicles';
import { clamp, wrapAngle } from './render';
import * as sfx from './sfx';
import { shopThumbs, thumbsReady, warmThumbs } from './preview';
import { Post } from './post';
import { BTN, Pad, PadNav } from './gamepad';
import { MAX_PLATES, plateDef, type PlateId } from './plates';
import { levelOf } from './level';
import { TouchControls, isTouchDevice } from './touch';
import { GarageView } from './garage';
import { QUALITY_RATIO, SIGHT_FAR, keyName, defaultKeys, defaultSettings, loadSettings, storeSettings, type KeyAction, type Settings } from './settings';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// Filmische Farbwiedergabe
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

// Abenddämmerung nach dem Krieg: tiefe, rote Sonne, lange Schatten, Staubdunst in Orange und Violett
const scene = new THREE.Scene();
/** Richtung zur Sonne: knapp über dem Horizont im Westen */
const SUN_DIR = new THREE.Vector3(-0.78, 0.17, 0.6).normalize();
const haze = 0x6f6b65;
scene.fog = new THREE.Fog(haze, 90, 430);
// Himmelslicht kommt jetzt hauptsächlich aus der Umgebungskarte (siehe unten), daher nur noch schwach
const hemi = new THREE.HemisphereLight(0xa8a8ac, 0x5a5650, 0.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xe0d4c0, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
// engerer Schattenbereich = schärfere Schatten am Auto; weiche Kanten per PCF-Radius
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 700 });
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.4;
sun.shadow.radius = 2.5;
sun.shadow.blurSamples = 12;
scene.add(sun);
scene.add(sun.target);
// Schattenausschnitt nur in ganzen Schattenpixeln verschieben: sonst wandern die Pixelkanten beim Fahren
// über Wände und Hänge und die Schatten flimmern (nur in Bewegung sichtbar)
const SH_R = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const SH_U = new THREE.Vector3().crossVectors(SUN_DIR, SH_R).normalize();
const shadowCenter = new THREE.Vector3();
function snapShadow(look: THREE.Vector3) {
  const cam = sun.shadow.camera;
  const tx = (cam.right - cam.left) / sun.shadow.mapSize.x, ty = (cam.top - cam.bottom) / sun.shadow.mapSize.y;
  shadowCenter.copy(SH_R).multiplyScalar(Math.round(look.dot(SH_R) / tx) * tx)
    .addScaledVector(SH_U, Math.round(look.dot(SH_U) / ty) * ty)
    .addScaledVector(SUN_DIR, look.dot(SUN_DIR));
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).addScaledVector(SUN_DIR, 400);
}
// schwaches Gegenlicht aus Osten, damit die Schattenseiten nicht schwarz werden
const rim = new THREE.DirectionalLight(0x7a84c0, 0.35);
rim.position.set(1, 0.6, -0.7);
scene.add(rim);

// Himmel als Kuppel: Farbverlauf vom violetten Zenit zum glühenden Horizont, Sonnenscheibe, Hof
// und dünne, von unten angestrahlte Staub- und Schleierwolken (alles im Shader berechnet)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: SUN_DIR } },
  vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 sunDir; varying vec3 vDir;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
    void main() {
      vec3 dir = normalize(vDir);
      float h = dir.y;
      // trüber, grauer Himmel: tief hängende Wolkendecke, die Sonne nur als heller Fleck
      vec3 zenith = vec3(0.26, 0.26, 0.27);
      vec3 mid = vec3(0.40, 0.39, 0.37);
      vec3 horizon = vec3(0.58, 0.53, 0.46);
      vec3 ground = vec3(0.33, 0.31, 0.28);
      vec3 col = h > 0.0 ? mix(horizon, mid, smoothstep(0.0, 0.2, h)) : mix(horizon, ground, smoothstep(0.0, -0.1, h));
      col = mix(col, zenith, smoothstep(0.15, 0.8, h));
      float d = max(dot(dir, normalize(sunDir)), 0.0);
      // Horizont leuchtet zur Sonne hin stärker (Streuung im Staub)
      col += vec3(0.5, 0.42, 0.3) * pow(d, 6.0) * (1.0 - smoothstep(0.0, 0.5, h)) * 0.5;
      col += vec3(0.7, 0.62, 0.48) * pow(d, 40.0) * 0.6;
      // Wolkenschleier: auf eine gedachte Wolkendecke projiziert
      if (h > 0.01) {
        vec2 uv = dir.xz / (h + 0.08) * 1.6;
        float f = fbm(uv + vec2(3.0, 1.0));
        float c = smoothstep(0.3, 0.72, f);
        float thin = smoothstep(0.25, 0.8, fbm(uv * 3.0 - 2.0)) * 0.4;
        float cov = clamp(c + thin, 0.0, 1.0) * smoothstep(0.0, 0.08, h);
        // dicke Wolken: dunkle Bäuche, hellere Ränder
        vec3 lit = mix(vec3(0.24, 0.23, 0.22), vec3(0.55, 0.52, 0.47), smoothstep(0.4, 0.9, f) * 0.5 + pow(d, 3.0) * 0.4);
        col = mix(col, lit, cov * 0.92);
      }
      col += vec3(0.9, 0.85, 0.75) * smoothstep(0.996, 0.9995, d) * 0.8;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), skyMat);
sky.renderOrder = -1;
scene.add(sky);

// Umgebungsspiegelung und Himmelslicht aus genau diesem Himmel (statt Studio-Licht):
// Lack, Glas und Metall spiegeln die Abendsonne, Schattenseiten bekommen das violette Himmelslicht.
const pmrem = new THREE.PMREMGenerator(renderer);
{
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), skyMat));
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 200).texture;
}
scene.environmentIntensity = 0.9;

const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1600);
const post = new Post(renderer, scene, camera);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  post.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
// Handy: beim Drehen melden manche Browser die neue Größe erst verspätet. Darum mehrmals nachmessen
// und zusätzlich jedes Bild prüfen, ob die Zeichenfläche noch zum Fenster passt.
const relayout = () => { for (const ms of [0, 120, 400, 1000]) setTimeout(() => { resize(); fitHud(); }, ms); };
addEventListener('orientationchange', relayout);
screen.orientation?.addEventListener?.('change', relayout);
window.visualViewport?.addEventListener('resize', relayout);
let lastW = innerWidth, lastH = innerHeight;

const settings = loadSettings();
// Handy/Tablet beim ersten Start: Grafik automatisch sparsamer, damit es flüssig läuft
const mobile = isTouchDevice();
if (mobile && !localStorage.getItem('blechbrand-settings-v1')) {
  settings.quality = 'niedrig'; settings.shadows = false; settings.sight = 'nah';
}
/** Einstellungen anwenden und speichern */
function applySettings() {
  sfx.setVolumes(settings.master / 100, settings.engine / 100, settings.effects / 100);
  sfx.setAmbientVolume(settings.ambient / 100);
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY_RATIO[settings.quality]));
  post.setQuality(settings.quality);
  if (renderer.shadowMap.enabled !== settings.shadows) {
    renderer.shadowMap.enabled = settings.shadows;
    sun.castShadow = settings.shadows;
    scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; }); });
  }
  (scene.fog as THREE.Fog).far = SIGHT_FAR[settings.sight];
  camera.fov = settings.fov;
  Car.classic = settings.physik === 'alt';
  Car.damageFx = settings.schaden === 'aus' ? 0 : settings.schaden === 'voll' ? 1 : 0.5;
  resize();
  storeSettings(settings);
}
applySettings();

const save = loadSave();
const hud = new Hud();
const game = new Game(scene, camera, hud, save);
hud.chat.onSend = (text) => {
  if (game.net.connected) game.net.send({ t: 'chat', text });
  else hud.chat.add('info', 'Offline: Chat geht nur mit Mehrspieler-Server.');
};

// ---------- Eingabe ----------
const keys = new Set<string>();
const mouse = new THREE.Vector2();
let lmb = false;
addEventListener('keydown', (e) => {
  if (hud.chat.isOpen) return;
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (state === 'play') { e.preventDefault(); keys.clear(); lmb = false; hud.chat.open(); }
    return;
  }
  // Taste neu belegen (Esc-Menü → Steuerung)
  if (waitKey) {
    e.preventDefault();
    if (e.code !== 'Escape') {
      // war die Taste schon vergeben, tauschen die beiden Aktionen ihre Tasten
      const other = (Object.keys(settings.keys) as KeyAction[]).find((a) => settings.keys[a] === e.code);
      if (other) settings.keys[other] = settings.keys[waitKey];
      settings.keys[waitKey] = e.code;
      storeSettings(settings);
    }
    waitKey = null;
    openMenu('steuerung');
    return;
  }
  keys.add(e.code);
  const K = settings.keys, is = (a: KeyAction) => e.code === K[a];
  if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab' || Object.values(K).includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (is('rangliste')) { settings.ranks = !settings.ranks; storeSettings(settings); rankT = 0; }
  if (e.code === 'KeyM') hud.fritz(sfx.toggleMute() ? 'Ton aus.' : 'Ton wieder an!', 2);
  if (is('hupe') && state === 'play') sfx.horn();
  if (is('reparatur') && state === 'play') game.startRepair();
  if (e.code === 'KeyN' && state === 'play') { game.reset(); hud.fritz('Neustart! Alle Türme stehen wieder.', 2.5); }
  if (is('shop')) toggleShop();
  if (is('kamera')) { camMode = camMode === 'chase' ? 'top' : 'chase'; hud.fritz(camMode === 'chase' ? 'Kamera: hinter dem Auto' : 'Kamera: von oben', 1.5); }
  if (e.code === 'Escape' && state === 'shop') toggleShop();
  else if (e.code === 'Escape' && state === 'pause' && menuPage !== 'main') openMenu(menuPage === 'hilfe' ? 'steuerung' : 'main');
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (is('munition') && state === 'play') cycleAmmo();
  if (is('rauch') && state === 'play') game.throwGrenade('rauch');
  if (is('blend') && state === 'play') game.throwGrenade('blend');
  if (is('mine') && state === 'play') game.throwGrenade('mine');
  if (is('nitro') && state === 'play') game.fireNitro();
  const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
  if (n >= 0 && state === 'play') equip(WEAPONS[n].id, true);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); lmb = false; sfx.setActive(false); });
addEventListener('focus', () => sfx.setActive(true));
document.addEventListener('visibilitychange', () => sfx.setActive(!document.hidden && document.hasFocus()));
canvas.addEventListener('mousemove', (e) => {
  if (pad.active && Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return; // Zittern der Maus ignorieren
  usePad(false);
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
});
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) lmb = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) lmb = false; });
addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Controller ----------
const pad = new Pad();
const padNav = new PadNav(hud.overlay);
/** Fadenkreuz für den Controller (die Maus hat ihr eigenes als Mauszeiger) */
const padAim = document.createElement('div');
padAim.id = 'padaim';
document.getElementById('hud')!.appendChild(padAim);
const padAimNdc = new THREE.Vector2(0, 0.08);
function usePad(on: boolean) {
  if (pad.active === on) return;
  pad.active = on;
  document.body.classList.toggle('pad', on);
  if (!on) padNav.clear();
}
addEventListener('gamepadconnected', (e) => {
  hud.fritz(`Controller verbunden! Rechter Trigger = Gas, rechter Stick = Zielen, RB = Schießen. Start = Menü.`, 5);
  void e;
});
addEventListener('gamepaddisconnected', () => { usePad(false); hud.fritz('Controller getrennt.', 2.5); });
addEventListener('keydown', () => usePad(false), true);
addEventListener('mousedown', () => usePad(false), true);

/** Gekaufte Waffen reihum durchschalten (Steuerkreuz links/rechts) */
function cycleWeapon(d: number) {
  const own = WEAPONS.filter((w) => save.owned.includes(w.id));
  if (!own.length) { hud.fritz('Noch keine Waffe. Ab in den Shop (Back/Select-Taste)!', 2.5); return; }
  const i = own.findIndex((w) => w.id === game.player.weapon);
  const n = i < 0 ? (d > 0 ? 0 : own.length - 1) : (i + d + own.length) % own.length;
  equip(own[n].id);
  hud.fritz(`Waffe: ${own[n].name}`, 1.5);
}

const RADAR_RANGE = { nah: 100, mittel: 170, weit: 280 } as const;

// ---------- Touch (Handy) ----------
const touch = new TouchControls(document.getElementById('hud')!);
if (mobile) touch.setEnabled(true);
addEventListener('touchstart', () => { if (!touch.enabled) touch.setEnabled(true); }, { passive: true, capture: true });
const rotateHint = document.createElement('div');
rotateHint.id = 'rotatehint';
rotateHint.innerHTML = '<b>Handy quer halten</b><small>Chaoten Cars spielt man im Querformat.</small>';
document.body.appendChild(rotateHint);
const touchAimNdc = new THREE.Vector2(0, 0.08);
/** HUD auf kleinen Bildschirmen verkleinern (Shop und Menü etwas weniger) */
function fitHud() {
  const hz = Math.min(1, innerWidth / 1280, innerHeight / 720);
  document.documentElement.style.setProperty('--hz', String(Math.max(0.42, hz)));
  document.documentElement.style.setProperty('--oz', String(Math.max(0.55, Math.min(1, innerWidth / 1100, innerHeight / 620))));
}
addEventListener('resize', fitHud);
fitHud();
// Handy-Chat: im Klick selbst fokussieren, sonst öffnet Android die Tastatur nicht
document.querySelector('#touch [data-t="chat"]')?.addEventListener('click', () => {
  if (state === 'play') { keys.clear(); hud.chat.open(); }
});
function touchTick(dt: number) {
  touch.show(state === 'play');
  if (!touch.enabled || state !== 'play') return;
  for (const t of touch.takeTaps()) {
    sfx.init();
    if (t === 'chat') continue; // läuft direkt über den Klick (Tastatur braucht eine echte Berührung)
    else if (t === 'nitro') game.fireNitro();
    else if (t === 'repair') game.startRepair();
    else if (t === 'weapon') cycleWeapon(1);
    else if (t === 'ammo') cycleAmmo();
    else if (t === 'rauch') game.throwGrenade('rauch');
    else if (t === 'blend') game.throwGrenade('blend');
    else if (t === 'mine') game.throwGrenade('mine');
    else if (t === 'shop') { toggleShop(); return; }
    else if (t === 'menu') { togglePause(); return; }
    else if (t === 'cam') { camMode = camMode === 'chase' ? 'top' : 'chase'; hud.fritz(camMode === 'chase' ? 'Kamera: hinter dem Auto' : 'Kamera: von oben', 1.5); }
  }
  touch.tick(dt);
  // Zielen: rechts wischen = selbst zielen; sonst Zielhilfe auf das nächste Ziel vor dem Auto, sonst geradeaus
  const sens = settings.aimSens / 100;
  let tx = 0, ty = 0.08;
  if (touch.aiming) { tx = clamp(touch.aimX * 0.9 * sens, -0.95, 0.95); ty = clamp(0.08 - touch.aimY * 0.85 * sens, -0.9, 0.95); }
  else {
    const t = game.autoAim();
    if (t) {
      tmpV.set(t.x, t.y, t.z).project(camera);
      if (tmpV.z < 1 && Math.abs(tmpV.x) < 0.98 && Math.abs(tmpV.y) < 0.98) { tx = tmpV.x; ty = tmpV.y; }
    }
  }
  touchAimNdc.lerp(tmpV2.set(tx, ty), 1 - Math.exp(-(touch.aiming ? 14 : 5) * dt));
  if (!pad.active) mouse.copy(touchAimNdc);
}

/** kurze Einführung: Tipps nacheinander über Funk-Fritz */
function startTutorial() {
  const K = (a: KeyAction) => keyName(settings.keys[a]);
  const tips = [
    `Einführung! Fahren mit ${K('vor')} ${K('links')} ${K('zurueck')} ${K('rechts')} oder RT/LT und linkem Stick.`,
    'Kisten einfach überfahren: jede bringt Silber und Erfahrung.',
    `Im Shop (${K('shop')} oder Back) kaufst du Waffen, Munition, Panzerplatten und Tuning.`,
    'Zielen mit der Maus oder dem rechten Stick, schießen mit linker Maustaste oder RB.',
    'Türme greifen dich in ihrem roten Kreis an. Zerstörte Türme geben Silber, starke auch Gold.',
    `Nitro mit ${K('nitro')} oder LB, Reparatur mit ${K('reparatur')} oder X.`,
    'Der Army Truck sammelt auch Kisten. Lass ihn in Ruhe, sonst wehrt er sich!',
    'Viel Spaß im Glutkessel! Alle Tasten findest du im Esc-Menü unter Steuerung.',
  ];
  tips.forEach((t, i) => setTimeout(() => hud.fritz(t, 5.5), i * 6000));
}

const SHOP_TABS: ShopTab[] = ['garage', 'autos', 'tuning', 'waffen', 'munition'];

/** Controller jedes Bild abfragen: Knöpfe im Spiel und Bedienung der Menüs */
function padTick(dt: number) {
  const wasActive = pad.active;
  pad.poll(dt);
  if (!pad.connected) return;
  if (pad.active && !wasActive) { pad.active = false; usePad(true); }
  if (!pad.active || hud.chat.isOpen) return;
  const P = (b: number) => pad.pressed(b);
  if (P(BTN.A) || P(BTN.START)) sfx.init();

  if (state === 'play') {
    if (P(BTN.START)) { togglePause(); return; }
    if (P(BTN.BACK)) { toggleShop(); return; }
    if (P(BTN.LB)) game.fireNitro();
    if (P(BTN.X)) game.startRepair();
    if (P(BTN.Y)) cycleAmmo();
    if (P(BTN.LEFT)) cycleWeapon(-1);
    if (P(BTN.RIGHT)) cycleWeapon(1);
    if (P(BTN.UP)) game.throwGrenade('rauch');
    if (P(BTN.DOWN)) game.throwGrenade('blend');
    if (P(BTN.L3)) game.throwGrenade('mine');
    if (P(BTN.R3)) { camMode = camMode === 'chase' ? 'top' : 'chase'; hud.fritz(camMode === 'chase' ? 'Kamera: hinter dem Auto' : 'Kamera: von oben', 1.5); }
    // rechter Stick verschiebt das Fadenkreuz vom Bildpunkt vor dem Auto aus; loslassen = wieder geradeaus
    const sens = settings.aimSens / 100, ry = settings.invertY ? -pad.ry : pad.ry;
    padAimNdc.lerp(tmpV2.set(clamp(pad.rx * 0.85 * sens, -0.95, 0.95), clamp(0.08 - ry * 0.8 * sens, -0.9, 0.95)), 1 - Math.exp(-14 * dt));
    mouse.copy(padAimNdc);
    return;
  }

  if (state === 'start') {
    if (P(BTN.A) || P(BTN.START)) startGame();
    return;
  }

  // Shop und Esc-Menü: Steuerkreuz/Stick bewegt die Markierung, A drückt, B geht zurück
  padNav.sync();
  const d = pad.nav(dt);
  if (d) padNav.move(d);
  if (P(BTN.A)) { padNav.activate(); padNav.sync(); }
  if (state === 'shop') {
    if (P(BTN.B) || P(BTN.BACK)) { toggleShop(); return; }
    if (P(BTN.START)) { toggleShop(); togglePause(); return; }
    if (P(BTN.LB) || P(BTN.RB)) {
      const i = SHOP_TABS.indexOf(shopTab);
      shopTab = SHOP_TABS[(i + (P(BTN.RB) ? 1 : -1) + SHOP_TABS.length) % SHOP_TABS.length];
      padNav.clear();
      showShop();
    }
  } else if (state === 'pause') {
    if (P(BTN.START)) { togglePause(); return; }
    if (P(BTN.B)) { if (menuPage !== 'main') openMenu('main'); else togglePause(); }
  }
}
const tmpV2 = new THREE.Vector2();

const ray = new THREE.Raycaster();
const aimPoint = new THREE.Vector3();
/** Zielpunkt auf dem Bildschirm (für das gezeichnete Fadenkreuz) */
const aimScreen = new THREE.Vector3();

function readInput(): PlayerInput {
  const k = (...c: string[]) => c.some((x) => keys.has(x));
  ray.setFromCamera(mouse, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  // Zielpunkt: Boden (etwas darüber), sonst Turm/Mitspieler davor, sonst ein Punkt weit in der Luft
  let lift = 1.5;
  const groundHit = rayTerrain(o, d, aimPoint);
  const tGround = groundHit ? aimPoint.distanceTo(o) : 600;
  const tObj = game.rayTargets(o, d, tGround);
  if (tObj < tGround) { aimPoint.copy(d).multiplyScalar(tObj).add(o); lift = 0; }
  else if (!groundHit) { aimPoint.copy(d).multiplyScalar(120).add(o); lift = 0; }
  // Nie auf das eigene Auto zielen: trifft der Zielstrahl das eigene Auto oder liegt der Zielpunkt
  // direkt daneben, wird er in derselben Richtung vor das Auto geschoben (gilt für jedes Auto)
  {
    const pl = game.player, R = pl.radius + 1.4;
    const ox = o.x - pl.x, oy = o.y - (pl.y + 1), oz = o.z - pl.z;
    const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - R * R, disc = b * b - c;
    const tSelf = disc > 0 ? -b - Math.sqrt(disc) : Infinity;
    const selfHit = tSelf > 0 && tSelf < aimPoint.distanceTo(o);
    const hx = aimPoint.x - pl.x, hz = aimPoint.z - pl.z, hd = Math.hypot(hx, hz);
    if (selfHit || hd < R + 3) {
      let ux = hx, uz = hz;
      if (hd < 0.5) { ux = d.x; uz = d.z; }
      const l = Math.hypot(ux, uz) || 1;
      const far = R + 9;
      aimPoint.set(pl.x + (ux / l) * far, 0, pl.z + (uz / l) * far);
      aimPoint.y = Math.max(heightAt(aimPoint.x, aimPoint.z), pl.y);
      lift = 1.5;
    }
  }
  aimScreen.set(aimPoint.x, aimPoint.y + lift, aimPoint.z).project(camera);
  const gp = pad.connected && !hud.chat.isOpen;
  const K = settings.keys;
  const keyThrottle = (k(K.vor, 'ArrowUp') ? 1 : 0) - (k(K.zurueck, 'ArrowDown') ? 1 : 0);
  const keySteer = (k(K.rechts, 'ArrowRight') ? 1 : 0) - (k(K.links, 'ArrowLeft') ? 1 : 0);
  const padThrottle = gp ? pad.rt - pad.lt : 0;
  const padSteer = gp ? pad.lx : 0;
  const tc = touch.enabled;
  return {
    throttle: keyThrottle || padThrottle || (tc ? touch.throttle : 0),
    steer: keySteer || padSteer || (tc ? touch.steer : 0),
    drift: k(K.drift) || (gp && pad.down(BTN.B)) || (tc && touch.drift),
    turbo: false,
    jump: k(K.sprung) || (gp && pad.down(BTN.A)) || (tc && touch.jump),
    fire: lmb || (gp && pad.down(BTN.RB)) || (tc && touch.fire),
    aimX: aimPoint.x,
    aimY: aimPoint.y + lift,
    aimZ: aimPoint.z,
  };
}

// ---------- Shop ----------
function equip(id: WeaponId, fromKey = false) {
  if (!save.owned.includes(id)) {
    if (fromKey) hud.fritz(`${weaponDef(id).name} hast du noch nicht. Ab in den Shop (B)!`, 2.5);
    return;
  }
  save.equipped = id;
  storeSave(save);
  game.player.setWeapon(id);
}

/** Munitionssorte reihum wechseln; Sorten ohne Vorrat für die aktuelle Waffe werden übersprungen */
function cycleAmmo() {
  const w = game.player.weapon;
  const i = AMMO.findIndex((a) => a.id === save.ammoSel);
  for (let k = 1; k <= AMMO.length; k++) {
    const a = AMMO[(i + k) % AMMO.length];
    if (!w || ammoOf(save.ammo, w)[a.id] > 0 || k === AMMO.length) {
      save.ammoSel = a.id;
      storeSave(save);
      hud.fritz(`Munition: ${a.name}${w ? ` (${ammoOf(save.ammo, w)[a.id]} ${weaponDef(w).unit})` : ''}`, 2);
      return;
    }
  }
}

let shopTab: ShopTab = 'autos';
const garage = new GarageView();
/** Shop neu aufbauen, Scrollposition bleibt erhalten */
function showShop() {
  const scrollers = [hud.overlay, ...hud.overlay.querySelectorAll<HTMLElement>('.shoppage, .cards')];
  const pos = scrollers.map((e) => e.scrollTop);
  hud.showShop(save, shopTab, shopThumbs());
  garage.mount(shopTab === 'garage' ? document.getElementById('garageview') : null, save);
  [hud.overlay, ...hud.overlay.querySelectorAll<HTMLElement>('.shoppage, .cards')].forEach((e, i) => { if (pos[i]) e.scrollTop = pos[i]; });
}
// Shop-Bilder nach dem Laden im Hintergrund bauen; ist der Shop offen, sobald alle fertig sind neu zeichnen
hud.thumbs = shopThumbs();
setTimeout(() => warmThumbs(() => { hud.thumbs = shopThumbs(); if (state === 'shop' && thumbsReady()) showShop(); }), 1500);

function toggleShop() {
  if (state === 'play') { state = 'shop'; lmb = false; showShop(); }
  else if (state === 'shop') { state = 'play'; hud.hideOverlay(); }
}

// ---------- Kauflogik für Munition, Granaten und Nitro (Shop und Schnellkauf) ----------
function buyAmmo(wid: WeaponId, aid: AmmoId): boolean {
  const w = weaponDef(wid), a = ammoDef(aid), price = ammoPrice(w, aid);
  const have = a.currency === 'gold' ? save.gold : save.silber;
  if (have < price || !WEAPONS.some((x) => x.kind === w.kind && save.owned.includes(x.id))) return false;
  if (a.currency === 'gold') save.gold -= price; else save.silber -= price;
  ammoOf(save.ammo, wid)[aid] += w.pack;
  storeSave(save);
  sfx.buy();
  hud.fritz(`${w.pack} ${w.unit} ${a.short} für die ${w.name} eingeladen!`, 2.5);
  return true;
}
function buyNade(id: GrenadeId): boolean {
  const g = grenadeDef(id);
  const have = g.currency === 'gold' ? save.gold : save.silber;
  if (have < g.price) return false;
  if (g.currency === 'gold') save.gold -= g.price; else save.silber -= g.price;
  save.grenades[g.id] += g.pack;
  storeSave(save);
  sfx.buy();
  hud.fritz(`${g.pack} ${g.name}n eingepackt! Werfen mit ${g.key}.`, 2.5);
  return true;
}
function buyNitro(i: number): boolean {
  const pack = NITRO_PACKS[i];
  if (!pack || save.gold < pack.gold) return false;
  save.gold -= pack.gold;
  save.nitro += pack.n;
  storeSave(save);
  sfx.buy();
  hud.fritz(`${pack.n} Nitro-Schübe getankt! Zünden mit F.`, 2.5);
  return true;
}

// Schnellkauf unten links: per Mausklick, ohne den Shop zu öffnen
{
  const qbtn = document.getElementById('qbuybtn')!, qbox = document.getElementById('quickbuy')!;
  // Kein Tastaturfokus auf den Knöpfen, sonst löst die Leertaste den letzten Kauf noch mal aus
  for (const el of [qbtn, qbox]) el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
  qbtn.addEventListener('click', () => { sfx.init(); hud.toggleQuickBuy(save); });
  qbox.addEventListener('click', (e) => {
    sfx.init();
    const el = (e.target as HTMLElement).closest('button');
    if (!el || el.disabled) return;
    if (el.dataset.qclose !== undefined) { hud.toggleQuickBuy(save, false); return; }
    let ok = false;
    if (el.dataset.qammo) { const [w, a] = el.dataset.qammo.split(':') as [WeaponId, AmmoId]; ok = buyAmmo(w, a); }
    else if (el.dataset.qnade) ok = buyNade(el.dataset.qnade as GrenadeId);
    else if (el.dataset.qnitro) ok = buyNitro(+el.dataset.qnitro);
    if (ok) hud.quickBuy(save);
  });
}

hud.overlay.addEventListener('click', (e) => {
  sfx.init();
  const el = (e.target as HTMLElement).closest('button');
  if (state === 'shop') {
    if (!el) return;
    if (el.dataset.close !== undefined) { toggleShop(); return; }
    if (el.dataset.tab) { shopTab = el.dataset.tab as typeof shopTab; showShop(); return; }
    const buyCar = el.dataset.buycar as VehicleId | undefined;
    if (buyCar) {
      const v = vehicleDef(buyCar);
      const have = v.currency === 'gold' ? save.gold : save.silber;
      if (have < v.price || save.ownedCars.includes(buyCar)) return;
      if (v.currency === 'gold') save.gold -= v.price; else save.silber -= v.price;
      save.ownedCars.push(buyCar);
      save.vehicle = buyCar;
      storeSave(save);
      game.player.setVehicle(buyCar);
      game.player.setTune(save.tuning[buyCar]);
      game.player.hp = game.player.maxHp;
      sfx.buy();
      hud.fritz(`${v.name} gekauft! Steht schon vollgetankt bereit.`, 3);
      showShop();
      return;
    }
    if (el.dataset.reset !== undefined) {
      if (confirm('Spielstand wirklich zurücksetzen? Silber, Gold, gekaufte Autos und Waffen gehen verloren.')) {
        resetSave(save);
        game.player.setPlates(save.plates);
        game.player.setVehicle(save.vehicle);
        game.player.setTune(save.tuning[save.vehicle]);
        game.player.setWeapon(null);
        showShop();
      }
      return;
    }
    const buy = el.dataset.buy as WeaponId | undefined;
    if (buy) {
      const w = weaponDef(buy);
      const have = w.currency === 'gold' ? save.gold : save.silber;
      if (have < w.price || save.owned.includes(buy)) return;
      if (w.currency === 'gold') save.gold -= w.price; else save.silber -= w.price;
      save.owned.push(buy);
      ammoOf(save.ammo, buy).standard += w.starter;
      storeSave(save);
      equip(buy);
      sfx.buy();
      hud.fritz(`${w.name} gekauft und montiert! Zeig den Türmen, wer hier der Chef ist!`, 3);
      showShop();
      return;
    }
    if (el.dataset.ammosel) {
      save.ammoSel = el.dataset.ammosel as AmmoId;
      storeSave(save);
      showShop();
      return;
    }
    if (el.dataset.buynade) {
      if (buyNade(el.dataset.buynade as GrenadeId)) showShop();
      return;
    }
    if (el.dataset.tunepart || el.dataset.paint !== undefined || el.dataset.decal !== undefined) {
      const t = (save.tuning[save.vehicle] ??= emptyTune());
      if (el.dataset.tunepart) {
        const part = el.dataset.tunepart as TunePart, lv = ownedLevel(t, part);
        const pr = TUNE_PRICE[lv];
        if (!pr || (pr.currency === 'gold' ? save.gold : save.silber) < pr.n) return;
        if (pr.currency === 'gold') save.gold -= pr.n; else save.silber -= pr.n;
        t[part] = lv + 1;
        (t.own ??= {})[part] = lv + 1;
        hud.fritz(`${part === 'motor' ? 'Motor' : part === 'reifen' ? 'Reifen' : 'Federung'} auf Stufe ${lv + 1}! Die Werkstatt hat ganze Arbeit geleistet.`, 2.5);
      } else if (el.dataset.paint !== undefined) {
        const c = el.dataset.paint === '' ? null : Number(el.dataset.paint);
        if (c === t.color) return;
        if (c !== null && !save.paints.includes(c)) { if (save.silber < PAINT_PRICE) return; save.silber -= PAINT_PRICE; save.paints.push(c); }
        t.color = c;
        hud.fritz(c === null ? 'Zurück zum Werkslack.' : 'Frisch lackiert! Riecht noch nach Lösungsmittel.', 2);
      } else {
        const dcl = el.dataset.decal === '' ? null : el.dataset.decal as DecalId;
        if (dcl === t.decal) return;
        if (dcl !== null && !save.decals.includes(dcl)) { if (save.silber < DECAL_PRICE) return; save.silber -= DECAL_PRICE; save.decals.push(dcl); }
        t.decal = dcl;
        hud.fritz(dcl === null ? 'Aufkleber abgezogen.' : 'Aufkleber sitzt! Sieht schnell aus.', 2);
      }
      game.player.setTune(t);
      storeSave(save);
      sfx.buy();
      showShop();
      return;
    }
    if (el.dataset.dmove) {
      // Aufkleber drehen, verschieben, vergrößern (kostenlos)
      const t = (save.tuning[save.vehicle] ??= emptyTune());
      const [k, vS] = el.dataset.dmove.split(':'), v = Number(vS);
      const cl = (x: number, a: number, b: number) => Math.min(b, Math.max(a, Math.round(x * 100) / 100));
      if (k === 'rot') t.decalRot = (((t.decalRot ?? 0) + v) % 360 + 360) % 360;
      else if (k === 'x') t.decalX = cl((t.decalX ?? 0) + v, -1, 1);
      else if (k === 'y') t.decalY = cl((t.decalY ?? 0) + v, -1, 1);
      else if (k === 's') t.decalS = cl((t.decalS ?? 1) + v, 0.4, 1.4);
      else { t.decalRot = 0; t.decalX = 0; t.decalY = 0; t.decalS = 1; }
      game.player.setTune(t);
      storeSave(save);
      showShop();
      return;
    }
    if (el.dataset.gtune) {
      // Garage: gekaufte Tuning-Stufe wählen (kostenlos)
      const [part, lvS] = el.dataset.gtune.split(':') as [TunePart, string];
      const t = (save.tuning[save.vehicle] ??= emptyTune()), lv = Number(lvS);
      if (lv > ownedLevel(t, part)) return;
      (t.own ??= {})[part] = ownedLevel(t, part);
      t[part] = lv;
      game.player.setTune(t);
      storeSave(save);
      showShop();
      return;
    }
    if (el.dataset.gplate) {
      // Garage: Platten einlagern oder wieder anbauen (kostenlos)
      const [id, how] = el.dataset.gplate.split(':') as [PlateId, string];
      if (how === 'aus' && save.plates[id] > 0) { save.plates[id]--; save.plateStore[id]++; }
      else if (how === 'an' && save.plateStore[id] > 0 && save.plates.silber + save.plates.gold < MAX_PLATES) { save.plateStore[id]--; save.plates[id]++; }
      else return;
      game.player.setPlates(save.plates);
      storeSave(save);
      showShop();
      return;
    }
    if (el.dataset.buyplate || el.dataset.dropplate) {
      const id = (el.dataset.buyplate ?? el.dataset.dropplate) as PlateId;
      const d = plateDef(id);
      if (el.dataset.buyplate) {
        const have = d.currency === 'gold' ? save.gold : save.silber;
        if (have < d.price || save.plates.silber + save.plates.gold >= MAX_PLATES) return;
        if (d.currency === 'gold') save.gold -= d.price; else save.silber -= d.price;
        save.plates[id]++;
        hud.fritz(`${d.name} angeschweißt! +${d.hp} Panzerung.`, 2.2);
      } else {
        if (save.plates[id] <= 0) return;
        save.plates[id]--;
        const back = Math.floor(d.price / 2);
        if (d.currency === 'gold') save.gold += back; else save.silber += back;
        hud.fritz(`${d.name} abgeschraubt. Leichter unterwegs!`, 2);
      }
      game.player.setPlates(save.plates);
      storeSave(save);
      sfx.buy();
      showShop();
      return;
    }
    if (el.dataset.buynitro) {
      if (buyNitro(+el.dataset.buynitro)) showShop();
      return;
    }
    if (el.dataset.buyammo) {
      const [wid, aid] = el.dataset.buyammo.split(':') as [WeaponId, AmmoId];
      if (buyAmmo(wid, aid)) showShop();
      return;
    }
    const car = el.dataset.car as VehicleId | undefined;
    if (car && save.ownedCars.includes(car)) {
      save.vehicle = car;
      storeSave(save);
      game.player.setVehicle(car);
      game.player.setTune(save.tuning[car]);
      game.player.hp = game.player.maxHp;
      hud.fritz(`${vehicleDef(car).name} steht bereit!`, 2.5);
      showShop();
      return;
    }
    const eq = el.dataset.equip as WeaponId | undefined;
    if (eq) { equip(eq); showShop(); }
    else if (eq === '') { save.equipped = null; storeSave(save); game.player.setWeapon(null); showShop(); }
    return;
  }
  if (state === 'pause') {
    if (!el) return;
    const m = el.dataset.menu;
    if (m === 'weiter') togglePause();
    else if (m === 'garage') { state = 'shop'; shopTab = 'garage'; showShop(); }
    else if (m === 'optionen' || m === 'freunde' || m === 'steuerung' || m === 'hilfe') openMenu(m);
    else if (m === 'zurueck') openMenu('main');
    else if (m === 'standard') { const keep = settings.keys; Object.assign(settings, defaultSettings(), { keys: keep }); applySettings(); openMenu('optionen'); }
    else if (m === 'tasten-standard') { settings.keys = defaultKeys(); storeSettings(settings); openMenu('steuerung'); }
    else if (m === 'tutorial') { togglePause(); startTutorial(); }
    else if (el.dataset.bind) { waitKey = el.dataset.bind as KeyAction; openMenu('steuerung'); }
    else if (m === 'verlassen') { state = 'start'; hud.hideOverlay(); hud.showStart(); }
    else if (el.dataset.choose) {
      const k = el.dataset.choose as keyof Settings, v = el.dataset.val!;
      if (k === 'shadows' || k === 'shake' || k === 'invertY' || k === 'rumble' || k === 'ranks') settings[k] = v === 'an';
      else if (k === 'quality') settings.quality = v as Settings['quality'];
      else if (k === 'sight' || k === 'radar') settings[k] = v as Settings['sight'];
      else if (k === 'physik') settings.physik = v === 'alt' ? 'alt' : 'neu';
      else if (k === 'schaden') settings.schaden = v === 'aus' ? 'aus' : v === 'voll' ? 'voll' : 'leicht';
      applySettings();
      openMenu(menuPage);
    }
    return;
  }
  if (state === 'start') {
    if ((e.target as HTMLElement).closest('input')) return; // Namensfeld anklicken startet nicht
    startGame();
  }
});

// Schieberegler im Optionsmenü
hud.overlay.addEventListener('input', (e) => {
  const inp = e.target as HTMLInputElement;
  const k = inp.dataset.set as 'master' | 'engine' | 'effects' | 'fov' | 'aimSens' | 'deadzone' | 'camDist' | 'ambient' | undefined;
  if (!k) return;
  settings[k] = Number(inp.value);
  const out = inp.nextElementSibling as HTMLOutputElement | null;
  if (out) out.textContent = `${inp.value}${k === 'fov' ? '°' : ' %'}`;
  applySettings();
});

// ---------- Spielablauf ----------
let state: 'start' | 'play' | 'pause' | 'shop' = 'start';
hud.showStart();

/** Spielername für den Mehrspieler, wird im Browser gemerkt */
function playerName() {
  const inp = document.getElementById('pname') as HTMLInputElement | null;
  const n = (inp?.value ?? localStorage.getItem('blechbrand-name') ?? '').trim().slice(0, 16);
  if (n) localStorage.setItem('blechbrand-name', n);
  // Spielername des Sonnenhain-Launchers (gleiche Adresse): Änderungen hier gelten auch dort und in den anderen Spielen
  if (n && localStorage.getItem('sonnenhain.spielername') !== null && /^[0-9A-Za-zÄÖÜäöüß _-]{2,16}$/.test(n)) localStorage.setItem('sonnenhain.spielername', n);
  const srv = (document.getElementById('psrv') as HTMLInputElement | null)?.value.trim();
  if (srv) localStorage.setItem('blechbrand-server', srv.replace(/^wss?:\/\//, ''));
  return n || 'Fahrer';
}

function startGame() {
  sfx.init();
  if (touch.enabled) {
    // Handy: Vollbild und Querformat, wo der Browser das erlaubt
    const de = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = de.requestFullscreen?.({ navigationUI: 'hide' });
      p?.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
      if (!p) de.webkitRequestFullscreen?.();
    } catch { /* kein Vollbild möglich */ }
  }
  game.net.connect(playerName());
  sfx.setVolumes(settings.master / 100, settings.engine / 100, settings.effects / 100);
  game.reset();
  camYaw = game.player.heading;
  camPos.set(game.player.x - Math.sin(camYaw) * 12, game.player.y + 6, game.player.z - Math.cos(camYaw) * 12);
  state = 'play';
  hud.hideOverlay();
  hud.center('');
  if (touch.enabled) { hud.fritz('Handy: links lenken, rechts GAS und BREMSE. FEUER zielt von selbst aufs nächste Ziel. In der Mitte wischen = selbst zielen.', 7); return; }
  hud.fritz(save.owned.length ? 'Zurück im Glutkessel! Die Türme warten schon.' : 'Willkommen im Glutkessel! Sammle Silber und hol dir im Shop (B) deine erste Waffe.', 4.5);
}

let menuPage: MenuPage = 'main';
/** wartet auf eine neue Taste für diese Aktion */
let waitKey: KeyAction | null = null;
function openMenu(page: MenuPage) {
  if (page !== 'steuerung') waitKey = null;
  menuPage = page;
  hud.showMenu(page, settings, waitKey);
}

function togglePause() {
  if (state === 'play') { state = 'pause'; lmb = false; hud.chat.close(); openMenu('main'); }
  else if (state === 'pause') { state = 'play'; hud.hideOverlay(); }
}

// Getriebe: Höchstgeschwindigkeit je Gang (m/s). Beim Hochschalten fällt die Drehzahl, dann zieht sie wieder hoch.
// Wenige, lange Gänge: die Drehzahl zieht in jedem Gang hörbar weit nach oben
// Gänge und Gangwahl stecken jetzt im Auto (car.gear, car.gearTop, car.shiftT), je Auto verschieden viele
// Leerlauf und Begrenzer je Auto (aus dem Motorprofil in motor.ts)
let IDLE = 800, REDLINE = 8400;
/** Drehzahlbegrenzer: bei Vollgas am Anschlag springt die Drehzahl hörbar hin und her */
let limiterT = 0;
let sGear = 0, sShiftT = 0;
let rpm = IDLE;
/** Sekunden ohne Gas im Stand: danach geht der Motor aus, bis wieder Gas gegeben wird */
let idleT = 0;
const ENGINE_OFF_AFTER = 4;
const lockEl = document.getElementById('lockmark') as HTMLDivElement;
const lockV = new THREE.Vector3();
/** Klammern um das Raketenziel: gelb und enger werdend beim Erfassen, rot wenn erfasst */
function drawLock() {
  const li = state === 'play' ? game.lockInfo() : null;
  if (!li) { lockEl.style.display = 'none'; return; }
  lockV.set(li.x, li.y, li.z).project(camera);
  if (lockV.z > 1) { lockEl.style.display = 'none'; return; }
  const w = innerWidth, h = innerHeight;
  const size = li.locked ? 64 : 120 - 56 * li.prog;
  lockEl.style.display = 'block';
  lockEl.style.width = lockEl.style.height = `${size}px`;
  lockEl.style.transform = `translate(${(lockV.x * 0.5 + 0.5) * w - size / 2}px, ${(-lockV.y * 0.5 + 0.5) * h - size / 2}px)`;
  lockEl.classList.toggle('locked', li.locked);
}

function engineSound(dt: number) {
  const p = game.player;
  sfx.engineVoice(p.def.id);
  const spec = sfx.engineSpec();
  IDLE = spec.idle; REDLINE = spec.redline;
  const span = REDLINE - IDLE;
  const fwd = p.fwdSpeed;
  const sp = Math.abs(fwd);
  const live = state === 'play' && p.alive;
  const raw = live ? p.ctl.throttle : 0;
  // Rückwärts ziehen, während das Auto noch vorwärts rollt, ist Bremsen und kein Gas
  const braking = raw < 0 && fwd > 1.5;
  const brake = braking ? Math.min(1, -raw) : 0;
  const reverse = raw < 0 && fwd < 1.5;
  const throttle = live && p.boosting ? 1 : braking ? 0 : Math.abs(raw);
  // Eigenes Sound-Getriebe, unabhängig vom Fahrverhalten: halb so viele, dafür lange Gänge,
  // damit man jeden Gang lange bis oben ausdrehen hört. Das Elektroauto hat nur eine Übersetzung.
  const nG = spec.electric ? 1 : Math.max(2, Math.ceil(p.gearTop.length / 2));
  const topV = p.gearTop[p.gearTop.length - 1] * (spec.electric ? 1.7 : 1);
  const GEAR_TOP = Array.from({ length: nG }, (_, i) => topV * ((i + 1) / nG) ** 0.75);
  let nRpm: number, shiftT: number;
  if (Car.classic) {
    if (sGear > nG - 1) sGear = nG - 1;
    if (reverse) sGear = 0;
    // hoch kurz vorm Begrenzer, runter mit Abstand, damit nicht dauernd geschaltet wird
    if (sGear < nG - 1 && sp > GEAR_TOP[sGear] * 0.99 && throttle > 0) { sGear++; sShiftT = spec.shiftTime; sfx.shift(true, throttle); }
    else if (sGear > 0 && sp < GEAR_TOP[sGear - 1] * 0.5) { sGear--; sShiftT = 0.12; sfx.shift(false, throttle); }
    sShiftT = Math.max(0, sShiftT - dt);
    shiftT = sShiftT;
    nRpm = sp / GEAR_TOP[sGear];
  } else {
    // neue Physik: ein Getriebe für Fahren und Ton. Das Auto schaltet, der Ton folgt seiner Drehzahl.
    if (p.gear !== sGear) { sfx.shift(p.gear > sGear, throttle); sGear = p.gear; }
    shiftT = p.shiftT;
    nRpm = p.engineN;
  }
  let target = reverse ? IDLE + Math.min(1, sp / 13) * span * 0.55 : IDLE + nRpm * span;
  // Last aus dem Gelände: bergauf zieht der Motor schwerer und brummt tiefer, bergab dreht er leichter
  const [gx, gz] = gradAt(p.x, p.z);
  const climb = p.grounded ? gx * p.fx + gz * p.fz : 0;
  target += clamp(climb, -0.5, 0.5) * span * 0.11 * throttle;
  // Anfahren mit schleifender Kupplung
  if (!spec.electric && throttle > 0 && target < IDLE + span * 0.09) target = IDLE + span * (0.09 + 0.08 * throttle * Math.max(0, 1 - sp / (Car.classic ? GEAR_TOP[0] : p.gearTop[0])));
  // Räder drehen frei (in der Luft oder quer im Drift; die neue Physik rechnet das selbst über die Raddrehzahl)
  if (Car.classic && (!p.grounded || p.drifting) && throttle > 0) target = Math.max(target, IDLE + span * (0.4 + 0.33 * throttle));
  else if (!Car.classic && p.grounded && p.drifting && !p.burnout && throttle > 0) target = Math.max(target, IDLE + span * (0.3 + 0.25 * throttle));
  target = Math.min(REDLINE + span * 0.03, target);
  if (sp < 1 && throttle === 0) target = IDLE;
  // langsamer hochdrehen, damit man das Ausdrehen in jedem Gang lange hört; schwere Diesel drehen träger
  const rate = shiftT > 0 ? 14 : (target > rpm ? 1.8 : 3.0) * spec.revRate;
  rpm += (target - rpm) * (1 - Math.exp(-rate * dt));
  // im letzten Gang bei Höchstgeschwindigkeit mit Vollgas: Begrenzer schnarrt
  // unregelmäßig, nicht im festen Takt, und nur wenn der Motor wirklich drüber will (Nitro, bergab)
  if (!spec.electric && throttle > 0.8 && target > REDLINE + span * 0.007 && rpm > REDLINE - span * 0.026 && shiftT <= 0) {
    limiterT -= dt;
    if (limiterT <= 0) { limiterT = 0.06 + Math.random() * 0.25; rpm -= span * (0.03 + Math.random() * 0.04); }
  } else limiterT = 0;
  // Untergrund: 0 Sand, 1 Asphalt/Piste, 2 Beton (Kanal, Raffinerie)
  const surf = canalAt(p.x, p.z) > 0.5 || zoneAt(REFINERY, p.x, p.z) > 0.5 ? 2
    : roadAt(p.x, p.z) > 0.5 || Math.abs(p.x - oldRoadX(p.z)) < OLD_ROAD_HALF || (zoneAt(CITY, p.x, p.z) > 0.5 && streetAt(p.x, p.z) > 0.5) ? 1 : 0;
  sfx.surface(p.grounded ? surf : -1, sp);
  // Quietschen: seitliches Rutschen, bei der neuen Physik auch durchdrehende Räder (Burnout)
  const skid = p.grounded ? Math.min(1, Math.max(0, Math.abs(p.latSpeed) - 3) / 10 + (Car.classic ? 0 : p.slip * 0.8)) : 0;
  idleT = sp < 1 && throttle === 0 && !p.boosting ? idleT + dt : 0;
  if (idleT > ENGINE_OFF_AFTER) rpm = IDLE;
  // kaputter Motor: stottert hörbar
  sfx.engine(rpm, p.misfire > 0 ? throttle * 0.15 : throttle, skid, p.boosting, p.speed, live && idleT <= ENGINE_OFF_AFTER, shiftT > 0, { brake, reverse: reverse && sp > 0.3 });
}

let camMode: 'chase' | 'top' = 'chase';
let camYaw = 0;
let camTilt = 0; // 0..1: wie weit die Kamera fürs vertikale Zielen nach oben schaut
const camPos = new THREE.Vector3(0, 60, 60);
const camLook = new THREE.Vector3();
// Unterwelt: draußen wird es dunkel, die Lampen in der Nähe leuchten (feste Zahl an Lichtern, die mitwandern)
const UNDER_LIGHTS = 6;
const underPool = Array.from({ length: UNDER_LIGHTS }, () => { const l = new THREE.PointLight(0xff8a3a, 0, 34, 1.6); scene.add(l); return l; });
const fogDay = new THREE.Color(haze), fogUnder = new THREE.Color(0x120f0c);
let underK = 0;
function underLight(dt: number) {
  const now = performance.now();
  const inside = ceilAt(camPos.x, camPos.z, camPos.y) < Infinity;
  underK += ((inside ? 1 : 0) - underK) * (1 - Math.exp(-2.5 * dt));
  const k = underK;
  sun.intensity = 2.4 * (1 - 0.95 * k);
  hemi.intensity = 0.6 * (1 - 0.75 * k);
  rim.intensity = 0.35 * (1 - 0.85 * k);
  scene.environmentIntensity = 0.9 * (1 - 0.8 * k);
  const fog = scene.fog as THREE.Fog;
  fog.color.copy(fogDay).lerp(fogUnder, k);
  fog.near = 90 - 60 * k; fog.far = SIGHT_FAR[settings.sight] * (1 - k) + 140 * k;
  game.arena.setUnder(k);
  // die nächsten Lampen bekommen ein echtes Licht
  const near = underLamps
    .map((l) => ({ l, d: (l.x - camPos.x) ** 2 + (l.y - camPos.y) ** 2 + (l.z - camPos.z) ** 2 }))
    .filter((e) => e.d < 70 * 70).sort((a, b) => a.d - b.d);
  // weiche Grenze: Lampen am Rand der Auswahl blenden aus, statt beim Wechsel zu springen (sonst flackern die Wände)
  const cut = near[UNDER_LIGHTS] ? Math.sqrt(near[UNDER_LIGHTS].d) : 70;
  for (let i = 0; i < UNDER_LIGHTS; i++) {
    const L = underPool[i], e = near[i];
    if (!e) { L.intensity = 0; continue; }
    L.position.set(e.l.x, e.l.y, e.l.z);
    L.color.setHex(e.l.color);
    // ruhiges Flackern, an die Lampe gebunden (nicht an den Platz in der Liste), ohne Zufall pro Bild
    const ph = e.l.x * 0.37 + e.l.z * 0.21;
    const fl = 0.9 + 0.06 * Math.sin(now * 0.006 + ph) + 0.04 * Math.sin(now * 0.013 + ph * 2);
    const fade = Math.min(1, Math.max(0, (cut - Math.sqrt(e.d)) / 10));
    L.intensity = 45 * fl * fade * (0.35 + 0.65 * k);
  }
  updateUnderFire(now * 0.001, dt, camPos.x, camPos.z);
}
const tmpV = new THREE.Vector3();
let last = performance.now();
let rankT = 0;
let devCam: number[] | null = null;

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const p = game.player;

  if (innerWidth !== lastW || innerHeight !== lastH) { lastW = innerWidth; lastH = innerHeight; resize(); fitHud(); }
  padTick(dt);
  touchTick(dt);
  if (state === 'play') {
    game.update(dt, readInput());
    hud.center(!p.alive ? `Verschrottet! Zurück in ${Math.ceil(p.respawnT)}…` : p.flipped ? `Auf dem Dach! Zurückgesetzt in ${Math.ceil(p.flipT)}…` : '');
  }
  engineSound(dt);
  drawLock();
  {
    game.arena.updateTunnels(p.x, p.z, camPos.x, camPos.y, camPos.z);
    const amb = game.arena.ambientAt(p.x, p.z);
    sfx.ambient(dt, { ...amb, height: p.y, active: state === 'play' });
  }
  pad.dead = settings.deadzone / 100;
  hud.radarRange = RADAR_RANGE[settings.radar];

  if (camMode === 'chase') {
    // Standard: hinter dem Fahrzeug, leicht von oben. Die Kamera dreht weich mit der Fahrtrichtung.
    camYaw += wrapAngle(p.heading - camYaw) * (1 - Math.exp(-4 * dt));
    const bx = -Math.sin(camYaw), bz = -Math.cos(camYaw);
    // Vertikal zielen: Maus im oberen Bildteil neigt die Kamera nach oben und senkt sie ab,
    // damit Ziele auf Bergen und hohen Türmen ins Bild kommen und das Auto unten sichtbar bleibt.
    const up01 = clamp((mouse.y - 0.2) / 0.75, 0, 1);
    camTilt += (up01 * up01 - camTilt) * (1 - Math.exp(-5 * dt));
    const cd = settings.camDist / 100;
    const back = (10 + p.radius * 2.6) * cd, up = (4.8 + p.radius * 1.3) * (1 - camTilt * 0.6) * (0.6 + cd * 0.4);
    // Liegt hinter dem Auto eine Felswand (Hangstraße, Kurve im Einschnitt), rückt die Kamera näher heran
    let bk = back;
    // (unter der Erde zählt der Tunnelboden: Tunnelwände holen die Kamera ebenso heran)
    const py1 = p.y + 1;
    for (let i = 0; i < 8 && groundAt(p.x + bx * bk, p.z + bz * bk, py1) + 2.5 > p.y + up + 2.5; i++) bk *= 0.7;
    const cx = p.x + bx * bk, cz = p.z + bz * bk;
    let cy = Math.max(p.y + up, groundAt(cx, cz, py1) + 2.5);
    // Unterwelt: Kamera unter der Tunneldecke halten
    const ceil = Math.min(ceilAt(p.x, p.z, py1), ceilAt(cx, cz, py1));
    if (ceil < Infinity) cy = Math.min(cy, ceil - 0.7);
    // im Tunnel der Bergstraße bleibt die Kamera unter der Decke
    if (ringQuery(p.x, p.z).tunnel) { const cq = ringQuery(cx, cz); if (cq.d < 8) cy = Math.min(cy, cq.e + 5.5); }
    camPos.lerp(tmpV.set(cx, cy, cz), 1 - Math.exp(-10 * dt));
    const lookDist = back + 7;
    camLook.lerp(tmpV.set(p.x - bx * 7, p.y + 1.8 + Math.tan(camTilt * 0.75) * lookDist, p.z - bz * 7), 1 - Math.exp(-12 * dt));
  } else {
    // Draufsicht, leicht in Zielrichtung verschoben
    const lookX = p.x + (aimPoint.x - p.x) * 0.18;
    const lookZ = p.z + (aimPoint.z - p.z) * 0.18;
    camLook.lerp(tmpV.set(lookX, Math.max(p.y, heightAt(lookX, lookZ)), lookZ), 1 - Math.exp(-6 * dt));
    camPos.lerp(tmpV.set(camLook.x, camLook.y + 40, camLook.z + 26), 1 - Math.exp(-6 * dt));
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  const sh = settings.shake ? game.booms.shake : 0;
  if (settings.rumble && pad.active && state === 'play' && game.booms.shake > 0.15) pad.rumble(game.booms.shake * 0.8);
  // Controller-Fadenkreuz an den Zielpunkt setzen
  // eigenes Fadenkreuz (Maus und Controller) genau am Zielpunkt: landet so nie auf dem eigenen Auto
  const showAim = state === 'play' && p.alive && aimScreen.z < 1;
  document.body.classList.toggle('playing', state === 'play');
  padAim.style.display = showAim ? 'block' : 'none';
  if (showAim) padAim.style.transform = `translate(${((aimScreen.x + 1) / 2) * innerWidth}px, ${((1 - aimScreen.y) / 2) * innerHeight}px)`;
  if (sh > 0) {
    // Kamerawackeln durch die Druckwelle
    camera.position.x += (Math.random() - 0.5) * sh * 0.9;
    camera.position.y += (Math.random() - 0.5) * sh * 0.6;
    camera.position.z += (Math.random() - 0.5) * sh * 0.9;
  }
  if (devCam) { camera.position.set(devCam[0], devCam[1], devCam[2]); camera.lookAt(devCam[3], devCam[4], devCam[5]); }
  underLight(dt);
  snapShadow(camLook);
  sky.position.copy(camera.position);

  hud.bars(p, save);
  hud.damage(p, performance.now() / 1000);
  hud.wallet(save, game.sessionTowers, game.cratesLeft, game.crates.length);
  hud.level(save.xp);
  rankT -= dt;
  if (rankT <= 0) {
    rankT = 0.5;
    const st = game.sessionStats;
    const rows = [{ name: game.net.name || localStorage.getItem('blechbrand-name') || 'Du', lv: levelOf(save.xp).level, k: st.kills, t: game.sessionTowers, c: st.crates, d: st.deaths, me: true, npc: false }];
    for (const r of game.remotes.list.values()) {
      const s = r.s.st ?? [0, 0, 0, 0];
      rows.push({ name: r.name, lv: r.s.lv ?? 1, k: s[0], t: s[1], c: s[2], d: s[3], me: false, npc: false });
    }
    for (const n of game.npcs) rows.push({ name: 'Army Truck', lv: 0, k: 0, t: 0, c: n.crates, d: n.car.deaths, me: false, npc: true });
    hud.rankVisible = settings.ranks;
    hud.ranks(rows);
  }
  hud.online(game.net.connected, game.remotes.list.size + 1, game.net.max, game.net.full);
  hud.update(dt);
  hud.target(p, game.towers, game.remotes.list.values());
  hud.minimap(p, game.towers, game.crates, game.remotes.list.values(), dt);
  // Shop und Menü verdecken das Bild ganz: dann die 3D-Welt nicht zeichnen (spart Rechenzeit, kein Ruckeln)
  if (state !== 'shop' && state !== 'pause') post.render(dt);
}
requestAnimationFrame(frame);

// Nur im Entwicklungsmodus: Zugriff für Tests in der Browser-Konsole
if (import.meta.env.DEV) {
  const w = window as unknown as Record<string, unknown>;
  w.blechbrand = game;
  w.blechbrandPad = pad;
  w.blechbrandState = () => state;
  w.blechbrandCam = (c: number[] | null) => { devCam = c; };
  w.blechbrandCamPos = () => [camPos.x, camPos.y, camPos.z];
}
