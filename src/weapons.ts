// Waffen gibt es nur im Shop. Man startet ohne Waffe und kauft sie nach und nach dazu.

export type WeaponId = 'schrot' | 'funken' | 'oel' | 'rakete';
export type Currency = 'silber' | 'gold';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  desc: string;
  price: number;
  currency: Currency;
  cooldown: number; // Sekunden zwischen zwei Schüssen
  heat: number;     // Hitze pro Schuss (1 = überhitzt)
  color: number;
  pack: number;      // Schuss pro Munitionspaket im Shop
  ammoPrice: number; // Silber für ein Paket Standard-Munition
  elitePrice: number; // Gold für ein Paket Elite-Munition
  starter: number;   // Standard-Schuss, die beim Waffenkauf dabei sind
  unit: string;      // „Schuss“, „Ladungen“ …
}

export const WEAPONS: WeaponDef[] = [
  { id: 'schrot', name: 'Schrotschleuder', desc: 'Kurze Reichweite, breiter Streukegel. Der Einstieg.', price: 120, currency: 'silber', cooldown: 0.65, heat: 0.12, color: 0xc9a173, pack: 25, ammoPrice: 30, elitePrice: 1, starter: 40, unit: 'Schuss' },
  { id: 'funken', name: 'Funkenbogen', desc: 'Elektrischer Strahl, trifft automatisch und springt auf ein zweites Ziel über.', price: 350, currency: 'silber', cooldown: 0.12, heat: 0.055, color: 0x7fe7ff, pack: 150, ammoPrice: 35, elitePrice: 1, starter: 200, unit: 'Ladungen' },
  { id: 'oel', name: 'Ölwerfer', desc: 'Wirft brennendes Öl im Bogen. Die Pfütze brennt 4 Sekunden.', price: 550, currency: 'silber', cooldown: 1.1, heat: 0.2, color: 0xff7a1a, pack: 12, ammoPrice: 45, elitePrice: 1, starter: 15, unit: 'Kanister' },
  { id: 'rakete', name: 'Kaktusrakete', desc: 'Zielsuchend, langsam, hoher Flächenschaden.', price: 5, currency: 'gold', cooldown: 1.6, heat: 0.3, color: 0x3f8a3a, pack: 5, ammoPrice: 70, elitePrice: 2, starter: 6, unit: 'Raketen' },
];

export const weaponDef = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;

// ---------- Munition ----------
// Jede Waffe verbraucht Munition. Im Shop gibt es drei Sorten:
// Standard und Panzerbrechend für Silber, Elite für Gold.

export type AmmoId = 'standard' | 'panzer' | 'elite';

export interface AmmoDef {
  id: AmmoId;
  name: string;
  short: string;
  desc: string;
  currency: Currency;
  dmg: number;  // Schadensfaktor
  heat: number; // Hitzefaktor
  tint: number; // Farbe von Geschossen und Funken
}

export const AMMO: AmmoDef[] = [
  { id: 'standard', name: 'Standard-Munition', short: 'Standard', desc: 'Normaler Schaden. Günstig.', currency: 'silber', dmg: 1, heat: 1, tint: 0xffe9a8 },
  { id: 'panzer', name: 'Panzerbrechende Munition', short: 'Panzerbrechend', desc: '+40 % Schaden.', currency: 'silber', dmg: 1.4, heat: 1, tint: 0xd8e4f0 },
  { id: 'elite', name: 'Elite-Munition', short: 'Elite', desc: '+90 % Schaden, 25 % weniger Hitze.', currency: 'gold', dmg: 1.9, heat: 0.75, tint: 0xffc21a },
];

export const ammoDef = (id: AmmoId) => AMMO.find((a) => a.id === id)!;

/** Preis eines Munitionspakets für eine Waffe */
export function ammoPrice(w: WeaponDef, a: AmmoId): number {
  if (a === 'elite') return w.elitePrice;
  return a === 'panzer' ? Math.round(w.ammoPrice * 2.5) : w.ammoPrice;
}

export type AmmoStock = Record<WeaponId, Record<AmmoId, number>>;

export const emptyAmmo = (): AmmoStock => Object.fromEntries(
  WEAPONS.map((w) => [w.id, { standard: 0, panzer: 0, elite: 0 }]),
) as AmmoStock;

/** Welche Sorte wird gerade verschossen? Die gewählte, sonst die nächste mit Vorrat. */
export function activeAmmo(stock: AmmoStock, w: WeaponId, sel: AmmoId): AmmoId | null {
  const s = stock[w];
  for (const a of [sel, 'standard', 'panzer', 'elite'] as AmmoId[]) if (s[a] > 0) return a;
  return null;
}
