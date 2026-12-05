import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject, EXPECTED } from '../data/startProject';
import { costLines, summarize } from '../rules/costs';
import { countInPhase, deletePhase, newItemPhase, renamePhase } from '../state/operations';
import { UNDEFINED_PHASE } from '../domain/defaults';

describe('Bauphasen löschen / Undefiniert', () => {
  it('Löschen verschiebt alle Elemente nach „Undefiniert“, Summen bleiben gleich', () => {
    const p0 = createStartProject();
    const first = p0.phases[0];
    const n = countInPhase(p0, first.name);
    expect(n).toBeGreaterThan(0);
    const p = produce(p0, (d) => {
      d.phases[0].paidD = 100;
      d.settings.phaseFilter = first.name;
      expect(deletePhase(d, first.id)).toBe(n);
    });
    expect(p.phases.some((x) => x.id === first.id)).toBe(false);
    expect(countInPhase(p, first.name)).toBe(0);
    expect(countInPhase(p, UNDEFINED_PHASE)).toBe(n);
    expect(p.settings.phaseFilter).toBeNull();
    // Pauschalzahlung landet in der Kategorie Undefiniert
    expect(p.phases.find((x) => x.name === UNDEFINED_PHASE)?.paidD).toBe(100);
    const s = summarize(p, costLines(p));
    expect(s.totalD).toBeCloseTo(EXPECTED.totalD, 6);
    const und = s.byPhase.find((x) => x.phase === UNDEFINED_PHASE);
    expect(und).toBeDefined();
    expect(s.byPhase.find((x) => x.phase === first.name)).toBeUndefined();
  });

  it('Objekte ohne Phase rutschen nicht in die nächste Phase', () => {
    const p0 = produce(createStartProject(), (d) => {
      d.phases.push({ id: 'ph2', name: 'Ausbau', paidD: 0 });
      d.buildings[0].phase = '';
    });
    const p = produce(p0, (d) => void deletePhase(d, d.phases[0].id));
    expect(p.buildings[0].phase).toBe(UNDEFINED_PHASE);
    expect(countInPhase(p, 'Ausbau')).toBe(0);
  });

  it('neue Elemente: gefilterte Phase, sonst Undefiniert', () => {
    const p = createStartProject();
    expect(newItemPhase(p)).toBe(UNDEFINED_PHASE);
    const f = produce(p, (d) => void (d.settings.phaseFilter = d.phases[0].name));
    expect(newItemPhase(f)).toBe(p.phases[0].name);
  });

  it('Umbenennen überträgt den Namen und verbietet „Undefiniert“', () => {
    const p0 = createStartProject();
    const old = p0.phases[0].name;
    const n = countInPhase(p0, old);
    const p = produce(p0, (d) => {
      expect(renamePhase(d, d.phases[0].id, UNDEFINED_PHASE)).toBe(false);
      expect(renamePhase(d, d.phases[0].id, 'Lager I')).toBe(true);
    });
    expect(countInPhase(p, 'Lager I')).toBe(n);
    expect(countInPhase(p, old)).toBe(0);
  });
});
