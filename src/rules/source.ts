import type { ExtendedPrices, RuleBook, RulePrices, RuleVariants } from '../domain/types';

/**
 * Regelpreise nach „Tempel, Türme und Tavernen“ (DSA 3, 2000), Anhang 1, gedruckte S. 121–125.
 * Diese Konstanten sind die unveränderlichen Originalwerte. Projekte speichern eine editierbare Kopie
 * (`project.rules`); die Originalwerte gehen dabei nie verloren.
 */
export const SOURCE_RULES: RulePrices = {
  materialsS: {
    Bretterbau: { ground: 20, upper: 25 },
    Bohlenbau: { ground: 25, upper: 35 },
    Fachwerk: { ground: 40, upper: 50 },
    Lehmbau: { ground: 50, upper: 60 },
    Steinbau: { ground: 75, upper: 100 },
    'Edler Steinbau': { ground: 150, upper: 250 },
    // nicht in TTT, aus Ritterburgen & Spelunken S. 182 übernommen
    Schüttmauern: { ground: 350, upper: 450 },
    Zwergenguss: { ground: 1000, upper: 1000 },
  },
  fortifiedFactor: 2,
  unusualFactor: 2,
  furnitureDefault: 1,
  roofS: 15,
  windowsS: {
    'Kein Fenster': 0,
    Holzladen: 50,
    'Ölpapier / Blase': 80,
    Butzenglas: 300,
    Klarglas: 1000,
  },
  basementS: { normal: 100, nass: 200, fels: 500 },
  hypocaustS: 150,
  orielsS: { Holz: 70, Fachwerk: 90, Lehm: 140, Stein: 180 },
  palisadeS: 40,
  wallS: 120,
  wallExtraHeightS: 160,
  wallExtraThicknessS: 100,
  courtyardWallS: 25,
  gateS: 500,
  gateStandardWidth: 3,
  gatehouseS: { Holz: 800, Fachwerk: 1000, Lehm: 1200, Stein: 2000 },
  wellRangeS: [200, 500],
  pavingS: 10,
  sewerS: { normal: 100, nass: 300, fels: 600 },
  landRangeS: {
    'Echte Wildnis': [0, 0],
    'Baronie / Ödland': [1, 2],
    Landstraße: [2, 5],
    Dorf: [5, 20],
    Kleinstadt: [10, 20],
    Mittelstadt: [40, 100],
    Großstadt: [60, 200],
    "Gareth / Vinsalt / Al'Anfa": [100, 1000],
  },
  silverPerDucat: 10,
  hellerPerSilver: 10,
  extended: undefined as unknown as ExtendedPrices, // unten gesetzt
};

/**
 * Erweiterte Preise aus „Ritterburgen & Spelunken“ (DSA 4.1, 2013), Anhang 1, gedruckte S. 178–187.
 * Im TTT-Regelwerk fehlen die eigenen Preise befestigter Bauweisen (dort Faktor × 2); alle übrigen
 * Bauteile gibt es in TTT nicht und werden aus R&S übernommen.
 */
export const EXTENDED_DEFAULTS: ExtendedPrices = {
  fortifiedMaterialsS: {},
  outbuildingFactor: 0.5,
  lordDiscount: 0.5,
  vassalDiscount: 0.25,
  earthworkS: 10,
  ditchStakesS: 2,
  holzwallS: 100,
  holzwallChambersS: 20,
  massiveWallS: 200,
  massiveWallExtraHeightS: 250,
  wideGateS: 1000,
  wideGateWidth: 6,
  posternS: 150,
  posternWidth: 1,
  drawbridgeS: { normal: 700, wide: 1500 },
  portcullisS: { normal: 500, wide: 1100 },
  turretS: { Holz: 500, Fachwerk: 1000, Lehm: 1000, Stein: 1600 },
  crenellationS: { Holz: 10, Stein: 30 },
  hoardingS: 40,
  secretPassageS: { normal: 100, nass: 300, fels: 600 },
  motteS: 20,
  bribeFactor: 1,
  minWildernessArea: 10000,
  space: { noble: 50, servant: 20, horse: 15, hound: 5 },
  salariesS: {
    Haushofmeister: 1500,
    Burgoffizier: 2500,
    Hofkaplan: 1500,
    Lehensvogt: 2500,
    Baumeister: 1200,
    Hofherold: 1200,
    Hofmagier: 2500,
    Hofmedicus: 1500,
    Hofsänger: 1000,
    Jagdmeister: 1000,
    Kammerherr: 1000,
    Küchenmeister: 1200,
    Schatzmeister: 1200,
    Siegelmeister: 1200,
    Waffenmeister: 1500,
    Schreiber: 1000,
    Diener: 600,
    Weibel: 1200,
    Soldat: 600,
  },
};
SOURCE_RULES.extended = EXTENDED_DEFAULTS;

/** Eigene Preise befestigter Bauweisen laut R&S (Tabelle S. 187, Fließtext S. 181–182) */
export const RUS_FORTIFIED: ExtendedPrices['fortifiedMaterialsS'] = {
  Bohlenbau: { ground: 50, upper: 65 },
  Fachwerk: { ground: 80, upper: 100 },
  Lehmbau: { ground: 100, upper: 130 },
  Steinbau: { ground: 160, upper: 200 },
  Schüttmauern: { ground: 350, upper: 450 },
  Zwergenguss: { ground: 1000, upper: 1000 },
};

/** Regelpreise nach „Ritterburgen & Spelunken“ – wie TTT, aber mit eigenen befestigten Preisen */
export const RUS_RULES: RulePrices = {
  ...JSON.parse(JSON.stringify(SOURCE_RULES)),
  extended: { ...JSON.parse(JSON.stringify(EXTENDED_DEFAULTS)), fortifiedMaterialsS: JSON.parse(JSON.stringify(RUS_FORTIFIED)) },
};

export const RULE_BOOKS: Record<RuleBook, { label: string; short: string; source: string }> = {
  ttt: {
    label: 'Tempel, Türme und Tavernen (DSA 3, 2000)',
    short: 'TTT',
    source: 'Anhang 1, gedruckte S. 121–125; zusätzliche Bauteile aus Ritterburgen & Spelunken S. 178–187',
  },
  rus: {
    label: 'Ritterburgen & Spelunken (DSA 4.1, 2013)',
    short: 'R&S',
    source: 'Anhang 1 „Der Bau eines Hauses oder einer Burg“, gedruckte S. 178–187',
  },
};

/** Unveränderliche Originalwerte eines Regelwerks */
export function sourceRules(book: RuleBook | undefined): RulePrices {
  return book === 'rus' ? RUS_RULES : SOURCE_RULES;
}

/** Erweiterte Preise mit Rückfall auf die Vorgaben (robust für unvollständige Daten) */
export function ext(r: RulePrices): ExtendedPrices {
  return r.extended ?? EXTENDED_DEFAULTS;
}

/** Abweichende Tabellenwerte (Tabelle der Baukosten, S. 124) */
export const TABLE_VALUES = {
  fachwerkUpperS: 40,
  pavingS: 15,
} as const;

export const DEFAULT_VARIANTS: RuleVariants = {
  fachwerkUpper: 'text',
  paving: 'text',
  smallWindows: 'perPiece',
  factorScope: 'shell',
  gatehouse: 'perFloor',
};

export type RuleKind = 'Quelle' | 'Auslegung' | 'Planungsannahme' | 'Umrechnung';

export interface RuleMeta {
  /** Pfad in RulePrices, z. B. "materialsS.Fachwerk.upper" */
  path: string;
  label: string;
  unit: string;
  page: string;
  kind: RuleKind;
  note?: string;
  /** Seite in Ritterburgen & Spelunken */
  rus?: string;
  /** nur in diesem Regelwerk anzeigen */
  only?: RuleBook;
}

const m = (
  path: string,
  label: string,
  unit: string,
  page: string,
  kind: RuleKind = 'Quelle',
  note?: string,
): RuleMeta => ({ path, label, unit, page, kind, note });

/** Regel nur aus R&S */
const x = (path: string, label: string, unit: string, rus: string, note?: string, kind: RuleKind = 'Quelle', only?: RuleBook): RuleMeta => ({
  path,
  label,
  unit,
  page: '–',
  rus,
  kind,
  note,
  only,
});

export const RULE_META: RuleMeta[] = [
  ({ ...m('materialsS.Bretterbau.ground', 'Bretterbau EG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 181' }),
  ({ ...m('materialsS.Bretterbau.upper', 'Bretterbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', 'Ohne Baumeister allenfalls ein OG.'), rus: 'S. 181' }),
  ({ ...m('materialsS.Bohlenbau.ground', 'Bohlenbau EG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 181' }),
  ({ ...m('materialsS.Bohlenbau.upper', 'Bohlenbau OG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 181' }),
  ({ ...m('materialsS.Fachwerk.ground', 'Fachwerk EG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 181 / Tab. S. 187' }),
  ({ ...m('materialsS.Fachwerk.upper', 'Fachwerk OG (Fließtext)', 'S/Rechtschritt', 'S. 123 / Tab. S. 124', 'Quelle', 'Fließtext 50 S, Tabelle S. 124 nennt 40 S – Variante umschaltbar.'), rus: 'S. 181 / Tab. S. 187' }),
  ({ ...m('materialsS.Lehmbau.ground', 'Lehmbau EG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 181' }),
  ({ ...m('materialsS.Lehmbau.upper', 'Lehmbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', 'Ungebrannte Lehmziegel ohne magische Hilfe max. 3 OG.'), rus: 'S. 181' }),
  ({ ...m('materialsS.Steinbau.ground', 'Steinbau EG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 182' }),
  ({ ...m('materialsS.Steinbau.upper', 'Steinbau OG', 'S/Rechtschritt', 'S. 123'), rus: 'S. 182' }),
  ({ ...m('materialsS.Edler Steinbau.ground', 'Edler Steinbau EG', 'S/Rechtschritt', 'S. 123', 'Quelle', '„150 S … und mehr“'), rus: 'S. 182' }),
  ({ ...m('materialsS.Edler Steinbau.upper', 'Edler Steinbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', '„250 S und mehr“'), rus: 'S. 182' }),
  ({ ...m('fortifiedFactor', 'Befestigt (Faktor)', '×', 'S. 123', 'Quelle', 'Alle Kosten der Wand- und Mauerformen verdoppeln. Geltungsbereich: siehe Variante.'), rus: 'S. 181–182' }),
  ({ ...m('unusualFactor', 'Regional unüblich (Faktor)', '×', 'S. 123', 'Quelle', 'Fließtext: „verdoppeln sich … die Baukosten“; Excel wendet es nur auf den Rohbau an (Auslegung).'), rus: 'S. 181' }),
  ({ ...m('furnitureDefault', 'Möblierung (Standardanteil)', 'Anteil vom Rohbau', 'S. 124', 'Quelle', 'Möbel kosten „noch einmal soviel wie das Haus“. Basis = modifizierter Rohbau (Excel-Konvention).'), rus: 'S. 185' }),
  ({ ...m('roofS', 'Feuerfestes Dach', 'S/Rechtschritt oberstes Geschoss', 'S. 125'), rus: 'S. 185' }),
  ({ ...m('windowsS.Holzladen', 'Holzladen', 'S je Öffnung (ca. 1 Rechtschritt)', 'S. 124'), rus: 'S. 185' }),
  ({ ...m('windowsS.Ölpapier / Blase', 'Ölpapier / Schweinsblase', 'S je Öffnung (ca. 1 Rechtschritt)', 'S. 124'), rus: 'S. 185' }),
  ({ ...m('windowsS.Butzenglas', 'Butzenglas', 'S/Rechtschritt', 'S. 124', 'Quelle', '„nicht unter 300 S“'), rus: 'S. 185' }),
  ({ ...m('windowsS.Klarglas', 'Klarglas', 'S/Rechtschritt', 'S. 124', 'Quelle', '„schnell 1.000 S“'), rus: 'S. 185' }),
  ({ ...m('basementS.normal', 'Keller normales Erdreich', 'S/Rechtschritt', 'S. 124'), rus: 'S. 182' }),
  ({ ...m('basementS.nass', 'Keller nasser Boden', 'S/Rechtschritt', 'S. 124', 'Quelle', '„schnell verdoppeln“'), rus: 'S. 182' }),
  ({ ...m('basementS.fels', 'Keller Fels', 'S/Rechtschritt', 'S. 124', 'Quelle', '„500 Taler und mehr“'), rus: 'S. 182' }),
  ({ ...m('hypocaustS', 'Hypokaustum', 'S/beheiztem Rechtschritt', 'S. 124', 'Quelle', 'Nur EG, nicht über Keller.'), rus: 'S. 186' }),
  ({ ...m('orielsS.Holz', 'Erker Holz', 'S/Stück', 'S. 124'), rus: 'S. 184' }),
  ({ ...m('orielsS.Fachwerk', 'Erker Fachwerk', 'S/Stück', 'S. 124'), rus: 'S. 184' }),
  ({ ...m('orielsS.Lehm', 'Erker Lehm', 'S/Stück', 'S. 124'), rus: 'S. 184' }),
  ({ ...m('orielsS.Stein', 'Erker Stein', 'S/Stück', 'S. 124'), rus: 'S. 184' }),
  ({ ...m('palisadeS', 'Palisade', 'S/Schritt (ca. 2,5 Schritt hoch)', 'S. 124–125'), rus: 'S. 183' }),
  ({ ...m('wallS', 'Wehrmauer/Schüttwerk', 'S/Schritt (3 hoch, 1 dick)', 'S. 125'), rus: 'S. 183' }),
  ({ ...m('wallExtraHeightS', 'Weiteres Mauer-„Stockwerk“ (3 Schritt)', 'S/Schritt', 'S. 125'), rus: 'S. 183' }),
  ({ ...m('wallExtraThicknessS', 'Zusätzliche Mauerdicke', 'S/Schritt Länge je Schritt Dicke', 'S. 125', 'Auslegung', '„pro Schritt Durchmesser um 100 S erhöht“ – hier je Schritt Länge und zusätzlichem Schritt Dicke, unabhängig von der Höhe.'), rus: 'S. 183' }),
  ({ ...m('courtyardWallS', 'Hofmauer (2 Schritt hoch)', 'S/Schritt', 'S. 124'), rus: 'S. 183' }),
  ({ ...m('gateS', 'Tor', 'S/Stück', 'S. 125'), rus: 'S. 183' }),
  ({ ...m('gateStandardWidth', 'Tor-Standardbreite', 'Schritt', 'S. 125'), rus: 'S. 183' }),
  ({ ...m('gatehouseS.Holz', 'Torhaus Holz', 'S/Stockwerk', 'S. 124–125'), rus: 'S. 184' }),
  ({ ...m('gatehouseS.Fachwerk', 'Torhaus Fachwerk', 'S/Stockwerk', 'S. 124–125'), rus: 'S. 184' }),
  ({ ...m('gatehouseS.Lehm', 'Torhaus Lehm', 'S/Stockwerk', 'S. 124–125'), rus: 'S. 184' }),
  ({ ...m('gatehouseS.Stein', 'Torhaus Stein', 'S/Stockwerk', 'S. 124–125'), rus: 'S. 184' }),
  ({ ...m('wellRangeS.0', 'Brunnen/Zisterne Minimum', 'S/Stück', 'S. 124'), rus: 'S. 185' }),
  ({ ...m('wellRangeS.1', 'Brunnen/Zisterne Maximum', 'S/Stück', 'S. 124', 'Quelle', 'Ungeeignetes Gelände bis etwa ×10.'), rus: 'S. 185' }),
  ({ ...m('pavingS', 'Hofpflaster (Fließtext)', 'S/Rechtschritt', 'S. 125 / Tab. S. 124', 'Quelle', 'Fließtext 10 S, Tabelle 15 S – Variante umschaltbar.'), rus: 'S. 185 / Tab. S. 187' }),
  ({ ...m('sewerS.normal', 'Kanal normaler Boden', 'S/Schritt', 'S. 124'), rus: 'S. 185' }),
  ({ ...m('sewerS.nass', 'Kanal nasser Boden', 'S/Schritt', 'S. 124'), rus: 'S. 185' }),
  ({ ...m('sewerS.fels', 'Kanal Fels (Minimum)', 'S/Schritt', 'S. 124', 'Quelle', '600–1.000 S; individuell je Abschnitt änderbar.'), rus: 'S. 185' }),
  x('materialsS.Schüttmauern.ground', 'Schüttmauern EG', 'S/Rechtschritt', 'S. 182', 'Nur Festungsbau (gilt als Wehrbau); Wand max. 3 Schritt dick.'),
  x('materialsS.Schüttmauern.upper', 'Schüttmauern OG', 'S/Rechtschritt', 'S. 182'),
  x('materialsS.Zwergenguss.ground', 'Zwergenguss EG', 'S/Rechtschritt', 'S. 182', '„jenseits der 1.000 S … meist ein Vielfaches“; nur mit Zwergenbaumeister.'),
  x('materialsS.Zwergenguss.upper', 'Zwergenguss OG', 'S/Rechtschritt', 'S. 182'),
  x('extended.fortifiedMaterialsS.Bohlenbau.ground', 'Befestigter Bohlenbau EG', 'S/Rechtschritt', 'S. 181', undefined, 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Bohlenbau.upper', 'Befestigter Bohlenbau OG', 'S/Rechtschritt', 'S. 181', 'TTT: 35 × 2 = 70', 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Fachwerk.ground', 'Befestigtes Fachwerk EG', 'S/Rechtschritt', 'S. 181', undefined, 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Fachwerk.upper', 'Befestigtes Fachwerk OG', 'S/Rechtschritt', 'S. 181', undefined, 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Lehmbau.ground', 'Befestigter Lehmbau EG', 'S/Rechtschritt', 'S. 181', undefined, 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Lehmbau.upper', 'Befestigter Lehmbau OG', 'S/Rechtschritt', 'S. 181', 'TTT: 60 × 2 = 120', 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Steinbau.ground', 'Befestigter Steinbau EG', 'S/Rechtschritt', 'S. 182', 'TTT: 75 × 2 = 150', 'Quelle', 'rus'),
  x('extended.fortifiedMaterialsS.Steinbau.upper', 'Befestigter Steinbau OG', 'S/Rechtschritt', 'S. 182', undefined, 'Quelle', 'rus'),
  x('extended.outbuildingFactor', 'Unbefestigtes Nebengebäude einer Burg', 'Anteil vom befestigten Preis', 'S. 182', '„nur die Hälfte“; Rechenbeispiel S. 187 halbiert den befestigten Preis.'),
  x('extended.lordDiscount', 'Grundherr (Frondienste)', 'Ersparnis', 'S. 186', 'Alle Baukosten halbieren.'),
  x('extended.vassalDiscount', 'Lehnsverbundener Adliger', 'Ersparnis', 'S. 186', 'Ein Viertel der Kosten sparen.'),
  x('extended.earthworkS', 'Erdwall und Graben', 'S je lfd. Schritt × Höhe²', 'S. 183', '1 Schritt = 10 S, 3 Schritt = 90 S'),
  x('extended.ditchStakesS', 'Angespitzte Hölzer im Graben', 'S/Schritt', 'S. 183', '„2 Taler“'),
  x('extended.holzwallS', 'Holzwall mit Schüttwerk', 'S/Schritt (2,5 hoch)', 'S. 183'),
  x('extended.holzwallChambersS', 'Holzwall in Kammern', 'S/Schritt zusätzlich', 'S. 183'),
  x('extended.massiveWallS', 'Wehrmauer, massiv', 'S je Schritt Länge und Dicke', 'S. 183'),
  x('extended.massiveWallExtraHeightS', 'Massive Mauer, weiteres Stockwerk', 'S je Schritt Länge und Dicke', 'S. 183'),
  x('extended.wideGateS', 'Breites Tor', 'S/Stück', 'S. 184'),
  x('extended.wideGateWidth', 'Breites Tor, Breite', 'Schritt', 'S. 184', '„gut sechs Schritt“'),
  x('extended.posternS', 'Mannloch', 'S/Stück', 'S. 184'),
  x('extended.posternWidth', 'Mannloch, Breite', 'Schritt', 'S. 184'),
  x('extended.drawbridgeS.normal', 'Zugbrücke', 'S/Stück', 'S. 184'),
  x('extended.drawbridgeS.wide', 'Zugbrücke für breites Tor', 'S/Stück', 'S. 184'),
  x('extended.portcullisS.normal', 'Fallgatter', 'S/Stück', 'S. 184', 'Nur mit Torhaus.'),
  x('extended.portcullisS.wide', 'Fallgatter für breites Tor', 'S/Stück', 'S. 184'),
  x('extended.turretS.Holz', 'Türmchen Holz', 'S/Stück', 'S. 184', '1,5 × 1,5 Schritt, drei Stockwerke'),
  x('extended.turretS.Fachwerk', 'Türmchen Fachwerk', 'S/Stück', 'S. 184'),
  x('extended.turretS.Lehm', 'Türmchen Lehm', 'S/Stück', 'S. 184'),
  x('extended.turretS.Stein', 'Türmchen Stein', 'S/Stück', 'S. 184'),
  x('extended.crenellationS.Holz', 'Zinnenwehr Holz', 'S/Schritt', 'S. 184', 'Nur auf Holzwall oder Wehrmauer.'),
  x('extended.crenellationS.Stein', 'Zinnenwehr Stein', 'S/Schritt', 'S. 184'),
  x('extended.hoardingS', 'Schanzkleid', 'S/Schritt', 'S. 184–185', 'Nur über Steinzinnen.'),
  x('extended.secretPassageS.normal', 'Geheimgang Erdreich', 'S/Schritt', 'S. 185'),
  x('extended.secretPassageS.nass', 'Geheimgang nasser Boden', 'S/Schritt', 'S. 185'),
  x('extended.secretPassageS.fels', 'Geheimgang Fels (Minimum)', 'S/Schritt', 'S. 185', '600–1.000 S; im Sumpf unmöglich.'),
  x('extended.motteS', 'Motte', 'S je Rechtschritt Oberseite und Schritt Höhe', 'S. 185 / Tab. S. 187', 'Text: × 2 D'),
  x('extended.bribeFactor', 'Bestechungen im Ödland', 'Anteil vom Bodenpreis', 'S. 178', '„mindestens ebenso hohe Kosten“'),
  x('extended.minWildernessArea', 'Mindestfläche Landkauf Ödland', 'Rechtschritt', 'S. 179', '„mindestens einem Acker“'),
  x('extended.space.noble', 'Platzbedarf vornehme Person', 'Rechtschritt', 'S. 180'),
  x('extended.space.servant', 'Platzbedarf Gesinde/Soldat', 'Rechtschritt', 'S. 180'),
  x('extended.space.horse', 'Platzbedarf Reitpferd', 'Rechtschritt', 'S. 180'),
  x('extended.space.hound', 'Platzbedarf Jagdhund/-pardel', 'Rechtschritt', 'S. 180'),
  m('silverPerDucat', 'Silbertaler je Dukat', 'S/D', '–', 'Umrechnung'),
  m('hellerPerSilver', 'Heller je Silbertaler', 'H/S', '–', 'Umrechnung'),
];

export const LAND_META = { page: 'S. 121–124', unit: 'S/Rechtschritt' };

export const VARIANT_INFO: Record<keyof RuleVariants, { label: string; options: Record<string, string> }> = {
  fachwerkUpper: {
    label: 'Fachwerk-Obergeschoss',
    options: { text: 'Fließtext S. 123 (50 S)', table: 'Tabelle S. 124 (40 S)' },
  },
  paving: {
    label: 'Hofpflaster',
    options: { text: 'Fließtext S. 125 (10 S)', table: 'Tabelle S. 124 (15 S)' },
  },
  smallWindows: {
    label: 'Holzladen/Ölpapier bei abweichender Größe',
    options: {
      perPiece: 'Stückpreis je Öffnung (Fließtext S. 124)',
      areaProportional: 'Fläche × Preis (Excel-Näherung V2)',
    },
  },
  factorScope: {
    label: 'Geltungsbereich befestigt / regional unüblich',
    options: {
      shell: 'Nur Rohbau (Excel-Konvention, Möbel folgen dem Rohbau)',
      allBuilding: 'Alle Baukosten des Gebäudes (weite Lesart Fließtext)',
    },
  },
  gatehouse: {
    label: 'Torhaus-Preis',
    options: {
      perFloor: 'Preis × Stockwerke inkl. EG (Tabelle S. 124 / Excel)',
      textBaseIncludesFirstUpper: 'Grundpreis inkl. 1. OG, + Preis je weiterem OG (Fließtext S. 125)',
    },
  },
};

export function getRuleValue(rules: RulePrices, path: string): number {
  let cur: unknown = rules;
  for (const key of path.split('.')) {
    if (cur === undefined || cur === null) return NaN;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur as number;
}

export function setRuleValue(rules: RulePrices, path: string, value: number): void {
  const keys = path.split('.');
  let cur = rules as unknown as Record<string, unknown>;
  for (const key of keys.slice(0, -1)) {
    if (cur[key] === undefined || cur[key] === null) cur[key] = {};
    cur = cur[key] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]] = value;
}
