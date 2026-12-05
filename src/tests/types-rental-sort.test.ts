import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject, EXPECTED } from '../data/startProject';
import { buildingCost, costLines, summarize } from '../rules/costs';
import { buildingAnnualRentD, incomeSummary } from '../rules/income';
import { applyTemplateToInstances, createTemplate, deleteTemplate, instantiateTemplate, saveAsTemplate } from '../state/operations';
import { loadProject } from '../domain/migrate';
import { sortRows } from '../ui/sortable';

describe('Vermietung von Gebäuden', () => {
  it('pauschal, je Rechtschritt Nutzfläche, monatlich; abgewählt zählt nicht', () => {
    const p0 = createStartProject();
    const b0 = p0.buildings[0];
    const area = buildingCost(b0, p0.rules, p0.variants).totalArea;
    const p = produce(p0, (d) => void (d.buildings[0].rental = { mode: 'proRechtschritt', amountD: 0.1, period: 'jahr', note: 'Händler' }));
    expect(buildingAnnualRentD(p.buildings[0], p)).toBeCloseTo(area * 0.1, 6);
    const m = produce(p, (d) => void (d.buildings[0].rental = { mode: 'pauschal', amountD: 5, period: 'monat', note: '' }));
    expect(buildingAnnualRentD(m.buildings[0], m)).toBe(60);
    const s = summarize(m, costLines(m));
    const inc = incomeSummary(m, s.totalD);
    expect(inc.buildingsD).toBe(60);
    expect(inc.annualD).toBe(60);
    expect(s.totalD).toBeCloseTo(EXPECTED.totalD, 6); // Baukosten unverändert
    const pct = produce(m, (d) => void (d.buildings[0].rental = { mode: 'prozentBaupreis', rate: 0.08, amountD: 0, period: 'monat', note: '' }));
    const cost = buildingCost(pct.buildings[0], pct.rules, pct.variants).totalD;
    expect(buildingAnnualRentD(pct.buildings[0], pct)).toBeCloseTo(cost * 0.08, 6); // immer pro Jahr
    const off = produce(m, (d) => void (d.buildings[0].status = 'abgewählt'));
    expect(buildingAnnualRentD(off.buildings[0], off)).toBe(0);
  });

  it('Projekt mit Vermietung übersteht Speichern/Laden (Schema)', () => {
    const p = produce(createStartProject(), (d) => void (d.buildings[2].rental = { mode: 'pauschal', amountD: 12, period: 'jahr', note: 'Schmied' }));
    const back = loadProject(JSON.parse(JSON.stringify(p)));
    expect(back.buildings[2].rental?.note).toBe('Schmied');
  });
});

describe('Eigene Gebäudetypen', () => {
  it('neuer Typ kostet nichts, bis er platziert wird', () => {
    const p0 = createStartProject();
    const p = produce(p0, (d) => void createTemplate(d, 'tpl-x', 'Taverne'));
    expect(p.templates.some((t) => t.id === 'tpl-x' && t.name === 'Taverne')).toBe(true);
    expect(summarize(p, costLines(p)).totalD).toBeCloseTo(EXPECTED.totalD, 6);
    const q = produce(p, (d) => void instantiateTemplate(d, 'tpl-x', { x: 2, y: 2 }, {}, 'b-x'));
    expect(summarize(q, costLines(q)).totalD).toBeGreaterThan(EXPECTED.totalD);
    expect(q.buildings.find((b) => b.id === 'b-x')?.templateId).toBe('tpl-x');
  });

  it('Typänderung auf platzierte Gebäude übertragen; Lage/Name/Phase bleiben', () => {
    let p = produce(createStartProject(), (d) => {
      createTemplate(d, 'tpl-x', 'Taverne');
      instantiateTemplate(d, 'tpl-x', { x: 3, y: 4 }, { name: 'Zum Roten Ochsen', phase: 'Erweiterung' }, 'b-1');
      instantiateTemplate(d, 'tpl-x', { x: 30, y: 4 }, {}, 'b-2');
    });
    p = produce(p, (d) => {
      const t = d.templates.find((x) => x.id === 'tpl-x')!;
      t.width = 14;
      t.floors.push({ material: 'Fachwerk' });
      t.rental = { mode: 'pauschal', amountD: 30, period: 'jahr', note: '' };
    });
    const before = p.buildings.find((b) => b.id === 'b-1')!;
    expect(before.width).toBe(10);
    let n = 0;
    p = produce(p, (d) => void (n = applyTemplateToInstances(d, 'tpl-x')));
    expect(n).toBe(2);
    const b1 = p.buildings.find((b) => b.id === 'b-1')!;
    expect(b1.width).toBe(14);
    expect(b1.floors).toHaveLength(2);
    expect(b1.rental?.amountD).toBe(30);
    expect([b1.x, b1.y, b1.name, b1.phase]).toEqual([3, 4, 'Zum Roten Ochsen', 'Erweiterung']);
  });

  it('Gebäude als Typ speichern verknüpft das Ausgangsgebäude; Typ löschen lässt Gebäude stehen', () => {
    const p0 = createStartProject();
    const src = p0.buildings[0].id;
    const p = produce(p0, (d) => void saveAsTemplate(d, src, 'tpl-y'));
    expect(p.buildings[0].templateId).toBe('tpl-y');
    const q = produce(p, (d) => void deleteTemplate(d, 'tpl-y'));
    expect(q.templates.some((t) => t.id === 'tpl-y')).toBe(false);
    expect(q.buildings).toHaveLength(p0.buildings.length);
  });
});

describe('Sortierung', () => {
  const rows = [
    { n: 'Lagerhaus 10', v: 3 },
    { n: 'Lagerhaus 2', v: 1 },
    { n: 'Bad', v: null },
    { n: 'Ärztehaus', v: 2 },
  ];
  const acc = { n: (r: (typeof rows)[number]) => r.n, v: (r: (typeof rows)[number]) => r.v };
  it('Text deutsch und mit natürlicher Zahlenfolge', () => {
    expect(sortRows(rows, acc, { key: 'n', dir: 'asc' }).map((r) => r.n)).toEqual(['Ärztehaus', 'Bad', 'Lagerhaus 2', 'Lagerhaus 10']);
  });
  it('Zahlen auf- und absteigend, leere Werte immer unten', () => {
    expect(sortRows(rows, acc, { key: 'v', dir: 'asc' }).map((r) => r.v)).toEqual([1, 2, 3, null]);
    expect(sortRows(rows, acc, { key: 'v', dir: 'desc' }).map((r) => r.v)).toEqual([3, 2, 1, null]);
  });
  it('ohne Sortierung bleibt die Reihenfolge', () => {
    expect(sortRows(rows, acc, null)).toBe(rows);
  });
});

describe('Phase/Status von Umfriedung und Grunderwerb', () => {
  it('Kostenpositionen folgen Phase/Status; Summe bleibt', async () => {
    const { setObjectPhaseStatus } = await import('../state/operations');
    const p = produce(createStartProject(), (d) => {
      setObjectPhaseStatus(d, 'enclosure', 'phase', 'Erweiterung');
      setObjectPhaseStatus(d, 'land', 'status', 'gekauft');
      setObjectPhaseStatus(d, 'land', 'phase', 'Erweiterung');
    });
    const lines = costLines(p);
    expect(lines.find((l) => l.id === 'enclosure')?.phase).toBe('Erweiterung');
    expect(lines.find((l) => l.id === 'land')?.status).toBe('bestehend');
    expect(lines.find((l) => l.id === 'land')?.phase).toBe('Erweiterung');
    expect(summarize(p, lines).totalD).toBeCloseTo(EXPECTED.totalD, 6);
    expect(loadProject(JSON.parse(JSON.stringify(p))).site.status).toBe('gekauft');
  });

  it('gekaufter Grund zählt als entstanden und bezahlt', async () => {
    const { paymentState } = await import('../rules/costs');
    const p = produce(createStartProject(), (d) => {
      d.site.landType = 'Dorf';
      d.site.acquisitionExtrasD = 100;
    });
    const s0 = summarize(p, costLines(p));
    expect(s0.landD).toBeGreaterThan(0);
    expect(s0.paidD).toBe(0);
    const q = produce(p, (d) => void (d.site.status = 'gekauft'));
    const lines = costLines(q);
    const s = summarize(q, lines);
    expect(s.paidD).toBeCloseTo(s.landD, 6);
    expect(s.existingD).toBeCloseTo(s.landD, 6);
    expect(s.openD).toBeCloseTo(s.totalD - s.landD, 6);
    expect(lines.filter((l) => l.group === 'Grundstück').every((l) => paymentState(q, l) === 'bezahlt')).toBe(true);
    // ältere Schreibweise „bestehend“ wirkt gleich
    const legacy = produce(p, (d) => void (d.site.status = 'bestehend'));
    expect(summarize(legacy, costLines(legacy)).paidD).toBeCloseTo(s.landD, 6);
  });
});

describe('Zahlungen', () => {
  it('bezahlte Positionen, Teilzahlung, weitere Zahlungen, offen', async () => {
    const { setLinePayment } = await import('../state/operations');
    const { paymentState, linePaidD } = await import('../rules/costs');
    const p0 = createStartProject();
    const b = p0.buildings[0];
    const cost = buildingCost(b, p0.rules, p0.variants).totalD;
    const p = produce(p0, (d) => {
      setLinePayment(d, `b-${b.id}`, cost); // voll bezahlt
      setLinePayment(d, 'enclosure', 100); // teilweise
      d.phases[0].paidD = 50; // Anzahlung ohne Position
    });
    const lines = costLines(p);
    const s = summarize(p, lines);
    expect(paymentState(p, lines.find((l) => l.id === `b-${b.id}`)!)).toBe('bezahlt');
    expect(paymentState(p, lines.find((l) => l.id === 'enclosure')!)).toBe('teilweise');
    expect(s.paidLinesD).toBeCloseTo(cost + 100, 6);
    expect(s.paidD).toBeCloseTo(cost + 150, 6);
    expect(s.openD).toBeCloseTo(EXPECTED.totalD - cost - 150, 6);
    expect(s.byPhase[0].openD).toBeCloseTo(s.byPhase[0].totalD - cost - 150, 6);
    expect(s.totalD).toBeCloseTo(EXPECTED.totalD, 6); // Zahlungen ändern die Baukosten nicht
    // Überzahlung zählt höchstens bis zum Betrag
    const over = produce(p, (d) => void setLinePayment(d, `b-${b.id}`, cost * 3));
    expect(linePaidD(over, costLines(over).find((l) => l.id === `b-${b.id}`)!)).toBeCloseTo(cost, 6);
    // abwählen entfernt die Markierung
    const off = produce(p, (d) => void setLinePayment(d, 'enclosure', null));
    expect(off.payments?.enclosure).toBeUndefined();
    expect(loadProject(JSON.parse(JSON.stringify(p))).payments?.[`b-${b.id}`]).toBeCloseTo(cost, 6);
  });
});

describe('Straßenbelag', () => {
  it('unbefestigt kostenfrei, gepflastert zum Pflasterpreis, eigener Belag mit eigenem Preis, ohne Doppelzählung', async () => {
    const { pavingPriceS } = await import('../rules/costs');
    const p0 = createStartProject();
    const road = p0.roads[0];
    const area = road.width * road.depth;
    expect(summarize(p0, costLines(p0)).totalD).toBeCloseTo(EXPECTED.totalD, 6);
    const paved = produce(p0, (d) => void (d.roads[0].surface = 'gepflastert'));
    const line = costLines(paved).find((l) => l.id === `road-${road.id}`)!;
    const pav = pavingPriceS(paved.rules, paved.variants);
    // Überschneidung mit vorhandenen Pflasterflächen wird abgezogen
    const overlap = paved.infrastructure.paving.reduce((a, pv) => {
      const w = Math.max(0, Math.min(pv.x + pv.width, road.x + road.width) - Math.max(pv.x, road.x));
      const h = Math.max(0, Math.min(pv.y + pv.depth, road.y + road.depth) - Math.max(pv.y, road.y));
      return a + w * h;
    }, 0);
    expect(line.quantity).toBeCloseTo(area - overlap, 6);
    expect(line.amountS).toBeCloseTo((area - overlap) * pav, 6);
    const custom = produce(p0, (d) => {
      d.roads[0].surface = 'eigener';
      d.roads[0].surfaceLabel = 'Kies';
      d.roads[0].priceS = 3;
      d.roads[0].phase = 'Erweiterung';
    });
    const cl = costLines(custom).find((l) => l.id === `road-${road.id}`)!;
    expect(cl.label).toContain('Kies');
    expect(cl.phase).toBe('Erweiterung');
    const abgew = produce(custom, (d) => void (d.roads[0].status = 'abgewählt'));
    expect(costLines(abgew).some((l) => l.id === `road-${road.id}`)).toBe(false);
    expect(loadProject(JSON.parse(JSON.stringify(custom))).roads[0].surfaceLabel).toBe('Kies');
  });
});
