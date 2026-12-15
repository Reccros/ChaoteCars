// Einstellungen aus dem Esc-Menü, im Browser gespeichert.

export type Quality = 'niedrig' | 'mittel' | 'hoch';
export type Sight = 'nah' | 'mittel' | 'weit';

export interface Settings {
  master: number;   // 0..100
  engine: number;   // 0..100
  effects: number;  // 0..100
  quality: Quality; // Auflösung
  shadows: boolean;
  sight: Sight;     // Sichtweite durch den Dunst
  fov: number;      // Sichtfeld in Grad
  shake: boolean;   // Kamerawackeln bei Explosionen
}

const KEY = 'blechbrand-settings-v1';
export const defaultSettings = (): Settings => ({
  master: 80, engine: 80, effects: 90, quality: 'hoch', shadows: true, sight: 'mittel', fov: 50, shake: true,
});

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings(), ...(JSON.parse(raw) as Partial<Settings>) };
  } catch { /* kaputte Einstellungen: Standard nehmen */ }
  return defaultSettings();
}

export function storeSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const SIGHT_FAR: Record<Sight, number> = { nah: 300, mittel: 430, weit: 650 };
export const QUALITY_RATIO: Record<Quality, number> = { niedrig: 0.7, mittel: 1, hoch: 2 };
