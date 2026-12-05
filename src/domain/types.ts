/**
 * Domänentypen des Kastellplaners.
 *
 * Einheiten (verbindlich, nie aus Feldnamen raten):
 * - Längen/Koordinaten: Schritt (1 Schritt ≈ 1 m). Ursprung links oben, X nach rechts, Y nach unten.
 * - Flächen: Rechtschritt (Schritt²).
 * - Geld: intern Silbertaler (S). Felder mit Suffix `D` sind ausdrücklich Dukaten-Eingaben
 *   und werden mit `silverPerDucat` umgerechnet. Felder mit Suffix `S` sind Silbertaler.
 */

export const SCHEMA_VERSION = 3;

export type Material =
  | 'Bretterbau'
  | 'Bohlenbau'
  | 'Fachwerk'
  | 'Lehmbau'
  | 'Steinbau'
  | 'Edler Steinbau';

export const MATERIALS: Material[] = [
  'Bretterbau',
  'Bohlenbau',
  'Fachwerk',
  'Lehmbau',
  'Steinbau',
  'Edler Steinbau',
];

export type WindowType = 'Kein Fenster' | 'Holzladen' | 'Ölpapier / Blase' | 'Butzenglas' | 'Klarglas';
export const WINDOW_TYPES: WindowType[] = ['Kein Fenster', 'Holzladen', 'Ölpapier / Blase', 'Butzenglas', 'Klarglas'];

export type Ground = 'normal' | 'nass' | 'fels';
export const GROUNDS: Ground[] = ['normal', 'nass', 'fels'];

export type OrielType = 'Holz' | 'Fachwerk' | 'Lehm' | 'Stein';
export const ORIEL_TYPES: OrielType[] = ['Holz', 'Fachwerk', 'Lehm', 'Stein'];

export type GatehouseMaterial = OrielType;

export type BuildingStatus = 'geplant' | 'bestehend' | 'abgewählt';
export const BUILDING_STATUSES: BuildingStatus[] = ['geplant', 'bestehend', 'abgewählt'];

export type Rotation = 0 | 90 | 180 | 270;

export type LandType =
  | 'Echte Wildnis'
  | 'Baronie / Ödland'
  | 'Landstraße'
  | 'Dorf'
  | 'Kleinstadt'
  | 'Mittelstadt'
  | 'Großstadt'
  | "Gareth / Vinsalt / Al'Anfa";

export const LAND_TYPES: LandType[] = [
  'Echte Wildnis',
  'Baronie / Ödland',
  'Landstraße',
  'Dorf',
  'Kleinstadt',
  'Mittelstadt',
  'Großstadt',
  "Gareth / Vinsalt / Al'Anfa",
];

export interface Floor {
  material: Material;
  /** Nur für Obergeschosse: abweichende Maße in Schritt. Das EG nutzt immer die Gebäudemaße. */
  width?: number;
  depth?: number;
}

export interface WindowGroup {
  type: WindowType;
  count: number;
  /** Fläche je Öffnung in Rechtschritt */
  areaEach: number;
}

export interface OrielGroup {
  type: OrielType;
  count: number;
}

export interface Basement {
  /** Rechtschritt */
  area: number;
  ground: Ground;
  /** Optionaler individueller Preis in S je Rechtschritt (z. B. Fels > 500 S) */
  customPriceS?: number;
}

export interface Capacity {
  soldiers: number;
  weibel: number;
  captains: number;
}

export interface Building {
  id: string;
  name: string;
  category: string;
  /** Vorlage, aus der das Gebäude erzeugt wurde (nur Herkunft, keine geteilte Referenz) */
  templateId?: string;
  /** Anbau: ID des Elterngebäudes */
  parentId?: string;
  status: BuildingStatus;
  phase: string;
  /** Linke obere Ecke des (gedrehten, achsparallelen) Grundrisses in Schritt */
  x: number;
  y: number;
  /** Maße des Erdgeschosses in Schritt, unrotiert (einzige Quelle für die EG-Geometrie) */
  width: number;
  depth: number;
  rotation: Rotation;
  floors: Floor[];
  fortified: boolean;
  unusual: boolean;
  /** Möbelanteil 0–1 bezogen auf (modifizierten) Rohbau. 1 = Regel S. 124. */
  furnitureFactor: number;
  fireproofRoof: boolean;
  windows: WindowGroup[];
  basement: Basement;
  /** Beheizte EG-Fläche in Rechtschritt */
  hypocaustArea: number;
  oriels: OrielGroup[];
  /** Sonstige Kosten in Dukaten */
  extrasD: number;
  capacity: Capacity;
  householdId?: string;
  note: string;
  /** Vermietung (Planungsannahme, keine DSA-Regel); fehlt = nicht vermietet */
  rental?: BuildingRental;
}

/**
 * Mietertrag eines Gebäudes: Pauschalbetrag (pro Jahr/Monat) oder jährlicher Prozentsatz vom Baupreis.
 * „proRechtschritt“ (je Rechtschritt Nutzfläche) wird nur noch für ältere Projekte berechnet.
 */
export interface BuildingRental {
  mode: 'keine' | 'pauschal' | 'prozentBaupreis' | 'proRechtschritt';
  amountD: number;
  /** Nur „prozentBaupreis“: jährliche Miete als Anteil der Baukosten des Gebäudes (0,05 = 5 %) */
  rate?: number;
  period: 'jahr' | 'monat';
  /** Mieter / Nutzung */
  note: string;
}

export type BuildingTemplate = Omit<Building, 'x' | 'y' | 'status'> & { status: BuildingStatus };

export type EnclosureType = 'Keine' | 'Palisade' | 'Wehrmauer';
export type Side = 'north' | 'south' | 'west' | 'east';
export const SIDES: Side[] = ['north', 'east', 'south', 'west'];

export interface Gatehouse {
  material: GatehouseMaterial;
  /** Stockwerke inkl. EG */
  floors: number;
}

export interface Gate {
  id: string;
  side: Side;
  /** Lage der Tormitte entlang der Seite in Schritt (Nord/Süd: von West, West/Ost: von Nord) */
  offset: number;
  width: number;
  gatehouse: Gatehouse | null;
  phase: string;
}

export interface Well {
  id: string;
  name: string;
  x: number;
  y: number;
  priceS: number;
  /** Faktor für ungeeignetes Gelände (1 = normal, bis ca. 10) */
  terrainFactor: number;
  kind: 'Brunnen' | 'Zisterne';
  phase: string;
  status: BuildingStatus;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  depth: number;
}

export interface Paving extends Rect {
  id: string;
  name: string;
  phase: string;
  status: BuildingStatus;
}

export interface Point {
  x: number;
  y: number;
}

export interface CourtyardWall {
  id: string;
  name: string;
  points: Point[];
  phase: string;
  status: BuildingStatus;
}

export interface SewerSegment {
  id: string;
  name: string;
  points: Point[];
  ground: Ground;
  /** optionaler Preis S je Schritt (Fels 600–1000) */
  customPriceS?: number;
  phase: string;
  status: BuildingStatus;
}

export interface Infrastructure {
  enclosure: {
    type: EnclosureType;
    /** weitere 3-Schritt-„Stockwerke“ der Wehrmauer */
    additionalHeightLevels: number;
    /** zusätzliche Dicke in Schritt (über 1 Schritt hinaus) */
    additionalThickness: number;
    phase: string;
    status: BuildingStatus;
    /** eigene Maße (Lage und Größe in Schritt); ohne Angabe folgt die Umfriedung der Grundstücksgrenze */
    custom?: { x: number; y: number; width: number; depth: number };
  };
  gates: Gate[];
  wells: Well[];
  paving: Paving[];
  courtyardWalls: CourtyardWall[];
  sewerSegments: SewerSegment[];
  /** Weitere Infrastruktur, Dukaten */
  extrasD: number;
  /** Bauphase der weiteren Infrastruktur (fehlt = erste Phase) */
  extrasPhase?: string;
}

export type RoadSurface = 'unbefestigt' | 'gepflastert' | 'eigener';
export const ROAD_SURFACES: { value: RoadSurface; label: string }[] = [
  { value: 'unbefestigt', label: 'unbefestigt (kostenfrei)' },
  { value: 'gepflastert', label: 'gepflastert (Pflasterpreis S. 124–125)' },
  { value: 'eigener', label: 'eigener Belag (z. B. Kies, Bohlen) – eigener Preis' },
];

export interface Road extends Rect {
  id: string;
  name: string;
  /** Belag; fehlt = unbefestigt (kostenfrei) */
  surface?: RoadSurface;
  /** Nur „eigener“: Bezeichnung des Belags, z. B. „Kies“ */
  surfaceLabel?: string;
  /** Nur „eigener“: Preis in Silbertaler je Rechtschritt (Planungsannahme) */
  priceS?: number;
  /** Bauphase/Status des Belags (nur bei kostenpflichtigem Belag relevant) */
  phase?: string;
  status?: BuildingStatus;
}

export type ZoneKind = 'zone' | 'reserve';

/**
 * Ertragswert einer Zone (z. B. Untervermietung, Pacht). Reine Planungsannahme – keine DSA-Regel.
 * Beträge in Dukaten je gewähltem Zeitraum.
 */
export interface ZoneIncome {
  mode: 'keine' | 'pauschal' | 'proRechtschritt' | 'bodenwert';
  amountD: number;
  period: 'jahr' | 'monat';
  note: string;
  /** Nur Modus „bodenwert“: geschätzter Bodenpreis in Silbertaler je Rechtschritt */
  landPriceS?: number;
  /** Nur Modus „bodenwert“: jährliche Pacht als Anteil des Bodenwerts (0,05 = 5 %) – Planungsannahme */
  leaseRate?: number;
}

/** Vorschlag für den Pachtsatz (Planungsannahme, keine DSA-Regel) */
export const DEFAULT_LEASE_RATE = 0.05;

/** Vorschlag für die Jahresmiete in % vom Baupreis (Planungsannahme, keine DSA-Regel) */
export const DEFAULT_RENT_RATE = 0.05;

export interface Zone extends Rect {
  id: string;
  name: string;
  kind: ZoneKind;
  /** Nur für Reserven relevant: erworben → Grundstückskosten */
  purchased: boolean;
  income: ZoneIncome;
}

export interface Parcel extends Rect {
  id: string;
  name: string;
  purchased: boolean;
  householdId?: string;
  phase: string;
}

export interface Site {
  /** Kastellgrundstück, Ursprung (0,0) */
  width: number;
  depth: number;
  landType: LandType;
  /** 0–1 innerhalb der Regelspanne */
  pricePosition: number;
  /** Eigener Bodenpreis in Silbertaler je Rechtschritt; gesetzt ersetzt er die Regelspanne (Nutzerabweichung) */
  customPricePerAreaS?: number | null;
  /** zusätzlich erworbene Fläche ohne Geometrie, Rechtschritt */
  additionalLandArea: number;
  /** Geschenke/Erwerbsnebenkosten, Dukaten */
  acquisitionExtrasD: number;
  /** Bauphase für Grunderwerb, Nebenkosten und Bürgerrecht (fehlt = erste Phase) */
  phase?: string;
  /**
   * „gekauft“ = Grund ist bereits erworben: Grundkosten zählen als bereits entstanden und bezahlt
   * (fehlt = geplant). „bestehend“ ist die ältere Schreibweise und bedeutet dasselbe.
   */
  status?: 'geplant' | 'gekauft' | 'bestehend';
  /** Bürgerrecht (S. 122): 1 Heller je Einwohner der Stadt */
  citizenship: { enabled: boolean; townInhabitants: number };
}

export type Rank = 'soldier' | 'weibel' | 'captain' | 'civil';
export const RANKS: Rank[] = ['soldier', 'weibel', 'captain', 'civil'];

export type HousingChoice = 'kaserne' | 'dienstwohnung' | 'vicus';

export interface Household {
  id: string;
  name: string;
  rank: Rank;
  /** Anzahl gleichartiger Haushalte (aggregierte Erfassung) */
  count: number;
  /** Truppenmitglieder je Haushalt (z. B. 2, wenn beide Partner dienen). Nicht doppelt zählen. */
  troopMembers: number;
  /** Partner außerhalb der Truppe */
  partners: number;
  children: number;
  others: number;
  housing: HousingChoice;
  /** erfasst = bestätigte Daten; annahme = Planungsannahme */
  dataStatus: 'erfasst' | 'annahme';
  note: string;
}

export interface HousingStandards {
  soldierSingleHouse: number;
  couple: number;
  smallFamily: number;
  largeFamily: number;
  veryLargeFamily: number;
  weibelRoom: number;
  weibelFamily: number;
  weibelLargeFamily: number;
  captainQuarters: number;
  captainFamilyHouse: number;
  /** Personen ab denen kleine/große/sehr große Familie gilt */
  smallFamilyFrom: number;
  largeFamilyFrom: number;
  veryLargeFamilyFrom: number;
  /** Vorschlag Parzellengröße Söldnerhaus, Rechtschritt */
  defaultParcelArea: number;
}

export interface Phase {
  id: string;
  name: string;
  /** bereits bezahlte Beträge in Dukaten (Buchhaltung, keine Baukosten) */
  paidD: number;
}

export interface RulePrices {
  materialsS: Record<Material, { ground: number; upper: number }>;
  fortifiedFactor: number;
  unusualFactor: number;
  furnitureDefault: number;
  roofS: number;
  windowsS: Record<WindowType, number>;
  basementS: Record<Ground, number>;
  hypocaustS: number;
  orielsS: Record<OrielType, number>;
  palisadeS: number;
  wallS: number;
  wallExtraHeightS: number;
  wallExtraThicknessS: number;
  courtyardWallS: number;
  gateS: number;
  gateStandardWidth: number;
  gatehouseS: Record<GatehouseMaterial, number>;
  wellRangeS: [number, number];
  pavingS: number;
  sewerS: Record<Ground, number>;
  landRangeS: Record<LandType, [number, number]>;
  silverPerDucat: number;
  hellerPerSilver: number;
}

export interface RuleVariants {
  /** Fachwerk-OG: Fließtext 50 S oder Tabelle 40 S */
  fachwerkUpper: 'text' | 'table';
  /** Pflaster: Fließtext 10 S oder Tabelle 15 S */
  paving: 'text' | 'table';
  /** Holzladen/Ölpapier: Stückpreis (Fließtext) oder Fläche × Preis (Excel) */
  smallWindows: 'perPiece' | 'areaProportional';
  /** Geltungsbereich der Faktoren befestigt/unüblich: nur Rohbau (Excel) oder alle Baukosten des Gebäudes */
  factorScope: 'shell' | 'allBuilding';
  /** Torhaus: je Stockwerk inkl. EG (Tabelle/Excel) oder Grundpreis inkl. 1. OG + je weiteres OG (Fließtext) */
  gatehouse: 'perFloor' | 'textBaseIncludesFirstUpper';
}

export interface Troops {
  soldiers: number;
  weibel: number;
  captains: number;
  companies: number;
}

export interface Settings {
  grid: 1 | 5 | 10;
  showGrid: boolean;
  snap: boolean;
  showLabels: boolean;
  showDimensions: boolean;
  showReserves: boolean;
  phaseFilter: string | null;
}

export interface Project {
  id: string;
  name: string;
  schemaVersion: number;
  units: { length: 'Schritt'; area: 'Rechtschritt' };
  troops: Troops;
  familyStatusKnown: boolean;
  households: Household[];
  civilians: number;
  housingStandards: HousingStandards;
  site: Site;
  reserveFraction: number;
  buildings: Building[];
  templates: BuildingTemplate[];
  infrastructure: Infrastructure;
  roads: Road[];
  zones: Zone[];
  parcels: Parcel[];
  phases: Phase[];
  /**
   * Bezahlte Beträge je Kostenposition (Schlüssel = ID der Kostenposition, z. B. „b-building-01“,
   * „enclosure“, „land“), in Dukaten. Buchhaltung, nicht Teil der Baukosten.
   */
  payments?: Record<string, number>;
  rules: RulePrices;
  variants: RuleVariants;
  settings: Settings;
  notes: string;
}
