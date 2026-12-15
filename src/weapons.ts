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
}

export const WEAPONS: WeaponDef[] = [
  { id: 'schrot', name: 'Schrotschleuder', desc: 'Kurze Reichweite, breiter Streukegel. Der Einstieg.', price: 120, currency: 'silber', cooldown: 0.65, heat: 0.12, color: 0xc9a173 },
  { id: 'funken', name: 'Funkenbogen', desc: 'Elektrischer Strahl, trifft automatisch und springt auf ein zweites Ziel über.', price: 350, currency: 'silber', cooldown: 0.12, heat: 0.055, color: 0x7fe7ff },
  { id: 'oel', name: 'Ölwerfer', desc: 'Wirft brennendes Öl im Bogen. Die Pfütze brennt 4 Sekunden.', price: 550, currency: 'silber', cooldown: 1.1, heat: 0.2, color: 0xff7a1a },
  { id: 'rakete', name: 'Kaktusrakete', desc: 'Fliegt dorthin, wo du zielst, und verfolgt anvisierte Türme. Hoher Flächenschaden.', price: 5, currency: 'gold', cooldown: 1.6, heat: 0.3, color: 0x3f8a3a },
];

export const weaponDef = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;
