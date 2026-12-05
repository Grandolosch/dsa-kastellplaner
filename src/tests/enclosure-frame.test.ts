import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject, EXPECTED } from '../data/startProject';
import { costLines, summarize } from '../rules/costs';
import { enclosureFrame, enclosureGeometry, gateCenter } from '../geometry/geometry';
import { projectIssues } from '../rules/checks';

describe('Umfriedung mit eigenen Maßen', () => {
  it('ohne eigene Maße = Grundstücksgrenze; gleiche Maße ändern nichts', () => {
    const p = createStartProject();
    expect(enclosureFrame(p)).toEqual({ x: 0, y: 0, width: p.site.width, depth: p.site.depth });
    const q = produce(p, (d) => void (d.infrastructure.enclosure.custom = { x: 0, y: 0, width: d.site.width, depth: d.site.depth }));
    expect(summarize(q, costLines(q)).totalD).toBeCloseTo(EXPECTED.totalD, 6);
  });

  it('Länge folgt dem eigenen Rechteck, Tore sitzen auf dessen Seiten', () => {
    const p = produce(createStartProject(), (d) => {
      d.infrastructure.enclosure.custom = { x: 10, y: 5, width: 60, depth: 40 };
      d.infrastructure.gates = [{ ...d.infrastructure.gates[0], side: 'south', offset: 30 }];
    });
    const fr = enclosureFrame(p);
    const g = p.infrastructure.gates[0];
    expect(gateCenter(fr, g)).toEqual({ x: 40, y: 45 });
    expect(enclosureGeometry(fr, p.infrastructure.gates).length).toBeCloseTo(200 - g.width, 9);
  });

  it('Warnung, wenn die Umfriedung über das Grundstück hinausragt', () => {
    const p = produce(createStartProject(), (d) => void (d.infrastructure.enclosure.custom = { x: -5, y: 0, width: 20, depth: 20 }));
    expect(projectIssues(p).some((i) => i.id === 'enc-outside')).toBe(true);
  });
});
