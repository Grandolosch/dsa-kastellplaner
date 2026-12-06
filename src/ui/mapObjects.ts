import type { Draft } from 'immer';
import type { Point, Project, Rect } from '../domain/types';
import { footprintRect, gateCenter, enclosureFrame } from '../geometry/geometry';
import type { SelectionKind } from '../state/store';

export type RectKind = 'building' | 'paving' | 'parcel' | 'zone' | 'road';
export const RECT_KINDS: SelectionKind[] = ['building', 'paving', 'parcel', 'zone', 'road'];

export function getRect(p: Project, kind: SelectionKind, id: string): Rect | null {
  switch (kind) {
    case 'building': {
      const b = p.buildings.find((x) => x.id === id);
      return b ? footprintRect(b) : null;
    }
    case 'paving':
      return p.infrastructure.paving.find((x) => x.id === id) ?? null;
    case 'parcel':
      return p.parcels.find((x) => x.id === id) ?? null;
    case 'zone':
      return p.zones.find((x) => x.id === id) ?? null;
    case 'road':
      return p.roads.find((x) => x.id === id) ?? null;
    default:
      return null;
  }
}

/** Setzt ein achsparalleles Rechteck (Weltkoordinaten) auf das Domänenobjekt. */
export function setRect(d: Draft<Project>, kind: SelectionKind, id: string, r: Rect): void {
  switch (kind) {
    case 'building': {
      const b = d.buildings.find((x) => x.id === id);
      if (!b) return;
      const swapped = b.rotation === 90 || b.rotation === 270;
      b.x = r.x;
      b.y = r.y;
      b.width = swapped ? r.depth : r.width;
      b.depth = swapped ? r.width : r.depth;
      return;
    }
    case 'paving':
    case 'parcel':
    case 'zone':
    case 'road': {
      const list =
        kind === 'paving' ? d.infrastructure.paving : kind === 'parcel' ? d.parcels : kind === 'zone' ? d.zones : d.roads;
      const o = list.find((x) => x.id === id);
      if (!o) return;
      o.x = r.x;
      o.y = r.y;
      o.width = r.width;
      o.depth = r.depth;
      return;
    }
  }
}

export type MoveSnapshot =
  | { kind: SelectionKind; id: string; type: 'pos'; x: number; y: number }
  | { kind: SelectionKind; id: string; type: 'points'; points: Point[] };

export function snapshotFor(p: Project, kind: SelectionKind, id: string): MoveSnapshot | null {
  if (RECT_KINDS.includes(kind)) {
    const r = getRect(p, kind, id);
    return r ? { kind, id, type: 'pos', x: r.x, y: r.y } : null;
  }
  if (kind === 'well' || kind === 'turret') {
    const w = (kind === 'well' ? p.infrastructure.wells : p.infrastructure.turrets).find((x) => x.id === id);
    return w ? { kind, id, type: 'pos', x: w.x, y: w.y } : null;
  }
  if (kind === 'cwall' || kind === 'sewer') {
    const list = kind === 'cwall' ? p.infrastructure.courtyardWalls : p.infrastructure.sewerSegments;
    const l = list.find((x) => x.id === id);
    return l ? { kind, id, type: 'points', points: l.points.map((pt) => ({ ...pt })) } : null;
  }
  return null;
}

export function applyMove(d: Draft<Project>, s: MoveSnapshot, dx: number, dy: number): void {
  if (s.type === 'pos') {
    if (s.kind === 'well' || s.kind === 'turret') {
      const w = (s.kind === 'well' ? d.infrastructure.wells : d.infrastructure.turrets).find((x) => x.id === s.id);
      if (w) {
        w.x = s.x + dx;
        w.y = s.y + dy;
      }
      return;
    }
    if (s.kind === 'building') {
      const b = d.buildings.find((x) => x.id === s.id);
      if (b) {
        b.x = s.x + dx;
        b.y = s.y + dy;
      }
      return;
    }
    const list =
      s.kind === 'paving' ? d.infrastructure.paving : s.kind === 'parcel' ? d.parcels : s.kind === 'zone' ? d.zones : s.kind === 'road' ? d.roads : null;
    const o = list?.find((x) => x.id === s.id);
    if (o) {
      o.x = s.x + dx;
      o.y = s.y + dy;
    }
    return;
  }
  const list = s.kind === 'cwall' ? d.infrastructure.courtyardWalls : d.infrastructure.sewerSegments;
  const l = list.find((x) => x.id === s.id);
  if (l) l.points = s.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

/** Neues Rechteck bei Ziehen eines Griffs; Mindestmaß 1 Schritt. */
export function resizeRect(start: Rect, handle: Handle, wx: number, wy: number, minSize = 1): Rect {
  let x1 = start.x;
  let y1 = start.y;
  let x2 = start.x + start.width;
  let y2 = start.y + start.depth;
  if (handle.includes('w')) x1 = Math.min(wx, x2 - minSize);
  if (handle.includes('e')) x2 = Math.max(wx, x1 + minSize);
  if (handle.includes('n')) y1 = Math.min(wy, y2 - minSize);
  if (handle.includes('s')) y2 = Math.max(wy, y1 + minSize);
  return { x: x1, y: y1, width: x2 - x1, depth: y2 - y1 };
}

export function handlePosition(r: Rect, h: Handle): Point {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.depth / 2;
  return {
    x: h.includes('w') ? r.x : h.includes('e') ? r.x + r.width : cx,
    y: h.includes('n') ? r.y : h.includes('s') ? r.y + r.depth : cy,
  };
}

/** Art eines Objekts anhand seiner ID (für Sprünge aus Tabellen und Prüfprotokoll) */
export function kindOfId(p: Project, id: string): SelectionKind | null {
  if (p.buildings.some((x) => x.id === id)) return 'building';
  const inf = p.infrastructure;
  if (inf.gates.some((x) => x.id === id)) return 'gate';
  if (inf.wells.some((x) => x.id === id)) return 'well';
  if (inf.turrets.some((x) => x.id === id)) return 'turret';
  if (inf.paving.some((x) => x.id === id)) return 'paving';
  if (inf.courtyardWalls.some((x) => x.id === id)) return 'cwall';
  if (inf.sewerSegments.some((x) => x.id === id)) return 'sewer';
  if (p.parcels.some((x) => x.id === id)) return 'parcel';
  if (p.zones.some((x) => x.id === id)) return 'zone';
  if (p.roads.some((x) => x.id === id)) return 'road';
  return null;
}

/** Umgebendes Rechteck eines beliebigen Planobjekts (auch Brunnen, Tore, Linien) */
export function objectBounds(p: Project, kind: SelectionKind, id: string): Rect | null {
  const r = getRect(p, kind, id);
  if (r) return r;
  const inf = p.infrastructure;
  switch (kind) {
    case 'well': {
      const w = inf.wells.find((x) => x.id === id);
      return w ? { x: w.x - 1.5, y: w.y - 1.5, width: 3, depth: 3 } : null;
    }
    case 'turret': {
      const t = inf.turrets.find((x) => x.id === id);
      return t ? { x: t.x - 1.5, y: t.y - 1.5, width: 3, depth: 3 } : null;
    }
    case 'gate': {
      const g = inf.gates.find((x) => x.id === id);
      if (!g) return null;
      const c = gateCenter(enclosureFrame(p), g);
      const h = Math.max(3, g.width);
      return { x: c.x - h / 2 - 1, y: c.y - h / 2 - 1, width: h + 2, depth: h + 2 };
    }
    case 'cwall':
    case 'sewer': {
      const l = (kind === 'cwall' ? inf.courtyardWalls : inf.sewerSegments).find((x) => x.id === id);
      if (!l || l.points.length === 0) return null;
      const xs = l.points.map((q) => q.x);
      const ys = l.points.map((q) => q.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x: x - 1, y: y - 1, width: Math.max(...xs) - x + 2, depth: Math.max(...ys) - y + 2 };
    }
    case 'site':
      return { x: 0, y: 0, width: p.site.width, depth: p.site.depth };
    default:
      return null;
  }
}
