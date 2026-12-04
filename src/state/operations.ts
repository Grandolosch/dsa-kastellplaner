import type { Building, Project, Rect, Rotation } from '../domain/types';
import { newId } from '../domain/defaults';
import { footprintRect, rectsOverlap, rectInside, rotateAroundCenter } from '../geometry/geometry';

/**
 * Reine Änderungsoperationen auf einem (Immer-)Entwurf des Projekts.
 * Kopien sind immer tiefe Kopien mit neuer ID – keine geteilten mutablen Referenzen.
 */

function deepCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function obstacleRects(p: Project, excludeId?: string): Rect[] {
  return [
    ...p.buildings.filter((b) => b.id !== excludeId && b.status !== 'abgewählt').map(footprintRect),
    ...p.roads,
  ];
}

/** Sucht eine freie Position für ein Rechteck innerhalb eines Bereichs (Raster 1 Schritt). */
export function findFreeSpot(
  p: Project,
  size: { width: number; depth: number },
  area: Rect,
  preferred?: { x: number; y: number },
  excludeId?: string,
): { x: number; y: number } | null {
  const obstacles = obstacleRects(p, excludeId);
  const fits = (x: number, y: number) => {
    const r = { x, y, width: size.width, depth: size.depth };
    return rectInside(r, area) && !obstacles.some((o) => rectsOverlap(o, r));
  };
  if (preferred && fits(preferred.x, preferred.y)) return preferred;
  const step = 1;
  for (let y = area.y + 1; y + size.depth <= area.y + area.depth; y += step) {
    for (let x = area.x + 1; x + size.width <= area.x + area.width; x += step) {
      if (fits(x, y)) return { x, y };
    }
  }
  return null;
}

function uniqueName(p: Project, base: string): string {
  const names = new Set(p.buildings.map((b) => b.name));
  if (!names.has(base)) return base;
  let i = 2;
  while (names.has(`${base} (${i})`)) i++;
  return `${base} (${i})`;
}

export function duplicateBuilding(p: Project, id: string, copyId: string = newId('building')): string | null {
  const src = p.buildings.find((b) => b.id === id);
  if (!src) return null;
  const copy: Building = deepCopy(src);
  copy.id = copyId;
  copy.name = uniqueName(p, src.name.replace(/ \(\d+\)$/, '') + ' Kopie');
  copy.householdId = undefined;
  const fp = footprintRect(src);
  const searchArea: Rect = { x: -1e4, y: -1e4, width: 2e4, depth: 2e4 };
  const spot = findFreeSpot(p, fp, searchArea, { x: src.x + fp.width + 2, y: src.y }) ?? {
    x: src.x + fp.width + 2,
    y: src.y,
  };
  copy.x = spot.x;
  copy.y = spot.y;
  p.buildings.push(copy);
  return copy.id;
}

export function instantiateTemplate(
  p: Project,
  templateId: string,
  position?: { x: number; y: number },
  extra: Partial<Building> = {},
  id: string = newId('building'),
): string | null {
  const tpl = p.templates.find((t) => t.id === templateId);
  if (!tpl) return null;
  const b: Building = { ...deepCopy(tpl), x: 0, y: 0, status: 'geplant', templateId: tpl.id };
  b.id = id;
  b.name = uniqueName(p, tpl.name);
  const area: Rect = { x: 0, y: 0, width: p.site.width, depth: p.site.depth };
  const spot = position ?? findFreeSpot(p, footprintRect(b), area) ?? { x: 2, y: 2 };
  b.x = spot.x;
  b.y = spot.y;
  Object.assign(b, extra);
  p.buildings.push(b);
  return b.id;
}

export function saveAsTemplate(p: Project, buildingId: string): string | null {
  const src = p.buildings.find((b) => b.id === buildingId);
  if (!src) return null;
  const { x: _x, y: _y, householdId: _h, parentId: _p, ...rest } = deepCopy(src);
  void _x;
  void _y;
  void _h;
  void _p;
  const id = newId('tpl');
  p.templates.push({ ...rest, id, name: `${src.name} (Vorlage)`, status: 'geplant' });
  return id;
}

/** Anbau an ein Elterngebäude: eigene Instanz, eigener Preis/Zeitpunkt, keine Haushaltskapazität. */
export function addAnnex(p: Project, parentId: string, templateId?: string, id: string = newId('building')): string | null {
  const parent = p.buildings.find((b) => b.id === parentId);
  if (!parent) return null;
  const tpl = templateId
    ? p.templates.find((t) => t.id === templateId)
    : p.templates.find((t) => t.category === 'anbau');
  const fp = footprintRect(parent);
  const base: Building = tpl
    ? { ...deepCopy(tpl), x: 0, y: 0, status: 'geplant', templateId: tpl.id }
    : {
        ...deepCopy(parent),
        width: fp.width,
        depth: 3,
        rotation: 0,
        floors: [{ material: parent.floors[0]?.material ?? 'Fachwerk' }],
      };
  base.id = id;
  base.parentId = parent.id;
  base.category = 'anbau';
  base.name = uniqueName(p, `Anbau ${parent.name}`);
  base.capacity = { soldiers: 0, weibel: 0, captains: 0 };
  base.householdId = undefined;
  base.phase = p.phases.find((ph) => ph.name !== parent.phase)?.name ?? parent.phase;
  base.width = fp.width;
  base.depth = tpl ? Math.max(1, (tpl.width * tpl.depth) / fp.width) : 3;
  base.floors = [{ material: base.floors[0]?.material ?? 'Fachwerk' }];
  base.rotation = 0;
  // bevorzugt südlich angrenzend, sonst nördlich/östlich/westlich
  const candidates = [
    { x: fp.x, y: fp.y + fp.depth },
    { x: fp.x, y: fp.y - base.depth },
  ];
  const searchArea: Rect = { x: -1e4, y: -1e4, width: 2e4, depth: 2e4 };
  const spot =
    candidates.find((c) => findFreeSpot(p, base, searchArea, c) === c) ?? candidates[0];
  base.x = spot.x;
  base.y = spot.y;
  p.buildings.push(base);
  return base.id;
}

export function deleteBuildings(p: Project, ids: string[]): void {
  const set = new Set(ids);
  p.buildings = p.buildings.filter((b) => !set.has(b.id));
  // Anbauten verwaister Eltern behalten, aber Verweis lösen (keine stille Löschung)
  for (const b of p.buildings) if (b.parentId && set.has(b.parentId)) b.parentId = undefined;
}

export function rotateBuilding(p: Project, id: string, rotation: Rotation): void {
  const b = p.buildings.find((x) => x.id === id);
  if (!b) return;
  Object.assign(b, rotateAroundCenter(b, rotation));
}

/** Setzt Gebäudebreite/-tiefe; OG ohne eigene Maße folgen automatisch (eine Datenquelle). */
export function resizeBuilding(p: Project, id: string, width: number, depth: number): void {
  const b = p.buildings.find((x) => x.id === id);
  if (!b) return;
  b.width = width;
  b.depth = depth;
}
