import { describe, expect, it } from 'vitest';
import { createStartProject, EXPECTED } from '../data/startProject';
import { buildingCost, costLines, landSummary, summarize, sToD } from '../rules/costs';
import type { Building, Project } from '../domain/types';
import { produce } from 'immer';
import { rotateAroundCenter } from '../geometry/geometry';
import { duplicateBuilding, instantiateTemplate } from '../state/operations';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

function baseBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 't',
    name: 'Test',
    category: 'test',
    status: 'geplant',
    phase: 'Kastell',
    x: 0,
    y: 0,
    width: 10,
    depth: 10,
    rotation: 0,
    floors: [{ material: 'Fachwerk' }],
    fortified: false,
    unusual: false,
    furnitureFactor: 0,
    fireproofRoof: false,
    windows: [],
    basement: { area: 0, ground: 'normal' },
    hypocaustArea: 0,
    oriels: [],
    extrasD: 0,
    capacity: { soldiers: 0, weibel: 0, captains: 0 },
    note: '',
    ...overrides,
  };
}

describe('Startprojekt – Kontrollrechnung Abschnitt 8', () => {
  const p = createStartProject();
  const s = summarize(p);
  const lines = costLines(p);
  const bLines = lines.filter((l) => l.group === 'Gebäude');

  it('hat genau 25 Gebäude mit 3.560 Rechtschritt', () => {
    expect(p.buildings).toHaveLength(EXPECTED.buildingCount);
    expect(bLines).toHaveLength(25);
    close(p.buildings.reduce((a, b) => a + b.width * b.depth, 0), EXPECTED.footprint);
  });

  it('reproduziert alle Summen', () => {
    close(s.buildingsD, 31050);
    close(s.infrastructureD, 3782);
    close(s.landD, 0);
    close(s.totalD, 34832);
    close(s.budgetD, 38315.2);
  });

  it('reproduziert Kostenarten Rohbau/Möbel/Dach/Fenster', () => {
    const sum = (k: 'shellS' | 'furnitureS' | 'roofS' | 'windowsS') =>
      sToD(p.buildings.reduce((a, b) => a + buildingCost(b, p.rules, p.variants)[k], 0), p.rules);
    close(sum('shellS'), EXPECTED.shellD);
    close(sum('furnitureS'), EXPECTED.furnitureD);
    close(sum('roofS'), EXPECTED.roofD);
    close(sum('windowsS'), EXPECTED.windowsD);
  });

  it('reproduziert die Kosten je Gebäudetyp', () => {
    const byName = (prefix: string) =>
      p.buildings
        .filter((b) => b.name.startsWith(prefix))
        .map((b) => buildingCost(b, p.rules, p.variants).totalD);
    const table: [string, number, number][] = [
      ['Mannschaftsbaracke', 5, 2730],
      ['Hauptmannshaus', 5, 1000],
      ['Kommandantur', 1, 1200],
      ['Versammlungshalle', 1, 2000],
      ['Gemeinschaftsküche', 1, 1000],
      ['Lazarett', 1, 800],
      ['Schmiede', 2, 800],
      ['Werkstatt', 1, 1200],
      ['Lagerhaus', 2, 600],
      ['Stallung', 2, 800],
      ['Götterschrein', 1, 600],
      ['Badehaus', 1, 800],
      ['Latrine', 2, 200],
    ];
    for (const [name, count, each] of table) {
      const costs = byName(name);
      expect(costs, name).toHaveLength(count);
      costs.forEach((c) => close(c, each));
    }
  });

  it('Infrastruktur-Einzelposten', () => {
    const cat = s.byCategoryD;
    close(cat['Palisade'], 2192);
    close(cat['Tor'], 200);
    close(cat['Torhaus'], 640);
    close(cat['Brunnen'], 150);
    close(cat['Pflaster'], 600);
    expect(lines.find((l) => l.id === 'enclosure')!.quantity).toBe(EXPECTED.enclosureLength);
  });
});

describe('Baracke', () => {
  const p = createStartProject();
  const barracks = p.buildings[0];

  it('28×10 Fachwerk mit Möbeln, Dach, 14 Läden = 2.730 D', () => {
    const c = buildingCost(barracks, p.rules, p.variants);
    close(sToD(c.shellS, p.rules), 1120);
    close(sToD(c.furnitureS, p.rules), 1120);
    close(sToD(c.roofS, p.rules), 420);
    close(sToD(c.windowsS, p.rules), 70);
    close(c.totalD, 2730);
  });

  it('Resize auf 30×10 bei 14 Fenstern = 2.920 D', () => {
    const resized = { ...barracks, depth: 30 };
    close(buildingCost(resized, p.rules, p.variants).totalD, 2920);
  });

  it('Drehung um 90° ändert Fläche und Kosten nicht', () => {
    const rotated = { ...barracks, ...rotateAroundCenter(barracks, 90) };
    expect(rotated.rotation).toBe(90);
    close(buildingCost(rotated, p.rules, p.variants).totalD, 2730);
  });

  it('Kopieren erzeugt neue ID und eigenen Preis', () => {
    const next = produce(p, (d) => {
      duplicateBuilding(d, barracks.id);
    });
    expect(next.buildings).toHaveLength(26);
    const copy = next.buildings[25];
    expect(copy.id).not.toBe(barracks.id);
    expect(copy.x).not.toBe(barracks.x);
    const changed = produce(next, (d) => {
      d.buildings[25].depth = 30;
    });
    close(buildingCost(changed.buildings[0], p.rules, p.variants).totalD, 2730);
    close(buildingCost(changed.buildings[25], p.rules, p.variants).totalD, 2920);
    close(summarize(changed).buildingsD, 31050 + 2920);
  });
});

describe('Regelvarianten', () => {
  const p = createStartProject();

  it('Fachwerk 100 EG + 100 OG ohne Möbel/Dach/Fenster: 900 D Fließtext, 800 D Tabelle', () => {
    const b = baseBuilding({ floors: [{ material: 'Fachwerk' }, { material: 'Fachwerk' }] });
    close(buildingCost(b, p.rules, p.variants).totalD, 900);
    close(buildingCost(b, p.rules, { ...p.variants, fachwerkUpper: 'table' }).totalD, 800);
  });

  it('600 Rechtschritt Pflaster: 600 D bzw. 900 D', () => {
    const pav = (q: Project) => summarize(q).byCategoryD['Pflaster'];
    close(pav(p), 600);
    close(pav(produce(p, (d) => void (d.variants.paving = 'table'))), 900);
  });

  it('überlappendes Pflaster wird nicht doppelt berechnet', () => {
    const q = produce(p, (d) => {
      d.infrastructure.paving.push({ ...d.infrastructure.paving[0], id: 'dup', name: 'Doppelt' });
    });
    close(summarize(q).byCategoryD['Pflaster'], 600);
  });

  it('Holzladen-Variante bei 2 Rechtschritt je Öffnung', () => {
    const b = baseBuilding({ windows: [{ type: 'Holzladen', count: 4, areaEach: 2 }] });
    close(buildingCost(b, p.rules, p.variants).windowsS - buildingCost({ ...b, windows: [] }, p.rules, p.variants).windowsS, 200);
    close(buildingCost(b, p.rules, { ...p.variants, smallWindows: 'areaProportional' }).windowsS, 400);
    const glass = baseBuilding({ windows: [{ type: 'Butzenglas', count: 2, areaEach: 0.5 }] });
    close(buildingCost(glass, p.rules, p.variants).windowsS, 300);
  });

  it('befestigt und unüblich multiplizieren standardmäßig nur den Rohbau', () => {
    const b = baseBuilding({ fortified: true, unusual: true, furnitureFactor: 1, fireproofRoof: true });
    const c = buildingCost(b, p.rules, p.variants);
    close(c.shellS, 16000);
    close(c.furnitureS, 16000);
    close(c.roofS, 1500);
    const all = buildingCost(b, p.rules, { ...p.variants, factorScope: 'allBuilding' });
    close(all.roofS, 6000);
  });

  it('Torhaus-Varianten', () => {
    const q = produce(p, (d) => void (d.variants.gatehouse = 'textBaseIncludesFirstUpper'));
    close(summarize(q).byCategoryD['Torhaus'], 320);
  });
});

describe('Umfriedung', () => {
  const p = createStartProject();
  it('548 Schritt Wehrmauer 3 hoch = 6.576 D, 6 hoch = 15.344 D', () => {
    const wall = produce(p, (d) => void (d.infrastructure.enclosure.type = 'Wehrmauer'));
    close(summarize(wall).byCategoryD['Wehrmauer'], 6576);
    const high = produce(wall, (d) => void (d.infrastructure.enclosure.additionalHeightLevels = 1));
    close(summarize(high).byCategoryD['Wehrmauer'], 15344);
  });

  it('Keine Umfriedung: 0 Mauer/Tor/Torhaus, übrige Infrastruktur bleibt', () => {
    const none = produce(p, (d) => void (d.infrastructure.enclosure.type = 'Keine'));
    const s = summarize(none);
    expect(s.byCategoryD['Palisade'] ?? 0).toBe(0);
    expect(s.byCategoryD['Tor'] ?? 0).toBe(0);
    expect(s.byCategoryD['Torhaus'] ?? 0).toBe(0);
    close(s.infrastructureD, 750);
  });

  it('Grundstückserweiterung verändert die automatische Umfriedung', () => {
    const big = produce(p, (d) => void (d.site.depth = 240));
    const line = costLines(big).find((l) => l.id === 'enclosure')!;
    expect(line.quantity).toBe(2 * (160 + 240) - 12);
  });

  it('überlappende Tore werden nicht doppelt abgezogen', () => {
    const q = produce(p, (d) => {
      d.infrastructure.gates.push({ ...d.infrastructure.gates[0], id: 'g-dup', offset: 81 });
    });
    const line = costLines(q).find((l) => l.id === 'enclosure')!;
    expect(line.quantity).toBe(548 - 1);
  });
});

describe('Grundstück', () => {
  const p = createStartProject();
  it('1.000 Rechtschritt Dorf bei 50 % = 1.250 D', () => {
    const q = produce(p, (d) => {
      d.site.width = 100;
      d.site.depth = 10;
      d.site.landType = 'Dorf';
      d.site.pricePosition = 0.5;
    });
    close(summarize(q).landD, 1250);
  });
  it('direkter Bodenpreis ersetzt die Spanne (1.000 RS × 20 S = 2.000 D)', () => {
    const q = produce(p, (d) => {
      d.site.width = 100;
      d.site.depth = 10;
      d.site.landType = 'Dorf';
      d.site.customPricePerAreaS = 20;
    });
    close(summarize(q).landD, 2000);
    const back = produce(q, (d) => void (d.site.customPricePerAreaS = null));
    close(summarize(back).landD, 1250);
  });
  it('19.200 Rechtschritt echte Wildnis = 0 D, Reserven ungekauft = 0', () => {
    const l = landSummary(p);
    expect(l.purchasedArea).toBe(19200);
    expect(summarize(p).landD).toBe(0);
    const dorf = produce(p, (d) => void (d.site.landType = 'Dorf'));
    close(summarize(dorf).landD, 19200 * 12.5 / 10);
  });
  it('erworbene Reserve und Parzellen darin werden nicht doppelt gezählt', () => {
    const q = produce(p, (d) => {
      d.site.landType = 'Dorf';
      d.zones[1].purchased = true;
      d.parcels.push({ id: 'pa', name: 'P', x: 0, y: 120, width: 18, depth: 10, purchased: true, phase: 'Erweiterung' });
    });
    expect(landSummary(q).purchasedArea).toBe(19200 * 2);
  });
});

describe('Beiwerk', () => {
  const p = createStartProject();
  it('Keller normal 100 Rechtschritt = 1.000 D, Hypokaustum 20 = 300 D', () => {
    close(buildingCost(baseBuilding({ floors: [{ material: 'Fachwerk' }], basement: { area: 100, ground: 'normal' } }), p.rules, p.variants).basementS / 10, 1000);
    close(buildingCost(baseBuilding({ hypocaustArea: 20 }), p.rules, p.variants).heatingS / 10, 300);
  });
  it('Negative Werte und NaN werden als 0 behandelt', () => {
    const c = buildingCost(baseBuilding({ width: -5, hypocaustArea: NaN, windows: [{ type: 'Holzladen', count: -3, areaEach: 1 }] }), p.rules, p.variants);
    expect(c.totalS).toBe(0);
  });
});

describe('Familienhaus und Anbau', () => {
  const p = createStartProject();
  it('Familienhaus 60 Rechtschritt = 600 D, Anbau 30 = 300 D', () => {
    const house = p.templates.find((t) => t.name === 'Söldner – Paar')!;
    const annex = p.templates.find((t) => t.category === 'anbau')!;
    close(buildingCost({ ...house, x: 0, y: 0 }, p.rules, p.variants).totalD, 600);
    close(buildingCost({ ...annex, x: 0, y: 0 }, p.rules, p.variants).totalD, 300);
  });
  it('Vorlagen verursachen keine Kosten, Platzierung schon', () => {
    const tpl = p.templates.find((t) => t.name === 'Söldner – Paar')!;
    const q = produce(p, (d) => {
      instantiateTemplate(d, tpl.id, { x: 10, y: 130 });
    });
    close(summarize(q).buildingsD, 31050 + 600);
    expect(q.templates).toHaveLength(p.templates.length);
  });
});
