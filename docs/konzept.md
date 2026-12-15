# BLECHBRAND – Spielkonzept

> Arbeitstitel: **Blechbrand**
> Genre: Browser-Multiplayer, Fahrzeug-Kampfarena (Top-Down / leicht schräge Draufsicht)
> Plattform: Desktop-Browser (HTML5, WebGL), später Mobile
> Stand: Dezember 2026 – Version 0.1

---

## 1. Kurzbeschreibung

In **Blechbrand** treten Spieler mit selbst zusammengeschraubten Kampffahrzeugen in kurzen, schnellen Arena-Runden gegeneinander an. Man sammelt Waffen und Power-ups auf der Karte, rammt, schießt und weicht Gefahren der Umgebung aus. Zwischen den Runden werden in der Werkstatt Teile verbaut, Fahrzeuge lackiert und neue Chassis freigeschaltet.

Das Spiel ist ein **eigenständiges Werk** im Genre der Auto-Kampfspiele. Name, Welt, Figuren, Fahrzeuge, Grafikstil, Musik und Karten sind komplett neu entworfen und übernehmen nichts aus bestehenden Spielen.

### Design-Säulen

1. **Sofort losfahren** – Eine Runde startet in unter 10 Sekunden, dauert 3–5 Minuten.
2. **Chaos mit Kontrolle** – Viel Krach und Explosionen, aber Treffer hängen von Können ab, nicht vom Zufall.
3. **Werkstatt-Stolz** – Das eigene Fahrzeug sieht einzigartig aus und fühlt sich nach eigener Arbeit an.
4. **Fair statt Pay-to-Win** – Echtgeld nur für Optik und Komfort, nie für Kampfwerte.

---

## 2. Welt & Setting

**Die Welt:** Nach dem großen Ölkollaps hat sich die Menschheit in „Konzessionszonen“ zurückgezogen. Unterhaltung liefert die **Liga der Blechbrecher**, ein live übertragener Wettkampf, in dem Werkstatt-Clans um Wasserrechte, Ersatzteile und Ruhm kämpfen.

**Ton:** Augenzwinkernd, bunt, nicht düster. Eher Samstagabend-Show als Endzeit-Drama. Ein überdrehter Kommentator („Funk-Fritz“) begleitet die Matches mit Sprüchen.

**Fraktionen (Werkstatt-Clans):**

| Clan | Stil | Bonus-Thema |
|---|---|---|
| **Kupferkrähen** | Schrottsammler, flickige Fahrzeuge aus Kupfer und Blech | Reparatur & Ausdauer |
| **Salzläufer** | Wüstennomaden mit leichten, schnellen Buggys | Tempo & Ausweichen |
| **Turbinenbund** | Ehemalige Ingenieure mit Hightech-Bastelkram | Energie-Waffen & Schilde |

Clans sind kosmetisch und sozial (Abzeichen, Ränge, Clan-Kriege) und geben nur kleine Spielstil-Boni, keine Pflicht-Vorteile.

---

## 3. Visueller Stil

- **Grafik:** Stilisiertes 3D in Draufsicht, kräftige Umrisslinien, flache Farbflächen mit leichter Kreidestruktur („Comic-Werkstatt“-Look).
- **Farben:** Warme Sand- und Rosttöne als Basis, dazu knallige Akzentfarben für Spieler (Türkis, Signalorange, Giftgrün, Magenta), damit Teams sofort erkennbar sind.
- **Fahrzeuge:** Übertriebene Proportionen (dicke Reifen, kleine Kabinen), sichtbare Schweißnähte, Nieten, Aufkleber.
- **Effekte:** Explosionen als stilisierte Rauchwolken mit Comic-Schriftzügen („KRAWUMM!“), Funkenregen beim Rammen.
- **UI:** Wie ein abgegriffenes Werkstatt-Klemmbrett: Papier, Klebeband, Stempel.

---

## 4. Kern-Gameplay

### 4.1 Steuerung (Desktop)

| Aktion | Taste |
|---|---|
| Fahren / Lenken | W A S D oder Pfeiltasten |
| Zielen | Maus |
| Hauptwaffe | Linke Maustaste |
| Spezialwaffe (aufgesammelt) | Rechte Maustaste |
| Springen | Leertaste |
| Nitro | F |
| Handbremse / Drift | Shift |
| Hupe / Emote | H, 1–4 |

### 4.2 Fahrphysik

- Arcade-Physik: schnelles Beschleunigen, starkes Driften, Sprünge über Rampen.
- **Masse zählt:** Schwere Fahrzeuge richten beim Rammen mehr Schaden an, sind aber träger.
- Driften lädt die **Turbo-Leiste** auf (belohnt gutes Fahren).

### 4.3 Schaden

- Jedes Fahrzeug hat **Panzerung** (Lebenspunkte) und **Hitze** (Waffen überhitzen bei Dauerfeuer).
- Sichtbarer Schaden: Türen fallen ab, Motorhaube qualmt, Reifen flackern.
- Zerstört → Respawn nach 4 Sekunden an einem sicheren Punkt (je nach Modus).

### 4.4 Waffen

**Hauptwaffen** (fest verbaut, in der Werkstatt gewählt):

| Waffe | Beschreibung |
|---|---|
| Nietenkanone | Schnelles Dauerfeuer, geringer Schaden pro Treffer |
| Schrotschleuder | Kurze Reichweite, breiter Streukegel |
| Funkenbogen | Elektrischer Strahl, springt auf nahe Gegner über |
| Ölwerfer | Hinterlässt rutschige Spur, die angezündet werden kann |

**Spezialwaffen** (auf der Karte einsammeln, begrenzte Munition):

| Spezialwaffe | Effekt |
|---|---|
| Kaktusrakete | Zielsuchend, langsam, hoher Schaden |
| Krähenschwarm-Drohne | Kleine Drohnen verfolgen den nächsten Gegner |
| Magnetmine | Haftet an Fahrzeugen, explodiert nach 2 Sekunden |
| Sandsturmgranate | Nimmt im Umkreis die Sicht |
| Federbombe | Schleudert getroffene Fahrzeuge in die Luft |

### 4.5 Power-ups

- **Schraubenschlüssel:** Repariert 30 % Panzerung
- **Nitrokanister:** Turbo-Leiste voll
- **Kühlakku:** Kein Überhitzen für 8 Sekunden
- **Spiegelschild:** Wirft das nächste Geschoss zurück

---

## 5. Spielmodi

| Modus | Spieler | Ziel |
|---|---|---|
| **Schrottplatz-Rauferei** | 8, jeder gegen jeden | Meiste Zerstörungen in 4 Minuten |
| **Clan-Duell** | 4 gegen 4 | Team-Deathmatch, erstes Team mit 25 Punkten |
| **Wasserraub** | 5 gegen 5 | Wasserkanister aus der Gegnerbasis stehlen und zurückbringen |
| **Letzte Karre** | 12 | Battle-Royale light: Arena schrumpft, kein Respawn |
| **Übungsgelände** | 1 + Bots | Fahren und Waffen testen |

Start mit **Schrottplatz-Rauferei** und **Clan-Duell** als MVP.

---

## 6. Erste Karte: „Glutkessel“ (Wüsten-Arena)

### 6.1 Idee

Ein ausgetrockneter **Salzsee** am Rand einer verlassenen **Solarfarm**. Die Liga hat das Gelände zur Arena umgebaut: Tribünen aus alten Containern, Flutlicht aus Solarpanel-Masten, ein riesiger kaputter Wasserturm in der Mitte.

### 6.2 Aufbau (ca. 160 × 160 m, für 8 Spieler)

```
 N
 ┌──────────────────────────────────────────────┐
 │  Container-     ░░ Dünenkamm ░░    Solar-    │
 │  Tribüne A                          feld Ost  │
 │     ▣▣▣          ╱ Rampe ╲          ▤▤▤▤     │
 │                                     ▤▤▤▤     │
 │   Kaktus-        ┌────────┐                   │
 │   hain  ✱✱       │ WASSER-│    ◎ Salzpfanne   │
 │         ✱✱   ◄── │  TURM  │ ──►  (rutschig)   │
 │                  └────────┘                   │
 │   Ölgrube ●                                   │
 │  (entzündbar)     ╲ Rampe ╱      Schrott-     │
 │                                  canyon ≡≡≡   │
 │  ░░ Treibsand ░░    Container-   ≡≡≡          │
 │                     Tribüne B                 │
 └──────────────────────────────────────────────┘
 S
```

### 6.3 Zonen

| Zone | Beschreibung | Gameplay |
|---|---|---|
| **Wasserturm (Zentrum)** | Umgekippter, hohler Turm, durchfahrbar | Bester Spawn für die Kaktusrakete; enge Kämpfe im Inneren |
| **Salzpfanne (Ost)** | Weiße, glatte Fläche | Wenig Grip, perfekt zum Driften und Turbo-Aufladen |
| **Solarfeld Ost** | Reihen von Panelen als Deckung | Panele zerbrechen bei Treffern; Funkenbogen verursacht Kettenblitze |
| **Kaktushain (West)** | Riesige Kakteen als Hindernisse | Kakteen fallen um, wenn man sie rammt, und blockieren Wege |
| **Ölgrube (Südwest)** | Alte Bohrstelle mit Ölpfütze | Mit Feuer entzündbar, brennt 10 Sekunden |
| **Schrottcanyon (Südost)** | Enger Hohlweg zwischen Schrottbergen | Hinterhalt-Zone, Federbombe besonders stark |
| **Treibsand (Süd)** | Sandfläche | Verlangsamt stark; wer stehen bleibt, sinkt ein |
| **Dünenkamm (Nord)** | Hügel mit zwei Sprungrampen | Sprünge über die Arena, Luftschüsse möglich |

### 6.4 Dynamisches Ereignis: „Staubteufel“

Alle 90 Sekunden zieht eine **Windhose** quer durch die Arena. Sie wirbelt Fahrzeuge herum und verteilt dabei 3 zufällige Power-ups. Der Kommentator kündigt sie 5 Sekunden vorher an.

### 6.5 Atmosphäre

- Grelles Mittagslicht, flimmernde Hitze am Horizont
- Geier sitzen auf den Solarmasten und fliegen bei Explosionen auf
- Musik: treibender Surf-Rock mit Wüsten-Twang (eigene Kompositionen)
- Zuschauer auf den Container-Tribünen jubeln bei Zerstörungen

---

## 7. Fahrzeuge (Start-Auswahl)

| Chassis | Klasse | Tempo | Panzerung | Masse | Besonderheit |
|---|---|---|---|---|---|
| **Sandfloh** | Buggy | ★★★★★ | ★★ | ★ | Doppelsprung über Rampen |
| **Rostbüffel** | Pickup | ★★★ | ★★★★ | ★★★★ | Rammschaden +25 % |
| **Brummbär** | Lastwagen | ★★ | ★★★★★ | ★★★★★ | Zweiter Waffenslot |
| **Zischer** | Sportcoupé | ★★★★ | ★★★ | ★★ | Turbo lädt schneller |

Weitere Chassis werden durch Level freigeschaltet (z. B. Eiswagen, Traktor, Postbus).

---

## 8. Werkstatt & Fortschritt

### 8.1 Upgrade-Slots pro Fahrzeug

- **Motor** – Höchstgeschwindigkeit, Beschleunigung
- **Panzerung** – Lebenspunkte, Rammwiderstand
- **Reifen** – Grip, Driftverhalten
- **Hauptwaffe** – Typ und Stufe (1–5)
- **Gadget** – Passiver Effekt (z. B. Rückspiegel-Radar, Notfall-Feuerlöscher)

### 8.2 Währungen

| Währung | Herkunft | Verwendung |
|---|---|---|
| **Schrauben** | Durch Spielen | Upgrades, neue Teile |
| **Chrom** | Echtgeld oder seltene Belohnungen | Lacke, Aufkleber, Hupen, Emotes |

Upgrades sind **nur mit Schrauben** kaufbar. Im Matchmaking wird zusätzlich nach Fahrzeugstufe ausbalanciert.

### 8.3 Fortschritt

- Fahrer-Level 1–50 mit Freischaltungen
- Tägliche Aufträge („Zerstöre 3 Gegner mit der Ölgrube“)
- Saison-Ranglisten pro Clan

---

## 9. Technik (Vorschlag)

| Bereich | Technologie |
|---|---|
| Client | TypeScript + Three.js (oder Babylon.js) |
| Physik | Rapier (WASM) |
| Netzwerk | WebSockets, autoritativer Server, Client-Vorhersage |
| Server | Node.js (Colyseus) |
| Datenbank | PostgreSQL für Konten und Fortschritt |
| Hosting | Container, eine Spielinstanz pro Match |

---

## 10. Roadmap

| Phase | Inhalt |
|---|---|
| **Prototyp** | Ein Fahrzeug fährt auf einer graubox-Version von „Glutkessel“, eine Waffe, lokale Bots |
| **Vertical Slice** | Glutkessel fertig gestaltet, 4 Fahrzeuge, alle Waffen, Online-Modus Schrottplatz-Rauferei |
| **Alpha** | Werkstatt, Fortschritt, Clan-Duell, Konten |
| **Beta** | Zweite Karte, Clans, Ranglisten, Shop für Kosmetik |
| **Release** | Weitere Karten (Ideen: „Frostschmiede“ im Eis, „Hafenschrott“ am Meer) |

---

## 11. Abgrenzung

Blechbrand ist vom Genre klassischer Browser-Autokampfspiele inspiriert, aber kein Nachbau eines bestimmten Spiels. Name, Setting, Clans, Fahrzeuge, Waffen, Karten, Grafikstil und Musik sind eigene Entwürfe. So kann das Spiel frei veröffentlicht werden, ohne fremde Marken- oder Urheberrechte zu verletzen.
