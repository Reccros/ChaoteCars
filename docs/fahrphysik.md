# Fahrphysik – Konzept für die fehlenden Teile

Stand: 16.12.2026 · Zweig `reccros/physik-recherche` · gehört zu Issue #5

## Was schon da ist

- Zwei-Achsen-Modell mit Schräglauf, Grip-Kurve (erst Haftung, dann Rutschen), Drehträgheit, Gewichtsverlagerung längs, Handbremse, Gegenlenken und Stabilitätshilfe.
- Radstand aus den echten Radpositionen: die Autos fahren Bögen und drehen nicht auf der Stelle.
- Wanken nach außen als Feder mit Dämpfer, Auto liegt auf vier Rädern auf.
- Untergründe (Asphalt, Beton, Schotter, Fels, Sand, Schlamm, Schnee), je Auto gemildert über `gelaende`.
- Zusammenstöße als gedrehte Kästen mit Drehimpuls (`src/collide.ts`).
- Feste Rechenschritte (240 pro Sekunde), Menüschalter „Fahrphysik neu/alt“.

## Grundsätze für alles Weitere

1. **Nie träger als heute.** Jede Stufe wird gegen die heutigen Messwerte geprüft: 0–100 km/h, Höchsttempo, Bremsweg, 180°-Kurve, Slalom. Schlechter darf nur werden, was gewollt ist (z. B. ein beschädigtes Auto).
2. **Gelände bleibt gut fahrbar.** Sand und Schlamm fühlen sich anders an, bremsen aber nicht aus.
3. **Echt wirken, aber verzeihen.** Wie GTA: Physik als Grundlage, dazu Hilfen (Traktionskontrolle, ABS, Kipp-Schutz), damit es mit Tastatur Spaß macht.
4. **Werte gehören tryla.** Die Fahrzeugwerte in `vehicles.ts` bleiben die Stellschrauben. Neue Werte kommen dazu, alte werden nicht umgedeutet.
5. **Alles hinter dem Schalter.** „Fahrphysik alt“ muss bis zum Schluss wie heute fahren.
6. **Eigene Lösung.** Wir übernehmen Prinzipien, keine Werte, Namen oder Inhalte aus GTA.

> **Woher das GTA-Wissen kommt:** Rockstar veröffentlicht keine Physik-Doku. Für GTA V gibt es die Fahrzeugdatei `handling.meta`, deren Felder Modder ausgemessen und beschrieben haben. Für GTA 6 (seit November 2026 draußen) gibt es nur Tests, Reviews und Interviews. Quellen stehen am Ende.

---

## A. Getriebe und Motor

### 1. Gänge mit echter Übersetzung und Drehmomentkurve

**Heute:** Die Zugkraft hängt nur vom Tempo ab (`1 − 0,7·(v/vmax)^1,5`). Der Gang ändert nichts, außer einer kurzen Pause beim Schalten (35 % Zug für 0,16 s).

**GTA V:** Jedes Auto hat 1–10 Gänge. Der erste und der letzte Gang haben feste Übersetzungen (etwa 3,33 und 0,9), die Gänge dazwischen werden gleichmäßig verteilt. Mehr Gänge heißt also kleinere Sprünge, nicht mehr Spreizung. Das Drehmoment ist bis 80 % der Drehzahl flach und fällt bis zum Begrenzer auf 60 %. Ein Wert legt fest, wie schnell der Motor hochdreht. Die Kupplung braucht beim Grundwert 0,9 s pro Schaltvorgang, je Auto schneller oder langsamer. Elektroautos haben ein stufenloses Getriebe (startet bei 5,0, endet bei 0,9).

**GTA 6:** Laut Tests ziehen E-Autos sofort aus dem Stand, Verbrenner bauen die Kraft gleichmäßiger auf. Gas und Bremse wirken dosierbar statt „an/aus“.

**Plan:**
- Unsere Gangstufen gibt es schon (`gearTops` in `vehicles.ts`). Aus ihnen wird die Übersetzung: `r_i = gearTop_letzter / gearTop_i`. Beim Rostbüffel ergibt das 3,0 · 1,74 · 1,26 · 1,0. Das liegt nah an GTA (3,33 : 0,9 = 3,7).
- Drehzahl im Gang: `n = v / gearTop_i` (0 = Leerlauf, 1 = Begrenzer).
- Drehmomentkurve `T(n)`: von 0,75 im Leerlauf auf 1,0 bei 30 %, flach bis 80 %, dann bis 0,65 am Begrenzer. Je Auto leicht verschoben: Diesel (Army Truck, Wüstenwolf, Frostkiste) früh stark, Drehorgeln (Zischer, Dünenhai) oben stark.
- Kraft am Rad: `F = F0 · r_i · T(n) · Gas`.
- **Eichung gegen „träge“:** `F0` wird so gewählt, dass der 1. Gang mindestens den heutigen `accel`-Wert liefert. Der Start wird also nicht schwächer, eher spritziger. Oben raus begrenzt der Luftwiderstand (Punkt 11).
- **Begrenzer:** Erreicht die Drehzahl 1,0 im höchsten Gang, ist das Höchsttempo erreicht. In einem niedrigeren Gang (etwa in der Luft) wird der Zug kurz unterbrochen, das „Stottern“ am Begrenzer.
- **Elektro (Blaues Wunder):** nur eine Übersetzung, volle Kraft ab Stand, ab etwa 60 % des Höchsttempos nimmt die Kraft ab (Leistungsgrenze). Kein Schalten.

**Spürbar:** Im 1. und 2. Gang tritt das Auto kräftig an, in den hohen Gängen zieht es länger und ruhiger. Schaltpausen hört und spürt man gleichzeitig.

### 2. Ein Getriebe für Physik und Sound

**Heute:** Die Physik schaltet in `car.ts` durch alle Gänge. Der Motorsound in `main.ts` hat ein eigenes Getriebe mit halb so vielen Gängen, das an anderen Stellen schaltet. Zug-Pause und Schaltgeräusch passen nicht zusammen.

**Plan:**
- Das Auto rechnet `gear`, `rpm` und `shiftT` selbst. `engineSound()` liest nur noch `p.rpm`, `p.gear` und `p.shiftT` und hat kein eigenes Getriebe mehr.
- Die Schaltzeit kommt aus dem Motorprofil (`shiftTime` in `motor.ts`, 0,15–0,45 s). Physik und Ton nutzen denselben Wert.
- Wie schnell die Drehzahl steigt und fällt, kommt aus `revRate` im Motorprofil (wie der Wert in GTA, der festlegt, wie schnell der Motor hochdreht).
- Während des Schaltens: 20 % Zug (nicht null, sonst fällt der Army Truck bei 0,45 s Schaltzeit zu sehr ab).

**Offen für tryla:** Das Sound-Getriebe hat absichtlich lange Gänge, damit man das Ausdrehen hört. Mit der Drehmomentkurve werden die unteren Gänge kurz, die oberen lang. Wenn es dann zu hektisch klingt: lieber die Gangzahl eines Autos in `vehicles.ts` senken als zwei Getriebe behalten.

### 3. Schaltlogik, Motorbremse, Rückwärtsgang, Kickdown

**GTA V:** Ein Feld für Motorbremse existiert, zeigt aber keine messbare Wirkung. Dafür gibt es einen Schalter, der das automatische Abbremsen ohne Gas abstellt. GTA bremst also beim Rollen. Es gibt einen Schalter für einen harten Begrenzer je Gang und einen, der das Halten niedriger Gänge unter Last abstellt.

**Plan:**
- **Hochschalten:** bei Vollgas kurz vor dem Begrenzer (95 %), bei halbem Gas früher (65 %). Mit Gamepad fährt man so ruhig mit niedriger Drehzahl.
- **Runterschalten:** wenn die Drehzahl im kleineren Gang unter 60 % läge, mit Abstand zum Hochschalten, damit es nicht hin und her springt.
- **Kickdown:** Vollgas bei niedriger Drehzahl, und der kleinere Gang hätte noch Platz bis 90 % → sofort runterschalten.
- **Beim Bremsen** Gang für Gang zurückschalten, mit Zwischengas-Ton (`sfx.shift(false)` gibt es schon).
- **Motorbremse statt fester Rollbremse:** Heute bremst jedes Auto ohne Gas gleich stark (`−0,9·v`). Neu: `a = EB · r_i · (0,3 + 0,7·n)`. Im 1. Gang bremst der Motor stark, im höchsten schwach. `EB` so wählen, dass das Auto im Schnitt wie heute ausrollt.
- **Rückwärts:** eigener Gang mit der Übersetzung des 1. Gangs, Höchsttempo 30 % von `maxSpeed` statt fest 13 m/s. Der schwere Laster fährt langsamer rückwärts, der Buggy schneller.
- **In der Luft:** nicht schalten. Mit Gas dreht der Motor frei hoch (Ton!), beim Aufsetzen fällt die Drehzahl wieder auf Raddrehzahl.
- Später, wenn gewünscht: Schalter „Automatik/Handschaltung“ in den Einstellungen.

---

## B. Reifen und Antrieb

### 4. Räder drehen selbst: Durchdrehen, Burnout, Blockieren, ABS, Traktionskontrolle

**Heute:** Die Räder haben keine eigene Drehzahl. Zu viel Kraft wird über den Reibkreis einfach weggenommen. Kein Durchdrehen, kein Blockieren, Nitro schiebt direkt.

**GTA V:** Für Längsschlupf gilt dieselbe Kurve wie für das Rutschen quer. Drehen die Räder durch oder blockieren sie, fällt der Grip auf den „Rutschwert“. Ein eigener Wert senkt die Haftung bei kleinem Tempo, damit Autos beim Anfahren durchdrehen (Burnout); laut Messung etwa `1/(1+Wert)`. ABS gibt es per Fahrzeugschalter in zwei Arten: arcadig (kaum Schlupf) und realistischer (etwas Schlupf). Die Traktionskontrolle nimmt laut Code-Notiz einfach Gas weg.

**GTA 6:** Beim Muscle-Car will das Heck ständig ausbrechen, man muss das Gas dosieren. Bremsen wird früher und gezielter eingesetzt, um Drifts einzuleiten.

**Plan:**
- Jede angetriebene Achse bekommt eine Raddrehzahl `w` (als Geschwindigkeit am Reifen).
- **Schlupf:** `κ = (w − u) / max(|u|, 3)`. Die Längskraft folgt `gripCurve(κ)`, mit eigenem Scheitel (Asphalt etwa 0,12, Sand 0,25). Bei Sand liegt der Scheitel weiter hinten: die Räder graben sich etwas ein, ziehen aber weiter.
- **Raddrehzahl:** ändert sich mit `(Antrieb − Bremse − Längskraft) / Radträgheit`. Bei 240 Schritten pro Sekunde ist das stabil.
- **Traktionskontrolle (Standard an):** lässt je Auto einen kleinen Schlupf zu (Wert `schlupf` in der Tabelle unten). Man hört kurz die Reifen beim Start, verliert aber keine Zeit. Bei Feuerfohlen und Sandfloh lässt sie mehr zu: das Heck tanzt.
- **Burnout:** im Stand Gas + Handbremse → Hinterräder drehen durch, Rauch, Auto bleibt stehen. Handbremse los → Start. Eigenes Rauch- und Ton-Signal (`skid` im Motorsound gibt es schon).
- **ABS (Standard an):** Bremskraft wird so begrenzt, dass die Räder knapp vor dem Blockieren bleiben. Man kann beim Bremsen lenken. Ohne ABS (optional für Buggys): Räder blockieren, Auto rutscht geradeaus, Vorderräder lenken nicht.
- **Nitro über die Räder:** Mehr Motorkraft statt direktem Schub. Auf Sand oder im 1. Gang drehen die Räder dann durch (die Traktionskontrolle fängt das ab). In der Luft wirkt Nitro wie heute nicht.
- **Sichtbar:** Die Räder drehen sich mit `w` statt mit dem Tempo. Durchdrehende Räder drehen sichtbar zu schnell, blockierte stehen.

### 5. Kraftverteilung (Differenzial)

**Heute:** Allrad verteilt immer fest nach `drive`.

**GTA V:** Die Verteilung vorn/hinten ist fest. Mit erweiterten Schaltern kann Kraft von einer durchdrehenden Achse auf die greifende wandern, bis zu einem Höchstwert.

**Plan:**
- **Mitten-Differenzial (Allrad):** Dreht eine Achse durch (`κ` über dem Scheitel), wandert bis zu 25 % der Kraft auf die andere. Allradler kommen so sauber aus Sand und Schlamm.
- **Sperre (alle):** Unser Modell kennt nur zwei Achsen, keine Einzelräder. Den Effekt einer Sperre bilden wir trotzdem nach: In schnellen Kurven wird die Antriebsachse entlastet (Punkt 8). Ohne Sperre dreht das innere Rad durch, und es geht weniger Kraft auf den Boden: `Fmax = Grip · (1 − (1 − sperre) · Querlast · 0,5)`.
- Gelände-Autos (Bergbulle, Wüstenwolf, Army Truck) bekommen eine hohe Sperre und klettern dadurch besser. Feuerfohlen bekommt eine niedrige: Mit Gas in der Kurve kommt das Heck.

### 6. Untergrund je Rad

**Heute:** Der Untergrund wird nur unter der Mitte geprüft.

**GTA V:** Jedes Material hat einen eigenen Grip. Ein Wert je Auto legt fest, wie stark das Auto auf andere Untergründe als Asphalt reagiert, beim Grip und beim Höchsttempo. Ein Schalter sorgt dafür, dass das Auto in tiefem Schlamm oder Schnee weniger einsinkt.

**GTA 6:** Flache Sportwagen graben sich in Sand und Schlamm ein und werden auch mit Vollgas deutlich langsamer. Hochgelegte Pickups fahren mit vollem Federweg durch Schlamm und bleiben auf Dünen gut kontrollierbar.

**Plan:**
- `surfaceKind` an den vier Radpunkten abfragen (die Positionen gibt es schon für die Bodenebene). Einmal pro Bild, nicht pro Rechenschritt.
- Grip und Rollwiderstand je Achse und Seite mitteln.
- **Seitenunterschied:** Stehen die linken Räder im Sand und die rechten auf Asphalt, zieht das Auto beim Bremsen und Beschleunigen zur Sandseite.
- **Einsinken:** In Schlamm und tiefem Sand liegt das Auto optisch 0,1–0,2 m tiefer. Wie tief, hängt von `gelaende` ab: Der Zischer sinkt sichtbar ein, der Bergbulle kaum.
- Die Staubfahnen und Schlammspritzer kommen von den Rädern, die gerade rutschen.

---

## C. Fahrwerk und Gewicht

### 7. Federung wirkt auf den Grip

**Heute:** Die Federung ist nur zum Ansehen.

**GTA V:** Federkraft, Dämpfung beim Einfedern und Ausfedern, Federweg nach oben und unten, Verteilung vorn/hinten, Stabilisator. Zusammen bestimmen sie, wie viel Last auf jedem Rad liegt.

**GTA 6:** Die Autos haben spürbar Gewicht beim Beschleunigen, Lenken und Bremsen. Beim Bremsen taucht die Front deutlich ein.

**Plan:**
- Die vorhandene Feder (`suspVel`) wird zur echten Feder je Achse. Sie wird aus den Bodenhöhen unter den vier Rädern angeregt.
- **Radlast:** `N = Grundlast + Federkraft + Dämpfung`. Der Grip jeder Achse folgt der Radlast, mit leicht abnehmendem Gewinn (`Grip ~ N^0,85`).
- **Folgen:** Über Kuppen wird das Auto leicht und rutscht eher. In Senken liegt es satt. Nach einer harten Landung greift es kurz stärker, beim Ausfedern schwächer.
- **Federweg je Auto:** Dünenhai und Bergbulle lang (die Beschreibung „federt jede Landung weg“ wird damit wahr), Zischer kurz und straff.
- **Eintauchen beim Bremsen:** kommt aus der Längsverlagerung, die schon gerechnet wird (`axF`), und wird jetzt auch als Nicken sichtbar.

### 8. Verlagerung zur Seite, Kippen, Schwerpunkt

**Heute:** Nur die Längsverlagerung wird gerechnet. Kein Auto kann in der Kurve kippen. Der hohe Bergbulle fährt wie ein flacher Sportwagen.

**GTA V:** Schwerpunkt-Versatz und Wankzentrum vorn/hinten. Liegt der Schwerpunkt weit über dem Wankzentrum, kippt das Auto leicht. Liegt er darunter, neigt es sich nach innen. Ein Stabilisator verringert das Wanken. Ein eigener Schalter hilft, das Auto wieder aufzurichten.

**GTA 6:** Hohe SUVs und Pickups überlasten in schnellen, engen Kurven die äußeren Räder und kommen fast zum Kippen. Europäische Sportwagen wanken kaum.

**Plan:**
- **Querverlagerung:** `ΔN = m · a_quer · h / Spur`. Außen mehr Last, innen weniger. Weil der Grip mit der Last nicht ganz mitwächst (Punkt 7), verlieren hohe Autos in Kurven insgesamt Grip: Sie schieben mehr über die Vorderräder.
- **Kippen in Spiel-Einheiten:** Unsere Autos schaffen bis zu 7–8 g Querbeschleunigung (Arcade). Mit echter Schwerkraft würde jedes Auto sofort kippen. Deshalb legen wir die Kippgrenze relativ zur Haftgrenze fest: Wert `kipp` = wie viel mehr Querkraft als der Reifen hält nötig ist. Alle Autos bekommen mindestens 1,05. Normales Kurvenfahren kippt also nie. Kippen kann ein Auto nur mit einem zusätzlichen Anstoß: Bordstein, Rampe schräg, Kraterrand, Rempler oder Explosion.
- **Ablauf:** Wird die Grenze überschritten, hebt die innere Seite ab (Fahren auf zwei Rädern). Bleibt es länger als 0,3 s darüber, geht es in das vorhandene Überschlag-System (`tumble`, `flipped`) über.
- **Kipp-Schutz:** Fällt die Querkraft schnell genug, setzt das Auto wieder auf. Wie GTAs Aufricht-Hilfe hilft eine kleine Kraft dabei.
- **Wanken je Auto:** Statt eines festen Faktors (`latAcc · 0,0015`) bekommt jedes Auto einen eigenen Wankwinkel bei voller Querlast: Zischer 2°, Bergbulle 7° (Tabelle unten).

### 9. Masse wirkt aufs Fahren

**Heute:** Die Masse zählt nur bei Zusammenstößen. Die Panzerplatten bremsen über feste Faktoren (`plateAccelMul`, `plateSpeedMul`).

**GTA V:** Genauso: Die Masse wirkt laut Modder-Messungen nur bei Zusammenstößen, nicht auf das Fahren.

**GTA 6:** Laut Rockstar haben die Fahrzeuge jetzt „echtes Gewicht“, spürbar beim Beschleunigen, Lenken und Bremsen.

**Plan:**
- Motorkraft und Bremskraft sind je Auto fest. Teilen durch die echte Masse (mit Platten): Ein schwer gepanzertes Auto beschleunigt langsamer und bremst etwas später.
- Der Grip wächst mit dem Gewicht mit (Punkt 7). Das Kurventempo bleibt also gleich, aber das Auto dreht träger ein (mehr Drehträgheit).
- Die festen Plattenfaktoren fallen weg. **Eichung:** bei voller Panzerung genau so viel Verlust wie heute, damit das Spielgleichgewicht nicht kippt.

### 10. Am Hang

**Heute:** Am Hang schiebt nur die Hangabtriebskraft (`slopeDrag`). Der Grip bleibt voll.

**GTA V:** Gelände-Schalter erhöhen für das Auto die Schwerkraft (+10 % oder +20 %). Damit gibt es mehr Grip und etwas mehr Kraft, das Auto klettert besser.

**Plan:**
- **Andruck:** `N = m · g · cos(Neigung)`. An steilen Hängen gibt es weniger Grip.
- **Längs:** Bergauf liegt mehr Last auf der Hinterachse. Hinterradler klettern besser, die Lenkung wird leichter. Bergab ist es umgekehrt.
- **Quer zum Hang:** Hängt das Auto schräg, rutscht es talwärts, wenn der Hang steiler ist, als der Grip hält. Hohe Autos können dabei kippen (zusammen mit Punkt 8).
- **Kletterhilfe** für Autos mit `gelaende ≥ 0,8`: wie bei GTA ein wenig mehr Andruck, nur für den Grip. Der Bergbulle „klettert jeden Hang hoch“, wie es in seiner Beschreibung steht.

---

## D. Luft und Aufprall

### 11. Luftwiderstand mit dem Quadrat, Abtrieb

**Heute:** Der Widerstand steigt gleichmäßig mit dem Tempo. Über `maxSpeed` bremst eine harte Grenze.

**GTA V:** Der Luftwiderstand steigt mit dem Quadrat des Tempos. Ein höherer Wert senkt das Höchsttempo. Ein Abtriebswert gibt bei hohem Tempo mehr Grip.

**Plan:**
- **Gesamtwiderstand:** `F = c_l · v² + c_r · v`. `c_l` wird je Auto so gewählt, dass Motorkraft im höchsten Gang und Widerstand sich genau bei `maxSpeed` ausgleichen. Die harte Grenze fällt weg.
- **Folgen:** Unten wenig Widerstand, also flotter Start. Oben steigt der Widerstand steil, das Auto pendelt sich sauber beim Höchsttempo ein. Nitro hebt das Höchsttempo auf natürliche Weise, ohne eigenen Höchstwert.
- **Abtrieb** nur für Zischer, Feuerfohlen und Dünenhai: zusätzlicher Andruck `k · v²`. Sie liegen bei Höchsttempo ruhiger.
- **In der Luft** wirkt der Luftwiderstand ebenfalls (heute nicht).

### 12. Drehen in der Luft und Landung auf einzelnen Rädern

**Heute:** In der Luft gibt es Lenken um die Hochachse und das Überschlag-System, aber keine echte Drehung um alle Achsen. Landungen zählen nur als Ganzes.

**GTA V:** In der Luft kann man das Auto nach vorne, hinten und zur Seite kippen. Ein Gelände-Schalter lässt manche Autos sich in der Luft von selbst gerade ausrichten.

**Plan:**
- **Drehung um drei Achsen:** Nicken, Rollen und Gieren werden aus der Bewegung am Boden mitgenommen.
- **Absprung von der Rampe:** Verlassen die Vorderräder die Kante zuerst, kippt die Nase durch die Schwerkraft nach unten. Wer schräg abspringt, bekommt eine Rolle mit.
- **Steuern in der Luft:** A/D dreht wie heute, W/S kippt die Nase hoch oder runter. Die Wirkung ist klein, damit es kein Fliegen wird.
- **Selbst-Ausrichten** (wie der GTA-Schalter) nur für Sandfloh, Dünenhai und Bergbulle: Sie drehen sich in der Luft langsam gerade.
- **Landung je Rad:** Berührt das erste Rad den Boden, wirkt dort ein Stoß. Gerechnet wird wie bei den Zusammenstößen in `collide.ts`, nur nach oben. Wer auf zwei Rädern landet, schaukelt nach. Wer mit der Nase landet, nickt ein. Wer quer landet, radiert Tempo ab oder kippt (Punkt 8). Steiler als etwa 60° oder auf dem Dach: wie heute Überschlag.
- Die Federung (Punkt 7) fängt die Landung ab.

### 13. Explosionen bringen ins Drehen

**Heute:** Die Druckwelle schiebt das Auto vom Zentrum weg. Das Kippen in der Luft ist Zufall.

**Plan:**
- **Stoßpunkt:** Der Stoß wirkt an dem Punkt der Karosserie, der der Explosion am nächsten ist, mit `impulse()` aus `collide.ts`.
- **Folge:** Eine Explosion hinten links schleudert das Heck herum und hebt die linke Seite. Das Auto rollt nach rechts. Statt Zufall gibt es nachvollziehbares Chaos: Man sieht, woher der Treffer kam.
- **Ein wenig Zufall bleibt** (±20 %), damit es nicht immer gleich aussieht.

### 14. Tunnelwände und Online-Mitspieler

**Tunnel heute:** Die Wände im Untergrund setzen das Auto nach der alten Art zurück, ohne Drehung.

**Tunnel, Plan:** Die Wandrichtung kommt aus der Bodenhöhe ringsum (`groundAt`). Dann folgt derselbe Stoß wie an Deckungen: mit Abprall, Schrammen und Drehung. Wer schräg gegen die Tunnelwand fährt, schrammt entlang, statt hängen zu bleiben.

**Online heute:** Die Autos der anderen werden nur gezeigt, nicht gerechnet. Sie können sich nicht rammen.

**Online, Plan:**
- Jeder rechnet sein eigenes Auto (wie heute). Das fremde Auto wird als Kasten an der vorausberechneten Stelle genommen, mit seiner Geschwindigkeit und Masse.
- Der Stoß wird nur aufs eigene Auto angewendet. Der andere rechnet bei sich dasselbe, so schieben sich beide.
- **Schaden** meldet nur einer (zum Beispiel der Rammende), sonst zählt er doppelt.
- **Mit tryla abstimmen**, weil Server und Netzcode seine Baustelle sind.

---

## E. Schaden

### 15. Schaden ändert das Fahren

**Heute:** Schaden zieht nur Lebenspunkte ab.

**GTA V:** Motorschaden kommt vor allem von Treffern auf die Motorhaube. Unter einem bestimmten Motorzustand verliert das Auto Öl, raucht und stirbt am Ende ab. Reifen können platzen (außer bei kugelsicheren Reifen), Räder können abfallen.

**GTA 6:** Wiederholte Frontschäden schwächen den Motor. Seitliche Treffer und Fahrwerksschäden verziehen die Spur: Das Auto zieht beim Geradeausfahren zur Seite. Ein beschädigtes Auto fährt weiter, gibt aber irgendwann auf. Rockstar hat den Schaden entschärft, nachdem in frühen Versionen ein oder zwei Treffer ein Auto zerstört hatten.

**Plan (für eine Arena, also mit Maß):**
- **Trefferzonen:** vorn, hinten, links, rechts. Die Zone ergibt sich aus dem Berührungspunkt (Zusammenstoß) oder dem Trefferort (Waffe). Die Lebenspunkte bleiben der Gesamtwert, je Zone gibt es dazu einen Schadenswert von 0 bis 1.
- **Motor** (vorn, bei Sandfloh und Dünenhai hinten): bis zu 25 % weniger Kraft. Unter 25 % Lebenspunkten raucht er schwarz und stottert ab und zu kurz (Kraft und Ton).
- **Ausfall:** Das Auto bleibt immer fahrbar, denn ein Ausfall mitten in der Runde wäre nur frustrierend.
- **Spur:** Seitliche Treffer verziehen die Lenkung um höchstens 3°. Das Auto zieht leicht zur Seite.
- **Platter Reifen** (nur durch Explosionen direkt am Rad oder wenig Lebenspunkte; **mit tryla abstimmen**): Diese Ecke hat 40 % weniger Grip, das Auto zieht, die Felge sprüht Funken.
- **Reparatur** (R/Nanobots) setzt alles zurück.
- **Einstellung** „Schaden aufs Fahren: aus / leicht / voll“. Standard ist „leicht“.

---

## Neue Werte je Auto (Vorschlag)

| Auto | kipp | Sperre | Federweg | Abtrieb | Schlupf (TK) | Wanken | Motor |
|---|---|---|---|---|---|---|---|
| Sandfloh | 1,30 | 0,3 | 1,3 | – | 0,25 | 4° | hinten |
| Rostbüffel | 1,25 | 0,4 | 1,0 | – | 0,15 | 5° | vorn |
| Army Truck | 1,10 | 0,8 | 1,0 | – | 0,10 | 6° | vorn |
| Zischer | 1,80 | 0,5 | 0,7 | 0,3 | 0,12 | 2° | vorn |
| Wüstenwolf | 1,20 | 0,8 | 1,2 | – | 0,12 | 5° | vorn |
| Dünenhai | 1,40 | 0,5 | 1,5 | 0,1 | 0,20 | 3° | hinten |
| Jeep | 1,15 | 0,7 | 1,1 | – | 0,10 | 6° | vorn |
| Blaues Wunder | 1,30 | 0,5 | 0,9 | – | 0,08 | 4° | vorn (E) |
| Frostkiste | 1,05 | 0,2 | 0,9 | – | 0,12 | 7° | vorn |
| Feuerfohlen | 1,35 | 0,3 | 0,9 | 0,15 | 0,30 | 3° | vorn |
| Bergbulle | 1,08 | 0,9 | 1,6 | – | 0,12 | 7° | vorn |

`kipp` ≥ 1 heißt: kippt nie beim normalen Kurvenfahren. Federweg: 1,0 = wie heute.

## Reihenfolge

Jede Stufe ist ein eigener Pull Request mit Messung vorher/nachher.

| Stufe | Inhalt | Punkte | Aufwand |
|---|---|---|---|
| 1 | Getriebe, Drehmoment, Motorbremse, ein Getriebe für den Sound, Luftwiderstand | 1, 2, 3, 11 | mittel |
| 2 | Raddrehzahl, Traktionskontrolle, ABS, Burnout, Nitro über die Räder, Differenzial | 4, 5 | groß |
| 3 | Radlast: Federung, Verlagerung zur Seite, Kippen, Hang, Masse | 7, 8, 9, 10 | groß |
| 4 | Untergrund je Rad, Luft und Landung, Explosionen, Tunnel, Online | 6, 12, 13, 14 | mittel |
| 5 | Schaden aufs Fahren | 15 | mittel |

Stufe 1 gehört zusammen, weil das Höchsttempo aus Motorkraft und Luftwiderstand entsteht.

## Prüfen

- Das Mess-Skript, das bisher nur im Browser läuft, kommt ins Repo (z. B. `tools/physik-messung.ts`), damit tryla dieselben Zahlen sieht: Höchsttempo, 0–100, Bremsweg 100–0, 180°-Kurve, 90° bei 20 m/s, Ansprechen, Handbremsen-Wende, Slalom, jeweils auf Asphalt, Sand und Schlamm.
- Zufallsfahrt mit allen Autos über die echte Karte (keine Fehlerwerte, keine Überschläge ohne Anlass).
- Bildrate prüfen: 11 Autos × 240 Schritte pro Sekunde, die neuen Teile dürfen das nicht spürbar verlangsamen.

### Ergebnis der Umsetzung (gemessen im Browser, Asphalt)

Alt = bisherige Physik, neu = mit allen 5 Stufen. Ziel war: nichts fährt träger als vorher.

| Auto | 0–80 km/h alt / neu | Höchsttempo m/s alt / neu | Bremsweg 80–0 m alt / neu |
|---|---|---|---|
| Rostbüffel | 1,47 / 1,37 s | 35,1 / 34,9 | 6,5 / 6,7 |
| Zischer | 1,21 / 0,90 s | 43,0 / 42,7 | 5,3 / 5,4 |
| Sandfloh | 1,07 / 0,88 s | 45,9 / 45,5 | 4,7 / 4,8 |
| Feuerfohlen | 1,10 / 0,89 s | 44,8 / 44,5 | 4,8 / 4,9 |
| Blaues Wunder (E) | 0,86 / 0,58 s | 40,0 / 39,9 | 3,6 / 3,6 |
| Frostkiste | 1,93 / 1,80 s | 32,4 / 32,3 | 7,4 / 7,6 |
| Bergbulle | 1,39 / 1,18 s | 38,4 / 38,2 | 5,8 / 6,0 |
| Brummbär | 3,01 / 3,01 s | 26,1 / 26,0 | 9,0 / 9,2 |
| Dünenhai | 1,12 / 0,85 s | 47,8 / 47,8 | 5,0 / 5,1 |
| Wüstenwolf | 1,44 / 1,33 s | 38,6 / 38,5 | 6,1 / 6,2 |
| Kirschbock | 1,45 / 1,14 s | 37,9 / 37,8 | 6,1 / 6,2 |

- Bremswege etwas länger, weil die Bremse jetzt erst mit der Gewichtsverlagerung nach vorn voll greift (≈ 0,1 s).
- Sand und Schlamm: 0–80 bis zu 35 % langsamer (Brummbär im Schlamm), Höchsttempo 3–15 % weniger. Spürbar, aber fahrbar.
- Lenkung (nach Rückmeldung „zu krass“ entschärft): Einschlag nimmt mit dem Tempo ab (bei voller Lenkung höchstens Lenkwert × 0,9 rad/s Drehrate), die Räder schlagen in 0,1–0,2 s ein statt sofort, die Hinterachse hält 15 % mehr Seitenkraft. Bei 30 m/s und voller Lenkung rutscht das Heck nur noch 5–6° statt 20–35°. Antippen (0,15 s bei 25 m/s) dreht 13–16° statt 21°, Ansprechen 0,15 s statt 0,11 s. Handbremsen-Wende wie vorher.
- Kippen: Auf flachem Boden hebt in Kurven kein Auto ab, auf der Karte (Hügel, Sprünge) kurz bis zu 0,3 s auf zwei Rädern. An steilen Querhängen (Steigung 0,7) kippen hohe Autos wie Frostkiste und Bergbulle in scharfen Kurven, flache wie der Zischer nicht.
- Zufallsfahrt mit allen 11 Autos über die Karte, je 40 s mit Springen, Driften und Burnouts: keine Fehlerwerte, keine Überschläge ohne Anlass. Rechenzeit ≈ 0,1 ms je Auto und Bild.
- Schalter „Schaden aufs Fahren“ (aus / leicht / voll): Bei „leicht“ zieht ein Auto mit kaputter linker Seite in 3 s um 11° zur Seite (bei „voll“ 22°), ein kaputter Motor vorn verlangsamt 0–80 um ≈ 13 %.

## Bewusst nicht geplant

- **Verformung der Karosserie** wie bei GTA: zu teuer im Browser und optisch schwer passend zum Stil.
- **Sprit und Tanken** (neu in GTA 6): passt nicht zu kurzen Arenarunden.
- **Handkupplung und Handschaltung** als Pflicht: höchstens später als Einstellung.

## Quellen

- GTA V `handling.meta`, Feldbeschreibungen der Modder: https://gtamods.com/wiki/Handling.meta
- GTA V Glossar mit Messwerten (Drehmomentkurve, Kupplungszeit, Gelände-Schwerkraft, Masse): https://gtacars.net/gta5/glossary
- GTA V Fahrzeug-Schalter (ABS-Arten, stufenloses Getriebe): https://gta.wiki/w/Module:Vehicle_Flags
- Handling-Leitfaden (Zugkraft und Höchsttempo): https://oversteerengineering.com/handling-guide
- GTA 6, Rockstar zu Gewicht und Schaden (24.11.2026): https://www.gamingbible.com/news/rockstar-explains-gta-6-driving-mechanics-751466-20261124
- GTA 6, Fahrtest (Kippen, Untergründe, Schaden, E-Autos): https://www.hotcars.com/we-tested-gta-6s-driving-physics-the-results-surprised/
