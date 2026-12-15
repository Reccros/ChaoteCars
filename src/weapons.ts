// Waffen gibt es nur im Shop. Man startet ohne Waffe und kauft sie nach und nach dazu.

export type WeaponId = 'schrot' | 'rakete';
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
  ammoPrice: number; // Silber für ein Paket Silber-Munition
  elitePrice: number; // Gold für ein Paket Gold-Munition
  starter: number;   // Silber-Munition, die beim Waffenkauf dabei sind
  unit: string;      // „Schuss“, „Ladungen“ …
}

export const WEAPONS: WeaponDef[] = [
  { id: 'schrot', name: 'Schrotschleuder', desc: 'Kurze Reichweite, breiter Streukegel. Der Einstieg.', price: 120, currency: 'silber', cooldown: 0.65, heat: 0.12, color: 0xc9a173, pack: 25, ammoPrice: 30, elitePrice: 1, starter: 40, unit: 'Schuss' },
  { id: 'rakete', name: 'Kaktusrakete', desc: 'Zielsuchend, langsam, hoher Flächenschaden.', price: 5, currency: 'gold', cooldown: 1.6, heat: 0.3, color: 0x3f8a3a, pack: 5, ammoPrice: 70, elitePrice: 2, starter: 6, unit: 'Raketen' },
];

export const weaponDef = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;

// ---------- Munition ----------
// Jede Waffe verbraucht Munition. Im Shop gibt es pro Waffe zwei Optionen:
// Silber-Munition (normal) und Gold-Munition (viel stärker).

export type AmmoId = 'standard' | 'elite';

export interface AmmoDef {
  id: AmmoId;
  name: string;
  short: string;
  desc: string;
  currency: Currency;
  dmg: number;  // Schadensfaktor
  heat: number; // Hitzefaktor
  tint: number; // Farbe der Geschosse
}

export const AMMO: AmmoDef[] = [
  { id: 'standard', name: 'Silber-Munition', short: 'Silber', desc: 'Normaler Schaden.', currency: 'silber', dmg: 1, heat: 1, tint: 0xffe9a8 },
  { id: 'elite', name: 'Gold-Munition', short: 'Gold', desc: '3-facher Schaden, halbe Hitze.', currency: 'gold', dmg: 3, heat: 0.5, tint: 0xffc21a },
];

export const ammoDef = (id: AmmoId) => AMMO.find((a) => a.id === id)!;

/** Preis eines Munitionspakets für eine Waffe */
export function ammoPrice(w: WeaponDef, a: AmmoId): number {
  return a === 'elite' ? w.elitePrice : w.ammoPrice;
}

export type AmmoStock = Record<WeaponId, Record<AmmoId, number>>;

export const emptyAmmo = (): AmmoStock => Object.fromEntries(
  WEAPONS.map((w) => [w.id, { standard: 0, elite: 0 }]),
) as AmmoStock;

/** Welche Sorte wird gerade verschossen? Die gewählte, sonst die andere, falls noch Vorrat da ist. */
export function activeAmmo(stock: AmmoStock, w: WeaponId, sel: AmmoId): AmmoId | null {
  const s = stock[w];
  for (const a of [sel, 'standard', 'elite'] as AmmoId[]) if (s[a] > 0) return a;
  return null;
}
