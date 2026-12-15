// Panzerplatten: mehr Lebenspunkte, aber mehr Gewicht (= langsamer). Höchstens 10 Platten pro Auto, beliebig gemischt.

export type PlateId = 'silber' | 'gold';

export interface PlateDef {
  id: PlateId;
  name: string;
  desc: string;
  hp: number;      // zusätzliche Panzerung je Platte
  weight: number;  // Zusatzgewicht je Platte als Anteil (0.06 = 6 % schwerer)
  price: number;
  currency: 'silber' | 'gold';
}

export const MAX_PLATES = 10;

export const PLATES: PlateDef[] = [
  { id: 'silber', name: 'Stahlplatte', desc: 'Dicker Baustahl, ordentlich verschweißt. Hält einiges ab, wiegt aber richtig viel: jede Platte macht dich deutlich langsamer.', hp: 12, weight: 0.06, price: 80, currency: 'silber' },
  { id: 'gold', name: 'Verbundplatte', desc: 'Leichte Schichtpanzerung aus Keramik und Titan. Schützt doppelt so gut und macht dich nur ein paar Prozent schwerer.', hp: 25, weight: 0.015, price: 2, currency: 'gold' },
];

export const plateDef = (id: PlateId) => PLATES.find((p) => p.id === id)!;

export type PlateStock = Record<PlateId, number>;
export const emptyPlates = (): PlateStock => ({ silber: 0, gold: 0 });

/** Zusatzgewicht als Anteil, z. B. 0.3 = 30 % schwerer */
export const plateLoad = (p: PlateStock) => p.silber * PLATES[0].weight + p.gold * PLATES[1].weight;
export const plateHp = (p: PlateStock) => p.silber * PLATES[0].hp + p.gold * PLATES[1].hp;
/** Faktor fürs Höchsttempo und für die Beschleunigung */
export const plateSpeedMul = (p: PlateStock) => 1 - 0.45 * plateLoad(p);
export const plateAccelMul = (p: PlateStock) => 1 / (1 + plateLoad(p));
