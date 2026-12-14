// Die vier Start-Chassis aus dem Konzept (eigene Entwürfe). Alle kostenlos wählbar.

export type VehicleId = 'sandfloh' | 'rostbueffel' | 'brummbaer' | 'zischer';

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
}

export const VEHICLES: VehicleDef[] = [
  {
    id: 'sandfloh', name: 'Sandfloh', klasse: 'Buggy', desc: 'Sehr schnell und leicht, hält aber wenig aus. Springt am weitesten.',
    stars: { tempo: 5, panzerung: 2, masse: 1 },
    maxHp: 70, maxSpeed: 36, accel: 38, grip: 6.2, steer: 2.9, mass: 0.9, radius: 1.6, turboCharge: 1, ramBonus: 0.8, color: 0xf2a516,
  },
  {
    id: 'rostbueffel', name: 'Rostbüffel', klasse: 'Pickup', desc: 'Der Allrounder. Rammschaden +25 %.',
    stars: { tempo: 3, panzerung: 4, masse: 4 },
    maxHp: 100, maxSpeed: 30, accel: 30, grip: 7, steer: 2.7, mass: 1.4, radius: 1.8, turboCharge: 1, ramBonus: 1.25, color: 0x1fc8c0,
  },
  {
    id: 'brummbaer', name: 'Brummbär', klasse: 'Lastwagen', desc: 'Langsam und träge, aber ein Panzer auf Rädern.',
    stars: { tempo: 2, panzerung: 5, masse: 5 },
    maxHp: 160, maxSpeed: 24, accel: 22, grip: 8, steer: 2.2, mass: 2.2, radius: 2.1, turboCharge: 0.9, ramBonus: 1.5, color: 0x6a8a3a,
  },
  {
    id: 'zischer', name: 'Zischer', klasse: 'Sportcoupé', desc: 'Schnell und wendig. Der Turbo lädt doppelt so schnell.',
    stars: { tempo: 4, panzerung: 3, masse: 2 },
    maxHp: 85, maxSpeed: 33, accel: 34, grip: 7.6, steer: 3.1, mass: 1.1, radius: 1.7, turboCharge: 2, ramBonus: 1, color: 0xd6304a,
  },
];

export const vehicleDef = (id: VehicleId) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
