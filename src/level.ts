// Level mit Erfahrungspunkten (EP). Der Fortschritt wird im Spielstand gespeichert.

/** EP für die einzelnen Taten */
export const XP = { kiste: 5, turm: 25, goldturm: 60, feuerturm: 80, tank: 20, abschuss: 50, truck: 40 } as const;
export const MAX_LEVEL = 50;

/** EP, die man von Level L auf L+1 braucht */
export const xpForNext = (level: number) => 100 + 50 * (level - 1);

/** Level und Fortschritt im aktuellen Level aus den gesamten EP */
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, rest = xp;
  while (level < MAX_LEVEL && rest >= xpForNext(level)) { rest -= xpForNext(level); level++; }
  return { level, into: rest, need: level >= MAX_LEVEL ? 1 : xpForNext(level) };
}

/** Belohnung beim Erreichen eines Levels */
export const levelReward = (level: number) => ({ silber: level * 10, gold: level % 5 === 0 ? 1 : 0 });
