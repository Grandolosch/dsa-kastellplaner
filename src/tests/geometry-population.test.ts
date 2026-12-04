import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject } from '../data/startProject';
import {
  footprintRect,
  rectInside,
  rectsOverlap,
  siteRect,
  unionArea,
  enclosureGeometry,
  niceLength,
} from '../geometry/geometry';
import { buildingCost } from '../rules/costs';
import { buildingIssues, canRestOn, projectIssues } from '../rules/checks';
import { populationSummary } from '../population/population';
import { resizeBuilding, addAnnex } from '../state/operations';
import type { Household } from '../domain/types';

describe('Geometrie', () => {
  const p = createStartProject();

  it('Default-Gebäude sind paarweise kollisionsfrei und im Kastell', () => {
    const rects = p.buildings.map(footprintRect);
    for (let i = 0; i < rects.length; i++) {
      expect(rectInside(rects[i], siteRect(p.site)), p.buildings[i].name).toBe(true);
      for (let j = i + 1; j < rects.length; j++)
        expect(rectsOverlap(rects[i], rects[j]), `${p.buildings[i].name}/${p.buildings[j].name}`).toBe(false);
    }
  });

  it('Default-Gebäude überbauen keine Straßen', () => {
    for (const b of p.buildings) for (const r of p.roads) expect(rectsOverlap(footprintRect(b), r)).toBe(false);
  });

  it('1:1-Weltmaßstab: 28 × 10 Schritt = 280 Rechtschritt, Kastell 4:3', () => {
    const r = footprintRect(p.buildings[0]);
    expect(r.width * r.depth).toBe(280);
    expect(p.site.width / p.site.depth).toBeCloseTo(4 / 3);
  });

  it('Resize ändert Geometrie und Kosten aus derselben Quelle', () => {
    const q = produce(p, (d) => resizeBuilding(d, 'building-01', 10, 30));
    const b = q.buildings[0];
    expect(footprintRect(b).depth).toBe(30);
    expect(buildingCost(b, q.rules, q.variants).groundArea).toBe(300);
    expect(buildingCost(b, q.rules, q.variants).totalD).toBeCloseTo(2920);
  });

  it('Vereinigungsfläche zählt Überschneidungen einmal', () => {
    expect(unionArea([{ x: 0, y: 0, width: 10, depth: 10 }, { x: 5, y: 5, width: 10, depth: 10 }])).toBe(175);
  });

  it('Umfriedung: Umfang minus Tore, ohne negative Längen', () => {
    expect(enclosureGeometry(p.site, p.infrastructure.gates).length).toBe(548);
    expect(enclosureGeometry({ width: 2, depth: 0 }, p.infrastructure.gates).length).toBeGreaterThanOrEqual(0);
  });

  it('Maßstabsleiste wählt runde Längen', () => {
    expect(niceLength(13)).toBe(10);
    expect(niceLength(42)).toBe(50);
    expect(niceLength(0.3)).toBe(0.2);
  });

  it('Prüfprotokoll meldet Kollision, Straßenüberbauung und Grenzüberschreitung', () => {
    const q = produce(p, (d) => {
      d.buildings[1].x = d.buildings[0].x + 2;
      d.buildings[2].y = 50;
      d.buildings[3].x = 155;
    });
    const msgs = projectIssues(q).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/überschneidet Mannschaftsbaracke 2|Mannschaftsbaracke 1 überschneidet/);
    expect(msgs).toMatch(/überbaut Straße/);
    expect(msgs).toMatch(/außerhalb der Grundstücksgrenze/);
  });

  it('Default-Projekt hat keine Fehler oder Warnungen zur Geometrie', () => {
    const issues = projectIssues(p).filter((i) => i.level !== 'hinweis');
    expect(issues).toEqual([]);
  });

  it('Anbau überschneidet das Elterngebäude nicht und hat keine Kapazität', () => {
    const tplHouse = p.templates.find((t) => t.name === 'Söldner – Paar')!;
    const q = produce(p, (d) => {
      d.buildings.push({ ...JSON.parse(JSON.stringify(tplHouse)), id: 'house', x: 10, y: 130, status: 'geplant' });
      addAnnex(d, 'house');
    });
    const annex = q.buildings[q.buildings.length - 1];
    expect(annex.parentId).toBe('house');
    expect(annex.width * annex.depth).toBeCloseTo(30);
    expect(rectsOverlap(footprintRect(annex), footprintRect(q.buildings[25]))).toBe(false);
    expect(annex.capacity).toEqual({ soldiers: 0, weibel: 0, captains: 0 });
    expect(annex.householdId).toBeUndefined();
  });
});

describe('Regelprüfungen', () => {
  const p = createStartProject();
  it('Fachwerk auf Bohlen warnt, Bohlen auf Fachwerk ist erlaubt', () => {
    expect(canRestOn('Fachwerk', 'Bohlenbau')).toBe(false);
    expect(canRestOn('Bohlenbau', 'Fachwerk')).toBe(true);
    expect(canRestOn('Lehmbau', 'Steinbau')).toBe(true);
    expect(canRestOn('Steinbau', 'Lehmbau')).toBe(false);
    const b = { ...p.buildings[17], floors: [{ material: 'Bohlenbau' as const }, { material: 'Fachwerk' as const }] };
    expect(buildingIssues(b, p).some((i) => i.message.includes('nicht auf Bohlenbau'))).toBe(true);
  });
  it('Keller + Hypokaustum über EG-Fläche warnt', () => {
    const b = { ...p.buildings[5], basement: { area: 80, ground: 'normal' as const }, hypocaustArea: 30 };
    expect(buildingIssues(b, p).some((i) => i.id.endsWith('basement-hypo'))).toBe(true);
  });
  it('größeres OG als tragendes Geschoss warnt', () => {
    const b = { ...p.buildings[5], floors: [{ material: 'Fachwerk' as const }, { material: 'Fachwerk' as const, width: 12 }] };
    expect(buildingIssues(b, p).some((i) => i.id.includes('overhang'))).toBe(true);
  });
  it('negative/NaN-Werte werden gemeldet', () => {
    const b = { ...p.buildings[5], width: -1, hypocaustArea: NaN };
    const ids = buildingIssues(b, p).map((i) => i.id);
    expect(ids.some((i) => i.includes('neg-Breite'))).toBe(true);
    expect(ids.some((i) => i.includes('nan-Hypokaustum'))).toBe(true);
  });
  it('Torüberschneidungen werden gemeldet', () => {
    const q = produce(p, (d) => {
      d.infrastructure.gates.push({ ...d.infrastructure.gates[0], id: 'gx', offset: 81 });
    });
    expect(projectIssues(q).some((i) => i.id.startsWith('gateov'))).toBe(true);
  });
});

describe('Bevölkerung', () => {
  const p = createStartProject();
  it('Startprojekt: 200 Truppe, 195 Kasernenplätze, Familienstand unbekannt', () => {
    const s = populationSummary(p);
    expect(s.troopsTotal).toBe(200);
    expect(s.capacity.soldiers + s.capacity.weibel).toBe(195);
    expect(s.capacity.captains).toBe(5);
    expect(s.familyStatusKnown).toBe(false);
    expect(s.householdsRecorded).toBe(false);
    expect(s.freeBeds).toEqual({ soldiers: 0, weibel: 0, captains: 0 });
  });

  it('Familienbeispiel: 449 Einwohner, 115 Barackenbewohner, 80 Vicus-Häuser', () => {
    const mk = (id: string, rank: Household['rank'], count: number, housing: Household['housing']): Household => ({
      id,
      name: id,
      rank,
      count,
      troopMembers: 1,
      partners: 1,
      children: 2,
      others: 0,
      housing,
      dataStatus: 'annahme',
      note: '',
    });
    const q = produce(p, (d) => {
      d.households = [mk('s', 'soldier', 70, 'vicus'), mk('w', 'weibel', 10, 'vicus'), mk('c', 'captain', 3, 'dienstwohnung')];
    });
    const s = populationSummary(q);
    expect(s.totalInhabitants).toBe(449);
    expect(s.barrackResidents.total).toBe(115);
    expect(s.vicusHousesNeeded).toBe(80);
    expect(s.vicusHousesMissing).toBe(80);
    // Baracken bleiben militärische Reserve: Kapazität unverändert
    expect(s.capacity.soldiers + s.capacity.weibel).toBe(195);
    expect(s.freeBeds.soldiers).toBe(70);
  });

  it('Haushalt mit zwei Truppenmitgliedern zählt die Truppe nicht doppelt', () => {
    const q = produce(p, (d) => {
      d.households = [{ id: 'x', name: 'x', rank: 'soldier', count: 1, troopMembers: 2, partners: 0, children: 1, others: 0, housing: 'vicus', dataStatus: 'erfasst', note: '' }];
    });
    const s = populationSummary(q);
    expect(s.totalInhabitants).toBe(201);
    expect(s.barrackResidents.soldiers).toBe(173);
    expect(s.vicusHousesNeeded).toBe(1);
  });
});
