import { describe, expect, it } from 'vitest';
import { createStartProject } from '../data/startProject';
import { paintBuildings, MATERIAL_COLORS } from '../ui/mapModes';
import { categoryColor } from '../ui/colors';
import { renderPlanSvg } from '../export/exporters';
import { projectSchema } from '../domain/schema';

describe('Kartenmodi', () => {
  it('Nutzung entspricht den bisherigen Kategoriefarben', () => {
    const p = createStartProject();
    const { paint, legend } = paintBuildings(p, 'nutzung');
    for (const b of p.buildings) expect(paint.get(b.id)!.fill).toBe(categoryColor(b.category));
    expect(legend.reduce((a, e) => a + e.count, 0)).toBe(p.buildings.length);
  });

  it('Bauweise färbt nach EG-Material und markiert abweichende Obergeschosse', () => {
    const p = createStartProject();
    const b = p.buildings[0];
    b.floors = [{ material: 'Steinbau' }, { material: 'Fachwerk' }];
    const { paint, legend } = paintBuildings(p, 'bauweise');
    expect(paint.get(b.id)!.fill).toBe(MATERIAL_COLORS.Steinbau);
    expect(paint.get(b.id)!.band).toBe(MATERIAL_COLORS.Fachwerk);
    expect(legend.some((e) => e.key === 'Fachwerk')).toBe(true);
  });

  it('Befestigung, Geschosse, Status, Phase und Kosten decken alle Gebäude ab', () => {
    const p = createStartProject();
    p.buildings[0].fortified = true;
    p.buildings[1].outbuilding = true;
    for (const mode of ['befestigung', 'geschosse', 'status', 'phase', 'kosten'] as const) {
      const { paint, legend } = paintBuildings(p, mode);
      expect(paint.size).toBe(p.buildings.length);
      expect(legend.reduce((a, e) => a + e.count, 0)).toBe(p.buildings.length);
    }
    const f = paintBuildings(p, 'befestigung').paint;
    expect(f.get(p.buildings[0].id)!.key).toBe('befestigt');
    expect(f.get(p.buildings[1].id)!.key).toBe('neben');
  });

  it('Modus wird gespeichert und im SVG-Export samt Legende verwendet; Standard-Export unverändert', () => {
    const p = createStartProject();
    const opt = { mode: 'preview' as const, scaleDenominator: 500, pxPerStep: 8, includeReserves: true, labels: true };
    const before = renderPlanSvg(p, opt).svg;
    p.settings.mapMode = 'bauweise';
    expect(projectSchema.safeParse(p).success).toBe(true);
    const svg = renderPlanSvg(p, opt).svg;
    expect(svg).not.toBe(before);
    expect(svg).toContain('Bauweise:');
    delete p.settings.mapMode;
    expect(renderPlanSvg(p, opt).svg).toBe(before);
  });
});

describe('Kartenmodus Dach', () => {
  it('trennt feuerfeste und einfache Dächer und nennt die Dachfläche', () => {
    const p = createStartProject();
    p.buildings.forEach((b) => (b.fireproofRoof = false));
    const b = p.buildings[0];
    b.fireproofRoof = true;
    const { paint, legend } = paintBuildings(p, 'dach');
    expect(paint.get(b.id)!.key).toBe('feuerfest');
    expect(paint.get(p.buildings[1].id)!.key).toBe('einfach');
    expect(legend.map((e) => e.key)).toEqual(['feuerfest', 'einfach']);
    expect(legend[0].count).toBe(1);
    expect(legend[0].label).toMatch(/feuerfest.* RS$/);
  });
});
