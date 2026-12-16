// Untergründe: welcher Boden wo liegt und wie er sich fährt.
// Neue Karten (zum Beispiel ganz aus Sand oder Schlamm) brauchen nur einen Eintrag in surfaceKind;
// die Werte in SURFACES sind so abgestimmt, dass auch Sand und Schlamm gut fahrbar bleiben.
import { CANAL_BED, CITY, MOUNTAINS, OLD_ROAD_HALF, REFINERY, canalAt, canalZ, craterDepth, mountainAt, oldRoadX, onMountainRoad, streetAt, zoneAt } from './arena';
import { underAt } from './underground';

export type SurfaceKind = 'asphalt' | 'beton' | 'schotter' | 'fels' | 'sand' | 'schlamm' | 'schnee';

export interface Surface {
  name: string;
  /** Haftung im Vergleich zu Asphalt */
  grip: number;
  /** bester Rutschwinkel (Bogenmaß): je größer, desto weicher und gutmütiger kommt das Rutschen */
  peak: number;
  /** Haftung im vollen Rutschen im Vergleich zur besten Haftung */
  slide: number;
  /** Rollwiderstand (1/s): bremst beim Ausrollen und kostet etwas Höchsttempo */
  drag: number;
  /** Höchsttempo × */
  top: number;
  /** Beschleunigung × */
  accel: number;
}

export const SURFACES: Record<SurfaceKind, Surface> = {
  asphalt:  { name: 'Asphalt',  grip: 1.00, peak: 0.13, slide: 0.74, drag: 0.00, top: 1.00, accel: 1.00 },
  beton:    { name: 'Beton',    grip: 0.97, peak: 0.13, slide: 0.74, drag: 0.00, top: 1.00, accel: 1.00 },
  schotter: { name: 'Schotter', grip: 0.90, peak: 0.17, slide: 0.82, drag: 0.03, top: 0.985, accel: 0.97 },
  fels:     { name: 'Fels',     grip: 0.92, peak: 0.15, slide: 0.80, drag: 0.02, top: 0.985, accel: 0.97 },
  sand:     { name: 'Sand',     grip: 0.85, peak: 0.20, slide: 0.86, drag: 0.03, top: 0.97, accel: 0.95 },
  schlamm:  { name: 'Schlamm',  grip: 0.75, peak: 0.22, slide: 0.88, drag: 0.07, top: 0.93, accel: 0.88 },
  schnee:   { name: 'Schnee',   grip: 0.66, peak: 0.18, slide: 0.86, drag: 0.05, top: 0.96, accel: 0.90 },
};

/**
 * Werte eines Untergrunds für ein bestimmtes Auto: Geländewagen und Buggys (gelaende nahe 1)
 * verlieren auf losem Boden nur 40 % von dem, was ein Sportwagen (gelaende 0) verliert.
 */
export function surfaceFor(kind: SurfaceKind, gelaende: number): Surface {
  const s = SURFACES[kind];
  const k = 1 - 0.6 * gelaende;
  const mix = (v: number) => 1 - (1 - v) * k;
  return { name: s.name, grip: mix(s.grip), peak: s.peak, slide: s.slide, drag: s.drag * k, top: mix(s.top), accel: mix(s.accel) };
}

/** Untergrund an einer Stelle; y = Höhe knapp über dem Auto (für Tunnel und Unterwelt) */
export function surfaceKind(x: number, z: number, y: number): SurfaceKind {
  const u = underAt(x, z, 1);
  if (u && y < u.ceil - 0.2) return 'beton'; // Tunnel und Unterwelt
  if (onMountainRoad(x, z)) return 'asphalt';
  if (Math.abs(x - oldRoadX(z)) < OLD_ROAD_HALF && craterDepth(x, z) > -0.4) return 'asphalt';
  if (zoneAt(CITY, x, z) > 0.5) return streetAt(x, z) > 0.5 ? 'asphalt' : 'schotter';
  if (zoneAt(REFINERY, x, z) > 0.5) return 'beton';
  if (Math.abs(z - canalZ(x)) < CANAL_BED && canalAt(x, z) > 0.5) return 'beton'; // Betonsohle des Kanals
  if (mountainAt(x, z) > 0.25) return 'fels';
  for (const m of MOUNTAINS) if (Math.hypot(x - m.x, z - m.z) < m.R * 0.75) return 'fels';
  return 'sand';
}
