import type { WeaponId } from './weapons';
import { VEHICLES, type VehicleId } from './vehicles';

// Spielstand (Währungen und gekaufte Waffen) bleibt im Browser gespeichert.

export interface SaveData {
  silber: number;
  gold: number;
  owned: WeaponId[];
  equipped: WeaponId | null;
  towers: number; // insgesamt zerstörte Türme
  vehicle: VehicleId;
  ownedCars: VehicleId[];
  bestLap: number | null; // schnellste Kistenrunde in Sekunden
}

const KEY = 'blechbrand-save-v1';
const fresh = (): SaveData => ({ silber: 150, gold: 0, owned: [], equipped: null, towers: 0, vehicle: 'rostbueffel', ownedCars: ['rostbueffel'], bestLap: null });

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...fresh(), ...(JSON.parse(raw) as Partial<SaveData>) };
      // entfernte Autos (Senfdose am 15.12.2026): Kaufpreis zurück, auf den Rostbüffel wechseln
      const known = new Set<string>(VEHICLES.map((v) => v.id));
      if (s.ownedCars.some((id) => !known.has(id)) || !known.has(s.vehicle)) {
        if ((s.ownedCars as string[]).includes('senfdose')) s.silber += 500;
        s.ownedCars = s.ownedCars.filter((id) => known.has(id));
        if (!known.has(s.vehicle)) s.vehicle = 'rostbueffel';
        storeSave(s);
      }
      // ältere Spielstände: das gerade gefahrene Auto bleibt in der Garage
      if (!s.ownedCars.includes(s.vehicle)) s.ownedCars = [...s.ownedCars, s.vehicle];
      if (!s.ownedCars.includes('rostbueffel')) s.ownedCars.unshift('rostbueffel');
      return s;
    }
  } catch { /* kaputter Spielstand: neu anfangen */ }
  return fresh();
}

export function storeSave(s: SaveData) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function resetSave(s: SaveData) {
  Object.assign(s, fresh());
  storeSave(s);
}
