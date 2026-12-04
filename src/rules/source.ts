import type { RulePrices, RuleVariants } from '../domain/types';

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
};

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
}

const m = (
  path: string,
  label: string,
  unit: string,
  page: string,
  kind: RuleKind = 'Quelle',
  note?: string,
): RuleMeta => ({ path, label, unit, page, kind, note });

export const RULE_META: RuleMeta[] = [
  m('materialsS.Bretterbau.ground', 'Bretterbau EG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Bretterbau.upper', 'Bretterbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', 'Ohne Baumeister allenfalls ein OG.'),
  m('materialsS.Bohlenbau.ground', 'Bohlenbau EG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Bohlenbau.upper', 'Bohlenbau OG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Fachwerk.ground', 'Fachwerk EG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Fachwerk.upper', 'Fachwerk OG (Fließtext)', 'S/Rechtschritt', 'S. 123 / Tab. S. 124', 'Quelle', 'Fließtext 50 S, Tabelle S. 124 nennt 40 S – Variante umschaltbar.'),
  m('materialsS.Lehmbau.ground', 'Lehmbau EG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Lehmbau.upper', 'Lehmbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', 'Ungebrannte Lehmziegel ohne magische Hilfe max. 3 OG.'),
  m('materialsS.Steinbau.ground', 'Steinbau EG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Steinbau.upper', 'Steinbau OG', 'S/Rechtschritt', 'S. 123'),
  m('materialsS.Edler Steinbau.ground', 'Edler Steinbau EG', 'S/Rechtschritt', 'S. 123', 'Quelle', '„150 S … und mehr“'),
  m('materialsS.Edler Steinbau.upper', 'Edler Steinbau OG', 'S/Rechtschritt', 'S. 123', 'Quelle', '„250 S und mehr“'),
  m('fortifiedFactor', 'Befestigt (Faktor)', '×', 'S. 123', 'Quelle', 'Alle Kosten der Wand- und Mauerformen verdoppeln. Geltungsbereich: siehe Variante.'),
  m('unusualFactor', 'Regional unüblich (Faktor)', '×', 'S. 123', 'Quelle', 'Fließtext: „verdoppeln sich … die Baukosten“; Excel wendet es nur auf den Rohbau an (Auslegung).'),
  m('furnitureDefault', 'Möblierung (Standardanteil)', 'Anteil vom Rohbau', 'S. 124', 'Quelle', 'Möbel kosten „noch einmal soviel wie das Haus“. Basis = modifizierter Rohbau (Excel-Konvention).'),
  m('roofS', 'Feuerfestes Dach', 'S/Rechtschritt oberstes Geschoss', 'S. 125'),
  m('windowsS.Holzladen', 'Holzladen', 'S je Öffnung (ca. 1 Rechtschritt)', 'S. 124'),
  m('windowsS.Ölpapier / Blase', 'Ölpapier / Schweinsblase', 'S je Öffnung (ca. 1 Rechtschritt)', 'S. 124'),
  m('windowsS.Butzenglas', 'Butzenglas', 'S/Rechtschritt', 'S. 124', 'Quelle', '„nicht unter 300 S“'),
  m('windowsS.Klarglas', 'Klarglas', 'S/Rechtschritt', 'S. 124', 'Quelle', '„schnell 1.000 S“'),
  m('basementS.normal', 'Keller normales Erdreich', 'S/Rechtschritt', 'S. 124'),
  m('basementS.nass', 'Keller nasser Boden', 'S/Rechtschritt', 'S. 124', 'Quelle', '„schnell verdoppeln“'),
  m('basementS.fels', 'Keller Fels', 'S/Rechtschritt', 'S. 124', 'Quelle', '„500 Taler und mehr“'),
  m('hypocaustS', 'Hypokaustum', 'S/beheiztem Rechtschritt', 'S. 124', 'Quelle', 'Nur EG, nicht über Keller.'),
  m('orielsS.Holz', 'Erker Holz', 'S/Stück', 'S. 124'),
  m('orielsS.Fachwerk', 'Erker Fachwerk', 'S/Stück', 'S. 124'),
  m('orielsS.Lehm', 'Erker Lehm', 'S/Stück', 'S. 124'),
  m('orielsS.Stein', 'Erker Stein', 'S/Stück', 'S. 124'),
  m('palisadeS', 'Palisade', 'S/Schritt (ca. 2,5 Schritt hoch)', 'S. 124–125'),
  m('wallS', 'Wehrmauer/Schüttwerk', 'S/Schritt (3 hoch, 1 dick)', 'S. 125'),
  m('wallExtraHeightS', 'Weiteres Mauer-„Stockwerk“ (3 Schritt)', 'S/Schritt', 'S. 125'),
  m('wallExtraThicknessS', 'Zusätzliche Mauerdicke', 'S/Schritt Länge je Schritt Dicke', 'S. 125', 'Auslegung', '„pro Schritt Durchmesser um 100 S erhöht“ – hier je Schritt Länge und zusätzlichem Schritt Dicke, unabhängig von der Höhe.'),
  m('courtyardWallS', 'Hofmauer (2 Schritt hoch)', 'S/Schritt', 'S. 124'),
  m('gateS', 'Tor', 'S/Stück', 'S. 125'),
  m('gateStandardWidth', 'Tor-Standardbreite', 'Schritt', 'S. 125'),
  m('gatehouseS.Holz', 'Torhaus Holz', 'S/Stockwerk', 'S. 124–125'),
  m('gatehouseS.Fachwerk', 'Torhaus Fachwerk', 'S/Stockwerk', 'S. 124–125'),
  m('gatehouseS.Lehm', 'Torhaus Lehm', 'S/Stockwerk', 'S. 124–125'),
  m('gatehouseS.Stein', 'Torhaus Stein', 'S/Stockwerk', 'S. 124–125'),
  m('wellRangeS.0', 'Brunnen/Zisterne Minimum', 'S/Stück', 'S. 124'),
  m('wellRangeS.1', 'Brunnen/Zisterne Maximum', 'S/Stück', 'S. 124', 'Quelle', 'Ungeeignetes Gelände bis etwa ×10.'),
  m('pavingS', 'Hofpflaster (Fließtext)', 'S/Rechtschritt', 'S. 125 / Tab. S. 124', 'Quelle', 'Fließtext 10 S, Tabelle 15 S – Variante umschaltbar.'),
  m('sewerS.normal', 'Kanal normaler Boden', 'S/Schritt', 'S. 124'),
  m('sewerS.nass', 'Kanal nasser Boden', 'S/Schritt', 'S. 124'),
  m('sewerS.fels', 'Kanal Fels (Minimum)', 'S/Schritt', 'S. 124', 'Quelle', '600–1.000 S; individuell je Abschnitt änderbar.'),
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
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur as number;
}

export function setRuleValue(rules: RulePrices, path: string, value: number): void {
  const keys = path.split('.');
  let cur = rules as unknown as Record<string, unknown>;
  for (const key of keys.slice(0, -1)) cur = cur[key] as Record<string, unknown>;
  cur[keys[keys.length - 1]] = value;
}
