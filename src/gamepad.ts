// Controller-Unterstützung über die Gamepad-API (Standardbelegung: Xbox, PlayStation, die meisten USB-Pads)

/** Tastennummern der Standardbelegung */
export const BTN = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
} as const;

export type NavDir = 'up' | 'down' | 'left' | 'right';

/** Totzone, danach wieder auf 0..1 gestreckt */
function dz(v: number, dead: number) {
  const a = Math.abs(v);
  return a < dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (1 - dead));
}

export class Pad {
  connected = false;
  /** Totzone der Sticks (0..1) */
  dead = 0.2;
  name = '';
  /** true, solange zuletzt der Controller benutzt wurde (nicht Maus/Tastatur) */
  active = false;
  lx = 0; ly = 0; rx = 0; ry = 0; lt = 0; rt = 0;
  private now: boolean[] = [];
  private prev: boolean[] = [];
  private index = -1;
  private navHeld: NavDir | null = null;
  private navT = 0;
  private rumbleT = 0;

  poll(dt: number) {
    this.prev = this.now;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp: Gamepad | null = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      // Pads mit Standardbelegung bevorzugen
      if (!gp || (p.mapping === 'standard' && gp.mapping !== 'standard')) gp = p;
    }
    if (!gp) {
      this.connected = false; this.index = -1; this.now = [];
      this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0;
      return;
    }
    this.connected = true;
    this.name = gp.id;
    this.index = gp.index;
    this.now = gp.buttons.map((b) => b.pressed);
    this.lx = dz(gp.axes[0] ?? 0, this.dead); this.ly = dz(gp.axes[1] ?? 0, this.dead);
    this.rx = dz(gp.axes[2] ?? 0, this.dead); this.ry = dz(gp.axes[3] ?? 0, this.dead);
    const trig = (i: number) => { const v = gp!.buttons[i]?.value ?? 0; return v < 0.06 ? 0 : v; };
    this.lt = trig(BTN.LT); this.rt = trig(BTN.RT);
    if (this.now.some((b) => b) || this.lx || this.ly || this.rx || this.ry || this.lt || this.rt) this.active = true;
    this.rumbleT = Math.max(0, this.rumbleT - dt);
  }

  down(i: number) { return !!this.now[i]; }
  /** gerade eben gedrückt (nur im ersten Bild) */
  pressed(i: number) { return !!this.now[i] && !this.prev[i]; }

  /** Menürichtung aus Steuerkreuz oder linkem Stick, mit Tastenwiederholung beim Gedrückthalten */
  nav(dt: number): NavDir | null {
    let d: NavDir | null = null;
    if (this.down(BTN.UP) || this.ly < -0.5) d = 'up';
    else if (this.down(BTN.DOWN) || this.ly > 0.5) d = 'down';
    else if (this.down(BTN.LEFT) || this.lx < -0.5) d = 'left';
    else if (this.down(BTN.RIGHT) || this.lx > 0.5) d = 'right';
    if (!d) { this.navHeld = null; return null; }
    if (d !== this.navHeld) { this.navHeld = d; this.navT = 0.38; return d; }
    this.navT -= dt;
    if (this.navT <= 0) { this.navT = 0.11; return d; }
    return null;
  }

  /** kurzes Rütteln (wenn der Controller es kann), höchstens alle 120 ms */
  rumble(strength: number, ms = 120) {
    if (!this.connected || this.rumbleT > 0 || this.index < 0) return;
    const gp = navigator.getGamepads()[this.index];
    const act = (gp as unknown as { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } } | null)?.vibrationActuator;
    if (!act?.playEffect) return;
    this.rumbleT = 0.12;
    const s = Math.max(0, Math.min(1, strength));
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: Math.min(1, s * 1.3) }).catch(() => {});
  }
}

/** Markierung und Bewegung zwischen den Knöpfen einer Menüseite (räumlich: der nächste Knopf in Pfeilrichtung) */
export class PadNav {
  private cur: HTMLElement | null = null;
  private key = '';
  private lastX = 0;
  private lastY = 0;

  constructor(private root: HTMLElement) {}

  private items(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input[type=range]:not(:disabled)')]
      .filter((e) => e.getClientRects().length > 0);
  }

  private static sig(e: HTMLElement) {
    return e.tagName + [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join('|');
  }

  private set(e: HTMLElement | null) {
    this.cur?.classList.remove('padfocus');
    this.cur = e;
    if (!e) return;
    e.classList.add('padfocus');
    this.key = PadNav.sig(e);
    const r = e.getBoundingClientRect();
    this.lastX = r.left + r.width / 2; this.lastY = r.top + r.height / 2;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** nach einem Neuaufbau der Seite die Markierung wiederfinden (gleicher Knopf oder der nächstgelegene) */
  sync() {
    if (this.cur && this.root.contains(this.cur) && this.cur.getClientRects().length && !(this.cur as HTMLButtonElement).disabled) {
      this.cur.classList.add('padfocus');
      return;
    }
    const list = this.items();
    if (!list.length) { this.cur = null; return; }
    let e = this.key ? list.find((x) => PadNav.sig(x) === this.key) : undefined;
    if (!e && this.key) {
      let best = Infinity;
      for (const x of list) {
        const r = x.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - this.lastX, r.top + r.height / 2 - this.lastY);
        if (d < best) { best = d; e = x; }
      }
    }
    // neue Seite: einen hervorgehobenen Hauptknopf nehmen, sonst den ersten
    this.set(e ?? list.find((x) => x.classList.contains('big')) ?? list[0]);
  }

  move(dir: NavDir) {
    if (!this.cur) { this.sync(); return; }
    if (this.cur instanceof HTMLInputElement && (dir === 'left' || dir === 'right')) {
      const inp = this.cur;
      const step = Number(inp.step) || 1;
      const v = Math.min(Number(inp.max), Math.max(Number(inp.min), Number(inp.value) + (dir === 'right' ? step : -step)));
      inp.value = String(v);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const c = this.cur.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const [dx, dy] = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const e of this.items()) {
      if (e === this.cur) continue;
      const r = e.getBoundingClientRect();
      const ox = r.left + r.width / 2 - cx, oy = r.top + r.height / 2 - cy;
      const along = ox * dx + oy * dy;
      if (along < 4) continue;
      const side = Math.abs(ox * dy - oy * dx);
      const score = along + side * 2.2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) this.set(best);
  }

  /** markierten Knopf drücken */
  activate() {
    if (!this.cur || this.cur instanceof HTMLInputElement) return;
    this.cur.click();
  }

  clear() {
    this.cur?.classList.remove('padfocus');
    this.cur = null;
    this.key = '';
  }
}
