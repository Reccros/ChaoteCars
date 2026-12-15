// Die vier Chassis aus dem Konzept (eigene Entwürfe). Der Rostbüffel ist gratis, die anderen gibt es im Shop.

export type VehicleId = 'sandfloh' | 'rostbueffel' | 'brummbaer' | 'zischer' | 'wuestenwolf' | 'duenenhai' | 'senfdose' | 'kirschbock';

export interface VehicleDef {
  id: VehicleId;
  name: string;
  klasse: string;
  desc: string;
  stars: { tempo: number; panzerung: number; masse: number };
  maxHp: number;
  maxSpeed: number;   // m/s ohne Turbo
  accel: number;
  grip: number;
  steer: number;
  mass: number;
  radius: number;
  turboCharge: number; // Faktor für das Aufladen beim Driften
  ramBonus: number;    // Faktor für Rammschaden
  color: number;
  price: number;
  currency: 'silber' | 'gold';
}

export const VEHICLES: VehicleDef[] = [
  {
    id: 'sandfloh', name: 'Sandfloh', klasse: 'Buggy', desc: 'Sehr schnell und leicht, hält aber wenig aus. Springt am weitesten.',
    stars: { tempo: 5, panzerung: 2, masse: 1 },
    maxHp: 70, maxSpeed: 47, accel: 30, grip: 6.2, steer: 2.9, mass: 0.9, radius: 1.6, turboCharge: 1, ramBonus: 0.8, color: 0xd9902a, price: 250, currency: 'silber',
  },
  {
    id: 'rostbueffel', name: 'Rostbüffel', klasse: 'Pickup', desc: 'Der Allrounder. Rammschaden +25 %.',
    stars: { tempo: 3, panzerung: 4, masse: 4 },
    maxHp: 100, maxSpeed: 39, accel: 24, grip: 7, steer: 2.7, mass: 1.4, radius: 1.8, turboCharge: 1, ramBonus: 1.25, color: 0x3a9a92, price: 0, currency: 'silber',
  },
  {
    id: 'brummbaer', name: 'Brummbär', klasse: 'Lastwagen', desc: 'Langsam und träge, aber ein Panzer auf Rädern.',
    stars: { tempo: 2, panzerung: 5, masse: 5 },
    maxHp: 160, maxSpeed: 31, accel: 18, grip: 8, steer: 2.2, mass: 2.2, radius: 2.1, turboCharge: 0.9, ramBonus: 1.5, color: 0x5d6e3a, price: 4, currency: 'gold',
  },
  {
    id: 'zischer', name: 'Zischer', klasse: 'Sportcoupé', desc: 'Schnell und wendig. Der Turbo lädt doppelt so schnell.',
    stars: { tempo: 4, panzerung: 3, masse: 2 },
    maxHp: 85, maxSpeed: 43, accel: 27, grip: 7.6, steer: 3.1, mass: 1.1, radius: 1.7, turboCharge: 2, ramBonus: 1, color: 0xb8222e, price: 450, currency: 'silber',
  },
  {
    id: 'wuestenwolf', name: 'Wüstenwolf', klasse: 'Militär-Geländewagen', desc: 'Breit, flach und gepanzert. Liegt satt auf der Piste und steckt viel weg.',
    stars: { tempo: 4, panzerung: 4, masse: 4 },
    maxHp: 135, maxSpeed: 40, accel: 26, grip: 8.2, steer: 2.6, mass: 1.8, radius: 2.0, turboCharge: 1.1, ramBonus: 1.35, color: 0xb59a6a, price: 900, currency: 'silber',
  },
  {
    id: 'duenenhai', name: 'Dünenhai', klasse: 'Langstrecken-Buggy', desc: 'Langer Radstand, riesiger Federweg. Fliegt über Dünen und landet weich.',
    stars: { tempo: 5, panzerung: 3, masse: 2 },
    maxHp: 90, maxSpeed: 49, accel: 28, grip: 6.8, steer: 2.75, mass: 1.1, radius: 1.9, turboCharge: 1.3, ramBonus: 0.9, color: 0x2f6f8f, price: 650, currency: 'silber',
  },
  {
    id: 'senfdose', name: 'Senfdose', klasse: 'Großraum-SUV', desc: 'Großer, gelber Kombi mit Dachträger. Bequem, schwer und erstaunlich zäh.',
    stars: { tempo: 3, panzerung: 4, masse: 4 },
    maxHp: 120, maxSpeed: 40, accel: 25, grip: 7.2, steer: 2.6, mass: 1.6, radius: 2.0, turboCharge: 1, ramBonus: 1.2, color: 0xe8a514, price: 500, currency: 'silber',
  },
  {
    id: 'kirschbock', name: 'Kirschbock', klasse: 'Kasten-Geländewagen', desc: 'Kantiger Luxus-Geländewagen in Hellrot mit silbernen Stoßstangen und Seitenschürzen. Kräftig, stabil und edel.',
    stars: { tempo: 4, panzerung: 4, masse: 4 },
    maxHp: 125, maxSpeed: 41, accel: 26, grip: 7.6, steer: 2.65, mass: 1.6, radius: 1.95, turboCharge: 1.1, ramBonus: 1.3, color: 0xf0605a, price: 800, currency: 'silber',
  },
];

export const vehicleDef = (id: VehicleId) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
