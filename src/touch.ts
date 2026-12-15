// Touch-Steuerung fürs Handy: linker Stick fährt, rechter Stick zielt und schießt, Knöpfe für den Rest.
// Alles wird im Code gebaut (keine Bilder). Mit ?touch=1 auch am PC zum Ausprobieren einschaltbar.

export type TouchAction = 'chat' | 'nitro' | 'repair' | 'weapon' | 'ammo' | 'rauch' | 'blend' | 'mine' | 'shop' | 'menu' | 'cam';

/** Ist das ein Gerät mit Finger-Bedienung (Handy, Tablet)? */
export function isTouchDevice() {
  if (/[?&]touch=1/.test(location.search)) return true;
  return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
}

interface Stick { id: number; ox: number; oy: number; x: number; y: number; base: HTMLDivElement; knob: HTMLDivElement; }

export class TouchControls {
  readonly el: HTMLDivElement;
  enabled = false;
  /** Lenken −1..1 und Gas −1..1 (linker Stick) */
  steer = 0;
  throttle = 0;
  /** Zielstick −1..1 (rechter Stick) und ob gerade gezielt wird */
  aimX = 0;
  aimY = 0;
  aiming = false;
  fire = false;
  jump = false;
  drift = false;
  gas = false;
  brake = false;
  fireBtn = false;
  /** Lenkwert vom Stick, wird in tick() weich nachgeführt */
  private steerRaw = 0;
  /** einmal gedrückte Knöpfe, werden jedes Bild abgeholt */
  private taps: TouchAction[] = [];
  private left: Stick;
  private right: Stick;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'touch';
    this.el.innerHTML = `
      <div class="tzone tleft"></div>
      <div class="tzone tright"></div>
      <div class="tstick l"><b class="arr al">◀</b><b class="arr ar">▶</b><i></i></div>
      <div class="tstick r"><i></i></div>
      <div class="thint l">Lenken</div><div class="thint r">hier wischen = selbst zielen</div>
      <div class="tbtns top">
        <button data-t="chat">Chat</button><button data-t="menu">☰</button><button data-t="shop">Shop</button><button data-t="cam">Kamera</button>
      </div>
      <div class="tbtns side">
        <button data-t="weapon">Waffe</button><button data-t="ammo">Muni</button>
        <button data-t="rauch">Rauch</button><button data-t="blend">Blend</button><button data-t="mine">Mine</button>
      </div>
      <div class="tbtns small">
        <button data-t="nitro" class="nitro">Nitro</button><button data-h="jump">Sprung</button>
        <button data-h="drift" class="hbrake"><span>DRIFT</span></button><button data-t="repair">Repa&shy;ratur</button>
      </div>
      <button data-h="fireBtn" class="tfire">FEUER</button>
      <button data-h="brake" class="pedal brake"><span class="pad"><span>BREMSE</span><small>rückwärts</small></span></button>
      <button data-h="gas" class="pedal gas"><span class="pad"><span>GAS</span></span></button>`;
    parent.appendChild(this.el);
    const mk = (side: 'l' | 'r'): Stick => {
      const base = this.el.querySelector(`.tstick.${side}`) as HTMLDivElement;
      return { id: -1, ox: 0, oy: 0, x: 0, y: 0, base, knob: base.querySelector("i") as HTMLDivElement };
    };
    this.left = mk('l');
    this.right = mk('r');
    this.bindStick(this.el.querySelector('.tleft') as HTMLDivElement, this.left);
    this.bindStick(this.el.querySelector('.tright') as HTMLDivElement, this.right);

    // Knöpfe: data-t = einmal antippen, data-h = gedrückt halten
    this.el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const tap = b.dataset.t as TouchAction | undefined, hold = b.dataset.h as 'jump' | 'drift' | 'gas' | 'brake' | 'fireBtn' | undefined;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
        b.classList.add('on');
        if (tap) this.taps.push(tap);
        if (hold) { this[hold] = true; this.apply(); }
        navigator.vibrate?.(12);
      });
      const up = () => { b.classList.remove('on'); if (hold) { this[hold] = false; this.apply(); } };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    this.setEnabled(false);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    document.body.classList.toggle('touch', on);
  }

  /** nur im Spiel sichtbar; beim Ausblenden alles loslassen */
  show(on: boolean) {
    const vis = on && this.enabled;
    this.el.style.display = vis ? 'block' : 'none';
    if (!vis) this.releaseAll();
  }

  takeTaps() { const t = this.taps; this.taps = []; return t; }

  private releaseAll() {
    for (const s of [this.left, this.right]) this.endStick(s);
    this.jump = this.drift = this.gas = this.brake = this.fireBtn = false;
    this.apply();
    this.el.querySelectorAll('button.on').forEach((b) => b.classList.remove('on'));
  }

  private bindStick(zone: HTMLDivElement, s: Stick) {
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (s.id !== -1) return;
      try { zone.setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
      s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY; s.x = 0; s.y = 0;
      s.base.classList.add('on');
      s.base.style.left = `${e.clientX}px`;
      if (s !== this.left) s.base.style.top = `${e.clientY}px`;
      this.moveStick(s, e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === s.id) { e.preventDefault(); this.moveStick(s, e.clientX, e.clientY); } });
    const end = (e: PointerEvent) => { if (e.pointerId === s.id) this.endStick(s); };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  private radius() { return Math.max(42, Math.min(innerWidth, innerHeight) * 0.13); }

  private moveStick(s: Stick, cx: number, cy: number) {
    const R = this.radius();
    if (s === this.left) {
      // Lenkung: nur links und rechts, wie ein Schieberegler
      let dx = cx - s.ox;
      if (Math.abs(dx) > R * 1.6) { s.ox += dx - Math.sign(dx) * R * 1.6; s.base.style.left = `${s.ox}px`; dx = cx - s.ox; }
      s.x = Math.max(-1, Math.min(1, dx / R)); s.y = 0;
      s.knob.style.transform = `translateX(${s.x * R}px)`;
      this.apply();
      return;
    }
    let dx = cx - s.ox, dy = cy - s.oy;
    const d = Math.hypot(dx, dy);
    // zieht der Finger weit weg, wandert der Stick mit (man muss nie neu ansetzen)
    if (d > R * 1.6) {
      const k = (d - R * 1.6) / d;
      s.ox += dx * k; s.oy += dy * k;
      s.base.style.left = `${s.ox}px`;
      s.base.style.top = `${s.oy}px`;
      dx = cx - s.ox; dy = cy - s.oy;
    }
    const l = Math.min(1, Math.hypot(dx, dy) / R);
    const a = Math.atan2(dy, dx);
    s.x = Math.cos(a) * l; s.y = Math.sin(a) * l;
    s.knob.style.transform = `translate(${s.x * R}px, ${s.y * R}px)`;
    this.apply();
  }

  private endStick(s: Stick) {
    s.id = -1; s.x = 0; s.y = 0;
    s.base.classList.remove('on');
    s.base.style.left = s.base.style.top = '';
    s.knob.style.transform = '';
    this.apply();
  }

  private apply() {
    const dz = (v: number, z: number) => (Math.abs(v) < z ? 0 : (v - Math.sign(v) * z) / (1 - z));
    // links nur lenken (waagerecht), leicht gebogen: kleine Ausschläge lenken fein, volle Auslenkung voll
    const x = dz(this.left.x, 0.1);
    this.steerRaw = Math.sign(x) * Math.pow(Math.abs(x), 1.4);
    this.throttle = this.gas ? 1 : this.brake ? -1 : 0;
    this.aiming = this.right.id !== -1;
    this.aimX = this.right.x;
    this.aimY = this.right.y;
    this.fire = this.fireBtn;
  }

  /** jedes Bild: Lenkung weich nachführen (kein Zappeln) */
  tick(dt: number) {
    const k = 1 - Math.exp(-(this.steerRaw === 0 ? 14 : 9) * dt);
    this.steer += (this.steerRaw - this.steer) * k;
    if (Math.abs(this.steer) < 0.01 && this.steerRaw === 0) this.steer = 0;
  }
}
