import type { Building, Gate, Point, Rect, Rotation, Side, Site } from '../domain/types';

/** Toleranz für Gleitkommavergleiche in Schritt */
export const EPS = 1e-9;

export function rectArea(r: Rect): number {
  return Math.max(0, r.width) * Math.max(0, r.depth);
}

/** Achsparalleler Grundriss eines Gebäudes unter Berücksichtigung der Rotation (0/90/180/270). */
export function footprintRect(b: Pick<Building, 'x' | 'y' | 'width' | 'depth' | 'rotation'>): Rect {
  const swapped = b.rotation === 90 || b.rotation === 270;
  return {
    x: b.x,
    y: b.y,
    width: swapped ? b.depth : b.width,
    depth: swapped ? b.width : b.depth,
  };
}

/** Neue Position bei Drehung um den Mittelpunkt (nur Kamera-unabhängige Domänenwerte). */
export function rotateAroundCenter(
  b: Pick<Building, 'x' | 'y' | 'width' | 'depth' | 'rotation'>,
  rotation: Rotation,
): { x: number; y: number; rotation: Rotation } {
  const before = footprintRect(b);
  const cx = before.x + before.width / 2;
  const cy = before.y + before.depth / 2;
  const after = footprintRect({ ...b, rotation });
  return { x: cx - after.width / 2, y: cy - after.depth / 2, rotation };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width - EPS &&
    b.x < a.x + a.width - EPS &&
    a.y < b.y + b.depth - EPS &&
    b.y < a.y + a.depth - EPS
  );
}

export function intersection(a: Rect, b: Rect): Rect | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.depth, b.y + b.depth);
  if (x2 - x1 <= EPS || y2 - y1 <= EPS) return null;
  return { x: x1, y: y1, width: x2 - x1, depth: y2 - y1 };
}

export function rectInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.width <= outer.x + outer.width + EPS &&
    inner.y + inner.depth <= outer.y + outer.depth + EPS
  );
}

export function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x - EPS && p.x <= r.x + r.width + EPS && p.y >= r.y - EPS && p.y <= r.y + r.depth + EPS;
}

/** Exakte Fläche der Vereinigung achsparalleler Rechtecke (Koordinatenkompression). */
export function unionArea(rects: Rect[]): number {
  const rs = rects.filter((r) => r.width > EPS && r.depth > EPS);
  if (rs.length === 0) return 0;
  const xs = [...new Set(rs.flatMap((r) => [r.x, r.x + r.width]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const x1 = xs[i];
    const x2 = xs[i + 1];
    const intervals = rs
      .filter((r) => r.x <= x1 + EPS && r.x + r.width >= x2 - EPS)
      .map((r) => [r.y, r.y + r.depth] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let curStart = -Infinity;
    let curEnd = -Infinity;
    for (const [s, e] of intervals) {
      if (s > curEnd) {
        if (curEnd > curStart) covered += curEnd - curStart;
        curStart = s;
        curEnd = e;
      } else curEnd = Math.max(curEnd, e);
    }
    if (curEnd > curStart) covered += curEnd - curStart;
    area += covered * (x2 - x1);
  }
  return area;
}

export function polylineLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

export function siteRect(site: Pick<Site, 'width' | 'depth'>): Rect {
  return { x: 0, y: 0, width: site.width, depth: site.depth };
}

/** Rahmen der Umfriedung: Lage (linke obere Ecke) und Maße in Schritt. */
export interface Frame {
  x?: number;
  y?: number;
  width: number;
  depth: number;
}

/**
 * Rahmen der Umfriedung. Ohne eigene Maße folgt sie der Grundstücksgrenze;
 * mit eigenen Maßen ist sie ein Rechteck an beliebiger Stelle (Tore sitzen dann auf diesem Rechteck).
 */
export function enclosureFrame(p: {
  site: Pick<Site, 'width' | 'depth'>;
  infrastructure: { enclosure: { custom?: { x: number; y: number; width: number; depth: number } } };
}): Required<Frame> {
  const c = p.infrastructure.enclosure.custom;
  if (c) return { x: c.x, y: c.y, width: Math.max(0, c.width), depth: Math.max(0, c.depth) };
  return { x: 0, y: 0, width: p.site.width, depth: p.site.depth };
}

export function sideLength(site: Frame, side: Side): number {
  return side === 'north' || side === 'south' ? site.width : site.depth;
}

/** Toröffnung als Intervall entlang ihrer Seite, auf die Seitenlänge begrenzt. */
export function gateInterval(site: Frame, gate: Gate): [number, number] {
  const len = sideLength(site, gate.side);
  const w = Math.max(0, gate.width);
  const start = Math.max(0, Math.min(len, gate.offset - w / 2));
  const end = Math.max(0, Math.min(len, gate.offset + w / 2));
  return [start, end];
}

export function mergedLength(intervals: [number, number][]): number {
  const sorted = intervals.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cs = -Infinity;
  let ce = -Infinity;
  for (const [s, e] of sorted) {
    if (s > ce) {
      if (ce > cs) total += ce - cs;
      cs = s;
      ce = e;
    } else ce = Math.max(ce, e);
  }
  if (ce > cs) total += ce - cs;
  return total;
}

export interface EnclosureGeometry {
  perimeter: number;
  /** tatsächlich ausgesparte Torbreite (Überlappungen nur einmal) */
  openings: number;
  length: number;
  overlappingGates: [string, string][];
  gatesOutside: string[];
}

/** Umfriedung entlang der Kastellgrenze: Umfang minus tatsächliche Öffnungen. */
export function enclosureGeometry(site: Frame, gates: Gate[]): EnclosureGeometry {
  const w = Math.max(0, site.width);
  const d = Math.max(0, site.depth);
  const perimeter = 2 * (w + d);
  let openings = 0;
  const overlappingGates: [string, string][] = [];
  const gatesOutside: string[] = [];
  for (const side of ['north', 'south', 'west', 'east'] as Side[]) {
    const sideGates = gates.filter((g) => g.side === side);
    const len = sideLength(site, side);
    const intervals = sideGates.map((g) => {
      const raw: [number, number] = [g.offset - g.width / 2, g.offset + g.width / 2];
      if (raw[0] < -EPS || raw[1] > len + EPS) gatesOutside.push(g.id);
      return gateInterval(site, g);
    });
    for (let i = 0; i < sideGates.length; i++) {
      for (let j = i + 1; j < sideGates.length; j++) {
        const [a1, a2] = intervals[i];
        const [b1, b2] = intervals[j];
        if (a1 < b2 - EPS && b1 < a2 - EPS) overlappingGates.push([sideGates[i].id, sideGates[j].id]);
      }
    }
    openings += mergedLength(intervals);
  }
  return { perimeter, openings, length: Math.max(0, perimeter - openings), overlappingGates, gatesOutside };
}

/** Weltposition der Tormitte (auf der Grundstücksgrenze). */
export function gateCenter(site: Frame, gate: Gate): Point {
  const ox = site.x ?? 0;
  const oy = site.y ?? 0;
  switch (gate.side) {
    case 'north':
      return { x: ox + gate.offset, y: oy };
    case 'south':
      return { x: ox + gate.offset, y: oy + site.depth };
    case 'west':
      return { x: ox, y: oy + gate.offset };
    case 'east':
      return { x: ox + site.width, y: oy + gate.offset };
  }
}

/** Torhaus-Grundriss ca. 2 × 4 Schritt (S. 125), innen an die Mauer gesetzt, über dem Durchgang. */
export function gatehouseRect(site: Frame, gate: Gate): Rect {
  const c = gateCenter(site, gate);
  const ox = site.x ?? 0;
  const oy = site.y ?? 0;
  const along = Math.max(4, gate.width + 1);
  const across = 2;
  switch (gate.side) {
    case 'north':
      return { x: c.x - along / 2, y: oy, width: along, depth: across };
    case 'south':
      return { x: c.x - along / 2, y: oy + site.depth - across, width: along, depth: across };
    case 'west':
      return { x: ox, y: c.y - along / 2, width: across, depth: along };
    case 'east':
      return { x: ox + site.width - across, y: c.y - along / 2, width: across, depth: along };
  }
}

export function snap(value: number, grid: number, enabled: boolean): number {
  if (!enabled || grid <= 0) return value;
  return Math.round(value / grid) * grid;
}

/** „Schöne“ Länge für die Maßstabsleiste (1, 2, 5 × 10^n). */
export function niceLength(target: number): number {
  if (!(target > 0)) return 1;
  const exp = Math.floor(Math.log10(target));
  const base = 10 ** exp;
  const f = target / base;
  const nice = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
  return nice * base;
}
