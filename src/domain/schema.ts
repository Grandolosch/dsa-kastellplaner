import { z } from 'zod';
import { GROUNDS, LAND_TYPES, MATERIALS, ORIEL_TYPES, RANKS, WINDOW_TYPES } from './types';

/** Laufzeitvalidierung für Import/Laden (schemaVersion 2). */
const n = z.number();
const nn = z.number().min(0);
const status = z.enum(['geplant', 'bestehend', 'abgewählt']);
const material = z.enum(MATERIALS as [string, ...string[]]);
const ground = z.enum(GROUNDS as [string, ...string[]]);
const orielType = z.enum(ORIEL_TYPES as [string, ...string[]]);
const point = z.object({ x: n, y: n });
const rect = { x: n, y: n, width: nn, depth: nn };

const floor = z.object({ material, width: nn.optional(), depth: nn.optional() });

const buildingBase = {
  id: z.string().min(1),
  name: z.string(),
  category: z.string(),
  templateId: z.string().optional(),
  parentId: z.string().optional(),
  status,
  phase: z.string(),
  width: nn,
  depth: nn,
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  floors: z.array(floor).min(1, 'Gebäude braucht mindestens ein Geschoss'),
  fortified: z.boolean(),
  unusual: z.boolean(),
  furnitureFactor: nn,
  fireproofRoof: z.boolean(),
  windows: z.array(z.object({ type: z.enum(WINDOW_TYPES as [string, ...string[]]), count: nn, areaEach: nn })),
  basement: z.object({ area: nn, ground, customPriceS: nn.optional() }),
  hypocaustArea: nn,
  oriels: z.array(z.object({ type: orielType, count: nn })),
  extrasD: n,
  capacity: z.object({ soldiers: nn, weibel: nn, captains: nn }),
  householdId: z.string().optional(),
  note: z.string(),
  rental: z
    .object({
      mode: z.enum(['keine', 'pauschal', 'prozentBaupreis', 'proRechtschritt']),
      amountD: nn,
      rate: z.number().min(0).max(10).optional(),
      period: z.enum(['jahr', 'monat']),
      note: z.string(),
    })
    .optional(),
};

const building = z.object({ ...buildingBase, x: n, y: n });
const template = z.object(buildingBase);

const materialPrice = z.object({ ground: nn, upper: nn });

const rules = z.object({
  materialsS: z.object(Object.fromEntries(MATERIALS.map((m) => [m, materialPrice]))),
  fortifiedFactor: nn,
  unusualFactor: nn,
  furnitureDefault: nn,
  roofS: nn,
  windowsS: z.object(Object.fromEntries(WINDOW_TYPES.map((w) => [w, nn]))),
  basementS: z.object(Object.fromEntries(GROUNDS.map((g) => [g, nn]))),
  hypocaustS: nn,
  orielsS: z.object(Object.fromEntries(ORIEL_TYPES.map((o) => [o, nn]))),
  palisadeS: nn,
  wallS: nn,
  wallExtraHeightS: nn,
  wallExtraThicknessS: nn,
  courtyardWallS: nn,
  gateS: nn,
  gateStandardWidth: nn,
  gatehouseS: z.object(Object.fromEntries(ORIEL_TYPES.map((o) => [o, nn]))),
  wellRangeS: z.tuple([nn, nn]),
  pavingS: nn,
  sewerS: z.object(Object.fromEntries(GROUNDS.map((g) => [g, nn]))),
  landRangeS: z.object(Object.fromEntries(LAND_TYPES.map((l) => [l, z.tuple([nn, nn])]))),
  silverPerDucat: z.number().positive(),
  hellerPerSilver: z.number().positive(),
});

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  schemaVersion: z.literal(3),
  units: z.object({ length: z.literal('Schritt'), area: z.literal('Rechtschritt') }),
  troops: z.object({ soldiers: nn, weibel: nn, captains: nn, companies: nn }),
  familyStatusKnown: z.boolean(),
  households: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      rank: z.enum(RANKS as [string, ...string[]]),
      count: nn,
      troopMembers: nn,
      partners: nn,
      children: nn,
      others: nn,
      housing: z.enum(['kaserne', 'dienstwohnung', 'vicus']),
      dataStatus: z.enum(['erfasst', 'annahme']),
      note: z.string(),
    }),
  ),
  civilians: nn,
  housingStandards: z.object({
    soldierSingleHouse: nn,
    couple: nn,
    smallFamily: nn,
    largeFamily: nn,
    veryLargeFamily: nn,
    weibelRoom: nn,
    weibelFamily: nn,
    weibelLargeFamily: nn,
    captainQuarters: nn,
    captainFamilyHouse: nn,
    smallFamilyFrom: nn,
    largeFamilyFrom: nn,
    veryLargeFamilyFrom: nn,
    defaultParcelArea: nn,
  }),
  site: z.object({
    width: nn,
    depth: nn,
    landType: z.enum(LAND_TYPES as [string, ...string[]]),
    pricePosition: z.number().min(0).max(1),
    customPricePerAreaS: nn.nullable().optional(),
    additionalLandArea: nn,
    acquisitionExtrasD: nn,
    phase: z.string().optional(),
    status: z.enum(['geplant', 'gekauft', 'bestehend']).optional(),
    citizenship: z.object({ enabled: z.boolean(), townInhabitants: nn }),
  }),
  reserveFraction: nn,
  buildings: z.array(building),
  templates: z.array(template),
  infrastructure: z.object({
    enclosure: z.object({
      type: z.enum(['Keine', 'Palisade', 'Wehrmauer']),
      additionalHeightLevels: nn,
      additionalThickness: nn,
      phase: z.string(),
      status,
      custom: z.object({ x: z.number().finite(), y: z.number().finite(), width: nn, depth: nn }).optional(),
    }),
    gates: z.array(
      z.object({
        id: z.string(),
        side: z.enum(['north', 'south', 'west', 'east']),
        offset: n,
        width: nn,
        gatehouse: z.object({ material: orielType, floors: nn }).nullable(),
        phase: z.string(),
      }),
    ),
    wells: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        x: n,
        y: n,
        priceS: nn,
        terrainFactor: nn,
        kind: z.enum(['Brunnen', 'Zisterne']),
        phase: z.string(),
        status,
      }),
    ),
    paving: z.array(z.object({ id: z.string(), name: z.string(), ...rect, phase: z.string(), status })),
    courtyardWalls: z.array(
      z.object({ id: z.string(), name: z.string(), points: z.array(point), phase: z.string(), status }),
    ),
    sewerSegments: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        points: z.array(point),
        ground,
        customPriceS: nn.optional(),
        phase: z.string(),
        status,
      }),
    ),
    extrasD: nn,
    extrasPhase: z.string().optional(),
  }),
  roads: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      ...rect,
      surface: z.enum(['unbefestigt', 'gepflastert', 'eigener']).optional(),
      surfaceLabel: z.string().optional(),
      priceS: nn.optional(),
      phase: z.string().optional(),
      status: status.optional(),
    }),
  ),
  zones: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      ...rect,
      kind: z.enum(['zone', 'reserve']),
      purchased: z.boolean(),
      income: z.object({
        mode: z.enum(['keine', 'pauschal', 'proRechtschritt', 'bodenwert']),
        amountD: nn,
        period: z.enum(['jahr', 'monat']),
        note: z.string(),
        landPriceS: nn.optional(),
        leaseRate: z.number().min(0).max(1).optional(),
      }),
    }),
  ),
  parcels: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      ...rect,
      purchased: z.boolean(),
      householdId: z.string().optional(),
      phase: z.string(),
    }),
  ),
  phases: z.array(z.object({ id: z.string(), name: z.string(), paidD: nn })),
  payments: z.record(z.string(), nn).optional(),
  rules,
  variants: z.object({
    fachwerkUpper: z.enum(['text', 'table']),
    paving: z.enum(['text', 'table']),
    smallWindows: z.enum(['perPiece', 'areaProportional']),
    factorScope: z.enum(['shell', 'allBuilding']),
    gatehouse: z.enum(['perFloor', 'textBaseIncludesFirstUpper']),
  }),
  settings: z.object({
    grid: z.union([z.literal(1), z.literal(5), z.literal(10)]),
    showGrid: z.boolean(),
    snap: z.boolean(),
    showLabels: z.boolean(),
    showDimensions: z.boolean(),
    showReserves: z.boolean(),
    phaseFilter: z.string().nullable(),
  }),
  notes: z.string(),
});
