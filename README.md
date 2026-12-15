# Chaoten Cars

Browser-Autokampfspiel (eigenes Konzept, siehe [docs/konzept.md](docs/konzept.md)).
Aktueller Stand: **Prototyp 0.4** – vier detaillierte Fahrzeuge in einer 800 x 800 m großen zerbombten Dünenwüste mit Wachtürmen, Ruinen als Deckung, Tanklagern und Kisten.

## Starten

**Am einfachsten:** Doppelklick auf `Blechbrand-starten.bat`.
Beim ersten Mal werden die Pakete installiert, danach öffnet sich das Spiel im Browser unter http://localhost:5173.
Das schwarze Fenster offen lassen, solange du spielst.

Oder im Terminal in diesem Ordner:

```powershell
npm install
npm run dev
```

Jede gespeicherte Änderung am Code lädt die Seite automatisch neu (Live-Reload).

## Mehrspieler (bis 20 Spieler)

`Mehrspieler-starten.bat` (oder `npm run online`) baut das Spiel und startet den Server auf Port 8787.
Im Heimnetz öffnen alle `http://<IP des PCs>:8787`. Namen stehen über den Autos, aber nur bei freier Sicht.
Details und V-Server-Betrieb: `docs/UEBERGABE.md`.

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D / Pfeile | Fahren und lenken |
| Maus | Zielen |
| Linke Maustaste | Schießen (gekaufte Waffe) |
| 1 – 4 | Gekaufte Waffe wechseln |
| Leertaste | Springen |
| F | Nitro (Driften lädt es auf) |
| Shift | Handbremse / Drift |
| B | Shop-Seite (Werkstatt) mit den Reitern Autos und Waffen |
| V | Kamera: hinter dem Auto (Standard) / von oben |
| H · M · P · R | Hupe · Ton aus · Pause · Neustart |

## Spielablauf

- Du startest ohne Waffe und mit 150 Silber.
- **Silber** gibt es aus Kisten (zufällig 3 bis 12) und für zerstörte Türme (40). Andere Drops gibt es nicht.
- **Gold** ist selten: 1 Gold pro zerstörtem Turm.
- **Shop-Seite (B), Reiter Waffen:** Schrotschleuder (120 Silber), Funkenbogen (350 Silber), Ölwerfer (550 Silber), Kaktusrakete (5 Gold).
  Gekaufte Waffen, Autos und das Geld bleiben im Browser gespeichert.
- **Reiter Autos:** Rostbüffel (Pickup, Allrounder, gratis), Sandfloh (Buggy, 250 Silber), Zischer (Sportcoupé, 450 Silber), Brummbär (Dreiachs-Lastwagen, 4 Gold).
- **Kisten:** 20 Holzkisten liegen auf zwei Ringen um die Kesselmitte. Eine Lichtsäule zeigt die nächste. Eingesammelte Kisten tauchen nach 40 Sekunden wieder auf.
- **Vier Wachtürme** greifen jeden Spieler an, der in ihrem roten Kreis ist. Zerstörte Türme werden nach 40 Sekunden wieder aufgebaut.
  Ohne Waffe kann man Türme auch mit Schwung rammen.

## Karte „Glutkessel“

Eine verwüstete Wüste nach dem Krieg, 800 x 800 m: weite, sanfte Dünen, Bombenkrater, Brandflecken,
ein zerstörtes Windrad, dunkelgraue Häuserruinen und Mauerreste als Deckung (Schüsse bleiben daran hängen),
vier Tanklager und draußen Ruinen, Wracks und Rauchsäulen. Der Rand steigt sanft an und bleibt befahrbar.

**Explosionen** gibt es in vier Größen: klein (Granateneinschlag), mittel (Rakete), groß (Turm oder Auto)
und riesig (Tanklager, mit Pilzwolke und Druckwelle, die Autos wegschleudert). Je größer, desto stärker geht der Feuerball auf.

Alle Grafiken und Geräusche werden im Code erzeugt, es gibt keine fremden Assets.
Die Geräusche (Motor mit Gangwechsel, Reifenquietschen, Waffen, Explosionen mit Hall) werden live synthetisiert.

## Projektaufbau

| Datei | Inhalt |
|---|---|
| `src/main.ts` | Start, Eingabe, Kamera, Shop-Bedienung, Motorgeräusch |
| `src/game.ts` | Spiellogik: Waffen, Türme, Tanklager, Deckung, Schaden, Kisten |
| `src/arena.ts` | Gelände und Kulisse der Karte |
| `src/car.ts` | Fahrphysik im Gelände und Waffenmodelle |
| `src/carmodels.ts` | Detaillierte Fahrzeugmodelle (Karosserie, Räder, Lack, Glas, Licht) |
| `src/explosions.ts` | Explosionen in vier Größen |
| `src/preview.ts` | Vorschaubilder für die Shop-Seite |
| `src/tower.ts` | Wachturm |
| `src/vehicles.ts` | Die vier Start-Chassis und ihre Werte |
| `src/weapons.ts` | Waffenliste und Preise |
| `src/save.ts` | Spielstand (Silber, Gold, gekaufte Autos und Waffen) |
| `src/hud.ts`, `src/style.css` | Anzeige und Shop-Seite |
| `src/sfx.ts` | Synthetische Soundeffekte |

Technik: TypeScript, Three.js, Vite.
