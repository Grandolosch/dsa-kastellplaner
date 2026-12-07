import { INHERENTLY_FORTIFIED, MATERIALS, type Building, type MapMode, type Material, type Project } from '../domain/types';
import { buildingCostP, topFloorArea } from '../rules/costs';
import { categoryColor, categoryLabel } from './colors';
import { formatD, formatNum } from './format';
import { UNDEFINED_PHASE } from '../domain/defaults';

/** Kartenmodi: färben Gebäude nach einem Merkmal ein (nur Darstellung, ändert keine Daten). */
export const MAP_MODES: { value: MapMode; label: string; hint: string }[] = [
  { value: 'nutzung', label: 'Nutzung', hint: 'Farbe nach Gebäudetyp (Standard)' },
  { value: 'bauweise', label: 'Bauweise', hint: 'Farbe nach Bauweise des Erdgeschosses; abweichende Obergeschosse als Streifen oben' },
  { value: 'befestigung', label: 'Befestigung', hint: 'Befestigt, Wehrbauweise, Nebengebäude oder unbefestigt' },
  { value: 'geschosse', label: 'Geschosse', hint: 'Anzahl der Geschosse (ohne Keller)' },
  { value: 'phase', label: 'Bauphase', hint: 'Farbe nach Bauphase' },
  { value: 'status', label: 'Status', hint: 'geplant, bestehend, abgewählt' },
  { value: 'dach', label: 'Dach', hint: 'Feuerfestes Dach (Ziegel/Schiefer, Aufpreis je Rechtschritt des obersten Geschosses) oder einfaches Dach (Stroh/Schindeln); Legende mit Dachfläche' },
  { value: 'kosten', label: 'Kosten', hint: 'Baukosten je Gebäude in fünf Stufen (hell = günstig, dunkel = teuer)' },
];

/** Farben angelehnt an das Baumaterial: Holz braun, Lehm ocker, Stein grau, Wehrbauweisen dunkel. */
export const MATERIAL_COLORS: Record<Material, string> = {
  Bretterbau: '#f0dc94',
  Bohlenbau: '#c99b62',
  Fachwerk: '#e3c9a8',
  Lehmbau: '#d9a56b',
  Steinbau: '#a9adb3',
  'Edler Steinbau': '#e2e4ea',
  Schüttmauern: '#77808a',
  Zwergenguss: '#4a5361',
};

const FORT_COLORS = {
  wehr: '#5b6573',
  befestigt: '#9c6b5a',
  neben: '#d9c79a',
  offen: '#e7e2d6',
} as const;
const FORT_LABELS: Record<keyof typeof FORT_COLORS, string> = {
  wehr: 'Wehrbauweise (Schütt/Guss)',
  befestigt: 'befestigt',
  neben: 'Nebengebäude (halber Preis)',
  offen: 'unbefestigt',
};

const ROOF_COLORS = { feuerfest: '#b5533c', einfach: '#e2c779' } as const;
const ROOF_LABELS: Record<keyof typeof ROOF_COLORS, string> = {
  feuerfest: 'feuerfest (Ziegel/Schiefer)',
  einfach: 'einfach (Stroh/Schindeln)',
};
const STATUS_COLORS: Record<string, string> = { geplant: '#b9c9dc', bestehend: '#9fc58f', abgewählt: '#e0e0e0' };
const FLOOR_COLORS = ['#dce9f5', '#a9c8e6', '#6fa1d0', '#3f77b0', '#24507f'];
const COST_COLORS = ['#fbeed8', '#f2cf9b', '#e3a35f', '#c4703a', '#8f4520'];
/** Gut unterscheidbare Phasenfarben; „Undefiniert“ immer neutral grau */
const PHASE_COLORS = ['#8fb8de', '#f2b880', '#9fd39b', '#d7a6d9', '#f0e08a', '#90d4cf', '#e8a0a0', '#c0b0f0'];

export interface LegendEntry {
  key: string;
  label: string;
  color: string;
  count: number;
}

export interface BuildingPaint {
  fill: string;
  /** Streifen oben für abweichende Obergeschosse (nur Modus Bauweise) */
  band?: string;
  key: string;
}

function fortKey(b: Building): keyof typeof FORT_COLORS {
  if (b.floors.some((f) => INHERENTLY_FORTIFIED.includes(f.material))) return 'wehr';
  if (b.outbuilding) return 'neben';
  return b.fortified ? 'befestigt' : 'offen';
}

/** Farbe je Gebäude und Legende für den gewählten Kartenmodus. */
export function paintBuildings(p: Project, mode: MapMode): { paint: Map<string, BuildingPaint>; legend: LegendEntry[] } {
  const paint = new Map<string, BuildingPaint>();
  const legend = new Map<string, LegendEntry>();
  const add = (b: Building, key: string, label: string, color: string) => {
    paint.set(b.id, { fill: color, key });
    const e = legend.get(key) ?? { key, label, color, count: 0 };
    e.count++;
    legend.set(key, e);
  };

  const roofArea = new Map<string, number>();
  let costBins: number[] = [];
  if (mode === 'kosten') {
    const costs = p.buildings.map((b) => buildingCostP(b, p).totalS);
    const max = Math.max(0, ...costs);
    // Gleich breite Stufen von 0 bis zum teuersten Gebäude, auf „glatte“ Dukaten gerundet
    const step = max > 0 ? niceStep(max / 5) : 1;
    costBins = [1, 2, 3, 4].map((i) => i * step);
  }

  for (const b of p.buildings) {
    switch (mode) {
      case 'bauweise': {
        const ground = b.floors[0]?.material ?? 'Bretterbau';
        const upper = b.floors.slice(1).find((f) => f.material !== ground)?.material;
        add(b, ground, ground, MATERIAL_COLORS[ground]);
        if (upper) {
          paint.get(b.id)!.band = MATERIAL_COLORS[upper];
          const e = legend.get(upper) ?? { key: upper, label: upper, color: MATERIAL_COLORS[upper], count: 0 };
          legend.set(upper, e);
        }
        break;
      }
      case 'befestigung': {
        const k = fortKey(b);
        add(b, k, FORT_LABELS[k], FORT_COLORS[k]);
        break;
      }
      case 'geschosse': {
        const n = Math.max(1, b.floors.length);
        const k = n >= 5 ? '5+' : String(n);
        add(b, k, n >= 5 ? '5 und mehr Geschosse' : n === 1 ? '1 Geschoss' : `${n} Geschosse`, FLOOR_COLORS[Math.min(n, 5) - 1]);
        break;
      }
      case 'phase': {
        const ph = b.phase || UNDEFINED_PHASE;
        const idx = p.phases.findIndex((x) => x.name === ph);
        const color = ph === UNDEFINED_PHASE || idx < 0 ? '#d4d4d4' : PHASE_COLORS[idx % PHASE_COLORS.length];
        add(b, ph, ph, color);
        break;
      }
      case 'dach': {
        const k = b.fireproofRoof ? 'feuerfest' : 'einfach';
        add(b, k, ROOF_LABELS[k], ROOF_COLORS[k]);
        roofArea.set(k, (roofArea.get(k) ?? 0) + topFloorArea(b));
        break;
      }
      case 'status':
        add(b, b.status, b.status, STATUS_COLORS[b.status] ?? '#d4d4d4');
        break;
      case 'kosten': {
        const c = buildingCostP(b, p).totalS;
        const i = costBins.findIndex((t) => c < t);
        const bin = i < 0 ? 4 : i;
        const lo = bin === 0 ? 0 : costBins[bin - 1];
        const hi = costBins[bin];
        const label = bin === 4 ? `ab ${formatD(lo / 10)}` : `${formatD(lo / 10)} – ${formatD(hi / 10)}`;
        add(b, `k${bin}`, label, COST_COLORS[bin]);
        break;
      }
      default:
        add(b, b.category, categoryLabel(b.category), categoryColor(b.category));
    }
  }

  let entries = [...legend.values()];
  if (mode === 'dach') for (const e of entries) e.label += ` – ${formatNum(roofArea.get(e.key) ?? 0)} RS`;
  // Feste Reihenfolge je Modus statt Reihenfolge des ersten Auftretens
  const orderOf: Partial<Record<MapMode, string[]>> = {
    bauweise: MATERIALS,
    befestigung: Object.keys(FORT_COLORS),
    geschosse: ['1', '2', '3', '4', '5+'],
    phase: [...p.phases.map((x) => x.name), UNDEFINED_PHASE],
    status: ['geplant', 'bestehend', 'abgewählt'],
    dach: ['feuerfest', 'einfach'],
    kosten: ['k0', 'k1', 'k2', 'k3', 'k4'],
  };
  const order = orderOf[mode];
  if (order) entries = entries.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  else entries = entries.sort((a, b) => a.label.localeCompare(b.label, 'de'));
  return { paint, legend: entries };
}

/** 1-2-5-Raster in Silbertalern (z. B. 500 D, 1.000 D, 2.000 D) */
function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  const f = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return f * pow;
}
