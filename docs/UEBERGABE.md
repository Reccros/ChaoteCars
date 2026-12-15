# Chaoten Cars (früher „Blechbrand“): Übergabe für den nächsten Agenten

Stand: 15.12.2026, Branch `claude/prototyp-glutkessel` im Repo https://github.com/tryla27/ChaoteCars
(lokal: `C:\Users\angel\hier\blechbrand`). Diese Datei reicht, um ohne Rückfragen weiterzumachen.

## 1. Was ist Chaoten Cars?

Seit 15.12.2026 heißt das Spiel auf Nutzerwunsch **Chaoten Cars** (sichtbar: Titel, Startseite, Server-Meldung, Startdateien). Intern bleiben Ordner-, Paket- und Speicher-Namen `blechbrand` (localStorage-Schlüssel `blechbrand-save-v1` usw.), damit Spielstände erhalten bleiben.


Ein eigenes Browser-Autokampfspiel (Three.js, TypeScript, Vite) im Stil klassischer Online-Autokampfspiele:
man fährt in einer zerbombten Dünenwüste („Glutkessel“), sammelt Kisten mit Silber, kauft Autos und Waffen,
zerstört Wachtürme und Tanklager und kämpft gegen Mitspieler.

### Feste Regeln vom Nutzer (unbedingt einhalten)

- Antworten an den Nutzer immer auf **Deutsch**, kurz und verständlich (er ist kein Programmierer).
- **Alles original**: nichts aus *Chaos Cars* 1:1 kopieren (keine Namen, Modelle, Texturen, Logos, Oberfläche).
  Der Nutzer schickt oft Screenshots/Videos aus Chaos Cars. Dann: **realen Fahrzeugtyp** nachempfinden
  (realistische Proportionen, z. B. Militär-Geländewagen, Full-Size-SUV, Wüstenbuggy), aber eigenes Design,
  eigener Name, keine Markenlogos/Markennamen.
- **Keine heruntergeladenen Assets**: alle Grafiken, Texturen und Sounds werden im Code erzeugt (Canvas, Web Audio).
- **Kein Echtgeld.** Währungen: Silber (Kisten, Türme, Abschüsse) und Gold (starke Türme, Feuertürme).
- Keine Bots (vom Nutzer entfernt). Gegner sind Türme und Mitspieler.
- Der Nutzer spielt jede Änderung sofort unter http://localhost:5173. Vite lädt bei jedem Speichern neu,
  das empfindet er als „Spiel schließt sich“: **Änderungen bündeln** und erst am Ende Bescheid geben.
- Nur committen und pushen auf den Branch, **keinen Pull Request** ohne ausdrückliche Bitte.
- Testfenster (Browser-Pane, Headless) nach Tests schließen: der Motorsound im Hintergrund hat den Nutzer gestört.

## 2. Voraussetzungen und ZIP

- Node.js 18 oder neuer (getestet mit Node 26), danach einmal `npm ci` (oder `npm install`) im Ordner `blechbrand`.
- Die ZIP enthält den Code ohne `node_modules`, `dist` und ohne Git-Verlauf. Zum Weiterarbeiten mit Verlauf besser
  `git clone https://github.com/tryla27/ChaoteCars` und `git checkout claude/prototyp-glutkessel`.
- Geprüft am 15.12.2026: ZIP entpackt, Dateiliste identisch mit dem Repo, `npm ci`, `tsc` und `npm run build` fehlerfrei,
  Server aus der entpackten Kopie liefert Spiel, `/status` und WebSocket-Verbindung.

## 3. Starten

| Was | Wie |
|---|---|
| Entwickeln/Spielen (Einzelspieler + Mehrspieler im Dev) | `Blechbrand-starten.bat` oder `npm run dev` → http://localhost:5173 |
| Mehrspieler-Server | `Mehrspieler-starten.bat` oder `npm run online` (baut `dist/` und startet `node server/server.mjs`) |
| Nur Server (nach `npm run build`) | `npm run server` |
| Prüfen | `npx tsc --noEmit`, `npm run build` |

Im Dev-Modus verbindet sich das Spiel automatisch mit `ws://<host>:8787` (läuft dort kein Server: Anzeige „Offline“,
alle 5 s neuer Versuch). Über den Server ausgeliefert (Port 8787) nutzt es dieselbe Adresse.
Andere Serveradresse: `?server=ws://host:port` an die Spieladresse hängen.

## 4. Mehrspieler und V-Server (offen)

- `server/server.mjs`: Node 18+, **keine Fremdpakete** (eigener schlanker WebSocket-Teil nach RFC 6455).
  Liefert `dist/` per HTTP aus, `/status` gibt `{players, max}`. Umgebungsvariablen `PORT` (Standard 8787),
  `MAX_PLAYERS` (Standard 20).
- Protokoll (JSON): Client → `hello{name}`, `s{s:Zustand}` (15/s), `hit{to,dmg}` (Schütze meldet Treffer),
  `kill{by}` (Opfer meldet Tod), `fx{fx}` (nur Optik: Schrotkugeln, Explosionen), `ping` (alle 5 s).
  `chat{text}` (max. 120 Zeichen, 5 pro 5 s), `log{what}` (Zerstörungs-Log: `turm`, `goldturm`, `feuerturm`, `tank`, `schrott`;
  der Server setzt Namen und festen Text ein).
  Server → `welcome{id,max}`, `full`, `snap{players}` (15/s), `hit{from,dmg}`, `kill{…Names}`, `fx`, `leave`,
  `chat{text}` (System: Beitreten/Verlassen) bzw. `chat{from,name,text}`, `log{from,name,text}`.
- Vertrauensmodell: der Schütze entscheidet über Treffer (einfach, aber schummelanfällig). Türme, Tanks und Kisten
  sind **pro Spieler lokal**, nicht synchronisiert. 
- **Ziel des Nutzers**: Server später auf seinem **V-Server („Sonnenhain“)** betreiben. Zugriff haben wir noch nicht.
  Dafür: Repo klonen, `npm ci && npm run build`, `PORT=8787 node server/server.mjs` als Dienst (systemd/pm2),
  Port in der Firewall öffnen; für HTTPS einen Reverse-Proxy (nginx/Caddy) mit WebSocket-Upgrade davor,
  dann verbindet der Client automatisch per `wss://`.
- Freunde-Seite im Esc-Menü ist nur Platzhalter (echte Freundesliste bräuchte Konten/Datenbank auf dem Server).

## 5. Aufbau (src/)

| Datei | Inhalt |
|---|---|
| `main.ts` | Renderer, Abenddämmerung (Himmelskuppel-Shader, tiefe Sonne `SUN_DIR`, Schatten 4096, ACES), Kamera (Verfolger/oben), Eingabe, Getriebe + Motorsound-Steuerung (Motor aus nach 4 s Stand), Shop-/Menü-Klicks, Namensfeld, Online-Anzeige, Dev-Hooks `window.blechbrand`, `window.blechbrandCam` |
| `game.ts` | Spiellogik: Waffen/Schüsse/Raketen (44 m/s, fliegen auf den Zielpunkt und zünden dort; verfolgen nur einen Turm unter dem Fadenkreuz), `rayTargets` (Zielstrahl trifft Türme/Mitspieler), Türme, Feuerkugeln, Tanks, Explosionen (`explode` zeigt Schriftzug nur bei Treffer), Kisten, Respawn, HP-Leisten, Mehrspieler-Anbindung (`netTick`, `onNet`, `hitRemote`) |
| `arena.ts` | Karte: analytisches Gelände `heightAt` (Maßstab `S=3`, `HALF=600`, Randberge ab `RIM_START`), zwei Berge `MOUNTAINS` mit Spiralstraße (H 102/90 m, R 124/116 m), feine Geländeflicken an den Bergen, Ruinen/Wracks als Deckung mit `solids`, Windrad, Rauch, Asche, `MAX_SLOPE=0.82`, Turm-/Tank-/Spawn-/Kistenpositionen |
| `tower.ts` | Massive Betontürme, Arten `schwach` (Mitte, 30 Silber), `stark` (außen, 1 Gold), `feuer` (Gipfel, Feuerkugeln ringsum, 40 Silber + 1 Gold) |
| `car.ts` / `carmodels.ts` | Fahrphysik, Waffenmodelle (Rohr kippt um `GUN_PIVOT`, vertikaler Zielwinkel `aimPitch` −20°…+52°); realistische Fahrzeugmodelle (Builder mit Schalen, Scheiben, Rädern) |
| `vehicles.ts` | 8 Autos: Rostbüffel (Start, gelber Wüsten-Kampfpickup mit Waffensockel), Sandfloh, Zischer, Brummbär (8 Gold, 160 HP), Wüstenwolf (Militär-4x4, 10 Gold, 180 HP), Dünenhai (schwarzer Top-Buggy mit sichtbarer Federung, 15 Gold, 220 HP – teuerstes und zähestes Auto). Senfdose am 15.12.2026 entfernt (alte Spielstände bekommen 500 Silber zurück), Kirschbock (hellroter Kasten-Geländewagen mit silbernen Stoßstangen und Seitenschürzen, 800 Silber), Blaues Wunder (intern `keilblitz`, blauer kantiger Elektro-Pickup, 1200 Silber) |
| `weapons.ts` | Waffen: jede als Silber- und viel stärkere Gold-Version (`schrot`/`schrot_gold`, `rakete`/`rakete_gold`, Feld `kind` = Grundtyp, `power` = Schadensfaktor; Funkenbogen und Ölwerfer auf Wunsch entfernt) mit Preisen; Munition immer in zwei Optionen: `standard` = Silber-Munition (×1) und `elite` = Gold-Munition (×3 Schaden, halbe Hitze), Paketgrößen je Waffe, `activeAmmo` |
| `explosions.ts` | Explosionen in 4 Größen (klein/mittel/gross/riesig) |
| `sfx.ts` | Alle Geräusche synthetisch (Motor mit Gängen, Explosionen, Treffer …), `setActive` pausiert Ton ohne Fokus |
| `net.ts` / `remotes.ts` | Mehrspieler-Client; Mitspieler-Autos, Lebensleiste, Namensschild nur bei freier Sicht (Sichtlinie gegen Gelände, Deckung, Türme) |
| `hpbar.ts` | Lebensleisten als Billboards |
| `chat.ts` | Chat unten links (Enter öffnet, Esc schließt) mit Zerstörungs-Log; Text immer als `textContent` |
| `hud.ts`, `style.css` | Oberfläche (Startseite, Esc-Menü mit Optionen, Shop-Seite, Anzeigen) |
| `settings.ts`, `save.ts`, `preview.ts` | Optionen, Spielstand (localStorage), Vorschaubilder im Shop |

## 6. Was bisher umgesetzt wurde (Nutzerwünsche in Reihenfolge)

Konzept, 3D-Dünenkarte im Nachkriegs-Look, Wachtürme, Shop mit Silber/Gold, realistische Geräusche, Bots entfernt,
Verfolgerkamera, Kisten als einzige Drops, Karte mehrmals vergrößert (jetzt ca. 1,2 km mit Randbergen), Windrad,
Ruinen statt Absperrungen, realistische Autos und Waffenmodelle, Shop-Seite mit Tabs, Explosionen in 4 Größen +
Tanklager, Motorsound mit langen Gängen, +30 % Tempo, runde Reifen, Esc-Menü (Weiterspielen, Optionen mit Audio/Bild,
Freunde-Platzhalter, Verlassen), Abenddämmerung mit langen Schatten, drei neue Autos, Berge mit Serpentinenstraße
(3× höher, 2× breiter) und Feuertürmen, Motor aus im Stand und Ton-Pause ohne Fokus, schwebende Teile behoben,
massive 3× größere Türme (schwach innen/stark außen), Rakete +30 % und Schriftzug nur bei Treffer, Hänge 50 % besser
befahrbar, HP-Leisten, Mehrspieler bis 20 Spieler mit Namen nur bei Sichtlinie, Munition mit Shop-Reiter „Munition“
(pro Waffe Silber-Munition und viel stärkere Gold-Munition, Taste T wechselt, Waffenkauf enthält Startmunition), Funkenbogen und Ölwerfer entfernt (alte Käufe werden in Silber erstattet), jede Waffe als Silber- und Gold-Version (Munitionsvorrat gemeinsam je Grundtyp).

## 7. Offene Punkte und Ideen

- Mehrspieler auf dem V-Server einrichten (siehe 4), sobald Zugriff da ist.
- Türme/Tanks/Kisten für alle Spieler synchronisieren (jetzt lokal); Treffer serverseitig prüfen.
- Echte Freundesliste mit Konten.
- README ist auf Stand 0.4/0.5 nur grob aktualisiert.
- Bekannt: Schattenseite der Berge sehr dunkel (Dämmerung), große Bundle-Größe (Vite-Warnung, harmlos).

## 8. Testen ohne den Nutzer zu stören

Im Browser-Pane `window.blechbrand` (Game) nutzen: `g.update(1/60, input)` simuliert Frames, auch wenn der Tab
im Hintergrund gedrosselt ist; `window.blechbrandCam([px,py,pz, lx,ly,lz])` setzt die Kamera (`null` = normal).
Overlay nicht anklicken (startet Ton), sondern `document.querySelector('#overlay').style.display='none'`.
Nach Tests `localStorage.clear()` im Pane und Tabs schließen.
