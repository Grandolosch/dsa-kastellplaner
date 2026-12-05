import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject, EXPECTED } from '../data/startProject';
import { costLines, summarize } from '../rules/costs';
import { incomeSummary, zoneAnnualIncomeD, zoneLandValueD } from '../rules/income';
import { loadProject } from '../domain/migrate';
import type { Zone } from '../domain/types';

const zone = (income: Zone['income']): Zone => ({ id: 'z', name: 'Z', x: 0, y: 0, width: 10, depth: 20, kind: 'zone', purchased: true, income });

describe('Kosten je Bauphase', () => {
  it('Gruppensummen je Phase ergeben die Gesamtsummen', () => {
    const p = createStartProject();
    const s = summarize(p, costLines(p));
    const add = (f: (x: (typeof s.byPhase)[number]) => number) => s.byPhase.reduce((a, x) => a + f(x), 0);
    expect(add((x) => x.buildingsD)).toBeCloseTo(s.buildingsD, 6);
    expect(add((x) => x.infrastructureD)).toBeCloseTo(s.infrastructureD, 6);
    expect(add((x) => x.landD)).toBeCloseTo(s.landD, 6);
    expect(add((x) => x.totalD)).toBeCloseTo(EXPECTED.totalD, 6);
    for (const ph of s.byPhase) {
      expect(ph.buildingsD + ph.infrastructureD + ph.landD).toBeCloseTo(ph.totalD, 6);
      expect(ph.withReserveD).toBeCloseTo(ph.totalD * (1 + p.reserveFraction), 6);
    }
    expect(s.byPhase[s.byPhase.length - 1].cumulativeD).toBeCloseTo(s.totalD, 6);
  });

  it('neue Phase mit verschobenem Gebäude teilt die Kosten auf, Summe bleibt gleich', () => {
    const p0 = createStartProject();
    const p = produce(p0, (d) => {
      d.phases.push({ id: 'phase-neu', name: 'Ausbau', paidD: 0 });
      d.buildings[0].phase = 'Ausbau';
    });
    const s = summarize(p, costLines(p));
    const ausbau = s.byPhase.find((x) => x.phase === 'Ausbau')!;
    expect(ausbau.buildingsD).toBeGreaterThan(0);
    expect(s.totalD).toBeCloseTo(EXPECTED.totalD, 6);
  });
});

describe('Erträge aus Zonen', () => {
  it('pauschal, je Rechtschritt und monatlich', () => {
    expect(zoneAnnualIncomeD(zone({ mode: 'keine', amountD: 50, period: 'jahr', note: '' }))).toBe(0);
    expect(zoneAnnualIncomeD(zone({ mode: 'pauschal', amountD: 50, period: 'jahr', note: '' }))).toBe(50);
    expect(zoneAnnualIncomeD(zone({ mode: 'proRechtschritt', amountD: 0.5, period: 'jahr', note: '' }))).toBe(100);
    expect(zoneAnnualIncomeD(zone({ mode: 'pauschal', amountD: 4, period: 'monat', note: '' }))).toBe(48);
  });

  it('Pacht aus geschätztem Bodenpreis: 200 RS × 25 S = 500 D Bodenwert, 5 % = 25 D/Jahr', () => {
    const z = zone({ mode: 'bodenwert', amountD: 0, period: 'monat', note: '', landPriceS: 25, leaseRate: 0.05 });
    expect(zoneLandValueD(z)).toBeCloseTo(500, 6);
    expect(zoneAnnualIncomeD(z)).toBeCloseTo(25, 6);
    // ohne Pachtsatz gilt der Vorschlag 5 %
    expect(zoneAnnualIncomeD(zone({ mode: 'bodenwert', amountD: 0, period: 'jahr', note: '', landPriceS: 25 }))).toBeCloseTo(25, 6);
  });

  it('Summe und Amortisation, Baukosten bleiben unverändert', () => {
    const p = produce(createStartProject(), (d) => {
      d.zones[0].income = { mode: 'pauschal', amountD: 1000, period: 'jahr', note: 'Pacht' };
    });
    const s = summarize(p, costLines(p));
    const inc = incomeSummary(p, s.totalD);
    expect(inc.annualD).toBe(1000);
    expect(inc.paybackYears).toBeCloseTo(s.totalD / 1000, 6);
    expect(s.totalD).toBeCloseTo(EXPECTED.totalD, 6);
  });

  it('Migration v2 → v3 ergänzt leere Erträge', () => {
    const v3 = createStartProject() as unknown as Record<string, unknown>;
    const v2 = JSON.parse(JSON.stringify(v3));
    v2.schemaVersion = 2;
    for (const z of v2.zones) delete z.income;
    const p = loadProject(v2);
    expect(p.schemaVersion).toBe(3);
    expect(p.zones.every((z) => z.income.mode === 'keine' && z.income.amountD === 0)).toBe(true);
  });
});
