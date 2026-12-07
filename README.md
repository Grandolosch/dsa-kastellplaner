# Kastellplaner – Aventurischer Siedlungs- und Kastellplaner (DSA 3)

Lokale, deutschsprachige Webanwendung zur Planung einer Söldnersiedlung: maßstabsgetreuer, editierbarer
Lageplan, aus dessen Datenmodell Geometrie, Wohnraumkapazität und Kosten gemeinsam berechnet werden.
Kein Backend, kein Login, keine Cloud, keine Telemetrie, keine externen Karten oder CDNs.

Regelgrundlage: *Tempel, Türme und Tavernen* (DSA 3, 2000), Anhang 1, gedruckte S. 121–125 (Standard).
Umschaltbar im Register *Regelpreise* auf *Ritterburgen & Spelunken* (DSA 4.1, 2013), Anhang 1, S. 178–187.

---

## Online-Version (GitHub Pages)

Nach jedem Push auf `main` testet und baut GitHub Actions die App und veröffentlicht sie unter
**<https://grandolosch.github.io/dsa-kastellplaner/>** – nutzbar auf jedem Gerät mit aktuellem Browser.
Projektdaten bleiben im jeweiligen Browser (localStorage) und werden **nicht** zwischen Geräten synchronisiert;
zum Übertragen *Datei speichern* (JSON) auf dem einen und *Datei laden* auf dem anderen Gerät verwenden.

## Installation und Start unter Windows

1. **Node.js LTS** (Version 20 oder neuer) von <https://nodejs.org> installieren (einmalig).
2. Den Ordner `kastellplaner` an einen beliebigen Ort kopieren.
3. **Doppelklick auf `Start-Kastellplaner.cmd`.**
   - Beim ersten Start werden die Abhängigkeiten installiert (`npm install`, einmalig Internet nötig)
     und die Anwendung gebaut (`npm run build`).
   - Danach startet ein kleiner lokaler Server (nur `127.0.0.1`) und der Browser öffnet
     `http://localhost:4173/`. Ab dann ist **kein Internet** mehr nötig.
4. Beenden: Fenster der Eingabeaufforderung schließen oder `Strg+C`.

> Hinweis: Die gebaute Anwendung (`dist/index.html`) per Doppelklick über `file://` zu öffnen funktioniert
> in Browsern nicht zuverlässig (ES-Module). Bitte immer über das Startskript bzw. den lokalen Server starten.

### Andere Systeme / Entwickler

```bash
npm install          # einmalig
npm run build        # Produktionsbuild nach dist/
npm run serve        # lokaler Server auf http://localhost:4173/
npm run dev          # Entwicklungsserver mit Hot Reload (http://localhost:5173/)
npm test             # Unit-/Integrationstests (Vitest)
npm run test:e2e     # Browsertests (Playwright; benötigt vorher npm run build)
```

Für die Browsertests muss einmalig ein Playwright-Chromium vorhanden sein (`npx playwright install chromium`).

---

## Bedienung (Kurzfassung)

| Bereich | Funktion |
|---|---|
| **Kopfzeile** | Projektname, *Datei speichern* (JSON), *Datei laden*, Rückgängig/Wiederholen, Export (XLSX, CSV, SVG, PNG), Bauphasen-Filter, Ansicht (Raster 1/5/10, Fangen, Namen, Maße, Reserven), Gesamt und Budget |
| **Links** | Gebäudekatalog mit Suche und Filtern (Typ/Phase/Status), Vorlagen platzieren, Werkzeuge: Gebäude, Brunnen/Zisterne, Pflaster, Hofmauer, Kanal, Parzelle, Weg, Zone/Reserve, Grundstück & Umfriedung |
| **Mitte** | Lageplan in Schritt (1 Schritt ≈ 1 m). Mausrad = Zoom, Ziehen auf freier Fläche = Ansicht verschieben, Klick = auswählen, Umschalt+Klick = Mehrfachauswahl, Ziehen = verschieben (am Raster gefangen), Griffe = Größe ändern, Linienpunkte ziehen, Tore entlang der Mauer ziehen. Maßstabsleiste, Nordpfeil, Cursorposition |
| **Rechts** | Eigenschaften des ausgewählten Objekts mit Einheiten, Live-Kostenaufschlüsselung, Kapazität, Prüfhinweise |
| **Unten** | Gebäudeliste (wie Excel, sortierbar), Kosten, Bevölkerung, Bauphasen, Vermietung, Regelpreise, Prüfprotokoll, Projekte |

**Tastatur:** `Strg+Z` rückgängig, `Strg+Y`/`Strg+Umschalt+Z` wiederholen, `Entf` löschen, `Strg+D` kopieren,
`R` um 90° drehen, Pfeiltasten verschieben (Rastermaß; mit Umschalt 1 Schritt), `Esc` Auswahl aufheben.

**Speichern:** Automatisch im Browser (localStorage) dieses Rechners, mehrere Projekte (Register *Projekte*:
öffnen, duplizieren, neu, löschen). Für dauerhafte Sicherung zusätzlich *Datei speichern* (versioniertes JSON).
Ungültige Dateien werden beim Laden abgelehnt; das geöffnete Projekt bleibt unverändert. Gespeicherte Projekte
älterer Schemaversionen werden migriert, das Original bleibt als Sicherung im Speicher.

---

## Architektur

```text
src/
  domain/      Typen (Einheiten dokumentiert), schemaVersion, Migration v1→v2, Laufzeitvalidierung (zod)
  rules/       Regelpreise mit Quelle/Einheit/Art (source.ts), Kostenfunktionen (costs.ts), Prüfregeln (checks.ts)
  geometry/    Rechtecke, Rotation, Flächenunion, Kollisionen, Umfriedung/Tore, Linienlängen
  population/  Haushalte, Wohnraumbedarf, Kapazität, Vicus
  data/        startprojekt.json (aus Excel V2) und Loader
  state/       Undo/Redo (history.ts), Persistenz (storage.ts), Store (React-Kontext), Operationen
  ui/          Lageplan (SVG), Editoren, Tabellen
  export/      JSON, CSV, XLSX (exceljs), SVG (Weltkoordinaten), PNG
  tests/       Vitest
tests/e2e/     Playwright
scripts/serve.mjs  statischer localhost-Server ohne Abhängigkeiten
```

Grundsätze: Domänenlogik ist von der UI getrennt und ohne Browser testbar. Geometrie und Kosten sind nie an
Pixel gebunden; Zoom/Pan ändern nur die Kamera. **Alle Summen stammen aus einer einzigen Kostenliste**
(`costLines()`), aus der Gesamt-, Phasen-, Status- und Kategoriesummen abgeleitet werden. Preise, Flächen und
Kapazitäten werden nie als Summen gespeichert. Die EG-Maße existieren nur einmal (am Gebäude); Obergeschosse
übernehmen sie, sofern keine abweichenden Maße eingetragen sind. Intern wird in Silbertalern ohne
Zwischenrundung gerechnet; angezeigt wird auf 2 Dezimalstellen (deutsches Format, z. B. 34.832,00 D).

---

## Kontrollwerte (Startprojekt)

25 Gebäude · 3.560 Rechtschritt · Gebäude 31.050 D (Rohbau 13.190, Möbel 11.440, Dach 5.340, Fenster 1.080)
· Infrastruktur 3.782 D (Palisade 548 Schritt = 2.192 D, 4 Tore 200 D, 4 Holz-Torhäuser à 2 Geschosse 640 D,
3 Brunnen 150 D, 600 Rechtschritt Pflaster 600 D) · Grund (echte Wildnis) 0 D · **Gesamt 34.832,00 D,
mit 10 % Reserve 38.315,20 D.** Alle Werte sind als automatische Tests hinterlegt.

---

## Quellenabgleich und dokumentierte Abweichungen / Auslegungen

Die Regelseiten S. 121–125 wurden mit `startprojekt.json` und `DSA_Soeldnerkastell_Kosten_V2.xlsx` abgeglichen.
Alle Regelpreise sind im Register *Regelpreise* mit Seite, Einheit, Originalwert und Art
(*Quelle / Auslegung / Umrechnung / Override*) sichtbar und editierbar; der Originalwert bleibt erhalten
und ist per „zurücksetzen“ wiederherstellbar.

| # | Thema | Quelle | Umsetzung (Standard) | Alternative |
|---|---|---|---|---|
| 1 | Fachwerk OG | Fließtext S. 123: 50 S; Tabelle S. 124: 40 S | 50 S | Variante „Tabelle“ |
| 2 | Hofpflaster | Fließtext S. 125: 10 S; Tabelle S. 124: 15 S | 10 S | Variante „Tabelle“ |
| 3 | Torhaus | Tabelle S. 124: „pro Stockwerk“; Fließtext S. 125: Torhaus (mit mind. 1 OG) kostet Grundpreis, „für jedes weitere Obergeschoss … noch einmal“ | Tabelle/Excel: Preis × Stockwerke inkl. EG (reproduziert 640 D) | Variante „Fließtext“: Grundpreis deckt EG + 1. OG (4 Torhäuser = 320 D) |
| 4 | Holzladen/Ölpapier bei Öffnungen ≠ 1 Rechtschritt | Fließtext: Stückpreis je ca. rechtschrittgroßer Öffnung | Stückpreis | Variante „Fläche × Preis“ (Excel V2). Bei 1 Rechtschritt identisch. Glas immer flächenbezogen |
| 5 | Befestigt / regional unüblich | S. 123: „Kosten der Wand- und Mauerformen“ bzw. „Baukosten“ verdoppeln | Excel-Konvention: nur Rohbau; Möbel folgen dem modifizierten Rohbau | Variante „alle Baukosten des Gebäudes“ |
| 6 | Möblierung | S. 124: „noch einmal soviel wie das Haus“ | 100 % des (modifizierten) Rohbaus; anderer Anteil = Planungsoption (Hinweis im Prüfprotokoll) | – |
| 7 | Zusätzliche Mauerdicke | S. 125: „pro Schritt Durchmesser um 100 S erhöht“ | +100 S je Schritt Länge und zusätzlichem Schritt Dicke, unabhängig von der Höhe (Auslegung) | Regelwert editierbar |
| 8 | Bürgerrecht | S. 122: 1 H je Einwohner | optionale Erwerbsposition, 10 H = 1 S (editierbar) | – |
| 9 | Nutzfläche | Regel: S je Rechtschritt Nutzfläche | Nutzfläche = äußerer Grundriss (Excel-Annahme, vereinfachend) | Wandstärke/Nettofläche: offen |
| 10 | Tor mit abweichender Breite | S. 125: Tor ca. 3 Schritt, 500 S | Preis bleibt 500 S je Tor; Hinweis bei Abweichung; tatsächliche Breite wird von der Umfriedung abgezogen | – |
| 11 | Brunnen | 200–500 S, ungeeignet bis ca. ×10 | Startprojekt: 500 S je Brunnen (wie V2), Geländefaktor je Brunnen | – |
| 12 | Kanal im Fels | 600–1.000 S | 600 S, individueller Preis je Abschnitt | – |

Weitere Umsetzungsentscheidungen:
- **Migration startprojekt.json (v1 → v2):** Vorlagen-IDs erhalten das Präfix `tpl-` (im JSON hatten Vorlagen
  `building-26…34`, die sonst mit Instanzen verwechselt werden könnten). Zonen, deren Name „Reserve“ oder
  „Vicus“ enthält, werden als *Reservefläche, nicht erworben* geführt; das Exerzierplatz-Rechteck als reine
  Planungszone. `oriels {type,count}` wird zur Liste von Erkergruppen. Fenstergruppen mit Anzahl 0 entfallen.
  Das Original bleibt als `src/data/startprojekt.json` unverändert.
- **Pflaster auf der Via principalis:** wie im Startprojekt übernommen (gepflasterter Straßenabschnitt);
  Pflaster auf Straßen erzeugt keine Warnung. Überlappende Pflasterflächen werden nur einmal berechnet.
- **Torhaus-Geometrie:** im Plan innen an der Mauer über dem Durchgang, ca. 2 × max(4, Torbreite + 1) Schritt;
  es wird nur als Torhaus abgerechnet, nie als Gebäude.
- **Keine Umfriedung:** Tore und Torhäuser bleiben als freie Objekte (blass) sichtbar, werden aber nicht berechnet.
- **Wohnstandards und Familiengrößen-Schwellen** (kleine Familie ab 3, große ab 5, sehr große ab 7 Personen)
  sind frei editierbare Planungsannahmen, keine DSA-Regel. Startprojekt: keine Haushalte, Familienstand
  „unbekannt“ (nicht „alle unverheiratet“). Das Szenario aus Abschnitt 9 lässt sich als Beispiel einfügen
  (gekennzeichnet als Planungsannahme) und ergibt 449 Einwohner / 115 Barackenbewohner / 80 Vicus-Häuser.
- **Hausvorschlag für Haushalte:** platziert erst nach ausdrücklicher Bestätigung (dann kostenwirksam)
  Häuser samt *nicht erworbener* Parzellen in der Vicus-Reserve; Prüfprotokoll warnt vor Bebauung nicht
  erworbenen Grundes. Baracken bleiben Reserve.
- **Kein pauschaler Arbeitslohn, keine laufenden Unterhaltskosten, keine Bewaffnung/Werkzeuge/Tiere** in den
  Kosten (keine Regelgrundlage). Miete (S. 122) ist nicht in die Grundkosten eingerechnet.
- **Bodenpreis direkt:** Statt der Preisposition in der Regelspanne (0–100 %) kann im Grundstückseditor ein
  eigener Bodenpreis in S je Rechtschritt eingetragen werden. Er ersetzt dann die Spanne; liegt er außerhalb,
  erscheint ein Hinweis (bewusste Abweichung von der Quelle). Zurückschalten stellt die Spanne wieder her.
- **Kosten nach Bauphase:** Der Kostenreiter zeigt je Bauphase Gebäude / Infrastruktur / Grundstück, Summe,
  Summe mit Reserve, kumuliert, bezahlt und offen; die Positionsliste lässt sich nach Bauphase (mit
  Zwischensummen) oder nach Kostengruppe gliedern. Neue Bauphasen entstehen über „+ Neue Bauphase …“ in jeder
  Phasenauswahl (Gebäude, Infrastruktur, Kopfzeilenfilter, Kostenreiter); im Reiter *Bauphasen* lassen sie sich
  umbenennen, umsortieren (↑/↓) und löschen. Enthält eine gelöschte Phase noch etwas (Gebäude, Wege,
  Umfriedung, Grunderwerb …), wird nach Rückfrage alles in die Kategorie **„Undefiniert“** verschoben;
  „weitere Zahlungen“ der Phase wandern mit. Rückgängig mit Strg+Z. Der Name „Undefiniert“ ist reserviert.
- **Kategorie „Undefiniert“:** Neue Elemente (Gebäude, Vorlagen-Instanzen, Anbauten, Wege, Tore, Brunnen,
  Parzellen …) landen standardmäßig in „Undefiniert“ – außer der Bauphasen-Filter ist gesetzt, dann in der
  gefilterten Phase. „Undefiniert“ erscheint in jeder Phasenauswahl und, sobald etwas darin liegt, als eigene
  Zeile in den Kostentabellen; sie lässt sich nicht umbenennen und nur leer entfernen.
- **Eigene Gebäudetypen:** Links unter „Gebäudetypen“ legt „+ Neuer Gebäudetyp“ einen Typ an; Klick auf den
  Namen öffnet ihn im selben Editor wie ein Gebäude (Maße, Geschosse, Bauweise, Ausstattung, Kapazität,
  Vermietung, neue Kategorie über „+ Neue Kategorie …“). Typen kosten nichts, bis sie platziert werden; jedes
  platzierte Gebäude ist eine eigene Kopie. „Auf n platzierte übertragen“ überträgt spätere Änderungen am Typ
  auf alle daraus platzierten Gebäude (Name, Lage, Status, Bauphase, Haushalt und Notiz bleiben). Jedes Gebäude
  lässt sich mit „Als Gebäudetyp“ zum Typ machen.
- **Vermietung von Gebäuden (Planungsannahme):** Im Gebäudeeditor „Zur Vermietung markiert“ mit Miete als
  Pauschalbetrag (pro Jahr/Monat) oder als **Prozentsatz vom Baupreis pro Jahr** (Vorschlag 5 %, frei änderbar), Mieter. Im Plan mit „M“ markiert, in der Gebäudeliste als
  Spalte „Miete/Jahr“. Der Reiter **Vermietung** listet alle vermieteten Gebäude und Zonen (sortierbar) mit
  Monats-/Jahresertrag, Baukosten bzw. Bodenwert und Amortisation; dort lassen sich weitere Gebäude markieren.
  Abgewählte Gebäude zählen nicht.
- **Direkt in der Tabelle bearbeiten:** In der Gebäudeliste lassen sich Name, Typ, Status, Bauphase, Lage (X/Y)
  und Maße direkt ändern (abschaltbar über „Direkt in der Tabelle bearbeiten“); in den Kostenpositionen Bauphase
  und Status jeder Position – auch Umfriedung (Palisade/Wehrmauer), Grunderwerb mit Nebenkosten/Bürgerrecht
  (Status „geplant“ oder „gekauft“; gekaufter Grund zählt als bereits entstanden und automatisch als bezahlt) und weitere Infrastruktur (nur Phase). Tore/Torhäuser: Phase
  änderbar, Status folgt der Umfriedung. Jede Änderung ist ein Undo-Schritt. Bei aktiver Sortierung
  bleibt die Zeilenfolge während des Bearbeitens stehen, bis neu sortiert wird.
- **Zum Objekt springen (⌖):** in Gebäudeliste, Kostenpositionen, Vermietung und Prüfprotokoll (auch Klick auf die
  Meldung) sowie per Doppelklick im Gebäudekatalog: Der Plan zentriert und zoomt auf das Objekt, wählt es aus und
  hebt es kurz hervor.
- **Zahlungen:** Jede Kostenposition (Gebäudeliste und Kostenreiter, Spalte „bezahlt“) lässt sich als bezahlt
  abhaken; bezahlte Zeilen sind grün, teilweise bezahlte hellgrün (Teilbetrag im Kostenreiter eintragbar). Links im
  Kostenreiter, in der Projektübersicht und – auf breiten Bildschirmen – in der Kopfzeile stehen „bereits bezahlt“
  und „noch zu zahlen“ (ohne und mit Reserve), dazu je Bauphase. Zahlungen ohne Zuordnung (z. B. Anzahlungen)
  bleiben im Reiter Bauphasen als „weitere Zahlungen“ möglich. Zahlungen ändern nie die Baukosten.
- **Straßenart:** Jede Straße hat eine Art: *unbefestigt* (kostenfrei, Standard), *gepflastert* (Pflasterpreis wie
  Hofpflaster S. 124–125, folgt der Regelvariante; Überschneidungen mit Pflasterflächen werden nur einmal
  berechnet) oder *eigener Belag* (z. B. Kies, Bohlen) mit eigenem Preis je Rechtschritt (Planungsannahme).
  Jede Straße hat eine Bauphase (Standard: „Undefiniert“ bzw. die gefilterte Phase) und wird wie Gebäude und Umfriedung im Bauphasen-Filter
  ausgeblendet, wenn sie zu einer anderen Phase gehört; befestigte Straßen haben zusätzlich einen Status und
  erscheinen als Kostenposition. Neue Elemente werden der gerade gefilterten Bauphase zugeordnet.
- **Maße der Umfriedung:** Unter *Grundstück & Umfriedung* schaltet „Eigene Maße“ die Palisade/Wehrmauer
  von der Grundstücksgrenze auf ein eigenes Rechteck um (Breite, Tiefe, Lage X/Y; „An Grundstück anpassen“
  setzt zurück). Länge und Kosten folgen dem neuen Umfang, Tore sitzen auf den Seiten des Rechtecks.
  Ragt die Umfriedung über das Grundstück hinaus, warnt das Prüfprotokoll.
- **Messwerkzeug (📏 links oben im Plan):** Klicks setzen Messpunkte; angezeigt werden Gesamtlänge, jede
  Teilstrecke im Plan und die Strecke bis zum Mauszeiger (mit ΔX/ΔY). Punkte fangen auf das Raster
  (Alt gedrückt = frei, 0,1 Schritt). Rechtsklick/Rücktaste entfernt den letzten Punkt, Esc beginnt neu,
  ein zweites Esc beendet. Im Messmodus wird nichts ausgewählt oder verschoben.
- **Einfügen an der Klickstelle:** Der letzte Klick in den Plan wird mit einem orangefarbenen Fadenkreuz markiert.
  Neue Gebäude, Gebäudetypen, Brunnen, Pflaster, Hofmauern, Kanäle, Parzellen, Wege und Zonen entstehen mittig
  an dieser Stelle (auf das Fangraster gesetzt). Ohne Klick gilt wie bisher die Grundstücksmitte bzw. ein freier Platz.
- **Sortierbare Tabellen:** Gebäudeliste, Kostenpositionen (in der Phasenansicht innerhalb jeder Phase),
  Phasenübersicht, Vermietung, Regelpreise und Projekte lassen sich per Klick auf die Spaltenüberschrift auf-
  und absteigend sortieren; ein dritter Klick stellt die ursprüngliche Reihenfolge her. Bearbeitbare Werte
  (z. B. Regelwert) werden während der Eingabe nicht umsortiert.
- **Planbeschriftung:** Beschriftungen bleiben innerhalb ihrer Form, überdecken keine darüberliegenden Objekte
  und keine anderen Beschriftungen. Bei Platzmangel werden Gebäudenamen an Leerzeichen umbrochen,
  verkleinert oder senkrecht gedreht; reicht das nicht, stehen sie diagonal quer über dem Gebäude.
  Erst zuletzt wird mit „…“ gekürzt (Volltext als Tooltip).
- **Kartenmodi:** Unten rechts im Plan (und im Menü *Ansicht*) lassen sich die Gebäude einfärben nach
  Nutzung (Standard), Bauweise (EG-Material; abweichende Obergeschosse als Streifen oben, Torhäuser nach
  Material), Befestigung (befestigt / Wehrbauweise / Nebengebäude / unbefestigt), Geschossen, Bauphase, Status,
  Dach (feuerfest/einfach, mit Dachfläche) oder Kosten (fünf gleich breite Stufen). Eine Legende mit Anzahl erklärt die Farben. Der Modus wird im Projekt
  gespeichert und auch im SVG-/PNG-Export samt Legende verwendet. Er ändert nur die Darstellung, keine Daten.
- **Regelwerk umschaltbar (TTT / R&S):** Im Register *Regelpreise* wählbar. Beim Umschalten werden alle
  Regelpreise auf die Originalwerte des gewählten Werks gesetzt (Rückfrage, falls eigene Preise geändert wurden;
  Strg+Z macht es rückgängig). Unterschied: In R&S haben befestigte Bauweisen eigene Preise (Bohlenbau OG 65,
  Lehmbau OG 130, Steinbau EG 160 S) statt pauschal × 2. Mit TTT bleiben alle Kontrollwerte unverändert.
- **Bauteile aus R&S (in beiden Regelwerken verfügbar):**
  - Bauweisen Schüttmauern (350/450 S) und Zwergenguss (≥ 1.000 S), beide von sich aus Wehrbau.
  - Unbefestigte Nebengebäude einer Burg: Hälfte des *befestigten* Preises (Rechenbeispiel S. 187).
  - Motte (Fläche × Höhe × 20 S; nur Holz/Fachwerk/Lehm darauf).
  - Umfriedung zusätzlich als Holzwall mit Schüttwerk (100 S, mit Kammern +20) und massive Wehrmauer
    (200 S je Schritt Dicke, je weiteres Stockwerk 250); Zinnenwehr Holz/Stein (10/30 S), Schanzkleid (40 S).
  - Erdwall und Graben (Höhe² × 10 S je Schritt Umfang, angespitzte Hölzer +2 S) und Verbindungsgraben zum Gewässer.
  - Tor-Arten Tor / Breites Tor (1.000 S, 6 Schritt) / Mannloch (150 S, 1 Schritt), Zugbrücke (700 / 1.500 S),
    Fallgatter (500 / 1.100 S, nur mit Torhaus).
  - Türmchen (Holz 500, Fachwerk/Lehm 1.000, Stein 1.600 S) als eigenes Planobjekt.
  - Geheimgang als Linienart (Erde 100, nass 300, Fels 600 S je Schritt; im Sumpf unmöglich).
  - Bestechungen/Geschenke im Ödland in Höhe des Bodenpreises (abschaltbar).
  - Bauherr Grundherr (alle Baukosten halbiert) oder Lehnsmann (¼ gespart).
  - Platzbedarf (Vornehme 50, Gesinde/Soldaten 20, Pferd 15, Hund 5 Rechtschritt) im Register *Bevölkerung*
    und Personal mit Jahresbesoldung (S. 186) im Register *Vermietung*.
- **Auslegungen zu R&S:** Der Grundherren-/Lehnsnachlass gilt für Bau und Beiwerk, nicht für Möblierung und
  manuelle Zuschläge (das Buchbeispiel rechnet „ohne Möbel“). Der Erdwall wird über den vollen Umfang der
  Umfriedung gerechnet. Das Rechenbeispiel des Buchs (143.600 S, als Baron 71.800 S) ist als Test hinterlegt.
- **Ertragswert von Zonen (Planungsannahme, keine DSA-Regel):** Jede Zone/Reserve kann einen Ertrag haben
  (z. B. Untervermietung, Pacht) – pauschal oder je Rechtschritt, pro Jahr oder pro Monat, oder als **Pacht aus
  geschätztem Bodenpreis**: Fläche × Bodenpreis (S/Rechtschritt) = Bodenwert, davon ein jährlicher Pachtsatz
  (Vorschlag 5 %, frei änderbar; der Bodenpreis des Kastellgrundstücks lässt sich per Knopf übernehmen). Erträge werden
  getrennt ausgewiesen (Kostenreiter, Übersicht, Plan-Beschriftung, XLSX-Blatt „Vermietung und Erträge“) und nie mit
  den Baukosten verrechnet; angegeben wird zusätzlich, nach wie vielen Jahren die Kosten gedeckt wären.
  Projektschema v4; ältere Dateien (v1–v3) werden beim Laden automatisch migriert (ohne Ertrag, R&S-Preise ergänzt).

---

## Tests

- `npm test` – 99 Unit-/Integrationstests: alle Kontrollwerte aus Abschnitt 8 und 11 (Startprojekt, Baracke,
  Resize, Drehung, Kopie, Regelvarianten, Wehrmauer, keine Umfriedung, Grundstück Dorf/Wildnis/Reserven, Keller,
  Hypokaustum, Tragregeln, Familienhaus/Anbau, Bevölkerungsszenario, Kollisionen/Grenzen, NaN/negative Werte,
  Torüberschneidungen), Kosten je Bauphase, Zonenerträge, direkter Bodenpreis, Migration v1/v2→v3→v4, R&S-Preise und Buchbeispiel, Import-Ablehnung, JSON-Roundtrip, Persistenz inkl. Sicherung defekter
  Einträge, Undo/Redo, CSV/SVG/XLSX-Export.
- `npm run test:e2e` – 25 Playwright-Browsertests: Startsummen, Auswahl Plan↔Tabelle, Resize mit sofortiger
  Aktualisierung von Karte/Preis/Summen und Undo/Redo, Drag mit Fangraster, Zoom ändert keine Daten, Vorlage
  platzieren + Autosave nach Neuladen, ungültiger Import, JSON-Export/Re-Import, Umfriedung umschalten,
  Zonenertrag + Kosten nach Bauphase + neue Bauphase, Bodenpreis direkt eingeben, Pacht aus Bodenpreis,
  Sortierung der Gebäudeliste, eigener Gebäudetyp mit Vermietung und Reiter Vermietung,
  Bearbeiten direkt in der Tabelle und Sprung zum Gebäude, Bauphase löschen (Inhalt nach „Undefiniert“, Undo), Maße der Palisade, Messwerkzeug, Regelwerk umschalten mit Grundherr/Türmchen/Tor-Arten, Platzbedarf und Personal, Kartenmodi mit Legende.

---

## Bekannte Einschränkungen (offen)

- Innenraumeditor (Räume, Wände, Türen je Geschoss) noch nicht umgesetzt; die Barackenaufteilung
  (5 Stuben à 28, 5 Kammern à 8, 4 Weibelzimmer à 10, 60 Gemeinschaft) ist nur als Notiz/Kapazität hinterlegt.
- Nur Rotation in 90°-Schritten; keine freie Rotation.
- Umfriedung nur automatisch entlang des rechteckigen Kastellgrundstücks; frei gezeichnete Mauersegmente und
  automatische Umfriedung erworbener Reserven fehlen noch. Hofmauern/Kanäle sind frei editierbare Linien.
- Neue Objekte werden mit Standardmaßen angelegt und dann verschoben/bearbeitet (kein Aufziehen per Maus).
- Keine Druckansicht/PDF; SVG-Export in maßstäblicher Druckgröße (mm) als Ersatz.
- Persistenz über localStorage (Browser-Kontingent ca. 5 MB, je Browser/Rechner getrennt); IndexedDB noch nicht.
- `npm audit` meldet eine mittlere Schwachstelle in `uuid` (Abhängigkeit von `exceljs`); betrifft eine hier
  nicht genutzte Funktion (Puffer-Ausgabe), XLSX wird nur lokal erzeugt.

## Nächste Schritte

1. Innenraumeditor je Geschoss mit Raumflächen, Kapazität und Überdeckungsprüfung Keller/Hypokaustum.
2. Frei gezeichnete Umfriedungssegmente mit zugeordneten Toröffnungen; Umfriedung erworbener Reserven.
3. Aufziehen neuer Rechtecke/Linien direkt im Plan, Mehrfach-Resize, Ausrichten/Verteilen.
4. Druckansicht/PDF, IndexedDB-Persistenz, Projektvergleich je Bauphase.
5. Erweiterung für Dörfer/Städte: mehrere Grundstücke, Zivilgewerbe, Mieten (S. 122) als optionale Auswertung.
