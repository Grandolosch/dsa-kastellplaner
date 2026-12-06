import type { Building, Project, Rect, Rotation } from '../domain/types';
import { newId, UNDEFINED_PHASE, UNDEFINED_PHASE_ID } from '../domain/defaults';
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

export function saveAsTemplate(p: Project, buildingId: string, id: string = newId('tpl')): string | null {
  const src = p.buildings.find((b) => b.id === buildingId);
  if (!src) return null;
  const { x: _x, y: _y, householdId: _h, parentId: _p, ...rest } = deepCopy(src);
  void _x;
  void _y;
  void _h;
  void _p;
  delete (rest as Partial<Building>).templateId;
  p.templates.push({ ...rest, id, name: `${src.name} (Typ)`, status: 'geplant' });
  // Das Ausgangsgebäude gehört ab jetzt zu diesem Typ (für „auf platzierte übertragen“)
  src.templateId = id;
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
  base.phase = newItemPhase(p); // neue Elemente sind zunächst keiner Bauphase zugeordnet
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

/** Neuer, leerer Gebäudetyp (Vorlage) mit Standardwerten; kostet nichts, bis er platziert wird. */
export function createTemplate(p: Project, id: string, name = 'Neuer Gebäudetyp'): string {
  p.templates.push({
    id,
    name,
    category: 'sonstiges',
    status: 'geplant',
    phase: UNDEFINED_PHASE,
    width: 10,
    depth: 6,
    rotation: 0,
    floors: [{ material: 'Fachwerk' }],
    fortified: false,
    unusual: false,
    furnitureFactor: p.rules.furnitureDefault,
    fireproofRoof: true,
    windows: [{ type: 'Holzladen', count: 6, areaEach: 1 }],
    basement: { area: 0, ground: 'normal' },
    hypocaustArea: 0,
    oriels: [],
    extrasD: 0,
    capacity: { soldiers: 0, weibel: 0, captains: 0 },
    note: '',
  });
  return id;
}

export function duplicateTemplate(p: Project, templateId: string, id: string): string | null {
  const tpl = p.templates.find((t) => t.id === templateId);
  if (!tpl) return null;
  p.templates.push({ ...deepCopy(tpl), id, name: `${tpl.name} (Kopie)` });
  return id;
}

/** Löscht nur den Gebäudetyp; bereits platzierte Gebäude bleiben unverändert erhalten. */
export function deleteTemplate(p: Project, templateId: string): void {
  p.templates = p.templates.filter((t) => t.id !== templateId);
}

/** Bauweise-Felder, die ein Gebäudetyp an seine platzierten Gebäude weitergeben kann */
const TYPE_FIELDS = [
  'category',
  'width',
  'depth',
  'floors',
  'fortified',
  'unusual',
  'furnitureFactor',
  'fireproofRoof',
  'windows',
  'basement',
  'hypocaustArea',
  'oriels',
  'extrasD',
  'capacity',
  'rental',
] as const;

/**
 * Überträgt die Bauweise eines Gebäudetyps auf alle daraus platzierten Gebäude.
 * Linke obere Ecke, Name, Drehung, Status, Bauphase, Haushalt und Notiz der Gebäude bleiben erhalten.
 * Liefert die Anzahl geänderter Gebäude.
 */
export function applyTemplateToInstances(p: Project, templateId: string): number {
  const tpl = p.templates.find((t) => t.id === templateId);
  if (!tpl) return 0;
  let n = 0;
  for (const b of p.buildings) {
    if (b.templateId !== templateId) continue;
    for (const k of TYPE_FIELDS) {
      const v = deepCopy(tpl[k]);
      if (v === undefined) delete (b as Partial<Building>)[k];
      else (b as unknown as Record<string, unknown>)[k] = v;
    }
    n++;
  }
  return n;
}

/** Phase oder Status eines beliebigen kostenwirksamen Objekts setzen (Gebäude, Tor, Brunnen, Pflaster, Mauer, Kanal) */
export function setObjectPhaseStatus(p: Project, id: string, field: 'phase' | 'status', value: string): boolean {
  const inf = p.infrastructure;
  // Positionen ohne eigenes Planobjekt
  if (id === 'enclosure') {
    if (field === 'phase') inf.enclosure.phase = value;
    else inf.enclosure.status = value as Building['status'];
    return true;
  }
  if (id === 'land') {
    if (field === 'phase') p.site.phase = value;
    else p.site.status = value === 'gekauft' || value === 'bestehend' ? 'gekauft' : 'geplant';
    return true;
  }
  if (id === 'infra-extras') {
    if (field !== 'phase') return false;
    inf.extrasPhase = value;
    return true;
  }
  const lists: { id: string; phase: string; status?: string }[][] = [
    p.buildings,
    inf.gates,
    inf.wells,
    inf.turrets,
    inf.paving,
    inf.courtyardWalls,
    inf.sewerSegments,
    p.parcels as unknown as { id: string; phase: string }[],
  ];
  const road = p.roads.find((x) => x.id === id);
  if (road) {
    if (field === 'phase') road.phase = value;
    else road.status = value as Building['status'];
    return true;
  }
  for (const list of lists) {
    const o = list.find((x) => x.id === id);
    if (!o) continue;
    if (field === 'phase') o.phase = value;
    else if ('status' in o) o.status = value;
    else return false;
    return true;
  }
  return false;
}

/** Zahlung einer Kostenposition setzen (Dukaten); 0 oder null entfernt die Markierung */
export function setLinePayment(p: Project, lineId: string, amountD: number | null): void {
  if (!p.payments) p.payments = {};
  if (amountD === null || !(amountD > 0)) delete p.payments[lineId];
  else p.payments[lineId] = amountD;
}

/** Bauphase für neu angelegte Elemente: die gerade gefilterte Phase, sonst „Undefiniert“ */
export function newItemPhase(p: Project): string {
  const f = p.settings.phaseFilter;
  return f && (p.phases.some((x) => x.name === f) || f === UNDEFINED_PHASE) ? f : UNDEFINED_PHASE;
}

/** Alle Objekte mit Bauphase (inkl. Positionen ohne eigenes Planobjekt), jeweils mit Lese-/Schreibzugriff */
function phaseHolders(p: Project, withTemplates = true): { get: () => string | undefined; set: (v: string) => void }[] {
  const inf = p.infrastructure;
  const out: { get: () => string | undefined; set: (v: string) => void }[] = [];
  const add = (o: { phase?: string }) => out.push({ get: () => o.phase, set: (v) => void (o.phase = v) });
  if (withTemplates) for (const t of p.templates) add(t);
  for (const o of [...p.buildings, ...inf.gates, ...inf.wells, ...inf.turrets, ...inf.paving, ...inf.courtyardWalls, ...inf.sewerSegments, ...p.parcels, ...p.roads]) add(o);
  add(inf.enclosure);
  add(p.site);
  out.push({ get: () => inf.extrasPhase, set: (v) => void (inf.extrasPhase = v) });
  return out;
}

/** Anzahl der Objekte/Positionen in einer Bauphase (Objekte ohne Phase zählen zur ersten Phase) */
export function countInPhase(p: Project, name: string): number {
  const first = p.phases[0]?.name ?? UNDEFINED_PHASE;
  return phaseHolders(p, false).filter((h) => (h.get() || first) === name).length;
}

/** Benennt eine Bauphase um und überträgt den Namen auf alle Objekte; false bei ungültigem Namen */
export function renamePhase(p: Project, phaseId: string, name: string): boolean {
  const ph = p.phases.find((x) => x.id === phaseId);
  const v = name.trim();
  if (!ph || !v || v === UNDEFINED_PHASE || ph.name === UNDEFINED_PHASE || p.phases.some((x) => x.id !== phaseId && x.name === v)) return false;
  const old = ph.name;
  for (const h of phaseHolders(p)) if (h.get() === old) h.set(v);
  ph.name = v;
  if (p.settings.phaseFilter === old) p.settings.phaseFilter = v;
  return true;
}

/**
 * Löscht eine Bauphase. Alles, was ihr zugeordnet ist, kommt nach „Undefiniert“; „weitere Zahlungen“
 * der Phase werden dorthin übernommen. Liefert die Zahl verschobener Objekte.
 */
export function deletePhase(p: Project, phaseId: string): number {
  const ph = p.phases.find((x) => x.id === phaseId);
  if (!ph) return 0;
  const first = p.phases[0]?.name ?? UNDEFINED_PHASE;
  // Objekte ohne ausdrückliche Phase (gelten als erste Phase) vorher festschreiben,
  // damit sie nicht stillschweigend in die neue erste Phase rutschen.
  const holders = phaseHolders(p);
  for (const h of holders) if (!h.get()) h.set(first);
  let moved = 0;
  for (const h of holders) {
    if (h.get() === ph.name) {
      h.set(UNDEFINED_PHASE);
      moved++;
    }
  }
  if (ph.name !== UNDEFINED_PHASE && num0(ph.paidD) > 0) {
    let und = p.phases.find((x) => x.name === UNDEFINED_PHASE);
    if (!und) {
      und = { id: UNDEFINED_PHASE_ID, name: UNDEFINED_PHASE, paidD: 0 };
      p.phases.push(und);
    }
    und.paidD += ph.paidD;
  }
  p.phases = p.phases.filter((x) => x.id !== phaseId);
  if (p.settings.phaseFilter === ph.name) p.settings.phaseFilter = null;
  return moved;
}

function num0(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
