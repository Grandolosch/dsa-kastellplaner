import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject, EXPECTED } from '../data/startProject';
import { buildingCost, costLines, summarize } from '../rules/costs';
import { RUS_RULES, SOURCE_RULES } from '../rules/source';
import { projectIssues, canRestOn } from '../rules/checks';
import { loadProject } from '../domain/migrate';
import type { Building, Project } from '../domain/types';

function bld(id: string, w: number, d: number, overrides: Partial<Building> = {}): Building {
  return {
    id, name: id, category: 'test', status: 'geplant', phase: 'Kastell', x: 0, y: 0, width: w, depth: d, rotation: 0,
    floors: [{ material: 'Fachwerk' }], fortified: false, unusual: false, furnitureFactor: 0, fireproofRoof: false,
    windows: [], basement: { area: 0, ground: 'normal' }, hypocaustArea: 0, oriels: [], extrasD: 0,
    capacity: { soldiers: 0, weibel: 0, captains: 0 }, note: '', ...overrides,
  };
}

const rus = (p: Project) =>
  produce(p, (d) => {
    d.ruleBook = 'rus';
    d.rules = JSON.parse(JSON.stringify(RUS_RULES));
  });

/** Rechenbeispiel „Baron Alrik“ (R&S S. 186–187) */
function alrik(lordship: Project['lordship'] = 'keine'): Project {
  return produce(rus(createStartProject()), (d) => {
    d.lordship = lordship;
    d.site.landType = 'Echte Wildnis';
    d.site.acquisitionExtrasD = 0;
    d.site.additionalLandArea = 0;
    d.zones = [];
    d.parcels = [];
    d.roads = [];
    d.infrastructure.paving = [];
    d.infrastructure.courtyardWalls = [];
    d.infrastructure.sewerSegments = [];
    d.infrastructure.extrasD = 0;
    d.buildings = [
      // Herrenhaus: EG Stein befestigt, 2 OG Fachwerk befestigt
      bld('herrenhaus', 10, 20, { fortified: true, floors: [{ material: 'Steinbau' }, { material: 'Fachwerk' }, { material: 'Fachwerk' }] }),
      bld('buettel', 12, 20, { fortified: true }),
      bld('diener', 12, 20, { outbuilding: true, floors: [{ material: 'Fachwerk' }, { material: 'Fachwerk' }] }),
      bld('stall', 12, 20, { outbuilding: true, floors: [{ material: 'Bohlenbau' }] }),
    ];
    // 100 Schritt Mauer: Rahmen 26 × 26 (Umfang 104) − Tor 3 − Mannloch 1
    d.infrastructure.enclosure = {
      ...d.infrastructure.enclosure,
      type: 'Wehrmauer',
      additionalHeightLevels: 0,
      additionalThickness: 0,
      custom: { x: 0, y: 0, width: 26, depth: 26 },
      crenellation: 'Stein',
      status: 'geplant',
    };
    d.infrastructure.gates = [
      { id: 'g1', side: 'south', offset: 10, width: 3, gatehouse: { material: 'Stein', floors: 1 }, phase: 'Kastell', portcullis: true },
      { id: 'g2', side: 'north', offset: 10, width: 1, gatehouse: null, phase: 'Kastell', kind: 'Mannloch' },
    ];
    d.infrastructure.wells = [{ id: 'w', name: 'Brunnen', x: 5, y: 5, priceS: 250, terrainFactor: 1, kind: 'Brunnen', phase: 'Kastell', status: 'geplant' }];
    d.infrastructure.turrets = [1, 2, 3, 4].map((i) => ({ id: `t${i}`, name: `Türmchen ${i}`, x: i, y: i, material: 'Stein' as const, phase: 'Kastell', status: 'geplant' as const }));
  });
}

describe('Ritterburgen & Spelunken', () => {
  it('TTT bleibt unverändert (Kontrollwerte)', () => {
    const p = createStartProject();
    expect(summarize(p, costLines(p)).totalD).toBeCloseTo(EXPECTED.totalD, 6);
    expect(p.rules.extended.fortifiedMaterialsS).toEqual({});
  });

  it('eigene Preise befestigter Bauweisen statt × 2', () => {
    const p = rus(createStartProject());
    const one = (m: Building['floors'][number]['material'], upper: boolean) => {
      const b = bld('x', 10, 10, { fortified: true, floors: upper ? [{ material: m }, { material: m }] : [{ material: m }] });
      const c = buildingCost(b, p.rules, p.variants);
      return upper ? c.shellUpperS / 100 : c.shellGroundS / 100;
    };
    expect(one('Bohlenbau', true)).toBe(65);
    expect(one('Lehmbau', true)).toBe(130);
    expect(one('Steinbau', false)).toBe(160);
    expect(one('Fachwerk', true)).toBe(100);
    // TTT: Faktor 2
    const t = createStartProject();
    expect(buildingCost(bld('x', 10, 10, { fortified: true, floors: [{ material: 'Steinbau' }] }), t.rules, t.variants).shellGroundS / 100).toBe(150);
    // Schüttmauern sind von sich aus Wehrbau
    expect(buildingCost(bld('x', 10, 10, { fortified: true, floors: [{ material: 'Schüttmauern' }] }), t.rules, t.variants).shellGroundS / 100).toBe(350);
  });

  it('Rechenbeispiel Baron Alrik: 143.600 S, als Grundherr 71.800 S', () => {
    const p = alrik();
    const lines = costLines(p);
    const sum = (re: RegExp) => lines.filter((l) => re.test(l.id)).reduce((a, l) => a + l.amountS, 0);
    expect(sum(/^b-herrenhaus$/)).toBe(72000);
    expect(sum(/^b-buettel$/)).toBe(19200);
    expect(sum(/^b-diener$/)).toBe(21600);
    expect(sum(/^b-stall$/)).toBe(6000);
    expect(sum(/^enclosure/)).toBe(15000);
    expect(sum(/^(gate|gatehouse|portcullis)-g1$/)).toBe(3000);
    expect(sum(/^gate-g2$/)).toBe(150);
    expect(sum(/^well-/)).toBe(250);
    expect(sum(/^turret-/)).toBe(6400);
    const total = lines.filter((l) => l.group !== 'Grundstück').reduce((a, l) => a + l.amountS, 0);
    expect(total).toBe(143600);
    const half = costLines(alrik('grundherr')).filter((l) => l.group !== 'Grundstück').reduce((a, l) => a + l.amountS, 0);
    expect(half).toBe(71800);
    const vassal = costLines(alrik('lehnsmann')).filter((l) => l.group !== 'Grundstück').reduce((a, l) => a + l.amountS, 0);
    expect(vassal).toBe(107700);
  });

  it('Wälle, Tore, Motte, Geheimgang, Bestechungen', () => {
    const p = produce(alrik(), (d) => {
      d.infrastructure.enclosure.type = 'Holzwall';
      d.infrastructure.enclosure.chambers = true;
      d.infrastructure.enclosure.crenellation = 'Holz';
      d.infrastructure.enclosure.earthwork = { enabled: true, height: 3, stakes: true, waterLinkLength: 10 };
      d.infrastructure.gates[0] = { ...d.infrastructure.gates[0], kind: 'Breites Tor', width: 6, drawbridge: true };
      d.buildings[0].motte = { height: 4 };
      d.buildings[0].floors = [{ material: 'Fachwerk' }];
      d.infrastructure.sewerSegments = [{ id: 's', name: 'Fluchtgang', points: [{ x: 0, y: 0 }, { x: 0, y: 30 }], ground: 'fels', phase: 'Kastell', status: 'geplant', kind: 'Geheimgang' }];
      d.site.landType = 'Baronie / Ödland';
      d.site.pricePosition = 0;
      d.site.bribes = true;
    });
    const l = (id: string) => costLines(p).find((x) => x.id === id)!;
    expect(l('enclosure').unitPriceS).toBe(120);
    expect(l('enclosure-crenellation').unitPriceS).toBe(10);
    expect(l('earthwork').unitPriceS).toBe(92);
    expect(l('earthwork').quantity).toBe(104);
    expect(l('moat-link').amountS).toBe(900);
    expect(l('gate-g1').amountS).toBe(1000);
    expect(l('drawbridge-g1').amountS).toBe(1500);
    expect(l('portcullis-g1').amountS).toBe(1100);
    expect(l('sewer-s').amountS).toBe(30 * 600);
    expect(l('sewer-s').category).toBe('Geheimgang');
    expect(l('b-herrenhaus').amountS).toBe(200 * 80 + 200 * 4 * 20);
    expect(l('land-bribes').amountS).toBeCloseTo(l('land').amountS, 6);
    expect(projectIssues(p).some((i) => i.id === 'herrenhaus-motte-mat')).toBe(false);
  });

  it('Prüfungen: Fallgatter ohne Torhaus, Schanzkleid ohne Steinzinnen, Stapelregeln', () => {
    const p = produce(alrik(), (d) => {
      d.infrastructure.gates[0].gatehouse = null;
      d.infrastructure.enclosure.crenellation = 'Holz';
      d.infrastructure.enclosure.hoarding = true;
    });
    const ids = projectIssues(p).map((i) => i.id);
    expect(ids).toContain('portc-g1');
    expect(ids).toContain('hoard');
    expect(costLines(p).some((l) => l.id === 'portcullis-g1' || l.id === 'enclosure-hoarding')).toBe(false);
    expect(canRestOn('Fachwerk', 'Schüttmauern')).toBe(true);
    expect(canRestOn('Steinbau', 'Schüttmauern')).toBe(false);
    expect(canRestOn('Schüttmauern', 'Steinbau')).toBe(true);
    expect(canRestOn('Zwergenguss', 'Steinbau')).toBe(false);
    expect(canRestOn('Steinbau', 'Zwergenguss')).toBe(true);
  });

  it('Migration v3 → v4 ergänzt erweiterte Preise und neue Bauweisen', () => {
    const p0 = createStartProject();
    const v3 = JSON.parse(JSON.stringify(p0));
    v3.schemaVersion = 3;
    delete v3.rules.extended;
    delete v3.rules.materialsS['Schüttmauern'];
    delete v3.rules.materialsS['Zwergenguss'];
    delete v3.infrastructure.turrets;
    const p = loadProject(v3);
    expect(p.schemaVersion).toBe(4);
    expect(p.rules.extended.turretS.Stein).toBe(1600);
    expect(p.rules.materialsS['Schüttmauern']).toEqual(SOURCE_RULES.materialsS['Schüttmauern']);
    expect(p.infrastructure.turrets).toEqual([]);
    expect(summarize(p, costLines(p)).totalD).toBeCloseTo(EXPECTED.totalD, 6);
  });
});
