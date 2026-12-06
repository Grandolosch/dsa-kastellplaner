import { DEFAULT_HOUSING, DEFAULT_PHASES, DEFAULT_SETTINGS, newId } from './defaults';
import { projectSchema } from './schema';
import type {
  Building,
  BuildingTemplate,
  Floor,
  OrielGroup,
  Project,
  Rotation,
  Zone,
} from './types';
import { SCHEMA_VERSION } from './types';
import { DEFAULT_VARIANTS, EXTENDED_DEFAULTS, SOURCE_RULES } from '../rules/source';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function migrateBuilding(raw: Json, fallbackPhase: string): Building {
  const floors: Floor[] = (raw.floors ?? [{ material: 'Fachwerk' }]).map((f: Json, i: number) => {
    const floor: Floor = { material: f.material };
    // EG-Maße nur am Gebäude speichern (eine Datenquelle). OG-Maße nur, wenn abweichend.
    if (i > 0) {
      if (f.width !== undefined && f.width !== raw.width) floor.width = f.width;
      if (f.depth !== undefined && f.depth !== raw.depth) floor.depth = f.depth;
    }
    return floor;
  });
  let oriels: OrielGroup[] = [];
  if (Array.isArray(raw.oriels)) oriels = raw.oriels;
  else if (raw.oriels && raw.oriels.count > 0) oriels = [{ type: raw.oriels.type, count: raw.oriels.count }];
  return {
    id: String(raw.id),
    name: String(raw.name ?? 'Gebäude'),
    category: String(raw.category ?? 'sonstiges'),
    templateId: raw.templateId,
    parentId: raw.parentId,
    status: raw.status ?? 'geplant',
    phase: raw.phase ?? fallbackPhase,
    x: raw.x ?? 0,
    y: raw.y ?? 0,
    width: raw.width,
    depth: raw.depth,
    rotation: ([0, 90, 180, 270].includes(raw.rotation) ? raw.rotation : 0) as Rotation,
    floors,
    fortified: !!raw.fortified,
    unusual: !!raw.unusual,
    furnitureFactor: raw.furnitureFactor ?? 1,
    fireproofRoof: !!raw.fireproofRoof,
    windows: (raw.windows ?? []).filter((w: Json) => w && w.count > 0),
    basement: { area: raw.basement?.area ?? 0, ground: raw.basement?.ground ?? 'normal', ...(raw.basement?.customPriceS !== undefined ? { customPriceS: raw.basement.customPriceS } : {}) },
    hypocaustArea: raw.hypocaustArea ?? 0,
    oriels,
    extrasD: raw.extrasD ?? 0,
    capacity: {
      soldiers: raw.capacity?.soldiers ?? 0,
      weibel: raw.capacity?.weibel ?? 0,
      captains: raw.capacity?.captains ?? 0,
    },
    householdId: raw.householdId,
    note: raw.note ?? '',
  };
}

/** schemaVersion 1 (startprojekt.json aus Excel V2) → 2 */
function migrateV1(raw: Json): Json {
  const phaseNames: string[] = [];
  const addPhase = (n?: string) => {
    if (n && !phaseNames.includes(n)) phaseNames.push(n);
  };
  for (const b of raw.buildings ?? []) addPhase(b.phase);
  for (const t of raw.templates ?? []) addPhase(t.phase);
  if (phaseNames.length === 0) phaseNames.push(...DEFAULT_PHASES.map((p) => p.name));
  const first = phaseNames[0];

  const buildings = (raw.buildings ?? []).map((b: Json) => migrateBuilding(b, first));
  const templates: BuildingTemplate[] = (raw.templates ?? []).map((t: Json) => {
    const b = migrateBuilding(t, first);
    const { x: _x, y: _y, ...rest } = b;
    void _x;
    void _y;
    return { ...rest, id: `tpl-${t.id}` };
  });

  const inf = raw.infrastructure ?? {};
  const gates = (inf.gates ?? []).map((g: Json, i: number) => ({
    id: g.id ?? `gate-${i + 1}`,
    side: g.side,
    offset: g.offset,
    width: g.width ?? 3,
    gatehouse: g.gatehouse ? { material: g.gatehouse.material, floors: g.gatehouse.floors } : null,
    phase: g.phase ?? first,
  }));
  const wells = (inf.wells ?? []).map((w: Json, i: number) => ({
    id: w.id ?? `well-${i + 1}`,
    name: w.name ?? `Brunnen ${i + 1}`,
    x: w.x,
    y: w.y,
    priceS: w.priceS ?? 500,
    terrainFactor: w.terrainFactor ?? 1,
    kind: w.kind ?? 'Brunnen',
    phase: w.phase ?? first,
    status: w.status ?? 'geplant',
  }));
  const paving = (inf.paving ?? []).map((p: Json, i: number) => ({
    id: p.id ?? `paving-${i + 1}`,
    name: p.name ?? `Pflaster ${i + 1}`,
    x: p.x,
    y: p.y,
    width: p.width,
    depth: p.depth,
    phase: p.phase ?? first,
    status: p.status ?? 'geplant',
  }));
  const courtyardWalls = (inf.courtyardWalls ?? []).map((c: Json, i: number) => ({
    id: c.id ?? `cwall-${i + 1}`,
    name: c.name ?? `Hofmauer ${i + 1}`,
    points: c.points ?? [],
    phase: c.phase ?? first,
    status: c.status ?? 'geplant',
  }));
  const sewerSegments = (inf.sewerSegments ?? []).map((c: Json, i: number) => ({
    id: c.id ?? `sewer-${i + 1}`,
    name: c.name ?? `Kanal ${i + 1}`,
    points: c.points ?? [],
    ground: c.ground ?? 'normal',
    phase: c.phase ?? first,
    status: c.status ?? 'geplant',
  }));

  const zones: Zone[] = (raw.zones ?? []).map((z: Json, i: number) => {
    const isReserve = /reserve|vicus/i.test(z.name ?? '');
    return {
      id: z.id ?? `zone-${i + 1}`,
      name: z.name,
      x: z.x,
      y: z.y,
      width: z.width,
      depth: z.depth,
      kind: isReserve ? 'reserve' : 'zone',
      purchased: false,
      income: { ...NO_INCOME },
    };
  });

  const rules = clone(SOURCE_RULES);
  if (raw.rules) {
    const r = raw.rules;
    for (const k of Object.keys(rules) as (keyof typeof rules)[]) {
      if (r[k] !== undefined) (rules as Json)[k] = clone(r[k]);
    }
    if (raw.units?.silverPerDucat) rules.silverPerDucat = raw.units.silverPerDucat;
  }

  return {
    id: raw.id ?? newId('projekt'),
    name: raw.name ?? 'Unbenanntes Projekt',
    schemaVersion: 3,
    units: { length: 'Schritt', area: 'Rechtschritt' },
    troops: {
      soldiers: raw.troops?.soldiers ?? 0,
      weibel: raw.troops?.weibel ?? 0,
      captains: raw.troops?.captains ?? 0,
      companies: raw.troops?.companies ?? 1,
    },
    familyStatusKnown: !!raw.familyStatusKnown,
    households: raw.households ?? [],
    civilians: 0,
    housingStandards: clone(DEFAULT_HOUSING),
    site: {
      width: raw.site?.width ?? 160,
      depth: raw.site?.depth ?? 120,
      landType: raw.site?.landType ?? 'Echte Wildnis',
      pricePosition: raw.site?.pricePosition ?? 0.5,
      additionalLandArea: raw.site?.additionalLandArea ?? 0,
      acquisitionExtrasD: raw.site?.acquisitionExtrasD ?? 0,
      citizenship: { enabled: false, townInhabitants: 0 },
    },
    reserveFraction: raw.reserveFraction ?? 0.1,
    buildings,
    templates,
    infrastructure: {
      enclosure: {
        type: inf.enclosure?.type ?? 'Palisade',
        additionalHeightLevels: inf.enclosure?.additionalHeightLevels ?? 0,
        additionalThickness: inf.enclosure?.additionalThickness ?? 0,
        phase: first,
        status: 'geplant',
      },
      gates,
      wells,
      paving,
      courtyardWalls,
      sewerSegments,
      extrasD: inf.extrasD ?? 0,
    },
    roads: (raw.roads ?? []).map((r: Json, i: number) => ({ id: r.id ?? `road-${i + 1}`, ...r })),
    zones,
    parcels: [],
    phases: phaseNames.map((name) => ({ id: `phase-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, paidD: 0 })),
    rules,
    variants: clone(DEFAULT_VARIANTS),
    settings: clone(DEFAULT_SETTINGS),
    notes: '',
  };
}

const NO_INCOME = { mode: 'keine', amountD: 0, period: 'jahr', note: '' } as const;

/**
 * schemaVersion 3 → 4: erweiterte Regelpreise (Ritterburgen & Spelunken), neue Bauweisen
 * Schüttmauern/Zwergenguss, Türmchen. Bestehende Preise bleiben unverändert (Regelwerk TTT).
 */
function migrateV3(raw: Json): Json {
  const rules = raw.rules ?? {};
  const materialsS = { ...(rules.materialsS ?? {}) };
  for (const [k, v] of Object.entries(SOURCE_RULES.materialsS)) if (!materialsS[k]) materialsS[k] = clone(v);
  return {
    ...raw,
    schemaVersion: 4,
    rules: { ...rules, materialsS, extended: rules.extended ?? clone(EXTENDED_DEFAULTS) },
    infrastructure: { ...(raw.infrastructure ?? {}), turrets: raw.infrastructure?.turrets ?? [] },
  };
}

/** schemaVersion 2 → 3: Zonen erhalten einen (leeren) Ertragswert. */
function migrateV2(raw: Json): Json {
  return {
    ...raw,
    schemaVersion: 3,
    zones: (raw.zones ?? []).map((z: Json) => ({ ...z, income: z.income ?? { ...NO_INCOME } })),
  };
}

export class ImportError extends Error {}

/**
 * Lädt beliebige Projektdaten (v1 oder v2), migriert und validiert sie.
 * Wirft ImportError mit verständlicher Meldung; verändert keine bestehenden Daten.
 */
export function loadProject(input: unknown): Project {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ImportError('Die Datei enthält kein Projektobjekt.');
  }
  let data = clone(input as Json);
  const version = data.schemaVersion;
  if (typeof version !== 'number') throw new ImportError('schemaVersion fehlt – keine Kastellplaner-Projektdatei.');
  if (version > SCHEMA_VERSION) {
    throw new ImportError(
      `Projektdatei hat schemaVersion ${version}, diese Programmversion unterstützt bis ${SCHEMA_VERSION}.`,
    );
  }
  if (version < 1) throw new ImportError(`Unbekannte schemaVersion ${version}.`);
  if (version === 1) data = migrateV1(data);
  if (data.schemaVersion === 2) data = migrateV2(data);
  if (data.schemaVersion === 3) data = migrateV3(data);
  const result = projectSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(Wurzel)'}: ${i.message}`)
      .join('; ');
    throw new ImportError(`Ungültige Projektdatei – ${issues}`);
  }
  return result.data as Project;
}

export function parseProjectJson(text: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ImportError('Die Datei ist kein gültiges JSON.');
  }
  return loadProject(parsed);
}
