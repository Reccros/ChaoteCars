// Touch-Steuerung fürs Handy: linker Stick fährt, rechter Stick zielt und schießt, Knöpfe für den Rest.
// Alles wird im Code gebaut (keine Bilder). Mit ?touch=1 auch am PC zum Ausprobieren einschaltbar.

export type TouchAction = 'nitro' | 'repair' | 'weapon' | 'ammo' | 'rauch' | 'blend' | 'mine' | 'shop' | 'menu' | 'cam';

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
      <div class="tstick l"><i></i></div>
      <div class="tstick r"><i></i></div>
      <div class="thint l">Fahren</div><div class="thint r">Zielen + Feuer</div>
      <div class="tbtns top">
        <button data-t="menu">☰</button><button data-t="shop">Shop</button><button data-t="cam">Kamera</button>
      </div>
      <div class="tbtns side">
        <button data-t="weapon">Waffe</button><button data-t="ammo">Muni</button>
        <button data-t="rauch">Rauch</button><button data-t="blend">Blend</button><button data-t="mine">Mine</button>
      </div>
      <div class="tbtns act">
        <button data-h="jump" class="big">Sprung</button>
        <button data-h="drift">Drift</button>
        <button data-t="nitro" class="nitro">Nitro</button>
        <button data-t="repair">Repa&shy;ratur</button>
      </div>`;
    parent.appendChild(this.el);
    const mk = (side: 'l' | 'r'): Stick => {
      const base = this.el.querySelector(`.tstick.${side}`) as HTMLDivElement;
      return { id: -1, ox: 0, oy: 0, x: 0, y: 0, base, knob: base.firstElementChild as HTMLDivElement };
    };
    this.left = mk('l');
    this.right = mk('r');
    this.bindStick(this.el.querySelector('.tleft') as HTMLDivElement, this.left);
    this.bindStick(this.el.querySelector('.tright') as HTMLDivElement, this.right);

    // Knöpfe: data-t = einmal antippen, data-h = gedrückt halten
    this.el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const tap = b.dataset.t as TouchAction | undefined, hold = b.dataset.h as 'jump' | 'drift' | undefined;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
        b.classList.add('on');
        if (tap) this.taps.push(tap);
        if (hold) this[hold] = true;
        navigator.vibrate?.(12);
      });
      const up = () => { b.classList.remove('on'); if (hold) this[hold] = false; };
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
    this.jump = this.drift = false;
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
      s.base.style.top = `${e.clientY}px`;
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
    const dz = (v: number, z = 0.18) => (Math.abs(v) < z ? 0 : (v - Math.sign(v) * z) / (1 - z));
    const L = this.left, Rr = this.right;
    // Stick in eine Richtung drücken = Gas geben und dorthin lenken; deutlich nach unten = Bremse/Rückwärts
    this.steer = dz(L.x, 0.12);
    const len = dz(Math.hypot(L.x, L.y), 0.2);
    this.throttle = L.y > 0.45 ? -len : len;
    this.aiming = Rr.id !== -1;
    this.aimX = Rr.x;
    this.aimY = Rr.y;
    this.fire = this.aiming && Math.hypot(Rr.x, Rr.y) > 0.35;
  }
}
