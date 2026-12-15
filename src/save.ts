import { AMMO, WEAPONS, emptyAmmo, weaponDef, type AmmoId, type AmmoStock, type WeaponId, type WeaponKind } from './weapons';
import { emptyGrenades, type GrenadeStock } from './grenades';
import { emptyPlates, type PlateStock } from './plates';
import type { DecalId, TuneStock } from './tuning';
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
  ammo: AmmoStock;  // Munitionsvorrat je Waffe und Sorte
  ammoSel: AmmoId;  // gewählte Munitionssorte
  wv: number;       // Version der Waffenliste (2 = Silber- und Gold-Versionen)
  grenades: GrenadeStock; // Rauch- und Blendgranaten
  nitro: number;    // Nitro-Schübe auf Lager
  tuning: TuneStock; // Tuning je Auto
  xp: number;       // gesammelte Erfahrungspunkte (Level siehe level.ts)
  plates: PlateStock; // angeschraubte Panzerplatten (Silber = Stahl, Gold = Verbund), zusammen höchstens 10
  plateStore: PlateStock; // in der Garage eingelagerte Platten (gekauft, aber nicht angebaut)
  paints: number[];   // gekaufte Lackfarben (gelten für jedes Auto)
  decals: DecalId[];  // gekaufte Aufkleber (gelten für jedes Auto)
}

const KEY = 'blechbrand-save-v1';
const fresh = (): SaveData => ({ silber: 150, gold: 0, owned: ['buechse'], equipped: 'buechse', towers: 0, vehicle: 'rostbueffel', ownedCars: ['rostbueffel'], bestLap: null, ammo: { ...emptyAmmo(), buechse: { standard: 60, elite: 0 } }, ammoSel: 'standard', wv: 2, grenades: emptyGrenades(), nitro: 3, plates: emptyPlates(), xp: 0, tuning: {}, plateStore: emptyPlates(), paints: [], decals: [] });

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const s = { ...fresh(), ...parsed };
      // ältere Spielstände ohne Munition: jede gekaufte Waffe bekommt ihr Startmagazin
      // Funkenbogen und Ölwerfer gibt es nicht mehr: Kaufpreis wird erstattet
      for (const id of ['funken', 'oel'] as const) {
        if ((s.owned as string[]).includes(id)) s.silber += id === 'funken' ? 350 : 550;
      }
      // früher gab es nur eine Kaktusrakete, und die kostete Gold: dafür gibt es jetzt die Gold-Version
      if (!parsed.wv && s.owned.includes('rakete') && !s.owned.includes('rakete_gold')) s.owned.push('rakete_gold');
      s.wv = 2;
      s.owned = s.owned.filter((id) => WEAPONS.some((w) => w.id === id));
      if (s.equipped && !s.owned.includes(s.equipped)) s.equipped = s.owned[0] ?? null;
      const ammo = emptyAmmo();
      const old = parsed.ammo as Record<string, Record<string, number>> | undefined;
      for (const id of Object.keys(ammo) as WeaponKind[]) {
        // frühere Panzerbrechend-Munition zählt jetzt als Silber-Munition
        ammo[id].standard = (old?.[id]?.standard ?? 0) + (old?.[id]?.panzer ?? 0);
        ammo[id].elite = old?.[id]?.elite ?? 0;
      }
      if (!old) for (const id of s.owned) ammo[weaponDef(id).kind].standard = weaponDef(id).starter;
      // Startwaffe für alle: ältere Spielstände bekommen die Sandbüchse samt Startmunition dazu
      if (!s.owned.includes('buechse')) {
        s.owned.unshift('buechse');
        if (!old?.buechse) ammo.buechse.standard = weaponDef('buechse').starter;
        if (!s.equipped) s.equipped = 'buechse';
      }
      s.ammo = ammo;
      s.grenades = { ...emptyGrenades(), ...parsed.grenades };
      s.plates = { ...emptyPlates(), ...parsed.plates };
      s.plateStore = { ...emptyPlates(), ...parsed.plateStore };
      // ältere Spielstände: schon aufgetragene Lacke und Aufkleber zählen als gekauft
      for (const t of Object.values(s.tuning)) {
        if (t?.color != null && !s.paints.includes(t.color)) s.paints.push(t.color);
        if (t?.decal && !s.decals.includes(t.decal)) s.decals.push(t.decal);
      }
      if (!AMMO.some((a) => a.id === s.ammoSel)) s.ammoSel = 'standard';
      // entfernte Autos (Senfdose am 15.12.2026): Kaufpreis zurück, auf den Rostbüffel wechseln
      const known = new Set<string>(VEHICLES.map((v) => v.id));
      if (s.ownedCars.some((id) => !known.has(id)) || !known.has(s.vehicle)) {
        if ((s.ownedCars as string[]).includes('senfdose')) s.silber += 500;
        s.ownedCars = s.ownedCars.filter((id) => known.has(id));
        if (!known.has(s.vehicle)) s.vehicle = 'rostbueffel';
        storeSave(s);
      }
      // Brummbär fährt seit 15.12.2026 nur noch als KI-Laster: Kaufpreis zurück
      if ((s.ownedCars as string[]).includes('brummbaer')) {
        const b = VEHICLES.find((v) => v.id === 'brummbaer')!;
        if (b.currency === 'gold') s.gold += b.price; else s.silber += b.price;
        s.ownedCars = s.ownedCars.filter((id) => id !== 'brummbaer');
        if (s.vehicle === 'brummbaer') s.vehicle = 'rostbueffel';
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
