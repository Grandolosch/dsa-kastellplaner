/** Ruhige, kontrastreiche Kategoriefarben für den technischen Grundriss. */
const COLORS: Record<string, string> = {
  baracke: '#b9c9dc',
  dienstwohnung: '#c9d8b6',
  verwaltung: '#e3cfa1',
  gemeinschaft: '#e6c3a8',
  versorgung: '#d9d0b0',
  gesundheit: '#c7dcd8',
  handwerk: '#d6c0c0',
  lager: '#cfc6b8',
  stall: '#d8cba6',
  kult: '#dccbe3',
  sanitaer: '#c8cdd2',
  familienhaus: '#f0d9a8',
  anbau: '#f3e4c2',
  sonstiges: '#d4d4d4',
};

export function categoryColor(category: string): string {
  return COLORS[category] ?? '#d4d4d4';
}

export const CATEGORY_LABELS: Record<string, string> = {
  baracke: 'Mannschaftsbaracke',
  dienstwohnung: 'Dienstwohnung',
  verwaltung: 'Verwaltung',
  gemeinschaft: 'Gemeinschaft',
  versorgung: 'Versorgung',
  gesundheit: 'Gesundheit',
  handwerk: 'Handwerk',
  lager: 'Lager',
  stall: 'Stall',
  kult: 'Kult',
  sanitaer: 'Sanitär',
  familienhaus: 'Familienhaus',
  anbau: 'Anbau',
  sonstiges: 'Sonstiges',
};

export function categoryLabel(c: string): string {
  return CATEGORY_LABELS[c] ?? c;
}
