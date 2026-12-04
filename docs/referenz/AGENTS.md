# Arbeitsauftrag für Codex – Aventurischer Siedlungs- und Kastellplaner

## Auftrag
Entwickle eine vollständig lokal nutzbare, deutschsprachige Webanwendung zur Planung einer DSA-Söldnersiedlung. Das Ziel ist ein maßstabsgetreuer, editierbarer Lageplan, dessen Geometrie, Wohnraumkapazität und Kosten aus demselben Datenmodell berechnet werden. Kein statisches Bild, keine reine Excel-Nachbildung. Beginne mit dem vorhandenen Projektstand, falls bereits ein Repository existiert; ansonsten initialisiere eine neue Anwendung. Lies zuerst dieses Dokument, `startprojekt.json`, die Excel-Datei V2 und die relevanten PDF-Seiten. Setze die Arbeit selbstständig in kleinen, getesteten Schritten fort. Stelle Rückfragen nur bei Entscheidungen, die nicht sinnvoll aus diesen Vorgaben ableitbar sind. Dokumentiere alle Abweichungen; ändere keine DSA-Regeln stillschweigend.

## 1. Ausgangslage und Dateien
- `DSA3_-_Tempel__Tuerme_und_Tavernen.pdf`: maßgebliche Quelle, gedruckte S. 121–125 (= PDF-Seiten 122–126), Anhang 1. S. 24–25 beschreibt eine Bauernkate als anschauliche Referenz, nicht als Flächenvorschrift.
- `DSA_Soeldnerkastell_Kosten_V2.xlsx`: bisherige Kalkulation mit sieben Blättern (Übersicht, Gebäude, Beiwerk, Kosten je Gebäude, Infrastruktur, Regelpreise, Anleitung). Eingaben und Formeln sind Referenz, nicht die künftige Architektur. Keine Abhängigkeit von Excel bei der Nutzung.
- `startprojekt.json`: aus V2 abgeleitete 25 Einzelgebäude, 9 optionale Vorlagen, Regelpreise, Truppenstärke, Infrastruktur, tatsächliche rechteckige Koordinaten, Beispielzonen und Sollwerte für Tests. Neu vorgeschlagene Koordinaten sind kollisionsfrei für Gebäude, keine historische Rekonstruktion. Das JSON ist ein Startformat, bei einer späteren Migration die schemaVersion erhöhen.

## 2. Ziele und unveränderter Projektkontext
- DSA 3 / Aventurien. Nur die genannten Bauregeln als Standard; keine anderen Regelwerke ungefragt einmischen.
- Truppe: 175 Söldner, 20 Weibel, 5 Hauptmänner = 200. Fünf Kompanien mit je 35 Söldnern, 4 Weibeln und 1 Hauptmann (Planungsannahme).
- Römisch inspiriertes Kastell mit geraden Straßen, Principia, Mannschaftsbaracken, Horrea, Versorgung, Dienstwohnungen und optionalem Vicus. Historischer Stil ist Inspiration, keine Verpflichtung zu einer exakten römischen Rekonstruktion.
- Kein Einzelhaus pro alleinstehendem Söldner. Mannschaftsstuben, Weibelzimmer und Hauptmanns-Dienstwohnungen zuerst. Familienhäuser nur bei tatsächlichem Bedarf. Keine erfundene Familienquote als Ist-Daten. Startprojekt enthält keine Familienhäuser, Familienstand ist unbekannt, nicht automatisch „alle unverheiratet“.
- Grundkastell 160 × 120 Schritt = 19.200 Rechtschritt. Reserve südlich in zwei Abschnitten à 160 × 120; nicht automatisch erworben oder bebaut. Wohn-/Nutzflächen und Grundstücksflächen separat.
- Erweiterbare Häuser auf ausreichend großen Parzellen; ein Anbau erhöht die bestehende Grundfläche, nicht die Haushaltszahl. Familienhäuser optional auch für Hauptmänner, deren Dienstwohnung dann als eigene Entscheidung weiterbesteht, umgewidmet oder abgewählt wird.
- Das Programm soll später auch andere Dörfer und Städte unterstützen; kein Zwang auf genau fünf Kompanien oder 200 Personen im Datenmodell.

## 3. Empfohlene technische Architektur
Lokale Anwendung: TypeScript + React + Vite, SVG für den Lageplan, einheitliche CSS-Oberfläche, Vitest für Berechnungs-/Geometrietests, Playwright für kritische Browserabläufe. Das ist eine Empfehlung, keine Nutzerfestlegung: falls ein vorhandenes Projekt einen funktionierenden Stack hat, diesen bevorzugen. Kein Backend, Login, Cloudzwang, Telemetrie oder externe Kartenanbieter. Entwickle so, dass die gebaute Anwendung offline läuft (lokal ausgelieferte Assets, keine CDN-Abhängigkeiten; für lokale Ausführung ggf. kleiner statischer localhost-Server). Lege eine Windows-Startdatei `Start-Kastellplaner.cmd` und dokumentierte Installations-/Startschritte an. Node/npm-Abhängigkeiten sind beim erstmaligen Setup zulässig, nicht für den laufenden Betrieb zwingend online. Nutze zuverlässige, kleine Bibliotheken, z. B. für XLSX-Export. Keine Behauptung, dass `file://` bei einem gebündelten Vite-Projekt ohne Anpassung funktioniert.

Empfohlene Struktur:
```text
src/
  domain/        Typen, Einheiten, schemaVersion, Migrationen
  rules/         Regelpreise, Herkunft, Varianten, Berechnungsfunktionen
  geometry/      Flächen, Rotation, Grenzen, Kollisionen, Längen
  population/    Kompanien, Haushalte, Wohnraumkapazität
  data/          Startprojekt und Gebäudekatalog
  state/         zentraler Zustand, Undo/Redo, Persistenz
  ui/            Lageplan, Gebäudeeditor, Kosten, Bevölkerung, Regeln
  export/        JSON, CSV/XLSX, SVG, PNG
  tests/         Unit-/Integrationstests
```
Trenne Domänenlogik von UI. Geometrie und Kosten dürfen nicht an SVG-Pixel oder Bildschirmgröße gebunden sein. Keine parallelen, widersprüchlichen Summen in mehreren Komponenten. Preise, Geometrie und Kapazitäten als abgeleitete Daten, nicht als manuell gespeicherte Summen.

## 4. Benutzeroberfläche
Desktop zuerst (auch auf Laptop verwendbar); responsive Ansicht auf kleineren Displays. Deutsch, deutsche Dezimal-/Tausenderdarstellung (34.832,00 D), Einheiten explizit, verständliche Tooltips. Visuell technischer Grundriss, ruhige Farben, gute Kontraste, keine dekorativen Bilder als Ersatz für die interaktive Karte.

- Kopfzeile: Projektname, Speichern/Laden, Rückgängig/Wiederholen, Export, Bauphase, Einstellungen, Gesamtbudget.
- Links: Gebäudekatalog, Suche, Filter nach Typ/Phase/Status, Gebäude hinzufügen, Vorlagen und Infrastrukturwerkzeuge.
- Mitte: maßstabsgetreuer Lageplan, Raster und Maßstabsleiste, Zoom/Pan, Nordpfeil, optional Abmessungen und Namen, sichtbare Grenzen und Reserven.
- Rechts: Eigenschaften des ausgewählten Gebäudes / Objekts, verständliche Werte mit Einheit, Live-Kostenaufschlüsselung, Warnungen, Kapazität.
- Unten oder eigene Register: Gebäudeliste wie in Excel, Kostenübersicht, Bevölkerung, Bauphasen, Regelpreise, Prüfprotokoll.
- Auswahl synchronisieren: Klick im Plan markiert Zeile und öffnet Editor, Klick in Tabelle markiert Planobjekt. Änderungen erscheinen sofort in allen Ansichten. Tastaturbedienung und sinnvolle Fokusführung.

## 5. Maßstab und Geometrie (höchste Priorität)
- Weltkoordinaten in Schritt (1 Schritt ≈ 1 m), Rechtschritt = Schritt²; Ursprung links oben; X nach rechts, Y nach unten. Beispiel: 28 × 10 Schritt ergeben exakt 280 Rechtschritt. 160 × 120 muss bei jedem Zoom das Seitenverhältnis 4:3 behalten.
- SVG `viewBox` in Weltkoordinaten, einheitlicher Maßstab für beide Achsen, kein Verzerren. Raster 1/5/10 Schritt wählbar, Maßstabsleiste dynamisch, Maßangaben an ausgewähltem Objekt. Zoom und Pan verändern nur Kamera, niemals die Domänendaten.
- Gebäude sind echte Rechtecke, bei Rotation 0/90/180/270 Grad (MVP), mit Position und Maßen. Optional freie Rotation erst mit korrekter Polygonprüfung. Jede Gebäudeinstanz hat eigene ID und Eigenschaften; Mengen in Tabellen werden zu Instanzen aufgelöst. „Anzahl 5“ darf nicht eine einzige gezeichnete Baracke bedeuten.
- Verschieben per Drag-and-drop, auch präzise numerisch; Längen-/Breitenfelder und Resize-Griffe; Drehen, Kopieren, Löschen, Mehrfachauswahl optional. Fangraster abschaltbar. Beim Resize Grundfläche automatisch neu berechnen. Kollisionen, Überschreiten von Grundstücksgrenzen und Überbauung von Straßen sichtbar melden. Keine automatische Zerstörung manueller Positionen. Warnung bei Platzmangel und Möglichkeit, Änderung zurückzunehmen.
- Infrastruktur als Geometrie: Umfriedung entlang Grundstücksgrenze oder später frei gezeichnete Segmente; Toröffnungen tatsächliche Lücken, keine Doppelzählung; Wege/Pflaster als Flächen, Brunnen/Zisternen als Punkte, Hofmauern und Kanalstrecken als Linien. Länge/Fläche aus der Zeichnung berechnen. Torhäuser einem Tor zuordnen und nicht doppelt als normales Gebäude abrechnen. Erweiterung des Grundstücks verändert bei automatischer Umfriedung die Kosten.
- Zonen und Reserveflächen dürfen sichtbar sein, ohne als gekauft oder gebaut zu gelten. Geplante und bestehende Gebäude unterscheidbar. Grundstücksfläche nicht aus Summe der Gebäudeflächen ableiten.
- Keine Zusicherung einer statischen oder bautechnischen Realweltprüfung: alles Spielplanung, geometrische Plausibilitätschecks.
- Innenraumeditor nach MVP: pro Geschoss Raumrechtecke, Wände/Türen, Flächen, Labels, Kapazität. Keine zusätzlichen Rohbaukosten für Räume, die bereits in Geschossfläche enthalten sind. Nutzfläche laut Regelwerk vs. äußerer Gebäudegrundriss zunächst vereinfachend gleichgesetzt (Excel-Annahme); später optional Wandstärke und gesonderte Nettofläche, transparent ausweisen.

## 6. Datenmodell (Startformat und Erweiterungen)
`startprojekt.json` enthält konkrete Felder. Für die spätere Anwendung TypeScript-Typen und Runtime-Validierung ergänzen. Einheiten niemals aus einem Feldnamen erraten.
- Projekt: ID, Name, schemaVersion, Regeln/Regelvarianten, Truppe, Haushalte, Grundstücke, Gebäude, Infrastruktur, Zonen, Straßen, Bauphasen, Budgetreserve, Einstellungen.
- Gebäude: ID, Name, Kategorie, Vorlage, Status (geplant/bestehend/abgewählt), Bauphase, X/Y/Breite/Tiefe/Rotation; Geschosse als Array mit Maße und Material, optional unabhängige Positionen; befestigt, regional unüblich, Möbelanteil (0–1 oder ausdrücklich benutzerdefiniert), Dachoption, Fenstergruppen (Typ/Anzahl/Fläche), Keller (Fläche/Boden/ggf. individueller Preis), Hypokaustumfläche, Erkergruppen, sonstige D-Kosten, Kapazität, Haushaltszuordnung, Notizen. EG-Geometrie und erstes Geschoss müssen synchron bleiben; ideal eine einzige Datenquelle für die Maße.
- Gebäudevorlagen getrennt von tatsächlichen Instanzen. Kopieren erzeugt neue ID, keine geteilte mutable Referenz. Erweiterung/Anbau referenziert Elterngebäude, eigener Zeitpunkt und Preis, Flächenunion ohne Überschneidungsdoppelzählung; keine zweite Familienkapazität.
- Haushalte: ID, Rang, zugeordnete Soldaten-ID bzw. zunächst aggregierte Ranggruppen, Partner/Kinder/weitere Angehörige, Unterkunft, Parzelle, Wohnraumbedarf, Status. Keine personenbezogenen Realweltdaten nötig. Optional pro Person, MVP auch aggregiert. Ein Haushalt mit zwei Truppenmitgliedern darf die Truppenstärke/Partner nicht doppelt zählen.
- Kapazität: Schlafplätze, normale Söldner, Weibel, Hauptmänner getrennt; Familienwohnungen/Haushalte separat. Keine automatische Ableitung „Fläche = x Personen“ ohne konfigurierbare Planungsregel. Ein bestehender Schlafplatz kann als Reserve bestehen bleiben, während sein Bewohner im Vicus wohnt.
- Infrastruktur: Umfriedungstyp, Segmente oder Grundstücksautomatik, Höhe/Dicke, Tore (Seite/Position/Breite), zugeordnete Torhäuser (Material, Geschosse), Brunnen (Preis/Schwierigkeit), Pflasterflächen, Hofmauern, Kanalabschnitte, zusätzliche Kosten. Grundstück: Preisart, Preisauswahl innerhalb Spanne, erworbene Zusatzflächen, Nebenkosten; Reserven separat.
- Bauphasen: Kosten pro Phase und kumuliert, bereits bezahlt vs. noch geplant, optionale Reserve (nicht als bereits gezahlte Baukosten behandeln).

## 7. DSA-Regelpreise und Formeln
Quelle: Tempel, Türme und Tavernen (2000), gedruckte S. 121–125. S = Silbertaler, D = Dukaten; 10 S = 1 D als bisherige Umrechnung. Intern Preise in S als Basis; manuelle D-Eingaben umrechnen. Rechne ohne Zwischenrundung oder mit Dezimalarithmetik, runde Anzeige auf 2 Dezimalstellen. Zu jeder Regel: Quellseite, Einheit, Standardwert, ggf. Spanne/Auslegung und editierbarer Override; Originalwert darf nicht verloren gehen.

### 7.1 Grundstücke (S pro Rechtschritt)
| Lage | Minimum | Maximum |
|---|---:|---:|
| Echte Wildnis | 0 | 0 |
| Ödland in Baronie | 1 | 2 |
| Landstraße | 2 | 5 |
| Dorf | 5 | 20 |
| Kleinstadt unter 1.000 Einwohnern | 10 | 20 |
| Mittelstadt 1.000–5.000 | 40 | 100 |
| Großstadt über 5.000 | 60 | 200 |
| Gareth/Vinsalt/Al'Anfa | 100 | 1.000 |
S. 121–124. Preis = min + Position(0–1) × (max−min). Kosten = erworbene Fläche × Preis + Erwerbsnebenkosten. In feudalen Gebieten Herrschaftsrechte beachten, für Ödland in einer Baronie mindestens etwa 10.000 Rechtschritt als sinnvolle Kaufgröße und Geschenke mindestens etwa in Höhe des Bodenpreises ansetzen bzw. warnen, nicht bei echter Wildnis erzwingen. Bürgerrecht in Städten als optionale Erwerbsposition 1 H je Einwohner (S. 122; Heller separat umrechnen). Keine pauschale Behauptung, jede Wildnis sei rechtlich frei. Keine Grundstückskosten für ungekaufte Reserven.

### 7.2 Rohbau (S pro Rechtschritt Nutzfläche)
| Material | EG | OG |
|---|---:|---:|
| Bretterbau | 20 | 25 |
| Bohlenbau | 25 | 35 |
| Fachwerk | 40 | 50 |
| Lehmbau | 50 | 60 |
| Steinbau | 75 | 100 |
| Edler Steinbau | 150 | 250 oder mehr |
S. 123. Fachwerk OG: Fließtext 50 S, Tabelle S. 124 widerspricht mit 40 S. Standard 50, alternative Tabellenlesart auswählbar. Regional unüblich ×2, sofern Spielleitung zulässt; befestigte Wand-/Mauerbauweise ×2. Standard aus Excel: beide Faktoren multiplizieren nur den Rohbau; der Fließtext zur regional unüblichen Bauweise spricht allgemein von Baukosten. Diese Auslegung kennzeichnen, optional einen anderen Geltungsbereich erlauben. Gleiches gilt für Möblierung auf dem modifizierten Rohbau als Excel-Konvention.

`RohbauS = Summe(Geschossfläche × GeschosspreisS) × (befestigt ? 2 : 1) × (regionalUnüblich ? 2 : 1)`

Tragregeln laut S. 123: Bretter/Bohlen können auf allen genannten Bauweisen ruhen; Fachwerk nur auf Fachwerk oder Stein; Lehm nur auf Lehm oder Stein; massives Mauerwerk nur auf Mauerwerk. Jede benachbarte Geschosspaarung prüfen. Ungebrannte Lehmziegel ohne magische Hilfe maximal drei OG, Bretterbau ohne Baumeister allenfalls ein OG. Regionale Verbreitung und rechtliche Bauvorschriften als Hinweise; exotische Bauform nicht automatisch als überall machbar erklären. OG-Fläche größer als tragender Grundriss warnen; keine stillschweigende physische Annahme.

### 7.3 Beiwerk (S)
| Position | Preis | Einheit / Regel |
|---|---:|---|
| Möblierung | 100 % zusätzlich | Rohbau als Standard; frei änderbarer Anteil als Planungsoption, nicht Regelvorschrift |
| Feuerfestes Dach | 15 | Fläche oberstes Geschoss; Dachneigung eingerechnet |
| Holzladen | 50 | pro ca. rechtschrittgroßer Öffnung |
| Ölpapier/Schweinsblase | 80 | pro ca. rechtschrittgroßer Öffnung |
| Butzenglas | ab 300 | pro Rechtschritt |
| Klarglas | ca. 1.000 | pro Rechtschritt |
| Keller normal | 100 | pro Rechtschritt |
| Keller nass | ca. 200 | pro Rechtschritt |
| Keller Fels | ab 500 | pro Rechtschritt |
| Hypokaustum | 150 | pro beheiztem Rechtschritt EG, ohne Keller darunter |
| Erker Holz/Fachwerk/Lehm/Stein | 70/90/140/180 | je Stück |
S. 124–125. Für Holzladen/Ölpapier bei abweichenden Fenstergrößen explizit zwischen Stückpreis (Fließtext) und flächenproportionaler Excel-Näherung wählen; beide identisch bei 1 Rechtschritt. Glaspreise flächenbezogen. Keller und Hypokaustum zusammen maximal EG-Fläche als vereinfachter Check; im Raumeditor zusätzlich tatsächliche Überdeckung verbieten. Wehrbau-Möblierung umfasst laut S. 124 Grundproviant für 2 Monate, keine Bewaffnung. Spezialwerkzeuge, Tiere, Bewaffnung, Arbeits-/Betriebsmittel nicht als automatisch enthalten ausgeben. Kein zusätzlicher pauschaler Arbeitslohn ohne Regelgrundlage, da Baukosten nicht separat in Lohn/Material aufgeteilt werden.

`MöbelS = RohbauS × Möbelanteil`, `DachS = obersteGeschossfläche × 15 (falls gewählt)`, `FensterS = Summe(Anzahl × Preis × ggf. Fläche)`, `KellerS = Kellerfläche × Bodenpreis`, `HeizungS = Heizfläche × 150`, `ErkerS = Anzahl × Preis`, `GebäudeD = (Summe aller S-Posten)/10 + sonstigeD`.

### 7.4 Infrastruktur (S)
| Position | Preis | Einheit |
|---|---:|---|
| Palisade | 40 | je Schritt, ca. 2,5 Schritt hoch |
| Wehrmauer/Schüttwerk | 120 | je Schritt, 3 Schritt hoch, 1 Schritt dick |
| Zusätzliche Wehrmauerhöhe | 160 | je Schritt Länge und weiteren 3 Schritt Höhe |
| Zusätzliche Mauerdicke | 100 | je Schritt Länge und zusätzlichem Schritt Dicke; Auslegung transparent |
| Hofmauer | 25 | je Schritt, 2 Schritt hoch |
| Tor | 500 | je Tor, Standardbreite 3 Schritt |
| Torhaus Holz/Fachwerk/Lehm/Stein | 800/1000/1200/2000 | je Stockwerk (EG eingeschlossen) |
| Brunnen/Zisterne | 200–500 | je Stück; ungeeignetes Gelände bis etwa ×10 |
| Kanal normal/nass/Fels | 100/300/600–1000 | je Schritt; Verfügbarkeit und Erlaubnis beachten |
| Hofpflaster | 10 | je Rechtschritt |
S. 124–125. Pflaster: Fließtext S. 125 = 10 S, Tabelle S. 124 = 15 S, Standard 10; umschaltbar. Mauer-/Palisadenlänge = Umfang abzüglich tatsächlicher Torbreiten, bei freier Geometrie Segmentlängen abzüglich eindeutig zugeordneter Öffnungen. Bei „keine Umfriedung“ automatische Tore/Torhäuser deaktivieren oder als absichtlich freie Objekte kennzeichnen. Keine negativen Längen, keine überlappenden Tore, nicht doppelt abzählen. Torhaus Grundfläche laut Quelle ca. 2 × 4 Schritt, je Stockwerk Preis, nicht mit gewöhnlichem Rohbau doppelt abrechnen. Brunnen und Kanäle als einzeln editierbare Positionen.

### 7.5 Budget und optional Miete
`GesamtD = GebäudeD + InfrastrukturD + GrundstückD + ErwerbsnebenkostenD` (Nebenkosten nur einmal). `BudgetD = GesamtD × (1 + Reserveanteil)`. Reserve standardmäßig 10 % (Planungsannahme). Miete S. 122: Jahresmiete ca. Kaufwert/20 oder Kaufwert/(2W6+13), inklusive Grundstück und Möblierung soweit vorhanden; i.d.R. eine Jahresmiete Kaution plus eine im Voraus. Miete optional, nicht in Grundkosten einrechnen. Keine laufenden Unterhaltskosten ohne benannte zusätzliche Annahmen.

## 8. Startgebäude und Kontrollrechnung
Alle 25 Gebäude sind im JSON einzeln angelegt. Alle einstöckig, keine Keller, Erker, Heizung, besonderen Materialien oder Befestigungsfaktoren. Alle mit feuerfestem Dach. Fenster mit Holzladen à 1 Rechtschritt. Lager und Stall ohne Möbel/Fenster, Bohlenbau. Alle anderen Fachwerk mit 100 % Möblierung. Die folgenden Werte sind Planungsdefaults, keine DSA-Pflichtgrößen.

| Typ | Anzahl | Fläche je Gebäude | Fenster je Gebäude | D je Gebäude | D gesamt |
|---|---:|---:|---:|---:|---:|
| Mannschaftsbaracke | 5 | 280 | 14 | 2.730 | 13.650 |
| Hauptmannshaus | 5 | 100 | 10 | 1.000 | 5.000 |
| Kommandantur | 1 | 120 | 12 | 1.200 | 1.200 |
| Versammlungshalle | 1 | 200 | 20 | 2.000 | 2.000 |
| Küche | 1 | 100 | 10 | 1.000 | 1.000 |
| Lazarett | 1 | 80 | 8 | 800 | 800 |
| Schmiede | 2 | 80 | 8 | 800 | 1.600 |
| Werkstatt | 1 | 120 | 12 | 1.200 | 1.200 |
| Lagerhaus | 2 | 150 | 0 | 600 | 1.200 |
| Stall | 2 | 200 | 0 | 800 | 1.600 |
| Schrein | 1 | 60 | 6 | 600 | 600 |
| Badehaus | 1 | 80 | 8 | 800 | 800 |
| Latrine | 2 | 20 | 2 | 200 | 400 |
| **Summe** | **25** | **3.560 insgesamt** | | | **31.050** |

Kontrollsumme Rohbau 13.190 D, Möbel 11.440 D, Dach 5.340 D, Fenster 1.080 D. Palisade (160+120)×2−4×3 = 548 Schritt ×4 D = 2.192 D; 4 Tore = 200 D; 4 hölzerne Torhäuser mit je 2 Geschossen = 640 D; 3 Brunnen à 50 = 150 D; 600 Rechtschritt Pflaster = 600 D. Infrastruktur 3.782 D. Grund in echter Wildnis 0 D. **Summe 34.832 D, mit 10 % Reserve 38.315,20 D.** Das ist der bisherige ausgestattete Grundausbau, nicht ein theoretisches absolutes Minimum. Ein optionaler Sparmodus kann Ausstattung und Gebäudebedarf abwählen, muss dann aber Kapazität und fehlende Einrichtungen anzeigen.

Baracken-Innenaufteilung als Vorlage: fünf Stuben je 28 Rechtschritt für je 7 Söldner (= 140), fünf Ausrüstungskammern je 8 (= 40), vier Einzelzimmer Weibel je 10 (= 40), Gemeinschaft/Gänge 60. Gesamt 280. Hauptmannshaus 100 Rechtschritt, je 1 Dienstwohnung. Keine weitere private Wohnung für unverheiratete Mannschaft voraussetzen. Bei Nutzung des Innenraumeditors Kapazitäten und Raumflächen plausibel verteilen.

## 9. Bevölkerung und Vicus
- Start: 195 Mannschafts-/Weibelplätze plus 5 Dienstwohnungen. Familienstand unbekannt; unterscheide „Planungsannahme“ und „erfasst“. Nutzer kann Anzahl der Familien je Rang, Kinderanzahl und/oder einzelne Haushalte eingeben. Keine 83 Familien als Fakt speichern (früheres Beispiel war hypothetisch).
- Wohnstandards (frei editierbare Spielannahmen): Söldner alleinstehend Gemeinschaftsstube, optional Einzelhaus 40; Paar 60; kleine Familie 90; große 120; sehr große 150 Rechtschritt. Weibel allein 10 Rechtschritt Zimmer, Familie 80, größer 120. Hauptmann Dienstwohnung 100, optional Familienhaus 150. Die Haushaltsgröße darf den Rang übersteuern; Warnung bei unzureichendem Platz statt Zwangsausbau.
- Familienhaus vorzugsweise modular: z. B. 60 Rechtschritt Grundhaus und 30 Rechtschritt Anbauten. 180 Rechtschritt Parzelle als anfänglicher Vorschlag für Söldnerhäuser, größere Parzellen nach Bedarf. Parzellenfläche ≥ Gebäudegrundfläche; Garten und Ausbaureserve anzeigen; Standardhäuser 60/90/120 sind alternative Vorlagen, nicht drei Häuser für dieselbe Familie.
- Vicus zunächst ungeplant/unbebaut und nicht gekauft. Nutzer kann Parzellen anlegen, Familien zuordnen, Ausbaustufe wählen und den Grund erwerben. Keine Kosten für Vorlagen, die nicht platziert wurden. Baracken bleiben auch bei Familiengründung militärische Reserve, außer Nutzer entscheidet ausdrücklich anders.
- Bevölkerung = 200 Truppenmitglieder (oder neue Stärke) + Angehörige, die nicht selbst in der Truppe gezählt sind + zusätzliche zivile Einwohner. Belegung der Baracken nach Rang, freie Plätze, fehlende Familienunterkünfte, geplante/aktuelle Einwohner, Parzellenbestand. Beispiel: 70 Söldner, 10 Weibel, 3 Hauptmänner mit Partner und je 2 Kindern (alle Partner/Kinder außerhalb der Truppe) ergeben 449 Einwohner, 115 Mannschafts-/Weibelbewohner, 80 neue Häuser wenn Hauptmänner ihre Dienstwohnung nutzen. Das ist ein Testfall, kein Ist-Datensatz.
- Später erweiterbar um Händler, Handwerker, Zivilfamilien, Landwirtschaft, Wirtschaftsgebäude, Mieten, Abgaben, Budget. Keine erfundenen Versorgungs- oder Wirtschaftsformeln als DSA-Regel ausgeben.

## 10. Bauphasen, Speichern und Export
Phasen frei definierbar, z. B. Grundkastell, Vicus I, Familienanbauten, zusätzliche Gewerbe, spätere Erweiterung. Planansicht filterbar; Summen je Phase und gesamt. Status „bestehend“ und „geplant“ mit separat ausgewiesenen bereits entstandenen/geplanten Kosten. Projektdateien versioniert als JSON exportieren/importieren; Autosave lokal (localStorage oder IndexedDB), ausdrückliche Datei-Sicherung, mehrere Projekte, Duplikat anlegen, Undo/Redo. Ungültige Imports sauber ablehnen, bestehendes Projekt nicht überschreiben. Keine stillen Datenverluste bei Migration oder Browser-Neustart. XLSX-Export mit Eingaben, Einzelkosten, Infrastruktur, Regeln und Zusammenfassung (keine Pflicht, Excel als Laufzeit zu verwenden); CSV als Alternative; SVG mit Weltkoordinaten und Maßstabsleiste, PNG in wählbarer Auflösung, später Druckansicht/PDF. Beim Export unterscheiden, ob Vorschau oder echte maßstabsgetreue Druckgröße gewählt ist.

## 11. Implementierungsreihenfolge und Abnahme
1. Repo prüfen, Quelle und V2 abgleichen, Abweichungen dokumentieren. Startdaten und pure Kostenfunktionen mit Tests umsetzen. Kontrollwerte aus Abschnitt 8 müssen reproduzierbar sein.
2. Interaktive SVG-Karte mit genau 25 Gebäuden und tatsächlicher Geometrie, Zoom, Pan, Raster, Maßstabsleiste, Auswahl, numerischem Editor und Drag. Gebäudevergrößerung aktualisiert Karte und Preis sofort. Keine überlappenden Gebäude im Default.
3. Vollständiger Gebäudeeditor mit allen Optionen aus V2, Geschosse, Fenstergruppen, Sonderausstattung; Live-Einzelkosten, Warnungen, kopieren/löschen/hinzufügen; Gebäudeliste synchron. Regelpreis-Editor und Varianten.
4. Infrastruktur- und Grundstückseditor, automatische Längen/Flächen und Kosten; Tore/Lücken, Brunnen, Wege, Pflaster, Reservegebiete; Bauphasen.
5. Bevölkerung und Vicus: Haushalte, Platzbedarf, Vorlagen, Anbauten, Kapazitätskontrolle. Familienanlage darf ein Haus vorschlagen, aber nicht ungefragt Kosten auslösen.
6. Persistenz, Projekte, JSON-Import/-Export, SVG/PNG- und XLSX-/CSV-Export. Windows-Startskript, README, Bedienhinweise und Tests. Später Raumeditor und erweiterte Funktionen.

### Verbindliche Tests
- Default: 25 Gebäude, 3.560 Rechtschritt, 31.050 D Gebäude, 3.782 D Infrastruktur, 34.832 D Gesamt, 38.315,20 D mit Reserve; alle Kategorien separat wie Abschnitt 8.
- Baracke 28×10, Fachwerk EG, 100 % Möbel, feuerfest, 14 Holzladen: 1.120 +1.120 +420 +70 = 2.730 D; fünf = 13.650. Resize auf 30×10 bei unverändert 14 Fenstern: 2.920 D. Drehung 90°: unveränderte Fläche/Kosten. Kopieren: neue ID, neuer Preis, Platzierung separat.
- Fachwerk 100 EG + 100 OG, Möbel aus, Dach aus, keine Fenster: 900 D Fließtext bzw. 800 D Tabellenvariante. 600 Pflaster: 600 D bzw. 900 D.
- 548 Schritt Wehrmauer, 3 hoch: 6.576 D; 6 hoch: 15.344 D (Mauer allein). Keine Umfriedung: 0 automatische Mauer-/Tor-/Torhauskosten, andere Infrastruktur bleibt.
- 1.000 Rechtschritt Dorf bei 50 % Preisposition: 1.250 D Grundkosten. 19.200 Rechtschritt echte Wildnis: 0 D; nicht gekaufte Reserven ebenfalls 0.
- 100 Rechtschritt Keller normal 1.000 D; Hypokaustum 20 Rechtschritt 300 D; überlappende Keller-/Heizflächen warnen. Materialkombination Fachwerk auf Bohlen warnen, Bohlen auf Fachwerk erlaubt. Zahlen negativ, NaN, ungültige Einheiten, Torüberschneidungen und unzulässige Geschossflächen behandeln.
- Familienhaus 60 Rechtschritt Fachwerk mit 100 % Möbel, 6 Holzladen, Dach: 600 D. Anbau 30 mit 3 Luken und analoger Ausstattung: 300 D ohne Anschlussarbeiten. Kein zweiter Haushalt; Grundstückskosten nicht doppelt rechnen.
- Familienbeispiel Abschnitt 9: 449 Einwohner, 115 Barackenbewohner, 80 Vicus-Häuser bei Hauptmannswohnung-Nutzung. Startfamilien unbekannt, nicht als bestätigte Null ausgeben.
- Geometrietest: Default-Gebäude paarweise kollisionsfrei und innerhalb des Kastells, mit 1:1 Weltmaßstab; Zoom ändert keine Domänendaten; Resize ändert Geometrie und Kosten aus derselben Quelle. Import/Export-Roundtrip erhält IDs und Preise; Save/Reload, Undo/Redo; ungültiger Import verliert keine Daten.

## 12. Definition of Done
Eine lokal startbare Anwendung, mit der der Nutzer ohne Programmierkenntnisse den Grundentwurf öffnen, alle Gebäude anklicken, ihre Größe/Position/Bauart/Ausstattung ändern, neue Häuser hinzufügen, Kosten nachvollziehen, Familienbedarf planen, speichern und exportieren kann. Sämtliche Regelpreise verweisen auf S. 121–125 und unterscheiden Quellenwerte, Auslegungen, Planungsannahmen. Tests laufen, Windows-Startanleitung funktioniert, keine bloßen Platzhalter bei als fertig bezeichneten Funktionen. Schreibe zum Abschluss einen kurzen Bericht über implementierte Funktionen, Testresultate, bekannte Einschränkungen und die nächsten konkreten Schritte. Arbeite an der tatsächlich vorhandenen Codebasis weiter; lösche keine vorhandenen Projekte oder Nutzerdaten. Wenn sich ein Ziel als zu groß für einen Schritt erweist, liefere zuerst ein lauffähiges MVP und markiere den Rest offen.
