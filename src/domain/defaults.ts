import type { HousingStandards, Settings, Phase } from './types';

/** Wohnstandards: frei editierbare Spielannahmen (Abschnitt 9 der Vorgaben), keine DSA-Regel. */
export const DEFAULT_HOUSING: HousingStandards = {
  soldierSingleHouse: 40,
  couple: 60,
  smallFamily: 90,
  largeFamily: 120,
  veryLargeFamily: 150,
  weibelRoom: 10,
  weibelFamily: 80,
  weibelLargeFamily: 120,
  captainQuarters: 100,
  captainFamilyHouse: 150,
  smallFamilyFrom: 3,
  largeFamilyFrom: 5,
  veryLargeFamilyFrom: 7,
  defaultParcelArea: 180,
};

export const DEFAULT_SETTINGS: Settings = {
  grid: 5,
  showGrid: true,
  snap: true,
  showLabels: true,
  showDimensions: true,
  showReserves: true,
  phaseFilter: null,
};

/**
 * Sammelphase für alles, was (noch) keiner Bauphase zugeordnet ist: neue Elemente und Inhalte gelöschter Phasen.
 * Sie wird nur bei Bedarf in project.phases gespeichert (z. B. um Zahlungen einer gelöschten Phase zu übernehmen).
 */
export const UNDEFINED_PHASE = 'Undefiniert';
export const UNDEFINED_PHASE_ID = 'phase-undefiniert';

export const DEFAULT_PHASES: Phase[] = [
  { id: 'phase-kastell', name: 'Kastell', paidD: 0 },
  { id: 'phase-erweiterung', name: 'Erweiterung', paidD: 0 },
];

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}
