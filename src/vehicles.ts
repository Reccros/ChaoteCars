// Die vier Chassis aus dem Konzept (eigene Entwürfe). Der Rostbüffel ist gratis, die anderen gibt es im Shop.

export type VehicleId = 'sandfloh' | 'rostbueffel' | 'brummbaer' | 'zischer' | 'wuestenwolf' | 'duenenhai' | 'kirschbock' | 'keilblitz' | 'frostkiste' | 'feuerfohlen' | 'bergbulle';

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
  turboCharge: number; // (nicht mehr genutzt: Nitro wird gekauft statt durch Driften geladen)
  jump: number;        // Absprunggeschwindigkeit in m/s (11 ≈ 2,3 m hoch)
  airJumps: number;    // zusätzliche Sprünge in der Luft (Doppelsprung)
  nitro: { power: number; top: number; burn: number }; // Beschleunigung ×, Höchsttempo ×, Schubdauer = 0,5 / burn Sekunden
  ramBonus: number;    // Faktor für Rammschaden
  gears: number;       // Gänge: schnellere Autos haben mehr Gänge und fahren am Ende schneller
  drive: number;       // Antrieb: Anteil vorne (0 = Heck, 0,5 = Allrad, 1 = Front)
  gelaende: number;    // Geländetauglichkeit 0..1: wie wenig Sand, Schlamm und Schotter ausbremsen
  /** Fahrwerk der neuen Fahrphysik (siehe docs/fahrphysik.md) */
  fw: Fahrwerk;
  color: number;
  price: number;
  currency: 'silber' | 'gold';
  /** nur als KI-Fahrer unterwegs, nicht im Shop */
  npc?: boolean;
}

export interface Fahrwerk {
  kipp: number;     // Kippreserve: so viel mehr Querkraft, als die Reifen halten, braucht es zum Kippen (≥ 1 = kippt nie beim normalen Kurvenfahren)
  sperre: number;   // Differenzialsperre 0..1: wie gut die Kraft in schnellen Kurven auf den Boden kommt
  federweg: number; // 1 = normal; lang schluckt Kuppen und Landungen
  abtrieb: number;  // zusätzlicher Andruck bei hohem Tempo (0 = keiner)
  schlupf: number;  // so viel Durchdrehen lässt die Traktionskontrolle zu (0,1 = wenig, 0,3 = Heck tanzt)
  wanken: number;   // Neigung der Karosserie in Grad bei voller Querlast
  motorHinten?: boolean; // Motor hinten (für Motorschaden bei Heck-Treffern)
}

const FW = (kipp: number, sperre: number, federweg: number, abtrieb: number, schlupf: number, wanken: number, motorHinten = false): Fahrwerk =>
  ({ kipp, sperre, federweg, abtrieb, schlupf, wanken, motorHinten });

export const VEHICLES: VehicleDef[] = [
  {
    id: 'sandfloh', name: 'Sandfloh', klasse: 'Buggy', desc: 'Federleichter Springer: springt am höchsten, hat einen Doppelsprung und 6 Gänge. Dafür hält er fast nichts aus, rutscht in Kurven und rammt kaum.',
    stars: { tempo: 5, panzerung: 1, masse: 1, sprung: 5, nitro: 3 },
    maxHp: 55, maxSpeed: 48, accel: 33, grip: 5.8, steer: 3.2, mass: 0.75, radius: 1.6, turboCharge: 1.1, jump: 14, airJumps: 1, nitro: { power: 1.9, top: 1.45, burn: 0.4 }, ramBonus: 0.6, gears: 6, drive: 0, gelaende: 1, fw: FW(1.30, 0.3, 1.3, 0, 0.25, 4, true), color: 0xd9902a, price: 250, currency: 'silber',
  },
  {
    id: 'rostbueffel', name: 'Rostbüffel', klasse: 'Wüsten-Kampfpickup', desc: 'Verbeulter Pickup mit Waffensockel. Der Allrounder ohne Ausreißer: alles mittel, nichts richtig gut, nichts richtig schlecht. 4 Gänge, Rammschaden +25 %.',
    stars: { tempo: 2, panzerung: 3, masse: 3, sprung: 3, nitro: 3 },
    maxHp: 100, maxSpeed: 38, accel: 23, grip: 7, steer: 2.7, mass: 1.4, radius: 1.8, turboCharge: 1, jump: 10.5, airJumps: 0, nitro: { power: 1.9, top: 1.45, burn: 0.33 }, ramBonus: 1.25, gears: 4, drive: 0.3, gelaende: 0.6, fw: FW(1.25, 0.4, 1.0, 0, 0.15, 5), color: 0xd9a21e, price: 0, currency: 'silber',
  },
  {
    id: 'brummbaer', name: 'Army Truck', klasse: 'KI-Lastwagen', npc: true, desc: 'Militärlaster, der von selbst durch den Glutkessel fährt und Kisten einsammelt. Greift keine Türme an, wehrt sich aber, wenn man ihn beschießt.',
    stars: { tempo: 1, panzerung: 5, masse: 5, sprung: 1, nitro: 2 },
    maxHp: 175, maxSpeed: 29, accel: 16, grip: 8, steer: 2.0, mass: 2.7, radius: 2.1, turboCharge: 0.8, jump: 7.5, airJumps: 0, nitro: { power: 2.4, top: 1.25, burn: 0.2 }, ramBonus: 2.0, gears: 3, drive: 0.5, gelaende: 0.8, fw: FW(1.10, 0.8, 1.0, 0, 0.10, 6), color: 0x5d6e3a, price: 16, currency: 'gold',
  },
  {
    id: 'zischer', name: 'Zischer', klasse: 'Sportcoupé', desc: 'Kurvenkönig mit 6 Gängen und dem stärksten Nitro-Schub von allen. Dünnes Blech, springt schlecht und rammt schwach.',
    stars: { tempo: 4, panzerung: 2, masse: 2, sprung: 2, nitro: 5 },
    maxHp: 70, maxSpeed: 46, accel: 29, grip: 8.6, steer: 3.5, mass: 1.0, radius: 1.7, turboCharge: 2.5, jump: 9.5, airJumps: 0, nitro: { power: 2.5, top: 1.7, burn: 0.45 }, ramBonus: 0.8, gears: 6, drive: 0, gelaende: 0, fw: FW(1.80, 0.5, 0.7, 0.3, 0.12, 2), color: 0xb8222e, price: 450, currency: 'silber',
  },
  {
    id: 'wuestenwolf', name: 'Wüstenwolf', klasse: 'Militär-Geländewagen', desc: 'Breiter Militär-Geländewagen in dunklem Waldtarn. Nach dem Dünenhai der zäheste Wagen, 5 Gänge, kräftig beim Rammen. Dafür schwerfällig beim Springen und kein Kurvenkünstler.',
    stars: { tempo: 3, panzerung: 5, masse: 4, sprung: 2, nitro: 3 },
    maxHp: 195, maxSpeed: 42, accel: 25, grip: 8.4, steer: 2.5, mass: 1.9, radius: 2.0, turboCharge: 1.0, jump: 10, airJumps: 0, nitro: { power: 2, top: 1.45, burn: 0.3 }, ramBonus: 1.45, gears: 5, drive: 0.5, gelaende: 0.9, fw: FW(1.20, 0.8, 1.2, 0, 0.12, 5), color: 0x3a4829, price: 20, currency: 'gold',
  },
  {
    id: 'duenenhai', name: 'Dünenhai', klasse: 'Schwarzer Top-Buggy', desc: 'Pechschwarzer Top-Buggy mit Langhub-Federung und 7 Gängen. Das schnellste Auto und das mit der meisten Panzerung. Federt jede Landung weg.',
    stars: { tempo: 5, panzerung: 5, masse: 3, sprung: 4, nitro: 4 },
    maxHp: 220, maxSpeed: 52, accel: 31, grip: 7.4, steer: 2.8, mass: 1.5, radius: 1.9, turboCharge: 1.3, jump: 12.5, airJumps: 0, nitro: { power: 2, top: 1.62, burn: 0.34 }, ramBonus: 1.2, gears: 7, drive: 0, gelaende: 1, fw: FW(1.40, 0.5, 1.5, 0.1, 0.20, 3, true), color: 0x121214, price: 30, currency: 'gold',
  },
  {
    id: 'kirschbock', name: 'Jeep', klasse: 'Kasten-Geländewagen', desc: 'Kantiger Luxus-Geländewagen in Hellrot. Liegt wie ein Brett: bester Grip, kaum ins Rutschen zu bringen, rammt kräftig, 5 Gänge. Springt dafür kaum und hat schwaches Nitro.',
    stars: { tempo: 3, panzerung: 4, masse: 4, sprung: 1, nitro: 2 },
    maxHp: 135, maxSpeed: 41, accel: 25, grip: 8.8, steer: 2.6, mass: 1.7, radius: 1.95, turboCharge: 1.0, jump: 9, airJumps: 0, nitro: { power: 1.8, top: 1.4, burn: 0.3 }, ramBonus: 1.5, gears: 5, drive: 0.5, gelaende: 0.8, fw: FW(1.15, 0.7, 1.1, 0, 0.10, 6), color: 0xf0605a, price: 800, currency: 'silber',
  },
  {
    id: 'keilblitz', name: 'Blaues Wunder', klasse: 'Elektro-Pickup', desc: 'Kantiger blauer Elektro-Truck. Zieht schneller los als jedes andere Auto und hat den längsten Nitro-Schub. Oben raus aber nur mittelschnell, schwer und sprungfaul.',
    stars: { tempo: 3, panzerung: 4, masse: 4, sprung: 1, nitro: 4 },
    maxHp: 145, maxSpeed: 40, accel: 44, grip: 7.6, steer: 2.4, mass: 1.9, radius: 2.1, turboCharge: 1.2, jump: 9, airJumps: 0, nitro: { power: 2.2, top: 1.4, burn: 0.22 }, ramBonus: 1.4, gears: 5, drive: 0.45, gelaende: 0.4, fw: FW(1.30, 0.5, 0.9, 0, 0.08, 4), color: 0x1f5fc4, price: 1200, currency: 'silber',
  },
  {
    id: 'frostkiste', name: 'Frostkiste', klasse: 'Eis-Kastenwagen', desc: 'Weißer Eiswagen mit Verkaufsklappe, Markise und Kühlaggregat auf dem Dach. Schwer wie ein Kühlschrank: viel Panzerung und harte Rammstöße, aber langsam, 4 Gänge und kaum Sprungkraft.',
    stars: { tempo: 2, panzerung: 4, masse: 5, sprung: 1, nitro: 2 },
    maxHp: 165, maxSpeed: 36, accel: 20, grip: 7.2, steer: 2.3, mass: 2.0, radius: 2.1, turboCharge: 1, jump: 8.5, airJumps: 0, nitro: { power: 2.1, top: 1.35, burn: 0.28 }, ramBonus: 1.7, gears: 4, drive: 1, gelaende: 0.2, fw: FW(1.05, 0.2, 0.9, 0, 0.12, 7), color: 0xf2f2ee, price: 900, currency: 'silber',
  },
  {
    id: 'feuerfohlen', name: 'Feuerfohlen', klasse: 'Muscle-Pickup', desc: 'Kurzer roter Pickup mit großer Lufthutze, Rennstreifen und breiten Hinterreifen. Spritzig und schnell, 6 Gänge und kräftiges Nitro. Dafür nur mittelmäßig gepanzert.',
    stars: { tempo: 5, panzerung: 2, masse: 2, sprung: 3, nitro: 4 },
    maxHp: 95, maxSpeed: 47, accel: 32, grip: 8.0, steer: 3.1, mass: 1.2, radius: 1.8, turboCharge: 1.5, jump: 11, airJumps: 0, nitro: { power: 2.3, top: 1.6, burn: 0.4 }, ramBonus: 1.0, gears: 6, drive: 0, gelaende: 0.3, fw: FW(1.35, 0.3, 0.9, 0.15, 0.30, 3), color: 0xc8241e, price: 1500, currency: 'silber',
  },
  {
    id: 'bergbulle', name: 'Bergbulle', klasse: 'Monster-Geländewagen', desc: 'Großer roter Gelände-SUV, hochgelegt auf riesigen Stollenreifen. Springt hoch, klettert jeden Hang hoch, hält viel aus und walzt beim Rammen alles platt. 5 Gänge.',
    stars: { tempo: 3, panzerung: 5, masse: 5, sprung: 4, nitro: 3 },
    maxHp: 190, maxSpeed: 41, accel: 26, grip: 7.8, steer: 2.4, mass: 2.1, radius: 2.2, turboCharge: 1, jump: 13, airJumps: 0, nitro: { power: 2, top: 1.45, burn: 0.3 }, ramBonus: 1.75, gears: 5, drive: 0.5, gelaende: 1, fw: FW(1.08, 0.9, 1.6, 0, 0.12, 7), color: 0xb51f1a, price: 25, currency: 'gold',
  },
];

export const vehicleDef = (id: VehicleId) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];

/** Höchsttempo je Gang (m/s). Ohne Nitro erreicht man oben den letzten Gang, mit Nitro dreht er höher. */
export function gearTops(d: VehicleDef): number[] {
  const top = d.maxSpeed * 1.04;
  return Array.from({ length: d.gears }, (_, i) => top * ((i + 1) / d.gears) ** 0.8);
}

/** Nitro gibt es nur für Gold, als einzelne Schübe (F zündet einen) */
export const NITRO_PACKS = [
  { n: 3, gold: 1 },
  { n: 10, gold: 3 },
];
