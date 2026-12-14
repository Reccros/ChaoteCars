# Blechbrand

Browser-Autokampfspiel (eigenes Konzept, siehe [docs/konzept.md](docs/konzept.md)).
Aktueller Stand: **Prototyp 0.1** – ein Fahrzeug („Rostbüffel“) auf der Wüsten-Arena „Glutkessel“ gegen 5 Bots.

## Starten

**Am einfachsten:** Doppelklick auf `Blechbrand starten.bat`.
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
| Linke Maustaste | Nietenkanone (überhitzt bei Dauerfeuer) |
| Rechte Maustaste | Kaktusrakete (aufsammeln, zielsuchend) |
| Leertaste | Turbo (Driften lädt ihn auf) |
| Shift | Handbremse / Drift |
| H · M · P · R | Hupe · Ton aus · Pause · Neustart |

## Was im Prototyp drin ist

- Glutkessel mit allen Zonen aus dem Konzept: durchfahrbarer Wasserturm, Salzpfanne (rutschig), Solarfeld (Panele zerbrechen), Kaktushain (Kakteen fallen beim Rammen um), Ölgrube (Rakete setzt sie in Brand), Schrottcanyon, Treibsand, Dünenkamm mit Sprungrampen, zwei Container-Tribünen mit jubelnden Zuschauern
- Arcade-Fahrphysik mit Drift, Turbo und Sprüngen
- Nietenkanone mit Hitze, Kaktusrakete, Rammschaden
- Power-ups: Schraubenschlüssel, Nitrokanister, Kaktusraketen
- Staubteufel alle 90 Sekunden, Kommentator Funk-Fritz, Minikarte
- Modus Schrottplatz-Rauferei (4 Minuten, jeder gegen jeden)

Alle Grafiken und Geräusche werden im Code erzeugt, es gibt keine fremden Assets.

## Projektaufbau

| Datei | Inhalt |
|---|---|
| `src/main.ts` | Start, Eingabe, Kamera, Spielschleife |
| `src/game.ts` | Spiellogik: Waffen, Schaden, Bots, Power-ups, Staubteufel |
| `src/arena.ts` | Karte „Glutkessel“ |
| `src/car.ts` | Fahrzeugmodell und Fahrphysik |
| `src/hud.ts`, `src/style.css` | Anzeige im Werkstatt-Klemmbrett-Stil |
| `src/sfx.ts` | Synthetische Soundeffekte |

Technik: TypeScript, Three.js, Vite.
