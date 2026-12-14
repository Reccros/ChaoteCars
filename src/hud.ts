import type { Arena } from './arena';
import { HALF } from './arena';
import type { Car } from './car';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export class Hud {
  private hp = $('hp');
  private heat = $('heat');
  private turbo = $('turbo');
  private special = $('special');
  private timer = $('timer');
  private score = $('score');
  private feedEl = $('feed');
  private fritzEl = $('fritz');
  private centerEl = $('center');
  private pops = $('pops');
  overlay = $('overlay');
  private map = $<HTMLCanvasElement>('minimap').getContext('2d')!;
  private fritzT = 0;

  bars(car: Car) {
    this.hp.style.width = `${Math.max(0, car.hp / car.maxHp) * 100}%`;
    this.hp.style.background = car.hp < 35 ? '#d62b1f' : '#3fae4b';
    this.heat.style.width = `${car.heat * 100}%`;
    this.heat.classList.toggle('hot', car.overheated);
    this.turbo.style.width = `${car.turbo * 100}%`;
    this.special.textContent = car.special > 0 ? `Kaktusrakete ×${car.special}` : '–';
  }

  time(sec: number) {
    const s = Math.max(0, Math.ceil(sec));
    this.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  scoreLine(kills: number, rank: number, total: number) {
    this.score.textContent = `${kills} Abschüsse · Platz ${rank}/${total}`;
  }

  feed(text: string) {
    const d = document.createElement('div');
    d.textContent = text;
    this.feedEl.prepend(d, document.createElement('br'));
    while (this.feedEl.children.length > 10) this.feedEl.lastChild!.remove();
    setTimeout(() => d.remove(), 5200);
  }

  fritz(text: string, sec = 3.5) {
    this.fritzEl.textContent = text;
    this.fritzEl.classList.add('on');
    this.fritzT = sec;
  }

  center(text: string) { this.centerEl.textContent = text; }

  pop(text: string, x: number, y: number, small = false) {
    const d = document.createElement('div');
    d.className = small ? 'pop small' : 'pop';
    d.textContent = text;
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    this.pops.append(d);
    setTimeout(() => d.remove(), 950);
  }

  update(dt: number) {
    if (this.fritzT > 0) {
      this.fritzT -= dt;
      if (this.fritzT <= 0) this.fritzEl.classList.remove('on');
    }
  }

  minimap(arena: Arena, cars: Car[], pickups: { x: number; z: number; active: boolean }[], devil: { active: boolean; x: number; z: number }) {
    const g = this.map;
    const W = 170;
    const s = W / (HALF * 2);
    const X = (x: number) => (x + HALF) * s;
    g.fillStyle = '#e8bd7e';
    g.fillRect(0, 0, W, W);
    g.fillStyle = '#f7f3e6';
    g.beginPath(); g.arc(X(arena.salt.x), X(arena.salt.z), arena.salt.r * s, 0, 7); g.fill();
    g.fillStyle = arena.oilBurn > 0 ? '#ff7a1a' : '#1b1512';
    g.beginPath(); g.arc(X(arena.oil.x), X(arena.oil.z), arena.oil.r * s, 0, 7); g.fill();
    g.fillStyle = '#c08a50';
    g.beginPath(); g.ellipse(X(arena.quick.x), X(arena.quick.z), arena.quick.rx * s, arena.quick.rz * s, 0, 0, 7); g.fill();
    for (const ob of arena.obstacles) {
      if (!ob.alive || ob.h > 20) continue;
      g.fillStyle = ob.tag === 'cactus' || ob.tag === 'log' ? '#3f8a3a' : ob.tag === 'panel' ? '#23406e' : '#6b4a35';
      if (ob.kind === 'box') g.fillRect(X(ob.x - ob.hw), X(ob.z - ob.hd), ob.hw * 2 * s, ob.hd * 2 * s);
      else { g.beginPath(); g.arc(X(ob.x), X(ob.z), Math.max(1.2, ob.r * s), 0, 7); g.fill(); }
    }
    g.fillStyle = '#a86b3c';
    for (const r of arena.ramps) g.fillRect(X(r.x - (r.axis === 'z' ? r.width : r.len) / 2), X(r.z - (r.axis === 'z' ? r.len : r.width) / 2), (r.axis === 'z' ? r.width : r.len) * s, (r.axis === 'z' ? r.len : r.width) * s);
    g.fillStyle = '#ffd21a';
    for (const p of pickups) if (p.active) g.fillRect(X(p.x) - 2, X(p.z) - 2, 4, 4);
    if (devil.active) {
      g.strokeStyle = '#5a3d26'; g.lineWidth = 2;
      g.beginPath(); g.arc(X(devil.x), X(devil.z), 12 * s, 0, 7); g.stroke();
    }
    for (const c of cars) {
      if (!c.alive) continue;
      g.fillStyle = hex(c.color);
      g.strokeStyle = '#2a1d14'; g.lineWidth = 1.5;
      g.save();
      g.translate(X(c.x), X(c.z));
      g.rotate(-c.heading + Math.PI);
      g.beginPath();
      const r = c.isPlayer ? 6 : 4.5;
      g.moveTo(0, -r); g.lineTo(r * 0.75, r * 0.8); g.lineTo(-r * 0.75, r * 0.8); g.closePath();
      g.fill(); g.stroke();
      g.restore();
    }
  }

  showStart() {
    this.overlay.innerHTML = `
      <div class="paper"><div class="tape"></div><div class="stamp">PROTOTYP 0.1</div>
        <h1>BLECHBRAND</h1>
        <h2>Schrottplatz-Rauferei in der Wüsten-Arena „Glutkessel“ · 4 Minuten · du gegen 5 Bots</h2>
        <table class="keys">
          <tr><td>W A S D / Pfeile</td><td>Fahren und lenken</td></tr>
          <tr><td>Maus</td><td>Zielen</td></tr>
          <tr><td>Linke Maustaste</td><td>Nietenkanone (überhitzt bei Dauerfeuer)</td></tr>
          <tr><td>Rechte Maustaste</td><td>Kaktusrakete (aufsammeln, zielsuchend)</td></tr>
          <tr><td>Leertaste</td><td>Turbo · Driften lädt ihn auf</td></tr>
          <tr><td>Shift</td><td>Handbremse / Drift</td></tr>
          <tr><td>H · M · P · R</td><td>Hupe · Ton aus · Pause · Neustart</td></tr>
        </table>
        <div>Tipps: Auf der weißen Salzpfanne driftet es sich am besten. Kakteen kann man umfahren. Eine Rakete in die Ölgrube setzt sie in Brand. Alle 90 Sekunden kommt der Staubteufel.</div>
        <div class="go">Klicken zum Losfahren!</div>
      </div>`;
    this.overlay.classList.add('on');
  }

  showPause() {
    this.overlay.innerHTML = `<div class="paper"><div class="tape"></div><h1>PAUSE</h1><div class="go">Klicken zum Weiterfahren</div></div>`;
    this.overlay.classList.add('on');
  }

  showEnd(cars: Car[]) {
    const sorted = [...cars].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const rows = sorted.map((c, i) => `<tr class="${c.isPlayer ? 'me' : ''}"><td>${i + 1}.</td><td><span style="color:${hex(c.color)}">■</span> ${c.name}</td><td>${c.kills} Abschüsse</td><td>${c.deaths} Schrottungen</td></tr>`).join('');
    const place = sorted.findIndex((c) => c.isPlayer) + 1;
    this.overlay.innerHTML = `
      <div class="paper"><div class="tape"></div><div class="stamp">${place === 1 ? 'SIEGER!' : 'ENDE'}</div>
        <h1>RUNDE VORBEI</h1>
        <h2>Du bist auf Platz ${place} gelandet.</h2>
        <table>${rows}</table>
        <div class="go">Klicken für eine neue Runde</div>
      </div>`;
    this.overlay.classList.add('on');
  }

  hideOverlay() { this.overlay.classList.remove('on'); }
}
