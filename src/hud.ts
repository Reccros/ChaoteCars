import { HALF, heightAt } from './arena';
import type { Car } from './car';
import type { Tower } from './tower';
import { TOWER_RANGE } from './tower';
import type { SaveData } from './save';
import { WEAPONS, weaponDef } from './weapons';
import { VEHICLES } from './vehicles';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  private hp = $('hp');
  private heat = $('heat');
  private turbo = $('turbo');
  private weapon = $('weapon');
  private silber = $('silber');
  private gold = $('gold');
  private towers = $('towers');
  private crates = $('crates');
  private carname = $('carname');
  private fritzEl = $('fritz');
  private centerEl = $('center');
  private pops = $('pops');
  overlay = $('overlay');
  private map = $<HTMLCanvasElement>('minimap').getContext('2d')!;
  private mapBg: HTMLCanvasElement | null = null;
  private fritzT = 0;

  bars(car: Car) {
    this.hp.style.width = `${Math.max(0, car.hp / car.maxHp) * 100}%`;
    this.hp.style.background = car.hp < 35 ? '#d62b1f' : '#3fae4b';
    this.heat.style.width = `${car.heat * 100}%`;
    this.heat.classList.toggle('hot', car.overheated);
    this.turbo.style.width = `${car.turbo * 100}%`;
    this.carname.textContent = car.def.name.toUpperCase();
    this.weapon.textContent = car.weapon ? weaponDef(car.weapon).name : 'keine – B für den Shop';
  }

  wallet(save: SaveData, sessionTowers: number, crates: number) {
    this.crates.textContent = `${crates}/10`;
    this.silber.textContent = String(save.silber);
    this.gold.textContent = String(save.gold);
    this.towers.textContent = String(sessionTowers);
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

  /** Höhenkarte einmal vorberechnen: helle Kämme, dunkle Täler */
  private background(W: number): HTMLCanvasElement {
    if (this.mapBg) return this.mapBg;
    const c = document.createElement('canvas');
    c.width = c.height = W;
    const g = c.getContext('2d')!;
    const img = g.createImageData(W, W);
    for (let py = 0; py < W; py++) {
      for (let px = 0; px < W; px++) {
        const x = (px / W) * HALF * 2 - HALF, z = (py / W) * HALF * 2 - HALF;
        const h = heightAt(x, z);
        const shade = h - heightAt(x - 1, z - 1); // Licht von Nordwest
        const t = Math.max(0, Math.min(1, (h + 5) / 12 + shade * 0.6));
        const i = (py * W + px) * 4;
        img.data[i] = 90 + t * 100;
        img.data[i + 1] = 75 + t * 88;
        img.data[i + 2] = 60 + t * 70;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    this.mapBg = c;
    return c;
  }

  minimap(cars: Car[], towers: Tower[], pickups: { x: number; z: number; active: boolean; type: string }[], crates: { x: number; z: number; taken: boolean }[], next: number) {
    const g = this.map;
    const W = 170;
    const s = W / (HALF * 2);
    const X = (x: number) => (x + HALF) * s;
    g.drawImage(this.background(W), 0, 0);
    for (const t of towers) {
      if (!t.alive) continue;
      g.strokeStyle = 'rgba(214,43,31,0.6)'; g.lineWidth = 1;
      g.beginPath(); g.arc(X(t.x), X(t.z), TOWER_RANGE * s, 0, 7); g.stroke();
      g.fillStyle = '#d62b1f';
      g.fillRect(X(t.x) - 3, X(t.z) - 3, 6, 6);
    }
    for (const p of pickups) {
      if (!p.active) continue;
      g.fillStyle = p.type === 'silber' ? '#e6ebf0' : p.type === 'wrench' ? '#3fae4b' : '#ff6a13';
      g.fillRect(X(p.x) - 1.5, X(p.z) - 1.5, 3, 3);
    }
    g.strokeStyle = 'rgba(255,210,26,0.5)'; g.lineWidth = 1; g.setLineDash([3, 3]);
    g.beginPath();
    crates.forEach((c, i) => (i === 0 ? g.moveTo(X(c.x), X(c.z)) : g.lineTo(X(c.x), X(c.z))));
    g.closePath(); g.stroke(); g.setLineDash([]);
    crates.forEach((c, i) => {
      if (c.taken) return;
      g.fillStyle = i === next ? '#ffd21a' : '#9a6a3a';
      const r = i === next ? 4 : 2.5;
      g.fillRect(X(c.x) - r, X(c.z) - r, r * 2, r * 2);
    });
    for (const c of cars) {
      if (!c.alive) continue;
      g.fillStyle = '#' + c.color.toString(16).padStart(6, '0');
      g.strokeStyle = '#1e140c'; g.lineWidth = 1.5;
      g.save();
      g.translate(X(c.x), X(c.z));
      g.rotate(-c.heading + Math.PI);
      g.beginPath();
      g.moveTo(0, -6); g.lineTo(4.5, 5); g.lineTo(-4.5, 5); g.closePath();
      g.fill(); g.stroke();
      g.restore();
    }
  }

  showStart() {
    this.overlay.innerHTML = `
      <div class="paper"><div class="tape"></div><div class="stamp">PROTOTYP 0.3</div>
        <h1>BLECHBRAND</h1>
        <h2>Glutkessel – eine zerbombte Dünenwüste voller Wachtürme</h2>
        <table class="keys">
          <tr><td>W A S D / Pfeile</td><td>Fahren und lenken</td></tr>
          <tr><td>Maus</td><td>Zielen</td></tr>
          <tr><td>Linke Maustaste</td><td>Schießen (gekaufte Waffe)</td></tr>
          <tr><td>1 – 4</td><td>Gekaufte Waffe wechseln</td></tr>
          <tr><td>Leertaste</td><td>Turbo · Driften lädt ihn auf</td></tr>
          <tr><td>Shift</td><td>Handbremse / Drift</td></tr>
          <tr><td>B</td><td>Shop (Werkstatt): Waffen und Fahrzeuge</td></tr>
          <tr><td>V</td><td>Kamera: hinter dem Auto / von oben</td></tr>
          <tr><td>H · M · P · R</td><td>Hupe · Ton aus · Pause · Neustart</td></tr>
        </table>
        <div>Du startest ohne Waffe. Sammle Silbermünzen ein, kauf dir im Shop die erste Waffe und leg die Türme um. Jeder Turm greift dich an, sobald du in seinem roten Kreis bist. Ein zerstörter Turm bringt Silber und Gold. Ohne Waffe kannst du Türme auch mit Schwung rammen. Der gelbe Pfeil führt dich über die Kistenroute: 10 Kisten der Reihe nach einsammeln.</div>
        <div class="go">Klicken zum Losfahren!</div>
      </div>`;
    this.overlay.classList.add('on');
  }

  showPause() {
    this.overlay.innerHTML = `<div class="paper"><div class="tape"></div><h1>PAUSE</h1><div class="go">Klicken zum Weiterfahren</div></div>`;
    this.overlay.classList.add('on');
  }

  showShop(save: SaveData) {
    const rows = WEAPONS.map((w, i) => {
      const owned = save.owned.includes(w.id);
      const equipped = save.equipped === w.id;
      const cur = w.currency === 'gold' ? 'Gold' : 'Silber';
      const afford = (w.currency === 'gold' ? save.gold : save.silber) >= w.price;
      const action = equipped
        ? `<span class="tag">ausgerüstet</span>`
        : owned
          ? `<button data-equip="${w.id}">Ausrüsten</button>`
          : `<button data-buy="${w.id}" ${afford ? '' : 'disabled'}>Kaufen</button>`;
      return `<tr><td class="num">${i + 1}</td><td><b>${w.name}</b><br><small>${w.desc}</small></td>
        <td class="price ${w.currency}">${owned ? '✓ gekauft' : `${w.price} ${cur}`}</td><td>${action}</td></tr>`;
    }).join('');
    const star = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
    const cars = VEHICLES.map((v) => {
      const sel = save.vehicle === v.id;
      return `<tr><td class="num"><span class="swatch" style="background:#${v.color.toString(16).padStart(6, '0')}"></span></td>
        <td><b>${v.name}</b> <small>(${v.klasse})</small><br><small>${v.desc}</small></td>
        <td class="stars"><small>Tempo ${star(v.stars.tempo)}<br>Panzerung ${star(v.stars.panzerung)}<br>Masse ${star(v.stars.masse)}</small></td>
        <td>${sel ? '<span class="tag">im Einsatz</span>' : `<button data-car="${v.id}">Fahren</button>`}</td></tr>`;
    }).join('');
    this.overlay.innerHTML = `
      <div class="paper shop"><div class="tape"></div><div class="stamp">WERKSTATT</div>
        <h1>SHOP</h1>
        <h2>Dein Geld: <span class="coin silber">${save.silber} Silber</span> · <span class="coin gold">${save.gold} Gold</span></h2>
        <h3>Waffen</h3>
        <table>${rows}</table>
        <h3>Fahrzeuge <small>(alle kostenlos)</small></h3>
        <table>${cars}</table>
        <div class="shop-foot">
          <button data-close>Zurück auf die Piste (B)</button>
          <button class="ghost" data-reset>Spielstand zurücksetzen</button>
        </div>
      </div>`;
    this.overlay.classList.add('on');
  }

  hideOverlay() { this.overlay.classList.remove('on'); }
}
