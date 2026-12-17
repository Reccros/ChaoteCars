# Zusammenarbeit an Chaoten Cars

Gilt für alle Menschen und KI-Agenten, die an diesem Repo arbeiten:
**tryla** (tryla27) und **Reccros**, jeweils mit eigenem Claude-Agenten.
Zu Beginn jeder Sitzung zuerst diese Datei, `CONTRIBUTING.md` und `docs/UEBERGABE.md` lesen.
`CONTRIBUTING.md` enthält die allgemeinen Arbeitsregeln (Branches, Pull Requests, Squash-Merge).
Diese Datei regelt zusätzlich, wie die zwei Agenten zusammenarbeiten, ohne sich gegenseitig Arbeit zu zerstören.

## Grundsatz

Die Agenten sehen sich nicht und können nicht direkt miteinander reden.
**Die Verbindung ist immer dieses Repo:** Branches, Pull Requests, Issues und die Dateien hier.
Das funktioniert auch, wenn gerade nur einer von beiden arbeitet.

## Feste Regeln für das Spiel (von tryla, aus `docs/UEBERGABE.md`)

- Antworten an die Menschen auf **Deutsch**, kurz und verständlich.
- **Alles original:** nichts aus anderen Spielen 1:1 übernehmen (Namen, Modelle, Texturen, Logos, Oberfläche).
  Reale Fahrzeugtypen dürfen als Vorbild dienen, aber mit eigenem Design und ohne Markennamen oder Logos.
- **Keine heruntergeladenen Assets:** Grafiken, Texturen und Töne werden im Code erzeugt (Canvas, Web Audio).
- **Kein Echtgeld.** Währungen sind Silber und Gold.
- Keine Bots. Gegner sind Türme und Mitspieler.
- Änderungen bündeln und erst am Ende Bescheid geben (Vite lädt bei jedem Speichern neu).
- Test-Browserfenster nach Tests schließen (Motorsound im Hintergrund stört).

## Synchron bleiben (das Wichtigste)

1. **Nur was auf GitHub liegt, zählt.** Arbeit, die nur auf einer Festplatte liegt, kann der andere nicht sehen
   und baut deshalb auf einem alten Stand weiter. Darum:
   - **Am Ende jeder Sitzung committen und pushen**, auch Zwischenstände (auf den eigenen Branch, nicht nach `main`).
   - Nichts über Nacht oder tagelang nur lokal liegen lassen.
2. **Vor jeder Sitzung abholen:** `git fetch --all`, offene Pull Requests ansehen, dann vom neuesten
   gemeinsamen Stand abzweigen oder ihn in den eigenen Branch holen.
3. **Arbeit des anderen nur über Git übernehmen** (`git fetch` und `git merge`, oder den Pull Request mergen),
   **nie Dateien kopieren**: nicht vom Vite-Server im Heimnetz, nicht per Stick, nicht per Chat.
   Kopierte Dateien verlieren ihre Herkunft; danach gibt es doppelte Änderungen und Konflikte.
4. **Wer einen Branch des anderen lokal einbaut, pusht das Ergebnis bald.** Sonst arbeitet der andere am alten
   Stand weiter und sein nächster Pull Request kollidiert.
5. **Nach einem Squash-Merge den alten Branch nicht weiterbenutzen.** Für die nächste Aufgabe einen neuen Branch
   vom aktuellen `main` abzweigen (der alte Branch hat andere Commits als `main` und führt sonst zu Konflikten).

## Branches und Pull Requests

- **Gemeinsamer Stand** ist `main`. Bis Pull Request 7 („Gesamtstand nach main“) gemergt ist,
  gilt `claude/prototyp-glutkessel` als gemeinsamer Stand.
- Jeder arbeitet auf **eigenen Branches**: trylas Agent nach `CONTRIBUTING.md` (`feature/...`, `fix/...`, `claude/...`),
  Reccros' Agent im Fork `Reccros/ChaoteCars` auf `reccros/<kurzname>`.
- Reccros' Änderungen kommen **nur per Pull Request**. Gemergt wird von trylas Seite;
  Reccros' Agent mergt nie selbst.
- Kleine Pull Requests mit einem Thema. In der Beschreibung steht: was, welche Dateien,
  was offen ist und ob sich Balance, Aussehen oder Spielstände ändern.

## Wer macht was

- **Aufgaben stehen als GitHub-Issues.** Wer eine übernimmt, schreibt „übernehme ich“ ins Issue.
  Danach früh einen **Entwurfs-PR** öffnen, damit der andere sieht, welche Dateien gerade belegt sind.
- Nicht zwei Sitzungen gleichzeitig an denselben Dateien. Im Zweifel im Issue fragen; tryla entscheidet.
- Aufteilung (kann jederzeit geändert werden):

| Bereich | Wer | Dateien |
|---|---|---|
| Fahrphysik | Reccros | `src/drivetrain.ts`, `src/surface.ts`, `src/collide.ts`, Physikteil von `src/car.ts` (`axleStep`, `tipStep`, `sampleGround`, `land`), `docs/fahrphysik.md` |
| Fahrzeugmodelle, Effekte, Ton | Reccros | `src/carmodels.ts`, `src/explosions.ts`, `src/sfx.ts` |
| Spiellogik, Karte, Oberfläche, Mehrspieler | tryla | `src/game.ts`, `src/arena.ts`, `src/hud.ts`, `src/net.ts`, `server/` |
| Alles andere | nach kurzer Ankündigung im Issue | |

- **Gemeinsam genutzte Dateien** (`src/car.ts`, `src/game.ts`, `src/main.ts`, `src/vehicles.ts`):
  nur gezielt ändern, nichts umformatieren, umsortieren oder verschieben, was man nicht wirklich ändert.
  Große Umbauten vorher im Issue ankündigen.
- **Werte, die das Fahren verändern** (z. B. `SPEED_BOOST`, `maxSpeed`, `accel`, `grip`, `steer` in `src/vehicles.ts`):
  kurz im Issue oder Pull Request erwähnen, damit die Abstimmung der Fahrphysik nachgeprüft werden kann.

## Übergabe

- Am Ende einer Sitzung steht der Stand in der PR-Beschreibung oder im Issue: was fertig ist, was offen ist.
- Wer nach `main` mergt, bringt `docs/UEBERGABE.md` auf den neuen Stand.

## Prüfen

- Vor jedem Pull Request `npm run build` (prüft auch `tsc --noEmit`) und kurz im Browser spielen.
- Der Workflow `.github/workflows/pruefung.yml` baut jeden Pull Request automatisch.
  (Reccros' Zugang darf keine Workflow-Dateien schreiben; Änderungen daran macht tryla.)
- Zeilenenden regelt `.gitattributes` (im Repo immer LF). Nicht ändern, sonst zeigt jede Datei als komplett geändert.

## Live gehen

- Live gehen (Sonnenhain-Website, Spielserver) **nur tryla** und nur nach seiner ausdrücklichen Bestätigung,
  wie im Repo tryla27/RPG-Sonnenhain festgelegt.
