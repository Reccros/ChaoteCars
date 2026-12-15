# Zusammenarbeit an Chaoten Cars

Gilt für alle Menschen und KI-Agenten, die an diesem Repo arbeiten:
**tryla** (tryla27) und **Reccros**, jeweils mit eigenem Claude-Agenten.
Zu Beginn jeder Sitzung zuerst diese Datei und `docs/UEBERGABE.md` lesen.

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

## Branches und Pull Requests

- **Gemeinsamer Stand** ist `main`. Bis tryla `claude/prototyp-glutkessel` nach `main` gebracht hat,
  gilt `claude/prototyp-glutkessel` als gemeinsamer Stand.
- Jeder arbeitet auf **eigenen Branches**: trylas Agent auf `claude/...`, Reccros' Agent auf `reccros/...`.
- Vor Arbeitsbeginn den neuesten gemeinsamen Stand holen und darauf aufbauen (rebase statt alter Stände).
- Reccros' Änderungen kommen **nur per Pull Request**. Gemergt wird von trylas Seite;
  Reccros' Agent mergt nie selbst.
- Kleine Pull Requests mit einem Thema. In der Beschreibung steht: was, welche Dateien,
  was offen ist und ob sich Balance, Aussehen oder Spielstände ändern.

## Wer macht was

- **Aufgaben stehen als GitHub-Issues.** Wer eine übernimmt, schreibt „übernehme ich“ ins Issue
  oder trägt sich ein. Danach früh einen **Entwurfs-PR** öffnen, damit der andere sieht,
  welche Dateien gerade belegt sind.
- Nicht zwei Sitzungen gleichzeitig an denselben Dateien. Im Zweifel im Issue fragen; tryla entscheidet.
- Vorschlag für die Aufteilung (kann jederzeit geändert werden):

| Bereich | Wer | Dateien |
|---|---|---|
| Fahrzeugmodelle, Effekte, Ton | Reccros | `src/carmodels.ts`, `src/explosions.ts`, `src/sfx.ts` |
| Spiellogik, Karte, Oberfläche, Mehrspieler | tryla | `src/game.ts`, `src/arena.ts`, `src/hud.ts`, `src/net.ts`, `server/` |
| Alles andere | nach kurzer Ankündigung im Issue | |

## Übergabe

- Am Ende einer Sitzung steht der Stand in der PR-Beschreibung oder im Issue: was fertig ist, was offen ist.
- Wer nach `main` mergt, bringt `docs/UEBERGABE.md` auf den neuen Stand.

## Prüfen

- Vor jedem Pull Request `npm run build` (prüft auch `tsc --noEmit`).
- Vorschlag: tryla legt einen GitHub-Workflow an, der bei jedem Pull Request `npm ci` und `npm run build` ausführt.
  (Reccros' Zugang darf keine Workflow-Dateien schreiben.)

## Live gehen

- Live gehen (Sonnenhain-Website, Spielserver) **nur tryla** und nur nach seiner ausdrücklichen Bestätigung,
  wie im Repo tryla27/RPG-Sonnenhain festgelegt.
