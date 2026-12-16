import { appServer, isApp } from './net';
import { isTouchDevice } from './touch';
import type { Thumbs } from './preview';
import { KEY_ACTIONS, keyName, type KeyAction, type Settings } from './settings';
import type { Car } from './car';
import type { Tower } from './tower';
import type { SaveData } from './save';
import { GRENADES } from './grenades';
import { AMMO, WEAPONS, WEAPON_KINDS, activeAmmo, ammoDef, ammoOf, ammoPrice, weaponDef } from './weapons';
import type { RemoteCar } from './remotes';
import { NITRO_PACKS, VEHICLES } from './vehicles';
import { Chat } from './chat';
import { levelOf } from './level';
import { DECALS, DECAL_PRICE, PAINTS, PAINT_PRICE, TUNE_PARTS, TUNE_PRICE, decalCanvas, emptyTune, ownedLevel, tuneMul } from './tuning';
import { MAX_PLATES, PLATES, plateAccelMul, plateHp, plateLoad, plateSpeedMul } from './plates';
import { REPAIR_COOLDOWN } from './nanobots';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export type ShopTab = 'garage' | 'autos' | 'tuning' | 'waffen' | 'munition';
export type MenuPage = 'main' | 'optionen' | 'freunde' | 'steuerung' | 'hilfe';

export class Hud {
  private hp = $('hp');
  private heat = $('heat');
  private turbo = $('turbo');
  private weapon = $('weapon');
  private ammo = $('ammo');
  private nades = $('nades');
  private ammoImg = $('ammoimg') as HTMLImageElement;
  /** 3D-Vorschaubilder (aus dem Shop), für das Munitionsbild im Waffenfeld */
  thumbs: { items: Partial<Record<string, string>> } | null = null;
  private ammoTxt = '';
  /** Schnellkauf unten links (Munition, Granaten, Nitro per Klick) */
  private qbuy = $('quickbuy');
  private qbuyBtn = $('qbuybtn');
  private qbuyKey = '';
  qbuyOpen = false;
  private silber = $('silber');
  private gold = $('gold');
  private towers = $('towers');
  private crates = $('crates');
  private carname = $('carname');
  private fritzEl = $('fritz');
  private centerEl = $('center');
  private pops = $('pops');
  overlay = $('overlay');
  /** Chat mit Zerstörungs-Log unten links */
  chat = new Chat($('hud'));
  private map = $<HTMLCanvasElement>('minimap').getContext('2d')!;
  private mapBg: HTMLCanvasElement | null = null;
  private fritzT = 0;
  private hpNum = $('hpnum');
  private hpMax = $('hpmax');
  private speedEl = $('speed');
  private turboNum = $('turbonum');
  private repair = $('repair');
  private repairNum = $('repairnum');
  private heatTxt = $('heattxt');
  private tName = $('tname');
  private tHp = $('thp');
  private last: Record<string, string> = {};

  /** Text nur setzen, wenn er sich geändert hat (spart Layout-Arbeit pro Bild) */
  private set(el: HTMLElement, key: string, v: string) {
    if (this.last[key] === v) return;
    this.last[key] = v;
    el.textContent = v;
  }

  private dmgBox = $('dmg');
  private dmgCtx = $<HTMLCanvasElement>('dmgcar').getContext('2d')!;
  private dmgTxt = $('dmgtxt');
  private dmgKey = '';
  private dmgLastHp = -1;

  /** Schadensanzeige: Auto von oben. Je mehr Schaden, desto mehr Teile werden gelb und dann rot (vorne zuerst, Dach zuletzt). */
  damage(car: Car, time: number) {
    const d = car.alive ? Math.min(1, Math.max(0, 1 - car.hp / car.maxHp)) : 1;
    if (this.dmgLastHp >= 0 && car.alive && car.hp < this.dmgLastHp - 0.5) {
      this.dmgBox.classList.remove('hit'); void this.dmgBox.offsetWidth; this.dmgBox.classList.add('hit');
    }
    this.dmgLastHp = car.hp;
    const pct = Math.round(d * 100);
    const blink = car.alive && d > 0.7 && Math.floor(time * 4) % 2 === 0;
    const key = `${pct}|${car.alive}|${blink}`;
    if (key === this.dmgKey) return;
    this.dmgKey = key;
    this.dmgTxt.textContent = car.alive ? `Schaden ${pct} %` : 'verschrottet';
    this.dmgTxt.className = d > 0.65 ? 'high' : d > 0.3 ? 'mid' : '';

    const g = this.dmgCtx, W = 96, H = 164, cx = W / 2;
    g.clearRect(0, 0, W, H);
    // Farbe eines Teils: grün → gelb → rot, jedes Teil beginnt bei einem anderen Schadenswert
    const col = (start: number) => {
      if (!car.alive) return '#3a3f46';
      const k = Math.min(1, Math.max(0, (d - start) / 0.5));
      const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
      const c = k < 0.5 ? mix([79, 194, 90], [232, 194, 42], k * 2) : mix([232, 194, 42], [224, 40, 28], (k - 0.5) * 2);
      const glow = blink && k > 0.6 ? 40 : 0;
      return `rgb(${Math.min(255, c[0] + glow)},${c[1]},${c[2]})`;
    };
    const part = (x: number, y: number, w: number, h: number, r: number, start: number) => {
      g.fillStyle = col(start);
      g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.stroke();
      // Dellen und Risse ab starkem Schaden an diesem Teil
      if (car.alive && d - start > 0.3) {
        g.save(); g.strokeStyle = 'rgba(20,8,4,0.75)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x + w * 0.25, y + h * 0.3); g.lineTo(x + w * 0.5, y + h * 0.55); g.lineTo(x + w * 0.4, y + h * 0.8);
        g.moveTo(x + w * 0.5, y + h * 0.55); g.lineTo(x + w * 0.78, y + h * 0.45); g.stroke(); g.restore();
      }
    };
    g.strokeStyle = '#0b0f14'; g.lineWidth = 1.5;
    // Räder
    for (const [wx, wy] of [[cx - 33, 26], [cx + 23, 26], [cx - 33, 112], [cx + 23, 112]]) part(wx, wy, 10, 26, 3, 0.3);
    // Seitenwände links / rechts
    part(cx - 25, 18, 8, 128, 3, 0.15);
    part(cx + 17, 18, 8, 128, 3, 0.2);
    // Frontstoßstange, Motorhaube
    part(cx - 24, 4, 48, 12, 5, 0);
    part(cx - 17, 16, 34, 34, 3, 0.05);
    // Frontscheibe (dunkel), Kabine/Dach
    g.fillStyle = car.alive ? '#1d2a36' : '#25292e';
    g.beginPath(); g.roundRect(cx - 16, 51, 32, 10, 2); g.fill(); g.stroke();
    part(cx - 16, 62, 32, 34, 4, 0.4);
    // Heck / Ladefläche, Heckstoßstange
    part(cx - 17, 97, 34, 47, 3, 0.25);
    part(cx - 24, 146, 48, 12, 5, 0.1);
    // Scheinwerfer
    g.fillStyle = car.alive ? '#fff6c8' : '#55585c';
    g.fillRect(cx - 20, 6, 7, 4); g.fillRect(cx + 13, 6, 7, 4);
    g.fillStyle = car.alive ? '#ff4a3a' : '#55585c';
    g.fillRect(cx - 20, 152, 7, 3); g.fillRect(cx + 13, 152, 7, 3);
  }

  bars(car: Car, save: SaveData) {
    const hp = Math.max(0, car.hp);
    this.hp.style.width = `${(hp / car.maxHp) * 100}%`;
    this.set(this.hpNum, 'hp', String(Math.ceil(hp)));
    this.set(this.hpMax, 'hpmax', String(car.maxHp));
    this.hpNum.parentElement!.classList.toggle('low', hp < car.maxHp * 0.35);
    this.heat.style.width = `${car.heat * 100}%`;
    this.heat.classList.toggle('hot', car.overheated);
    this.set(this.heatTxt, 'heat', car.overheated ? 'überhitzt!' : car.heat > 0.6 ? 'heiß' : car.heat > 0.25 ? 'warm' : 'kalt');
    this.turbo.style.width = `${car.turbo * 100}%`;
    this.set(this.turboNum, 'turbo', `${save.nitro} ×`);
    this.turboNum.parentElement!.classList.toggle('low', save.nitro === 0 && car.turbo <= 0);
    // Nanobot-Reparatur: arbeitet → pulsiert, danach füllt sich der Balken bis zur nächsten Bereitschaft
    this.repair.style.width = `${(car.repairT > 0 ? 1 : 1 - car.repairCd / REPAIR_COOLDOWN) * 100}%`;
    this.repair.classList.toggle('busy', car.repairT > 0);
    this.repair.classList.toggle('ready', car.repairT <= 0 && car.repairCd <= 0);
    this.set(this.repairNum, 'repair', car.repairT > 0 ? 'flickt …' : car.repairCd > 0 ? `${Math.ceil(car.repairCd)} s` : 'bereit');
    this.set(this.speedEl, 'speed', String(Math.round(car.speed * 3.6)));
    if (this.speedEl.nextElementSibling) this.set(this.speedEl.nextElementSibling as HTMLElement, 'gear', `km/h · ${car.gear + 1}. Gang`);
    this.set(this.carname, 'car', car.def.name.toUpperCase());
    const wi = car.weapon ? WEAPONS.findIndex((w) => w.id === car.weapon) : -1;
    this.set(this.weapon, 'weapon', car.weapon ? `${wi + 1} · ${weaponDef(car.weapon).name}` : 'keine (B = Shop)');
    let t = '–', cls = '';
    if (car.weapon) {
      const a = activeAmmo(save.ammo, car.weapon, save.ammoSel);
      if (a) { t = `${ammoDef(a).short}: ${ammoOf(save.ammo, car.weapon)[a]}`; cls = a === 'elite' ? 'elite' : ''; }
      else { t = 'leer! (B = Shop)'; cls = 'empty'; }
    }
    const g = `Rauch ${save.grenades.rauch} · Blend ${save.grenades.blend} · Minen ${save.grenades.mine}`;
    const src = car.weapon && cls !== 'empty' ? this.thumbs?.items[`ammo_${weaponDef(car.weapon).kind}_${cls === 'elite' ? 'elite' : 'standard'}`] ?? '' : '';
    if (t + cls + g + src !== this.ammoTxt) {
      this.ammoTxt = t + cls + g + src;
      this.ammo.textContent = t; this.ammo.className = cls;
      this.nades.textContent = g;
      if (src && this.ammoImg.getAttribute('src') !== src) this.ammoImg.src = src;
      this.ammoImg.className = src ? `on ${cls}` : '';
    }
    if (this.qbuyOpen) this.quickBuy(save);
  }

  /** Schnellkauf auf- oder zuklappen */
  toggleQuickBuy(save: SaveData, on = !this.qbuyOpen) {
    this.qbuyOpen = on;
    this.qbuy.classList.toggle('on', on);
    this.qbuyBtn.classList.toggle('on', on);
    this.qbuyKey = '';
    if (on) this.quickBuy(save);
  }

  /** Inhalt des Schnellkaufs; wird nur neu gebaut, wenn sich Geld oder Vorrat geändert hat */
  quickBuy(save: SaveData) {
    const key = JSON.stringify([save.silber, save.gold, save.ammo, save.grenades, save.nitro, save.owned, save.equipped]);
    if (key === this.qbuyKey) return;
    this.qbuyKey = key;
    const coin = (cur: 'silber' | 'gold', n: number) => `<span class="coin ${cur}">${n}</span>`;
    const btn = (data: string, label: string, cur: 'silber' | 'gold', price: number) =>
      `<button ${data} class="${cur === 'gold' ? 'g' : ''}" ${(cur === 'gold' ? save.gold : save.silber) >= price ? '' : 'disabled'}>${label} · ${coin(cur, price)}</button>`;
    const curKind = save.equipped ? weaponDef(save.equipped).kind : null;
    const kinds = WEAPON_KINDS.filter((w) => WEAPONS.some((x) => x.kind === w.kind && save.owned.includes(x.id)));
    const ammo = kinds.map((w) => {
      const s = save.ammo[w.kind];
      return `<div class="qrow ${w.kind === curKind ? 'cur' : ''}"><span class="qname">${w.name}<small>${s.standard} Silber · ${s.elite} Gold</small></span>
        ${btn(`data-qammo="${w.id}:standard"`, `+${w.pack}`, 'silber', w.ammoPrice)}${btn(`data-qammo="${w.id}:elite"`, `+${w.pack}`, 'gold', w.elitePrice)}</div>`;
    }).join('') || '<div class="qnone">Noch keine Waffe gekauft (B = Shop).</div>';
    const nades = GRENADES.map((g) => `<div class="qrow"><span class="qname">${g.name} (${g.key})<small>${save.grenades[g.id]} auf Lager</small></span>
        ${btn(`data-qnade="${g.id}"`, `+${g.pack}`, g.currency, g.price)}</div>`).join('');
    const nitro = `<div class="qrow"><span class="qname">Nitro (F)<small>${save.nitro} auf Lager</small></span>
        ${NITRO_PACKS.map((pk, i) => btn(`data-qnitro="${i}"`, `+${pk.n}`, 'gold', pk.gold)).join('')}</div>`;
    this.qbuy.innerHTML = `<div class="qhead"><i>Schnellkauf</i><span class="qmoney">${coin('silber', save.silber)}${coin('gold', save.gold)}</span>
        <button class="qx" data-qclose title="Schließen">×</button></div>
      <h5>Munition · <span style="color:#ffd23a">Gold = 3-facher Schaden</span></h5>${ammo}
      <h5>Granaten</h5>${nades}<h5 class="gold">Nitro</h5>${nitro}`;
  }

  /** Oben rechts: nächster Turm, der dich erreichen kann, oder nächster Mitspieler in der Nähe */
  target(p: Car, towers: Tower[], remotes: Iterable<RemoteCar>) {
    let best = Infinity, name = '', frac = 0;
    if (p.alive) {
      for (const t of towers) {
        if (!t.alive) continue;
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        if (d < t.def.range + 15 && d < best) {
          best = d; frac = t.hp / t.def.hp;
          name = `${t.kind === 'stark' ? 'Goldturm' : t.kind === 'feuer' ? 'Feuerturm' : 'Wachturm'} · ${Math.max(0, Math.ceil(t.hp))} / ${t.def.hp}`;
        }
      }
      for (const r of remotes) {
        const c = r.car;
        if (!c.alive) continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < 90 && d < best) { best = d; frac = c.hp / c.maxHp; name = `${r.name} · ${Math.max(0, Math.ceil(c.hp))} / ${c.maxHp}`; }
      }
    }
    this.set(this.tName, 'target', name || 'kein Ziel in Reichweite');
    this.tName.classList.toggle('none', !name);
    this.tHp.style.width = `${name ? Math.max(0, frac) * 100 : 0}%`;
  }

  private onlineEl: HTMLElement | null = null;
  private onlineTxt = '';
  /** Mehrspieler-Anzeige oben rechts */
  online(connected: boolean, count: number, max: number, full: boolean) {
    if (!this.onlineEl) {
      this.onlineEl = document.createElement('span');
      this.onlineEl.className = 'tw online';
      this.onlineEl.innerHTML = '<i>Spieler</i><b></b>';
      document.getElementById('top')!.appendChild(this.onlineEl);
    }
    const t = full ? `voll (${max})` : connected ? `${count}/${max}` : 'offline';
    if (t !== this.onlineTxt) { this.onlineTxt = t; this.onlineEl.lastElementChild!.textContent = t; this.onlineEl.classList.toggle('off', !connected); }
  }

  wallet(save: SaveData, sessionTowers: number, crates: number, total: number) {
    this.crates.textContent = `${crates}/${total}`;
    this.silber.textContent = String(save.silber);
    this.gold.textContent = String(save.gold);
    this.towers.textContent = String(sessionTowers);
  }

  // ---------- Level und Rangliste ----------
  private lvlBox = (() => {
    const s = document.createElement('span');
    s.className = 'tw lvl';
    s.innerHTML = '<i>Level</i><b>1</b><em class="xpbar"><u></u></em>';
    $('top').appendChild(s);
    return s;
  })();
  private lvlShown = '';
  level(xp: number) {
    const { level, into, need } = levelOf(xp);
    const key = `${level}:${into}`;
    if (key === this.lvlShown) return;
    this.lvlShown = key;
    this.lvlBox.querySelector('b')!.textContent = String(level);
    (this.lvlBox.querySelector('u') as HTMLElement).style.width = `${Math.round((into / need) * 100)}%`;
    this.lvlBox.title = `${into} / ${need} EP bis Level ${level + 1}`;
  }

  private rankEl = (() => {
    const d = document.createElement('div');
    d.id = 'ranks';
    d.className = 'steel';
    $('hud').appendChild(d);
    return d;
  })();
  rankVisible = true;
  /** Radar-Reichweite in Metern bis zum Rand */
  radarRange = 170;
  /** Rangliste dieser Sitzung (Lobby): Punkte = Abschüsse ×100 + Türme ×50 + Kisten ×10 − Tode ×25 */
  ranks(rows: { name: string; lv: number; k: number; t: number; c: number; d: number; me?: boolean; npc?: boolean }[]) {
    this.rankEl.style.display = this.rankVisible ? 'block' : 'none';
    if (!this.rankVisible) return;
    const pts = (r: typeof rows[0]) => Math.max(0, r.k * 100 + r.t * 50 + r.c * 10 - r.d * 25);
    rows.sort((a, b) => pts(b) - pts(a));
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
    const html = `<i>Rangliste dieser Runde <small>(Tab)</small></i><table>
      <tr><th></th><th>Name</th><th title="Level">Lv</th><th title="Abschüsse">⚔</th><th title="Türme">♜</th><th title="Kisten">▣</th><th>Punkte</th></tr>
      ${rows.slice(0, 10).map((r, i) => `<tr class="${r.me ? 'me' : ''}${r.npc ? ' npc' : ''}"><td>${i + 1}.</td><td>${esc(r.name)}</td><td>${r.npc ? '–' : r.lv}</td><td>${r.k}</td><td>${r.t}</td><td>${r.c}</td><td><b>${pts(r)}</b></td></tr>`).join('')}
    </table>`;
    if (html !== this.rankEl.innerHTML) this.rankEl.innerHTML = html;
  }

  private rewardsEl = $('rewards');
  private topEl = $('top');
  /**
   * Deutlich sichtbares Belohnungs-Banner oben unter der Geldanzeige.
   * Mehrere Belohnungen kurz hintereinander werden untereinander gestapelt (max. 4),
   * die passende Münzanzeige oben leuchtet kurz auf.
   */
  reward(silber: number, gold: number, source: string) {
    if (silber <= 0 && gold <= 0) return;
    const el = document.createElement('div');
    el.className = gold > 0 ? 'reward goldy' : 'reward';
    const parts: string[] = [];
    if (silber > 0) parts.push(`<span class="coin silber"><b>+${silber}</b> Silber</span>`);
    if (gold > 0) parts.push(`<span class="coin gold"><b>+${gold}</b> Gold</span>`);
    el.innerHTML = `<small>${source}</small>${parts.join('')}`;
    this.rewardsEl.prepend(el);
    while (this.rewardsEl.children.length > 4) this.rewardsEl.lastElementChild!.remove();
    setTimeout(() => el.remove(), 3200);
    const flash = (node: HTMLElement | null, cls: string) => {
      if (!node) return;
      node.classList.remove(cls);
      void node.offsetWidth; // Animation neu starten
      node.classList.add(cls);
    };
    if (silber > 0) flash($('silberBox'), 'bump');
    if (gold > 0) flash($('goldBox'), 'bump');
    flash(this.topEl, gold > 0 ? 'glowGold' : 'glow');
  }

  fritz(text: string, sec = 3.5) {
    this.fritzEl.textContent = text;
    this.fritzEl.title = text;
    // Animation neu starten, damit jede neue Meldung kurz aufblitzt
    this.fritzEl.classList.remove('on'); void this.fritzEl.offsetWidth;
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
      if (this.fritzT <= 0) { this.fritzEl.classList.remove('on'); this.fritzEl.textContent = 'Kein Funkspruch'; }
    }
  }

  private sweep = 0;
  /** Rundes Radar: du in der Mitte, Fahrtrichtung zeigt nach oben */
  minimap(p: Car, towers: Tower[], crates: { x: number; z: number; taken: boolean }[], remotes: Iterable<RemoteCar>, dt: number) {
    const g = this.map;
    const W = 190, R = W / 2, RANGE = this.radarRange; // Meter bis zum Rand
    const s = (R - 6) / RANGE;
    this.sweep = (this.sweep + dt * 2.4) % (Math.PI * 2);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
    const bg = g.createRadialGradient(R, R, 10, R, R, R);
    bg.addColorStop(0, '#16261c'); bg.addColorStop(1, '#070d09');
    g.fillStyle = bg; g.fillRect(0, 0, W, W);
    // Gitter: Ringe und Speichen
    g.strokeStyle = 'rgba(110, 200, 130, 0.22)'; g.lineWidth = 1;
    for (const f of [0.25, 0.5, 0.75]) { g.beginPath(); g.arc(R, R, R * f, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(R, R); g.lineTo(R + Math.cos(a) * R, R + Math.sin(a) * R); g.stroke();
    }
    // Abtaststrahl mit Nachleuchten
    for (let i = 0; i < 14; i++) {
      const a0 = this.sweep - i * 0.045;
      g.fillStyle = `rgba(120, 230, 140, ${0.16 * (1 - i / 14)})`;
      g.beginPath(); g.moveTo(R, R); g.arc(R, R, R, a0 - 0.05, a0); g.closePath(); g.fill();
    }
    // Welt so drehen, dass die Fahrtrichtung oben ist
    g.translate(R, R);
    g.rotate(p.heading - Math.PI);
    const inR = (dx: number, dz: number, pad = 0) => dx * dx + dz * dz < ((RANGE + pad) ** 2);
    for (const t of towers) {
      if (!t.alive) continue;
      const dx = t.x - p.x, dz = t.z - p.z;
      if (!inR(dx, dz, t.def.range)) continue;
      g.strokeStyle = 'rgba(255, 80, 60, 0.35)';
      g.beginPath(); g.arc(dx * s, dz * s, t.def.range * s, 0, Math.PI * 2); g.stroke();
      g.fillStyle = t.kind === 'stark' ? '#ffcc33' : t.kind === 'feuer' ? '#ff7a2a' : '#ff4a3a';
      g.fillRect(dx * s - 3.5, dz * s - 3.5, 7, 7);
    }
    g.fillStyle = '#fff2a0';
    for (const c of crates) {
      if (c.taken) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      if (!inR(dx, dz)) continue;
      g.beginPath(); g.arc(dx * s, dz * s, 2.2, 0, Math.PI * 2); g.fill();
    }
    for (const r of remotes) {
      const c = r.car;
      if (!c.alive) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      if (!inR(dx, dz)) continue;
      g.fillStyle = '#' + c.color.toString(16).padStart(6, '0');
      g.strokeStyle = '#000'; g.lineWidth = 1;
      g.beginPath(); g.arc(dx * s, dz * s, 3.6, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.restore();
    // eigenes Auto: grüner Pfeil in der Mitte
    if (p.alive) {
      g.fillStyle = '#7dff8a'; g.strokeStyle = '#04210b'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(R, R - 8); g.lineTo(R + 5.5, R + 6); g.lineTo(R, R + 3); g.lineTo(R - 5.5, R + 6); g.closePath();
      g.fill(); g.stroke();
    }
  }

  showStart() {
    this.overlay.innerHTML = `
      <div class="paper"><div class="tape"></div><div class="stamp">PROTOTYP 0.5</div>
        <h1>CHAOTEN CARS</h1>
        <h2>Glutkessel – eine zerbombte Dünenwüste voller Wachtürme</h2>
        <div class="goal">
          <div><b>🎯 Ziel</b>Türme zerstören → Silber und Gold</div>
          <div><b>📦 Kisten</b>drüberfahren → Silber</div>
          <div><b>🛒 Shop (B)</b>bessere Waffen, Autos, Tuning</div>
        </div>
        ${isTouchDevice() ? `
        <table class="keys">
          <tr><td>Links wischen</td><td>Lenken</td></tr>
          <tr><td>GAS · BREMSE</td><td>Fahren · Bremsen und rückwärts</td></tr>
          <tr><td>FEUER</td><td>Schießen (zielt automatisch)</td></tr>
          <tr><td>Rechts wischen</td><td>Selbst zielen</td></tr>
          <tr><td>Kleine Knöpfe</td><td>Nitro, Sprung, Drift, Reparatur, Waffe, Granaten</td></tr>
          <tr><td>Shop · ☰</td><td>Shop · Menü</td></tr>
        </table>` : `
        <table class="keys">
          <tr><td>W A S D</td><td>Fahren</td></tr>
          <tr><td>Maus · Linksklick</td><td>Zielen · Schießen</td></tr>
          <tr><td>Leertaste · Shift</td><td>Springen · Driften</td></tr>
          <tr><td>F · R</td><td>Nitro · Reparatur</td></tr>
          <tr><td>1 – 4 · T</td><td>Waffe · Munition wechseln</td></tr>
          <tr><td>G · Q · X</td><td>Rauch · Blendgranate · Mine</td></tr>
          <tr><td>B · Esc</td><td>Shop · Menü</td></tr>
        </table>
        <details class="padhelp"><summary>Alle Tasten und Controller</summary>
        <table class="keys">
          <tr><td>V</td><td>Kamera: hinter dem Auto / von oben</td></tr>
          <tr><td>Enter</td><td>Chat</td></tr>
          <tr><td>H · M · N</td><td>Hupe · Ton aus · Neustart</td></tr>
        </table>
        <table class="keys padkeys">
          <tr><td>RT · LT</td><td>Gas · Bremse</td></tr>
          <tr><td>Linker / rechter Stick</td><td>Lenken / Zielen</td></tr>
          <tr><td>RB · LB</td><td>Schießen · Nitro</td></tr>
          <tr><td>A · B</td><td>Springen · Driften</td></tr>
          <tr><td>X · Y</td><td>Reparatur · Munition</td></tr>
          <tr><td>Steuerkreuz</td><td>Waffe (◀ ▶) · Granaten (▲ ▼)</td></tr>
          <tr><td>Start · Back</td><td>Menü · Shop</td></tr>
        </table></details>`}
        <div class="tip">Du startest mit der <b>Standart Knarre</b>. Rostige Tanklager gehen mit einer riesigen Explosion hoch!</div>
        <div class="namerow">Dein Name: <input id="pname" maxlength="16" placeholder="Fahrer" value="${(localStorage.getItem('sonnenhain.spielername') || localStorage.getItem('blechbrand-name') || '').replace(/["<>&]/g, '')}"> <span class="hint">Mitspieler sehen ihn über deinem Auto, wenn sie dich sehen können.</span></div>
        ${isApp() ? `<div class="namerow">Server (PC): <input id="psrv" maxlength="40" value="${appServer().replace(/"/g, '')}"> <span class="hint">Adresse deines PCs im WLAN, z. B. 192.168.178.24:8787</span></div>` : ''}
        <div class="go">${isTouchDevice() ? "Antippen zum Losfahren!" : "Klicken zum Losfahren! (Controller: A)"}</div>
      </div>`;
    this.overlay.classList.remove('page', 'menu');
    this.overlay.classList.add('on');
  }

  /** Esc-Menü mit Weiterspielen, Optionen, Freunden und Verlassen */
  showMenu(page: MenuPage, st: Settings, waitKey: KeyAction | null = null) {
    let body = '';
    const slider = (key: string, label: string, v: number, min = 0, max = 100, unit = ' %') =>
      `<label class="opt"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${v}" data-set="${key}"><output>${v}${unit}</output></label>`;
    const choice = (key: string, label: string, cur: string, opts: string[]) =>
      `<div class="opt"><span>${label}</span><div class="seg">${opts.map((o) => `<button data-choose="${key}" data-val="${o}" class="${o === cur ? 'on' : ''}">${o}</button>`).join('')}</div></div>`;
    const toggle = (key: string, label: string, on: boolean) =>
      `<div class="opt"><span>${label}</span><div class="seg"><button data-choose="${key}" data-val="an" class="${on ? 'on' : ''}">an</button><button data-choose="${key}" data-val="aus" class="${on ? '' : 'on'}">aus</button></div></div>`;
    if (page === 'main') {
      body = `
        <div class="menu-list">
          <button data-menu="weiter" class="big">Weiterspielen</button>
          <button data-menu="garage">Meine Garage</button>
          <button data-menu="optionen">Optionen</button>
          <button data-menu="steuerung">Steuerung</button>
          <button data-menu="freunde">Freunde</button>
          <button data-menu="verlassen" class="danger">Verlassen</button>
        </div>`;
    } else if (page === 'steuerung') {
      const rows = (Object.keys(KEY_ACTIONS) as KeyAction[]).map((a) =>
        `<div class="opt keyrow"><span>${KEY_ACTIONS[a]}</span><button data-bind="${a}" class="${waitKey === a ? 'wait' : ''}">${waitKey === a ? 'Taste drücken … (Esc = abbrechen)' : keyName(st.keys[a])}</button></div>`).join('');
      body = `
        <div class="opt-cols">
          <section><h3>Tastatur</h3>
            <p class="muted">Auf eine Taste klicken (oder mit dem Controller A drücken), dann die neue Taste drücken. Pfeiltasten fahren immer mit.</p>
            ${rows}
          </section>
          <section><h3>Controller</h3>
            ${slider('aimSens', 'Zielempfindlichkeit', st.aimSens, 50, 150)}
            ${slider('deadzone', 'Totzone der Sticks', st.deadzone, 8, 35)}
            ${toggle('invertY', 'Zielen hoch/runter umkehren', st.invertY)}
            ${toggle('rumble', 'Vibration', st.rumble)}
            <h3>Fahren</h3>
            ${choice('physik', 'Fahrphysik', st.physik, ['neu', 'alt'])}
            ${choice('schaden', 'Schaden aufs Fahren', st.schaden, ['aus', 'leicht', 'voll'])}
            <h3>Kamera und Anzeige</h3>
            ${slider('camDist', 'Kameraabstand', st.camDist, 70, 150)}
            ${choice('radar', 'Radar-Reichweite', st.radar, ['nah', 'mittel', 'weit'])}
            ${toggle('ranks', 'Rangliste anzeigen', st.ranks)}
            <h3>Hilfe</h3>
            <div class="menu-row"><button data-menu="hilfe">Steuerungsübersicht</button><button data-menu="tutorial">Einführung starten</button></div>
          </section>
        </div>
        <div class="menu-foot"><button data-menu="zurueck">Zurück</button><button class="ghost" data-menu="tasten-standard">Standard-Tasten</button></div>`;
    } else if (page === 'hilfe') {
      const k = (a: KeyAction) => keyName(st.keys[a]);
      body = `
        <div class="opt-cols help">
          <section><h3>Tastatur und Maus</h3><table class="keys">
            <tr><td>${k('vor')} ${k('links')} ${k('zurueck')} ${k('rechts')} / Pfeile</td><td>Fahren und lenken</td></tr>
            <tr><td>Maus · linke Taste</td><td>Zielen · Schießen</td></tr>
            <tr><td>1 – 4</td><td>Waffe wechseln</td></tr>
            <tr><td>${k('munition')}</td><td>Munition wechseln</td></tr>
            <tr><td>${k('rauch')} · ${k('blend')} · ${k('mine')}</td><td>Rauchgranate · Blendgranate · Mine</td></tr>
            <tr><td>${k('sprung')} · ${k('drift')}</td><td>Springen · Handbremse</td></tr>
            <tr><td>${k('nitro')} · ${k('reparatur')}</td><td>Nitro · Reparatur</td></tr>
            <tr><td>${k('shop')} · ${k('kamera')} · ${k('hupe')}</td><td>Shop · Kamera · Hupe</td></tr>
            <tr><td>${k('rangliste')} · Enter · Esc</td><td>Rangliste · Chat · Menü</td></tr>
          </table></section>
          <section><h3>Controller</h3><table class="keys">
            <tr><td>RT · LT</td><td>Gas · Bremse / Rückwärts</td></tr>
            <tr><td>Linker · rechter Stick</td><td>Lenken · Zielen</td></tr>
            <tr><td>RB · LB</td><td>Schießen · Nitro</td></tr>
            <tr><td>A · B</td><td>Springen · Handbremse</td></tr>
            <tr><td>X · Y</td><td>Reparatur · Munition</td></tr>
            <tr><td>Kreuz ◀ ▶ · ▲ ▼</td><td>Waffe · Rauch- / Blendgranate</td></tr>
            <tr><td>Sticks drücken</td><td>Mine (links) · Kamera (rechts)</td></tr>
            <tr><td>Start · Back</td><td>Menü · Shop</td></tr>
          </table></section>
        </div>
        <div class="menu-foot"><button data-menu="steuerung">Zurück</button></div>`;
    } else if (page === 'optionen') {
      body = `
        <div class="opt-cols">
          <section><h3>Audio</h3>
            ${slider('master', 'Gesamtlautstärke', st.master)}
            ${slider('engine', 'Motor', st.engine)}
            ${slider('effects', 'Waffen und Explosionen', st.effects)}
            ${slider('ambient', 'Umgebung (Wind, Feuer …)', st.ambient)}
          </section>
          <section><h3>Bild</h3>
            ${choice('quality', 'Auflösung', st.quality, ['niedrig', 'mittel', 'hoch'])}
            ${toggle('shadows', 'Schatten', st.shadows)}
            ${choice('sight', 'Sichtweite', st.sight, ['nah', 'mittel', 'weit'])}
            ${slider('fov', 'Sichtfeld', st.fov, 40, 80, '°')}
            ${toggle('shake', 'Kamerawackeln', st.shake)}
          </section>
        </div>
        <div class="menu-foot"><button data-menu="zurueck">Zurück</button><button class="ghost" data-menu="standard">Standard wiederherstellen</button></div>`;
    } else {
      body = `
        <div class="friends">
          <p><b>Freunde kommen mit dem Mehrspieler.</b></p>
          <p>Hier wirst du später Freunde hinzufügen, sehen wer gerade online ist und sie direkt in deine Arena einladen.
          Dafür braucht Chaoten Cars noch einen Spielserver, Spielerkonten und den Mehrspielermodus. Bis dahin fährst du allein gegen die Türme.</p>
          <div class="friend-box"><input placeholder="Spielername eingeben" disabled><button disabled>Hinzufügen</button></div>
          <p class="muted">Noch keine Freunde.</p>
        </div>
        <div class="menu-foot"><button data-menu="zurueck">Zurück</button></div>`;
    }
    const title = page === 'main' ? 'PAUSE' : page === 'optionen' ? 'OPTIONEN' : page === 'steuerung' ? 'STEUERUNG' : page === 'hilfe' ? 'STEUERUNGSÜBERSICHT' : 'FREUNDE';
    this.overlay.innerHTML = `<div class="menupage"><div class="title">${title}</div>${body}</div>`;
    this.overlay.classList.add('on', 'page', 'menu');
  }

  /** Eigene Shop-Seite mit den Reitern Autos, Waffen und Munition */
  showShop(save: SaveData, tab: ShopTab, thumbs: Thumbs) {
    const coin = (cur: 'silber' | 'gold', n: number) => `<span class="coin ${cur}">${n} ${cur === 'gold' ? 'Gold' : 'Silber'}</span>`;
    const pic = (url?: string) => url ? `<img src="${url}" alt="">` : '<div class="thumbwait">Bild wird gebaut…</div>';
    const bar = (label: string, n: number) => `<div class="stat"><span>${label}</span><i><b style="width:${n * 20}%"></b></i></div>`;
    let cards = '';
    const platesBlock = () => {
      const pl = save.plates, total = pl.silber + pl.gold;
      const pct = (x: number) => Math.round(x * 100);
      return `<h3 class="nade-head">PANZERPLATTEN</h3>
        <div class="ammo-intro plate-sum">Angeschraubt: <b>${total} / ${MAX_PLATES}</b> Platten · <b>+${plateHp(pl)}</b> Panzerung ·
          <b>${pct(plateLoad(pl))} %</b> schwerer · Höchsttempo <b>−${pct(1 - plateSpeedMul(pl))} %</b> · Beschleunigung <b>−${pct(1 - plateAccelMul(pl))} %</b>
          <small>Die Platten gelten für jedes Auto. Abbauen gibt die Hälfte des Preises zurück.</small></div>` + PLATES.map((d) => {
        const afford = (d.currency === 'gold' ? save.gold : save.silber) >= d.price;
        const back = Math.floor(d.price / 2);
        return `<div class="card nade-card plate ${d.id}">
          ${thumbs.items[`plate_${d.id}`] ? pic(thumbs.items[`plate_${d.id}`]) : `<div class="nade-pic plate-pic ${d.id}"><i></i></div>`}
          <div class="body"><h4>${d.name} <small>${d.currency === 'gold' ? 'Gold' : 'Silber'}</small></h4><p>${d.desc}</p>
            <p class="carfacts">+${d.hp} Panzerung · ${Math.round(d.weight * 1000) / 10} % schwerer je Platte</p>
            <div class="buy"><span class="price"><span class="have">${pl[d.id]}</span> angeschraubt</span>
            <span class="packs"><button data-dropplate="${d.id}" ${pl[d.id] > 0 ? '' : 'disabled'}>Abbauen${back > 0 ? ` (+${back})` : ''}</button>
            <button data-buyplate="${d.id}" ${afford && total < MAX_PLATES ? '' : 'disabled'}>+1 · ${coin(d.currency, d.price)}</button></span></div></div></div>`;
      }).join('');
    };
    if (tab === 'garage') {
      const v = VEHICLES.find((x) => x.id === save.vehicle)!;
      const t = { ...emptyTune(), ...save.tuning[save.vehicle] };
      const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
      const pl = save.plates, st = save.plateStore;
      const m = tuneMul(t);
      const pct = (x: number) => `${x >= 1 ? '+' : '−'}${Math.round(Math.abs(x - 1) * 100)} %`;
      const cars = save.ownedCars.map((id) => { const c = VEHICLES.find((x) => x.id === id)!; return `<button data-car="${id}" class="gchip ${id === save.vehicle ? 'on' : ''}">${c.name}</button>`; }).join('');
      const weps = `<button data-equip="" class="gchip ${save.equipped === null ? 'on' : ''}">keine</button>` +
        save.owned.map((id) => `<button data-equip="${id}" class="gchip ${save.equipped === id ? 'on' : ''}">${weaponDef(id).name}</button>`).join('') +
        (save.owned.length ? '' : '<small class="muted"> Noch keine Waffe gekauft.</small>');
      const tunes = TUNE_PARTS.map((pt) => {
        const max = ownedLevel(t, pt.id);
        const lv = [0, 1, 2, 3].filter((i) => i <= max).map((i) => `<button data-gtune="${pt.id}:${i}" class="gchip ${t[pt.id] === i ? 'on' : ''}">${i === 0 ? 'Serie' : `Stufe ${i}`}</button>`).join('');
        return `<div class="grow"><b>${pt.name}</b><span>${lv}${max < 3 ? ' <small class="muted">mehr im Reiter Tuning</small>' : ''}</span></div>`;
      }).join('');
      const paints = `<button data-paint="" class="swatch factory ${t.color === null ? 'on' : ''}">Werk</button>` +
        save.paints.map((c) => `<button data-paint="${c}" class="swatch own ${t.color === c ? 'on' : ''}" title="${PAINTS.find((p) => p.color === c)?.name ?? ''}" style="background:${hex(c)}"></button>`).join('');
      const decals = `<button data-decal="" class="decal ${t.decal === null ? 'on' : ''}">ohne</button>` +
        save.decals.map((id) => `<button data-decal="${id}" class="decal ${t.decal === id ? 'on' : ''}"><img src="${decalCanvas(id).toDataURL()}" alt=""><span>${DECALS.find((d) => d.id === id)!.name}</span></button>`).join('');
      const plates = PLATES.map((d) => `<div class="grow"><b>${d.name}</b><span>${pl[d.id]} angebaut · ${st[d.id]} im Lager
          <button data-gplate="${d.id}:aus" ${pl[d.id] > 0 ? '' : 'disabled'}>Einlagern</button>
          <button data-gplate="${d.id}:an" ${st[d.id] > 0 && pl.silber + pl.gold < MAX_PLATES ? '' : 'disabled'}>Anbauen</button></span></div>`).join('');
      const hp = v.maxHp + plateHp(pl);
      cards = `<div class="card garage-card"><div class="garage-view" id="garageview"></div>
          <div class="body"><h4>${v.name} <small>${v.klasse} · zum Drehen ziehen</small></h4>
          <div class="gstats">
            <span><i>Panzerung</i><b>${hp}</b></span>
            <span><i>Höchsttempo</i><b>${Math.round(v.maxSpeed * m.speed * plateSpeedMul(pl) * 3.6)} km/h</b></span>
            <span><i>Beschleunigung</i><b>${pct(m.accel * plateAccelMul(pl))}</b></span>
            <span><i>Grip</i><b>${pct(m.grip)}</b></span>
            <span><i>Sprung</i><b>${pct(m.jump)}</b></span>
            <span><i>Gewicht</i><b>+${Math.round(plateLoad(pl) * 100)} %</b></span>
          </div>
          <p class="muted">Im Lager: ${save.nitro} Nitro · ${save.grenades.rauch} Rauch · ${save.grenades.blend} Blend · ${save.grenades.mine} Minen</p></div></div>
        <div class="card garage-card"><div class="body">
          <h4>Fahrzeug</h4><div class="gchips">${cars}</div>
          <h4>Waffe</h4><div class="gchips">${weps}</div>
          <h4>Tuning <small>gekaufte Stufen frei wählbar</small></h4>${tunes}
          <h4>Panzerplatten <small>einlagern kostet nichts, anbauen auch nicht</small></h4>${plates}
          <h4>Lack <small>gekaufte Farben</small></h4><div class="swatches">${paints}</div>
          <h4>Aufkleber <small>gekaufte Aufkleber</small></h4><div class="decals">${decals}</div>${t.decal && t.decal !== 'streifen' ? `<div class="decalctl"><span>Aufkleber:</span>
            <button data-dmove="rot:-15" title="links drehen">⟲</button><button data-dmove="rot:15" title="rechts drehen">⟳</button>
            <button data-dmove="x:-0.15" title="nach hinten">◀</button><button data-dmove="x:0.15" title="nach vorn">▶</button>
            <button data-dmove="y:0.25" title="höher">▲</button><button data-dmove="y:-0.25" title="tiefer">▼</button>
            <button data-dmove="s:-0.1" title="kleiner">−</button><button data-dmove="s:0.1" title="größer">+</button>
            <button data-dmove="reset:0">zurücksetzen</button></div>` : ''}
        </div></div>`;
    } else if (tab === 'autos') {
      cards = VEHICLES.filter((v) => !v.npc).map((v) => {
        const owned = save.ownedCars.includes(v.id);
        const sel = save.vehicle === v.id;
        const afford = (v.currency === 'gold' ? save.gold : save.silber) >= v.price;
        const action = sel ? '<span class="tag">im Einsatz</span>'
          : owned ? `<button data-car="${v.id}">Fahren</button>`
          : `<button data-buycar="${v.id}" ${afford ? '' : 'disabled'}>Kaufen</button>`;
        const price = owned ? '<span class="owned">✓ in der Garage</span>' : v.price === 0 ? 'gratis' : coin(v.currency, v.price);
        return `<div class="card ${sel ? 'sel' : ''}">
          ${pic(thumbs.cars[v.id])}
          <div class="body"><h4>${v.name} <small>${v.klasse}</small></h4><p>${v.desc}</p>
            <p class="carfacts">${v.maxHp} Panzerung · ${v.gears} Gänge · bis ${Math.round(v.maxSpeed * 3.6)} km/h</p>
            ${bar('Tempo', v.stars.tempo)}${bar('Panzerung', v.stars.panzerung)}${bar('Masse', v.stars.masse)}${bar('Sprung', v.stars.sprung)}${bar('Nitro', v.stars.nitro)}
            <div class="buy"><span class="price">${price}</span>${action}</div></div></div>`;
      }).join('');
      cards += platesBlock();
    } else if (tab === 'tuning') {
      const v = VEHICLES.find((x) => x.id === save.vehicle)!;
      const t = { ...emptyTune(), ...save.tuning[save.vehicle] };
      const parts = TUNE_PARTS.map((pt) => {
        const lv = ownedLevel(t, pt.id), pr = TUNE_PRICE[lv];
        const afford = pr && (pr.currency === 'gold' ? save.gold : save.silber) >= pr.n;
        const pips = [0, 1, 2].map((i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
        return `<div class="tune-row"><div class="tname"><b>${pt.name}</b><small>${pt.desc}</small>
            <small class="tlvl">${lv ? `Stufe ${lv}: ${pt.levels[lv - 1]}` : 'Serie'}</small></div>
          <span class="pips">${pips}</span>
          ${pr ? `<button data-tunepart="${pt.id}" ${afford ? '' : 'disabled'}>Stufe ${lv + 1} · ${coin(pr.currency, pr.n)}</button>` : '<span class="tag">voll ausgebaut</span>'}</div>`;
      }).join('');
      const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
      const paints = `<button data-paint="" class="swatch factory ${t.color === null ? 'on' : ''}" title="Werkslack">Werk</button>` +
        PAINTS.map((p) => { const own = save.paints.includes(p.color); return `<button data-paint="${p.color}" class="swatch ${t.color === p.color ? 'on' : ''} ${own ? 'own' : ''}" title="${p.name}${own ? ' (gekauft)' : ''}" style="background:${hex(p.color)}" ${!own && save.silber < PAINT_PRICE ? 'disabled' : ''}></button>`; }).join('');
      const decals = `<button data-decal="" class="decal ${t.decal === null ? 'on' : ''}">ohne</button>` +
        DECALS.map((d) => { const own = save.decals.includes(d.id); return `<button data-decal="${d.id}" class="decal ${t.decal === d.id ? 'on' : ''}" ${!own && save.silber < DECAL_PRICE ? 'disabled' : ''}><img src="${decalCanvas(d.id).toDataURL()}" alt=""><span>${d.name}${own ? ' ✓' : ''}</span></button>`; }).join('');
      cards = `<div class="card tune-card">${pic(thumbs.cars[v.id])}
          <div class="body"><h4>${v.name} <small>Tuning gilt nur für dieses Auto</small></h4>${parts}</div></div>
        <div class="card tune-card"><div class="body"><h4>Lackierung <small>je ${coin('silber', PAINT_PRICE)}</small></h4>
          <div class="swatches">${paints}</div>
          <h4>Aufkleber <small>je ${coin('silber', DECAL_PRICE)}</small></h4>
          <div class="decals">${decals}</div>
          ${t.decal && t.decal !== 'streifen' ? `<div class="decalctl"><span>Aufkleber:</span>
            <button data-dmove="rot:-15" title="links drehen">⟲</button><button data-dmove="rot:15" title="rechts drehen">⟳</button>
            <button data-dmove="x:-0.15" title="nach hinten">◀</button><button data-dmove="x:0.15" title="nach vorn">▶</button>
            <button data-dmove="y:0.25" title="höher">▲</button><button data-dmove="y:-0.25" title="tiefer">▼</button>
            <button data-dmove="s:-0.1" title="kleiner">−</button><button data-dmove="s:0.1" title="größer">+</button>
            <button data-dmove="reset:0">zurücksetzen</button></div>` : ''}
          <p class="muted">Einmal gekaufte Farben und Aufkleber (✓) kannst du jederzeit gratis wechseln, auch in „Meine Garage“. Bei 10 Gold-Platten glänzt das Auto immer golden.</p></div></div>`;
      cards += platesBlock();
    } else if (tab === 'munition') {
      const sorts = AMMO.map((a) => `<button data-ammosel="${a.id}" class="${save.ammoSel === a.id ? 'on' : ''}">${a.short}</button>`).join('');
      cards = `<div class="ammo-intro">Jede Waffe braucht Munition. Es gibt sie in zwei Ausführungen: normale <b>Silber-Munition</b> und weiter unten die viel stärkere <b>Gold-Munition (Elite)</b>.
        Verschossen wird die gewählte Sorte, ist sie leer, die andere. Wechseln im Spiel mit <b>T</b>.
        <div class="ammo-sel">Gewählte Sorte: ${sorts}</div></div>`;
      for (const a of AMMO) {
        const elite = a.id === 'elite';
        cards += `<h3 class="nade-head ${elite ? 'elite-head' : ''}">${elite ? 'GOLD-MUNITION · ELITE' : 'SILBER-MUNITION'}</h3>`;
        cards += WEAPON_KINDS.map((w) => {
          const owned = WEAPONS.some((x) => x.kind === w.kind && save.owned.includes(x.id));
          const price = ammoPrice(w, a.id);
          const afford = (a.currency === 'gold' ? save.gold : save.silber) >= price;
          return `<div class="card ammo-card ${elite ? 'elite' : ''}">
            ${pic(thumbs.items[`ammo_${w.kind}_${elite ? 'elite' : 'standard'}`] ?? thumbs.weapons[w.id])}
            <div class="body"><h4>${w.name} <small>${w.unit} · für Silber- und Gold-Version</small></h4>
              ${owned ? '' : '<p class="muted">Erst die Waffe kaufen, dann gibt es Munition dafür.</p>'}
              <div class="ammo-row ${a.id}"><span class="aname">${a.short}<small>${a.desc}</small></span>
                <span class="have">${save.ammo[w.kind][a.id]}</span>
                <button data-buyammo="${w.id}:${a.id}" ${owned && afford ? '' : 'disabled'}>+${w.pack} · ${coin(a.currency, price)}</button></div></div></div>`;
        }).join('');
      }
      cards += `<h3 class="nade-head">GRANATEN</h3>` + GRENADES.map((g) => {
        const afford = (g.currency === 'gold' ? save.gold : save.silber) >= g.price;
        return `<div class="card nade-card ${g.id}">
          ${thumbs.items[g.id] ? pic(thumbs.items[g.id]) : '<div class="nade-pic"><i></i></div>'}
          <div class="body"><h4>${g.name} <small>Taste ${g.key}</small></h4><p>${g.desc}</p>
            <div class="buy"><span class="price"><span class="have">${save.grenades[g.id]}</span> auf Lager</span>
            <button data-buynade="${g.id}" ${afford ? '' : 'disabled'}>+${g.pack} · ${coin(g.currency, g.price)}</button></div></div></div>`;
      }).join('');
      cards += `<h3 class="nade-head">NITRO</h3><div class="card nade-card nitro">
          ${thumbs.items.nitro ? pic(thumbs.items.nitro) : '<div class="nade-pic"><i></i></div>'}
          <div class="body"><h4>Nitro-Schub <small>Taste F</small></h4><p>Jeder Druck auf F zündet einen Schub: kurzer Tritt nach vorn, danach Vollgas mit mehr Kraft und Höchsttempo. Wie lange und wie stark, hängt vom Auto ab. Nitro gibt es nur für Gold.</p>
            <div class="buy"><span class="price"><span class="have">${save.nitro}</span> auf Lager</span>
            <span class="packs">${NITRO_PACKS.map((pk, i) => `<button data-buynitro="${i}" ${save.gold >= pk.gold ? '' : 'disabled'}>+${pk.n} · ${coin('gold', pk.gold)}</button>`).join('')}</span></div></div></div>`;
    } else {
      cards = WEAPONS.map((w, i) => {
        const owned = save.owned.includes(w.id);
        const equipped = save.equipped === w.id;
        const afford = (w.currency === 'gold' ? save.gold : save.silber) >= w.price;
        const action = equipped ? '<span class="tag">ausgerüstet</span>'
          : owned ? `<button data-equip="${w.id}">Ausrüsten</button>`
          : `<button data-buy="${w.id}" ${afford ? '' : 'disabled'}>Kaufen</button>`;
        return `<div class="card ${equipped ? 'sel' : ''} ${w.tier === 'gold' ? 'goldver' : ''}">
          ${pic(thumbs.weapons[w.id])}
          <div class="body"><h4>${w.name} <small>Taste ${i + 1}</small></h4><p>${w.desc} Inklusive ${w.starter} ${w.unit} Silber-Munition.</p>
            ${bar('Schaden', w.power > 1 ? 5 : 2)}${bar('Feuerrate', Math.max(1, Math.min(5, Math.round(1.6 / w.cooldown))))}${bar('Hitze', Math.max(1, Math.min(5, Math.round(w.heat * 16))))}
            <div class="buy"><span class="price">${owned ? '<span class="owned">✓ gekauft</span>' : coin(w.currency, w.price)}</span>${action}</div></div></div>`;
      }).join('');
    }
    this.overlay.innerHTML = `
      <div class="shoppage">
        <header>
          <div class="title">WERKSTATT <small>Shop</small></div>
          <div class="money">${coin('silber', save.silber)} ${coin('gold', save.gold)}</div>
          <button class="close" data-close>Zurück auf die Piste (B)</button>
        </header>
        <nav>
          <button data-tab="garage" class="${tab === 'garage' ? 'on' : ''}">Meine Garage</button>
          <button data-tab="autos" class="${tab === 'autos' ? 'on' : ''}">Autos</button>
          <button data-tab="tuning" class="${tab === 'tuning' ? 'on' : ''}">Tuning</button>
          <button data-tab="waffen" class="${tab === 'waffen' ? 'on' : ''}">Waffen</button>
          <button data-tab="munition" class="${tab === 'munition' ? 'on' : ''}">Munition</button>
        </nav>
        <div class="cards">${cards}</div>
        <footer><button class="ghost" data-reset>Spielstand zurücksetzen</button>
          <span>Silber gibt es aus Kisten und für Türme, Gold nur für Türme.</span></footer>
      </div>`;
    this.overlay.classList.remove('menu'); // aus dem Esc-Menü geöffnet: sonst bleibt der durchsichtige, mittige Menü-Stil hängen
    this.overlay.classList.add('on', 'page');
  }

  hideOverlay() { this.overlay.classList.remove('on', 'page', 'menu'); }
}
