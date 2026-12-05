import { describe, expect, it } from 'vitest';
import { estimateMeasure, intersects, layoutLabels, truncate, type LabelRequest } from '../ui/labels';

const opt = { fontSize: 1, minFontSize: 0.78, pad: 0.2, measure: estimateMeasure };
const inside = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.h <= b.y + b.h + 1e-9;

describe('Planbeschriftung', () => {
  it('bleibt innerhalb der eigenen Form', () => {
    const owner = { x: 0, y: 0, w: 20, h: 6 };
    const [l] = layoutLabels([{ id: 'a', className: '', owner, lines: [{ text: 'Lagerhaus' }], placement: 'center', avoid: [] }], opt);
    expect(inside(l.box, owner)).toBe(true);
  });

  it('dreht in hochkanter Form oder kürzt mit „…“', () => {
    const tall: LabelRequest = { id: 't', className: '', owner: { x: 0, y: 0, w: 4, h: 30 }, lines: [{ text: 'Mannschaftsbaracke 1' }], placement: 'center', allowVertical: true, avoid: [] };
    const [v] = layoutLabels([tall], opt);
    expect(v.vertical).toBe(true);
    expect(v.lines[0].text).toBe('Mannschaftsbaracke 1');
    const small: LabelRequest = { ...tall, id: 's', owner: { x: 0, y: 0, w: 6, h: 6 } };
    const [k] = layoutLabels([small], opt);
    expect(k.lines[0].text.endsWith('…')).toBe(true);
    expect(inside(k.box, small.owner)).toBe(true);
  });

  it('bricht an Leerzeichen um statt zu kürzen', () => {
    const owner = { x: 0, y: 0, w: 10, h: 8 };
    const [l] = layoutLabels([{ id: 'w', className: '', owner, lines: [{ text: 'Großes Lagerhaus Nord', bold: true, wrap: true }], placement: 'center', avoid: [] }], opt);
    expect(l.lines.length).toBeGreaterThanOrEqual(2);
    expect(l.lines.map((x) => x.text).join(' ')).toBe('Großes Lagerhaus Nord');
    expect(l.angle).toBe(0);
    expect(inside(l.box, owner)).toBe(true);
  });

  it('schreibt diagonal quer über die Form, bevor gekürzt wird', () => {
    const owner = { x: 0, y: 0, w: 9, h: 9 };
    const req: LabelRequest = { id: 'd', className: '', owner, lines: [{ text: 'Offiziersunterkunft', bold: true, wrap: true }], placement: 'center', allowVertical: true, allowDiagonal: true, avoid: [] };
    const [l] = layoutLabels([req], opt);
    expect(l.lines[0].text).toBe('Offiziersunterkunft');
    expect(l.angle).toBeCloseTo(-45, 6);
    expect(inside(l.box, owner)).toBe(true);
    // ohne Diagonale: gekürzt
    const [k] = layoutLabels([{ ...req, allowDiagonal: false }], opt);
    expect(k.lines[0].text.endsWith('…')).toBe(true);
  });

  it('meidet darüberliegende Objekte und andere Beschriftungen', () => {
    const zone = { x: 0, y: 0, w: 40, h: 40 };
    const building = { x: 0, y: 0, w: 20, h: 10 }; // liegt oben links in der Zone
    const [z] = layoutLabels([{ id: 'z', className: '', owner: zone, lines: [{ text: 'Exerzierplatz' }], placement: 'corners', avoid: [building] }], opt);
    expect(intersects(z.box, building)).toBe(false);
    expect(inside(z.box, zone)).toBe(true);
  });

  it('entfällt, wenn kein Platz bleibt', () => {
    const owner = { x: 0, y: 0, w: 10, h: 3 };
    const out = layoutLabels([{ id: 'x', className: '', owner, lines: [{ text: 'Zone' }], placement: 'corners', avoid: [owner] }], opt);
    expect(out).toHaveLength(0);
  });

  it('kürzt Text', () => {
    expect(truncate('Hauptmannshaus', 4, 1, false, estimateMeasure)).toMatch(/…$/);
    expect(truncate('Bad', 10, 1, false, estimateMeasure)).toBe('Bad');
  });
});
