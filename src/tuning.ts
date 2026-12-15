// Tuning in der Werkstatt: Motor, Reifen und Federung in drei Stufen, dazu Lackfarben und Aufkleber.
// Gilt je Auto (jedes Auto hat sein eigenes Tuning).

import type { VehicleId } from './vehicles';

export type TunePart = 'motor' | 'reifen' | 'federung';
export interface Tune { motor: number; reifen: number; federung: number; color: number | null; decal: DecalId | null;
  /** Aufkleber: Drehung in Grad, Lage längs (-1 hinten … 1 vorn) und in der Höhe (-1 … 1), Größe */
  decalRot?: number; decalX?: number; decalY?: number; decalS?: number;
  /** höchste gekaufte Stufe je Teil (in der Garage kann man darunter zurückschalten) */
  own?: Partial<Record<TunePart, number>>; }
/** höchste gekaufte Stufe eines Teils */
export const ownedLevel = (t: Tune, p: TunePart) => Math.max(t[p], t.own?.[p] ?? 0);
export const emptyTune = (): Tune => ({ motor: 0, reifen: 0, federung: 0, color: null, decal: null });
export type TuneStock = Partial<Record<VehicleId, Tune>>;

export const TUNE_PARTS: { id: TunePart; name: string; desc: string; levels: string[] }[] = [
  { id: 'motor', name: 'Motor', desc: 'Mehr Leistung: höheres Höchsttempo und kräftigere Beschleunigung.', levels: ['Sportluftfilter und Auspuff', 'Geschmiedete Kolben, schärfere Nockenwelle', 'Turbolader mit Ladeluftkühler'] },
  { id: 'reifen', name: 'Reifen', desc: 'Mehr Grip in Kurven und auf Sand, präziseres Lenken.', levels: ['Grobstollige Geländereifen', 'Weichere Gummimischung', 'Rennreifen mit Wüstenprofil'] },
  { id: 'federung', name: 'Federung', desc: 'Längerer Federweg: höhere Sprünge, ruhiger über Dünen, besser am Hang.', levels: ['Verstärkte Stoßdämpfer', 'Einstellbares Fahrwerk', 'Langhub-Rennfahrwerk'] },
];
/** Preis der Stufe 1, 2, 3 */
export const TUNE_PRICE: { n: number; currency: 'silber' | 'gold' }[] = [
  { n: 150, currency: 'silber' }, { n: 400, currency: 'silber' }, { n: 3, currency: 'gold' },
];

/** Wirkung des Tunings auf die Fahrwerte (Faktoren) */
export function tuneMul(t: Tune | undefined) {
  const m = t?.motor ?? 0, r = t?.reifen ?? 0, f = t?.federung ?? 0;
  return {
    speed: 1 + 0.06 * m,
    accel: 1 + 0.09 * m,
    grip: 1 + 0.08 * r + 0.03 * f,
    steer: 1 + 0.04 * r,
    jump: 1 + 0.07 * f,
    slope: 1 + 0.05 * f,
  };
}

export const PAINTS: { name: string; color: number }[] = [
  { name: 'Wüstensand', color: 0xc9a46a }, { name: 'Rostrot', color: 0x8e3522 }, { name: 'Olivgrün', color: 0x55623a },
  { name: 'Nachtschwarz', color: 0x1d1c1b }, { name: 'Polarweiß', color: 0xe6e2d8 }, { name: 'Kobaltblau', color: 0x1f4f9a },
  { name: 'Giftgrün', color: 0x6fc22a }, { name: 'Signalorange', color: 0xe8641a }, { name: 'Purpur', color: 0x6a2a7a },
];
export const PAINT_PRICE = 120; // Silber

export type DecalId = 'flammen' | 'nummer' | 'blitz' | 'hai' | 'streifen' | 'stern';
export const DECALS: { id: DecalId; name: string }[] = [
  { id: 'flammen', name: 'Flammen' }, { id: 'nummer', name: 'Startnummer 27' }, { id: 'blitz', name: 'Blitz' },
  { id: 'hai', name: 'Haifischmaul' }, { id: 'streifen', name: 'Rennstreifen' }, { id: 'stern', name: 'Wüstenstern' },
];
export const DECAL_PRICE = 80; // Silber

const decalCache = new Map<DecalId, HTMLCanvasElement>();
/** Aufkleber als Bild (256 × 128, durchsichtiger Hintergrund) */
export function decalCanvas(id: DecalId): HTMLCanvasElement {
  let c = decalCache.get(id);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round';
  if (id === 'flammen') {
    // Flammenzungen von vorn nach hinten
    for (const [col, s] of [['#c81e0e', 1], ['#f07a12', 0.78], ['#ffd23a', 0.5]] as const) {
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, 64 - 40 * s);
      for (let i = 0; i < 5; i++) {
        const x = 40 + i * 44, y = 64 + (i % 2 ? 1 : -1) * 34 * s;
        g.quadraticCurveTo(x - 10, 64 - 50 * s, x + 18, y - 6 * s);
        g.quadraticCurveTo(x, 64, x + 22, 64 + (i % 2 ? -1 : 1) * 12 * s);
      }
      g.lineTo(250 * s + 6, 64);
      g.quadraticCurveTo(120, 64 + 50 * s, 0, 64 + 40 * s); g.closePath(); g.fill();
    }
  } else if (id === 'nummer') {
    g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(128, 64, 58, 0, Math.PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#1d1c1b'; g.stroke();
    g.fillStyle = '#1d1c1b'; g.font = 'bold 72px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('27', 128, 68);
  } else if (id === 'blitz') {
    g.fillStyle = '#ffd21a'; g.strokeStyle = '#1d1c1b'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(10, 48); g.lineTo(120, 40); g.lineTo(108, 62); g.lineTo(246, 52); g.lineTo(130, 92); g.lineTo(140, 72); g.lineTo(14, 80); g.closePath();
    g.fill(); g.stroke();
  } else if (id === 'hai') {
    // Maul mit Zähnen (vorne), Auge
    g.fillStyle = '#7a0f12';
    g.beginPath(); g.moveTo(256, 30); g.quadraticCurveTo(150, 64, 256, 104); g.closePath(); g.fill();
    g.fillStyle = '#f4f1e8';
    for (let i = 0; i < 6; i++) {
      const y = 36 + i * 11, x = 256 - Math.sin(((y - 30) / 74) * Math.PI) * 52;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16, y + 4); g.lineTo(x, y + 9); g.fill();
    }
    g.fillStyle = '#111'; g.beginPath(); g.arc(178, 34, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(181, 31, 3, 0, Math.PI * 2); g.fill();
  } else if (id === 'streifen') {
    g.fillStyle = '#f4efe2'; g.fillRect(0, 30, 256, 22); g.fillRect(0, 76, 256, 22);
    g.fillStyle = '#c81e0e'; g.fillRect(0, 56, 256, 16);
  } else {
    g.fillStyle = '#f4efe2'; g.strokeStyle = '#1d1c1b'; g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 22 : 56;
      g.lineTo(128 + Math.cos(a) * r, 66 + Math.sin(a) * r);
    }
    g.closePath(); g.fill(); g.stroke();
  }
  decalCache.set(id, c);
  return c;
}
