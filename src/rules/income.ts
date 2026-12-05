import { DEFAULT_LEASE_RATE, type Project, type Zone } from '../domain/types';
import { num } from './costs';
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

export interface IncomeSummary {
  zones: { id: string; name: string; area: number; annualD: number }[];
  annualD: number;
  /** Jahre, bis die Gesamtkosten (ohne Reserve) durch die Erträge gedeckt wären; null ohne Erträge */
  paybackYears: number | null;
}

export function incomeSummary(p: Project, totalCostD: number): IncomeSummary {
  const zones = p.zones
    .map((z) => ({ id: z.id, name: z.name, area: rectArea(z), annualD: zoneAnnualIncomeD(z) }))
    .filter((z) => z.annualD > 0);
  const annualD = zones.reduce((s, z) => s + z.annualD, 0);
  return { zones, annualD, paybackYears: annualD > 0 ? totalCostD / annualD : null };
}
