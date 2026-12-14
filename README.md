# Blechbrand

Browser-Autokampfspiel (eigenes Konzept, siehe [docs/konzept.md](docs/konzept.md)).
Aktueller Stand: **Prototyp 0.3** – vier Start-Chassis in einer zerbombten 3D-Dünenwüste mit Wachtürmen und Kistenroute.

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

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D / Pfeile | Fahren und lenken |
| Maus | Zielen |
| Linke Maustaste | Schießen (gekaufte Waffe) |
| 1 – 4 | Gekaufte Waffe wechseln |
| Leertaste | Turbo (Driften lädt ihn auf) |
| Shift | Handbremse / Drift |
| B | Shop (Werkstatt): Waffen kaufen, Fahrzeug wählen |
| V | Kamera: hinter dem Auto (Standard) / von oben |
| H · M · P · R | Hupe · Ton aus · Pause · Neustart |

## Spielablauf

- Du startest ohne Waffe und mit 150 Silber.
- **Silber** gibt es für Münzstapel auf der Karte (15) und für zerstörte Türme (40).
- **Gold** ist selten: 1 Gold pro zerstörtem Turm.
- **Shop (B):** Schrotschleuder (120 Silber), Funkenbogen (350 Silber), Ölwerfer (550 Silber), Kaktusrakete (5 Gold).
  Gekaufte Waffen und das Geld bleiben im Browser gespeichert.
- **Fahrzeuge (kostenlos, im Shop):** Sandfloh (Buggy, schnell und leicht), Rostbüffel (Pickup, Allrounder, mehr Rammschaden), Brummbär (Lastwagen, schwer und robust), Zischer (Sportcoupé, wendig, Turbo lädt schneller).
- **Kistenroute:** 10 Holzkisten liegen auf einer Runde. Der gelbe Pfeil zeigt zur nächsten. Jede Kiste bringt 10 Silber, die ganze Runde 50 Silber extra, und die Bestzeit wird gespeichert.
- **Vier Wachtürme** greifen jeden Spieler an, der in ihrem roten Kreis ist. Zerstörte Türme werden nach 40 Sekunden wieder aufgebaut.
  Ohne Waffe kann man Türme auch mit Schwung rammen.

## Karte „Glutkessel“

Eine verwüstete Wüste nach dem Krieg: Dünen mit Höhen und Tiefen, Bombenkrater, Brandflecken,
Ruinen, Wracks und Rauchsäulen am Rand, Asche in der Luft. In der Spielfläche gibt es keine festen Hindernisse.
Über Dünenkämme springt man bei hohem Tempo.

Alle Grafiken und Geräusche werden im Code erzeugt, es gibt keine fremden Assets.
Die Geräusche (Motor mit Gangwechsel, Reifenquietschen, Waffen, Explosionen mit Hall) werden live synthetisiert.

## Projektaufbau

| Datei | Inhalt |
|---|---|
| `src/main.ts` | Start, Eingabe, Kamera, Shop-Bedienung, Motorgeräusch |
| `src/game.ts` | Spiellogik: Waffen, Türme, Schaden, Einsammeln |
| `src/arena.ts` | Gelände und Kulisse der Karte |
| `src/car.ts` | Fahrzeugmodell und Fahrphysik im Gelände |
| `src/tower.ts` | Wachturm |
| `src/vehicles.ts` | Die vier Start-Chassis und ihre Werte |
| `src/weapons.ts` | Waffenliste und Preise |
| `src/save.ts` | Spielstand (Silber, Gold, gekaufte Waffen) |
| `src/hud.ts`, `src/style.css` | Anzeige und Shop im Werkstatt-Klemmbrett-Stil |
| `src/sfx.ts` | Synthetische Soundeffekte |

Technik: TypeScript, Three.js, Vite.
