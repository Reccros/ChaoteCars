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
  // Komfort (Esc-Menü → Steuerung)
  keys: Record<KeyAction, string>; // Tastenbelegung (KeyboardEvent.code)
  aimSens: number;  // Controller-Zielempfindlichkeit in %
  invertY: boolean; // Controller: Zielen hoch/runter umkehren
  rumble: boolean;  // Controller vibriert bei Explosionen
  deadzone: number; // Controller-Totzone in %
  camDist: number;  // Kameraabstand in %
  radar: Sight;     // Radar-Reichweite (nah/mittel/weit)
  ranks: boolean;   // Rangliste oben links anzeigen
  ambient: number;  // Umgebungsgeräusche 0..100
  physik: 'neu' | 'alt'; // Fahrphysik: neues Zwei-Achsen-Modell oder die alte zum Vergleichen
  schaden: 'aus' | 'leicht' | 'voll'; // wie stark Schaden aufs Fahren wirkt (nur neue Fahrphysik)
}

const KEY = 'blechbrand-settings-v1';

/** Aktionen, deren Taste man im Menü ändern kann (Name für die Anzeige) */
export const KEY_ACTIONS = {
  vor: 'Gas', zurueck: 'Bremse / Rückwärts', links: 'Links lenken', rechts: 'Rechts lenken',
  drift: 'Handbremse / Drift', sprung: 'Springen', nitro: 'Nitro', reparatur: 'Reparatur',
  munition: 'Munition wechseln', rauch: 'Rauchgranate', blend: 'Blendgranate', mine: 'Mine legen', shop: 'Shop',
  kamera: 'Kamera wechseln', hupe: 'Hupe', rangliste: 'Rangliste ein/aus',
} as const;
export type KeyAction = keyof typeof KEY_ACTIONS;
export const defaultKeys = (): Record<KeyAction, string> => ({
  vor: 'KeyW', zurueck: 'KeyS', links: 'KeyA', rechts: 'KeyD', drift: 'ShiftLeft', sprung: 'Space', nitro: 'KeyF',
  reparatur: 'KeyR', munition: 'KeyT', rauch: 'KeyG', blend: 'KeyQ', mine: 'KeyX', shop: 'KeyB', kamera: 'KeyV', hupe: 'KeyH', rangliste: 'Tab',
});
/** lesbarer Name einer Taste */
export function keyName(code: string) {
  const fixed: Record<string, string> = { Space: 'Leertaste', ShiftLeft: 'Shift links', ShiftRight: 'Shift rechts', ControlLeft: 'Strg links', ControlRight: 'Strg rechts',
    AltLeft: 'Alt', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Feststell', Backspace: 'Rücktaste' };
  if (fixed[code]) return fixed[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
export const defaultSettings = (): Settings => ({
  master: 80, engine: 80, effects: 90, quality: 'hoch', shadows: true, sight: 'mittel', fov: 50, shake: true,
  keys: defaultKeys(), aimSens: 100, invertY: false, rumble: true, deadzone: 20, camDist: 100, radar: 'mittel', ranks: true, ambient: 70, physik: 'neu', schaden: 'leicht',
});

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...defaultSettings(), ...(JSON.parse(raw) as Partial<Settings>) };
      s.keys = { ...defaultKeys(), ...s.keys };
      return s;
    }
  } catch { /* kaputte Einstellungen: Standard nehmen */ }
  return defaultSettings();
}

export function storeSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const SIGHT_FAR: Record<Sight, number> = { nah: 300, mittel: 430, weit: 650 };
export const QUALITY_RATIO: Record<Quality, number> = { niedrig: 0.7, mittel: 1, hoch: 2 };
