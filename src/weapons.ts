// Waffen gibt es nur im Shop. Man startet ohne Waffe und kauft sie nach und nach dazu.

export type WeaponId = 'buechse' | 'buechse_gold' | 'schrot' | 'schrot_gold' | 'rakete' | 'rakete_gold';
/** Grundtyp einer Waffe: Silber- und Gold-Version teilen sich Bauart und Munition */
export type WeaponKind = 'buechse' | 'schrot' | 'rakete';
export type Currency = 'silber' | 'gold';

export interface WeaponDef {
  id: WeaponId;
  kind: WeaponKind;
  tier: Currency;   // Silber- oder Gold-Version
  power: number;    // Schadensfaktor der Waffe selbst
  pellets: number;  // Schrotkugeln pro Schuss (nur Schrot)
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

// Jede Waffe gibt es als Silber-Version und als viel stärkere Gold-Version.
export const WEAPONS: WeaponDef[] = [
  { id: 'buechse', kind: 'buechse', tier: 'silber', power: 2.1, pellets: 1, name: 'Standart Knarre', desc: 'Startwaffe, die jeder hat: ein einzelner, gezielter Schuss mit großer Reichweite.', price: 0, currency: 'silber', cooldown: 0.5, heat: 0.08, color: 0x8a7a5a, pack: 40, ammoPrice: 20, elitePrice: 1, starter: 60, unit: 'Patronen' },
  { id: 'buechse_gold', kind: 'buechse', tier: 'gold', power: 10, pellets: 1, name: 'Gold Knarre', desc: 'Fast fünffacher Schaden, große Reichweite, schießt schneller und wird kaum heiß.', price: 2, currency: 'gold', cooldown: 0.32, heat: 0.05, color: 0xd4a72c, pack: 40, ammoPrice: 20, elitePrice: 1, starter: 60, unit: 'Patronen' },
  { id: 'schrot', kind: 'schrot', tier: 'silber', power: 1, pellets: 8, name: 'Schrotschleuder', desc: 'Kurze Reichweite, breiter Streukegel. Der Einstieg.', price: 120, currency: 'silber', cooldown: 0.65, heat: 0.12, color: 0xc9a173, pack: 25, ammoPrice: 30, elitePrice: 1, starter: 40, unit: 'Schuss' },
  { id: 'schrot_gold', kind: 'schrot', tier: 'gold', power: 2.5, pellets: 12, name: 'Gold-Schrotschleuder', desc: '12 statt 8 Kugeln, 2,5-facher Schaden, schießt fast doppelt so schnell und wird kaum heiß.', price: 3, currency: 'gold', cooldown: 0.38, heat: 0.07, color: 0xd4a72c, pack: 25, ammoPrice: 30, elitePrice: 1, starter: 40, unit: 'Schuss' },
  { id: 'rakete', kind: 'rakete', tier: 'silber', power: 1, pellets: 0, name: 'Kaktusrakete', desc: 'Fliegt dorthin, wo du zielst, und verfolgt anvisierte Türme. Hoher Flächenschaden.', price: 450, currency: 'silber', cooldown: 1.6, heat: 0.3, color: 0x3f8a3a, pack: 5, ammoPrice: 70, elitePrice: 2, starter: 6, unit: 'Raketen' },
  { id: 'rakete_gold', kind: 'rakete', tier: 'gold', power: 2.5, pellets: 0, name: 'Gold-Kaktusrakete', desc: '2,5-facher Schaden, größere Explosion, lenkt schärfer und lädt fast doppelt so schnell nach.', price: 6, currency: 'gold', cooldown: 0.9, heat: 0.18, color: 0xd4a72c, pack: 5, ammoPrice: 70, elitePrice: 2, starter: 6, unit: 'Raketen' },
];

/** Die Grundtypen für den Munitions-Reiter (je eine Karte) */
export const WEAPON_KINDS: WeaponDef[] = WEAPONS.filter((w) => w.tier === 'silber');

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

export type AmmoStock = Record<WeaponKind, Record<AmmoId, number>>;

export const emptyAmmo = (): AmmoStock => Object.fromEntries(
  WEAPON_KINDS.map((w) => [w.kind, { standard: 0, elite: 0 }]),
) as AmmoStock;

/** Welche Sorte wird gerade verschossen? Die gewählte, sonst die andere, falls noch Vorrat da ist. */
export function activeAmmo(stock: AmmoStock, w: WeaponId, sel: AmmoId): AmmoId | null {
  const s = ammoOf(stock, w);
  for (const a of [sel, 'standard', 'elite'] as AmmoId[]) if (s[a] > 0) return a;
  return null;
}

/** Munitionsvorrat einer Waffe (Silber- und Gold-Version teilen sich den Vorrat) */
export const ammoOf = (stock: AmmoStock, w: WeaponId) => stock[weaponDef(w).kind];
