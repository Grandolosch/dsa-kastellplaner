import { DEFAULT_LEASE_RATE, DEFAULT_RENT_RATE, type Building, type Project, type Zone } from '../domain/types';
import { buildingCost, isActive, num } from './costs';
import { rectArea } from '../geometry/geometry';

/**
 * Erträge aus Zonen (z. B. Untervermietung, Pacht). Keine DSA-Regel, sondern frei gewählte
 * Planungsannahme des Nutzers. Wird getrennt von den Baukosten ausgewiesen und nie mit ihnen verrechnet.
 */

/** Bodenwert der Zone in Dukaten (nur Modus „bodenwert“): Fläche × geschätzter Bodenpreis */
export function zoneLandValueD(z: Zone): number {
  return (rectArea(z) * num(z.income?.landPriceS ?? 0)) / 10;
}

export function zoneAnnualIncomeD(z: Zone): number {
  const inc = z.income;
  if (!inc || inc.mode === 'keine') return 0;
  // Pacht aus Bodenwert: jährlicher Pachtsatz × Bodenwert (Zeitraum spielt keine Rolle)
  if (inc.mode === 'bodenwert') return zoneLandValueD(z) * num(inc.leaseRate ?? DEFAULT_LEASE_RATE);
  const base = inc.mode === 'pauschal' ? num(inc.amountD) : num(inc.amountD) * rectArea(z);
  return inc.period === 'monat' ? base * 12 : base;
}

/** Jährlicher Mietertrag eines Gebäudes (0, wenn nicht vermietet oder nicht aktiv) */
export function buildingAnnualRentD(b: Building, p: Pick<Project, 'rules' | 'variants'>): number {
  const r = b.rental;
  if (!r || r.mode === 'keine' || !isActive(b.status)) return 0;
  // Prozentsatz vom Baupreis gilt immer pro Jahr
  if (r.mode === 'prozentBaupreis') return num(r.rate ?? DEFAULT_RENT_RATE) * buildingCost(b, p.rules, p.variants).totalD;
  const base = r.mode === 'pauschal' ? num(r.amountD) : num(r.amountD) * buildingCost(b, p.rules, p.variants).totalArea;
  return r.period === 'monat' ? base * 12 : base;
}

export interface IncomeItem {
  kind: 'zone' | 'building';
  id: string;
  name: string;
  area: number;
  annualD: number;
}

export interface IncomeSummary {
  /** alle Ertragsquellen (Zonen und vermietete Gebäude) */
  items: IncomeItem[];
  zonesD: number;
  buildingsD: number;
  annualD: number;
  /** Jahre, bis die Gesamtkosten (ohne Reserve) durch die Erträge gedeckt wären; null ohne Erträge */
  paybackYears: number | null;
}

export function incomeSummary(p: Project, totalCostD: number): IncomeSummary {
  const zones: IncomeItem[] = p.zones
    .map((z) => ({ kind: 'zone' as const, id: z.id, name: z.name, area: rectArea(z), annualD: zoneAnnualIncomeD(z) }))
    .filter((z) => z.annualD > 0);
  const buildings: IncomeItem[] = p.buildings
    .map((b) => ({ kind: 'building' as const, id: b.id, name: b.name, area: buildingCost(b, p.rules, p.variants).totalArea, annualD: buildingAnnualRentD(b, p) }))
    .filter((b) => b.annualD > 0);
  const zonesD = zones.reduce((s, z) => s + z.annualD, 0);
  const buildingsD = buildings.reduce((s, z) => s + z.annualD, 0);
  const annualD = zonesD + buildingsD;
  return { items: [...zones, ...buildings], zonesD, buildingsD, annualD, paybackYears: annualD > 0 ? totalCostD / annualD : null };
}
