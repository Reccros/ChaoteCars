import { emptyAmmo, weaponDef, type AmmoId, type AmmoStock, type WeaponId } from './weapons';
import type { VehicleId } from './vehicles';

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
  ammo: AmmoStock;  // Munitionsvorrat je Waffe und Sorte
  ammoSel: AmmoId;  // gewählte Munitionssorte
}

const KEY = 'blechbrand-save-v1';
const fresh = (): SaveData => ({ silber: 150, gold: 0, owned: [], equipped: null, towers: 0, vehicle: 'rostbueffel', ownedCars: ['rostbueffel'], bestLap: null, ammo: emptyAmmo(), ammoSel: 'standard' });

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const s = { ...fresh(), ...parsed };
      // ältere Spielstände ohne Munition: jede gekaufte Waffe bekommt ihr Startmagazin
      const ammo = emptyAmmo();
      for (const id of Object.keys(ammo) as WeaponId[]) Object.assign(ammo[id], parsed.ammo?.[id]);
      if (!parsed.ammo) for (const id of s.owned) ammo[id].standard = weaponDef(id).starter;
      s.ammo = ammo;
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
