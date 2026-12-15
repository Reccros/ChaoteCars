// Die vier Chassis aus dem Konzept (eigene Entwürfe). Der Rostbüffel ist gratis, die anderen gibt es im Shop.

export type VehicleId = 'sandfloh' | 'rostbueffel' | 'brummbaer' | 'zischer' | 'wuestenwolf' | 'duenenhai' | 'kirschbock' | 'keilblitz';

export interface VehicleDef {
  id: VehicleId;
  name: string;
  klasse: string;
  desc: string;
  stars: { tempo: number; panzerung: number; masse: number; sprung: number; nitro: number };
  maxHp: number;
  maxSpeed: number;   // m/s ohne Nitro
  accel: number;
  grip: number;
  steer: number;
  mass: number;
  radius: number;
  turboCharge: number; // Faktor für das Aufladen beim Driften
  jump: number;        // Absprunggeschwindigkeit in m/s (11 ≈ 2,3 m hoch)
  airJumps: number;    // zusätzliche Sprünge in der Luft (Doppelsprung)
  nitro: { power: number; top: number; burn: number }; // Beschleunigung ×, Höchsttempo ×, Verbrauch pro Sekunde
  ramBonus: number;    // Faktor für Rammschaden
  color: number;
  price: number;
  currency: 'silber' | 'gold';
}

export const VEHICLES: VehicleDef[] = [
  {
    id: 'sandfloh', name: 'Sandfloh', klasse: 'Buggy', desc: 'Sehr schnell und leicht, hält aber wenig aus. Springt am höchsten und kann in der Luft ein zweites Mal springen.',
    stars: { tempo: 5, panzerung: 2, masse: 1, sprung: 5, nitro: 3 },
    maxHp: 70, maxSpeed: 47, accel: 30, grip: 6.2, steer: 2.9, mass: 0.9, radius: 1.6, turboCharge: 1, jump: 13, airJumps: 1, nitro: { power: 1.9, top: 1.45, burn: 0.4 }, ramBonus: 0.8, color: 0xd9902a, price: 250, currency: 'silber',
  },
  {
    id: 'rostbueffel', name: 'Rostbüffel', klasse: 'Wüsten-Kampfpickup', desc: 'Verbeulter gelber Pickup mit Waffensockel auf der Ladefläche. Der Allrounder. Rammschaden +25 %.',
    stars: { tempo: 3, panzerung: 4, masse: 4, sprung: 3, nitro: 3 },
    maxHp: 100, maxSpeed: 39, accel: 24, grip: 7, steer: 2.7, mass: 1.4, radius: 1.8, turboCharge: 1, jump: 11, airJumps: 0, nitro: { power: 1.9, top: 1.5, burn: 0.33 }, ramBonus: 1.25, color: 0xd9a21e, price: 0, currency: 'silber',
  },
  {
    id: 'brummbaer', name: 'Brummbär', klasse: 'Lastwagen', desc: 'Langsam und träge, aber ein Panzer auf Rädern.',
    stars: { tempo: 2, panzerung: 5, masse: 5, sprung: 1, nitro: 2 },
    maxHp: 160, maxSpeed: 31, accel: 18, grip: 8, steer: 2.2, mass: 2.2, radius: 2.1, turboCharge: 0.9, jump: 8.5, airJumps: 0, nitro: { power: 2.3, top: 1.3, burn: 0.22 }, ramBonus: 1.5, color: 0x5d6e3a, price: 8, currency: 'gold',
  },
  {
    id: 'zischer', name: 'Zischer', klasse: 'Sportcoupé', desc: 'Schnell und wendig. Stärkstes Nitro, lädt doppelt so schnell.',
    stars: { tempo: 4, panzerung: 3, masse: 2, sprung: 3, nitro: 5 },
    maxHp: 85, maxSpeed: 43, accel: 27, grip: 7.6, steer: 3.1, mass: 1.1, radius: 1.7, turboCharge: 2, jump: 10.5, airJumps: 0, nitro: { power: 2.3, top: 1.65, burn: 0.42 }, ramBonus: 1, color: 0xb8222e, price: 450, currency: 'silber',
  },
  {
    id: 'wuestenwolf', name: 'Wüstenwolf', klasse: 'Militär-Geländewagen', desc: 'Breiter Militär-Geländewagen mit durchgehendem Panzeraufbau in dunklem Waldtarn. Liegt satt auf der Piste und steckt viel weg.',
    stars: { tempo: 4, panzerung: 5, masse: 4, sprung: 2, nitro: 3 },
    maxHp: 180, maxSpeed: 40, accel: 26, grip: 8.2, steer: 2.6, mass: 1.8, radius: 2.0, turboCharge: 1.1, jump: 10, airJumps: 0, nitro: { power: 2, top: 1.45, burn: 0.3 }, ramBonus: 1.35, color: 0x3a4829, price: 10, currency: 'gold',
  },
  {
    id: 'duenenhai', name: 'Dünenhai', klasse: 'Schwarzer Top-Buggy', desc: 'Pechschwarzer Langstrecken-Buggy mit Rohrkäfig und Langhub-Federung. Federt jede Landung weg und steckt mehr ein als jedes andere Auto.',
    stars: { tempo: 5, panzerung: 5, masse: 3, sprung: 4, nitro: 4 },
    maxHp: 220, maxSpeed: 49, accel: 29, grip: 7.2, steer: 2.75, mass: 1.5, radius: 1.9, turboCharge: 1.3, jump: 12.5, airJumps: 0, nitro: { power: 1.9, top: 1.55, burn: 0.36 }, ramBonus: 1.15, color: 0x121214, price: 15, currency: 'gold',
  },
  {
    id: 'kirschbock', name: 'Kirschbock', klasse: 'Kasten-Geländewagen', desc: 'Kantiger Luxus-Geländewagen in Hellrot mit silbernen Stoßstangen und Seitenschürzen. Kräftig, stabil und edel.',
    stars: { tempo: 4, panzerung: 4, masse: 4, sprung: 2, nitro: 3 },
    maxHp: 125, maxSpeed: 41, accel: 26, grip: 7.6, steer: 2.65, mass: 1.6, radius: 1.95, turboCharge: 1.1, jump: 10.5, airJumps: 0, nitro: { power: 1.85, top: 1.45, burn: 0.32 }, ramBonus: 1.3, color: 0xf0605a, price: 800, currency: 'silber',
  },
  {
    id: 'keilblitz', name: 'Blaues Wunder', klasse: 'Elektro-Pickup', desc: 'Kantiger, blauer Elektro-Truck aus flachen Stahlplatten. Zieht sofort los, ist schwer gepanzert und rammt hart.',
    stars: { tempo: 4, panzerung: 5, masse: 4, sprung: 2, nitro: 4 },
    maxHp: 145, maxSpeed: 42, accel: 32, grip: 7.6, steer: 2.5, mass: 1.9, radius: 2.1, turboCharge: 1.2, jump: 10, airJumps: 0, nitro: { power: 2.1, top: 1.5, burn: 0.3 }, ramBonus: 1.4, color: 0x1f5fc4, price: 1200, currency: 'silber',
  },
];

export const vehicleDef = (id: VehicleId) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
