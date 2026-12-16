// Antrieb der neuen Fahrphysik: Drehmomentkurve, Übersetzungen, Schaltlogik und Luftwiderstand.
// Prinzipien wie bei GTA V (feste Spreizung vom ersten zum letzten Gang, flaches Drehmoment bis kurz
// vor den Begrenzer, Luftwiderstand mit dem Quadrat des Tempos), alle Werte und die Umsetzung sind eigene.

export type MotorArt = 'normal' | 'diesel' | 'drehfreudig' | 'elektro';

/** Zugkraft bei flachem Drehmoment = accel × driveK × Übersetzung. Autos mit wenigen Gängen haben große
 *  Sprünge zwischen den Gängen und bekommen etwas mehr Kraft, damit sie in der Mitte nicht durchhängen. */
export const driveK = (gears: number) => 0.5 * (1 + 0.08 * (6 - gears));
/** Anfahren: höchstens so viel mehr Zug als der accel-Wert (sonst springen Autos mit 6 Gängen aus dem Stand) */
export const LAUNCH_CAP = 1.3;
/** Drehzahl, bei der die Kupplung im 1. Gang schleift (0..1 bis zum Begrenzer) */
export const LAUNCH_RPM = 0.45;
/** Rollwiderstand (1/s) ohne Untergrund */
export const ROLL = 0.1;
/** Motorbremse ohne Gas (1/s im höchsten Gang, in kleinen Gängen mehr) */
export const ENGINE_BRAKE = 0.72;
/** Zug während des Schaltens (Anteil) */
export const SHIFT_PULL = 0.2;
/** Elektro: volle Kraft bis zu diesem Anteil vom Höchsttempo, darüber begrenzt die Leistung */
export const EV_KNEE = 0.4;

/** Drehmoment über der Drehzahl n (0 = Leerlauf, 1 = Begrenzer) als Anteil vom Höchstwert */
export function torque(n: number, art: MotorArt): number {
  n = Math.max(0, Math.min(1, n));
  if (art === 'diesel') return n < 0.15 ? 0.8 + 0.2 * n / 0.15 : n < 0.6 ? 1 : 1 - 0.4 * (n - 0.6) / 0.4;
  if (art === 'drehfreudig') return n < 0.45 ? 0.7 + 0.3 * n / 0.45 : n < 0.9 ? 1 : 1 - 0.2 * (n - 0.9) / 0.1;
  return n < 0.3 ? 0.75 + 0.25 * n / 0.3 : n < 0.8 ? 1 : 1 - 0.35 * (n - 0.8) / 0.2;
}

/** Motorart aus den Motordaten (Diesel zieht früh, Drehorgeln oben raus) */
export function motorArt(m: { diesel: boolean; electric: boolean; redline: number }): MotorArt {
  return m.electric ? 'elektro' : m.diesel ? 'diesel' : m.redline >= 7000 ? 'drehfreudig' : 'normal';
}

/**
 * Höchsttempo, das die Physik vor dem Getriebe-Umbau erreicht hat (Zugkraft gegen Rollwiderstand).
 * Daran wird der Luftwiderstand geeicht, damit kein Auto schneller oder langsamer wird als vorher.
 */
export function oldTop(accel: number, vmax: number, drag: number): number {
  const f = (x: number) => accel * (1 - 0.7 * x ** 1.5) - drag * vmax * x;
  if (f(1) >= 0) return vmax;
  let lo = 0.2, hi = 1;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return vmax * lo;
}

/** Zugkraft (m/s²) im Gang g bei Raddrehzahl w; gt = Gang-Endgeschwindigkeiten (schon skaliert) */
export function pull(art: MotorArt, accel: number, gt: number[], g: number, w: number, throttle: number): number {
  const last = gt.length - 1;
  if (art === 'elektro') {
    const vk = gt[last] / 1.04 * EV_KNEE;
    return Math.min(accel, accel * vk / Math.max(w, 1e-3));
  }
  const r = gt[last] / gt[g];
  const n = Math.max(w / gt[g], g === 0 ? LAUNCH_RPM * throttle : 0);
  return Math.min(accel * LAUNCH_CAP, accel * driveK(gt.length) * r * torque(n, art));
}

/** Luftwiderstand (1/m) so, dass das Auto bei vTop genau so viel Zug hat, wie Luft und Rollen bremsen */
export function dragFor(art: MotorArt, accel: number, gt: number[], vTop: number, roll: number): number {
  const F = pull(art, accel, gt, gt.length - 1, vTop, 1);
  return Math.max(0, F - roll * vTop) / (vTop * vTop);
}
