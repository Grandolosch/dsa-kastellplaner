import { UNDEFINED_PHASE } from '../domain/defaults';
import { INHERENTLY_FORTIFIED } from '../domain/types';
import type {
  Building,
  Gate,
  Material,
  Project,
  RulePrices,
  RuleVariants,
  WindowGroup,
  Zone,
  Parcel,
} from '../domain/types';
import {
  enclosureGeometry,
  polylineLength,
  rectArea,
  rectInside,
  siteRect,
  unionArea,
  intersection,
  enclosureFrame,
} from '../geometry/geometry';
import { ext, TABLE_VALUES } from './source';

/** Nicht-negative endliche Zahl, sonst 0 (robust gegen NaN/negative Eingaben). */
export function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function sToD(s: number, rules: Pick<RulePrices, 'silverPerDucat'>): number {
  return s / (rules.silverPerDucat || 10);
}
export function dToS(d: number, rules: Pick<RulePrices, 'silverPerDucat'>): number {
  return d * (rules.silverPerDucat || 10);
}

export function materialPriceS(
  rules: RulePrices,
  variants: RuleVariants,
  material: Material,
  upper: boolean,
): number {
  if (upper && material === 'Fachwerk' && variants.fachwerkUpper === 'table') return TABLE_VALUES.fachwerkUpperS;
  const p = rules.materialsS[material];
  return num(upper ? p?.upper : p?.ground);
}

/**
 * Preis je Rechtschritt eines Geschosses unter Berücksichtigung von „befestigt“ und
 * „unbefestigtes Nebengebäude einer Burg“ (ohne „regional unüblich“).
 * Befestigt: eigener Wehrbau-Preis (R&S) oder Grundpreis × Befestigungsfaktor (TTT).
 * Nebengebäude: befestigter Preis × Anteil (R&S S. 182, Rechenbeispiel S. 187).
 */
export function shellPriceS(
  rules: RulePrices,
  variants: RuleVariants,
  material: Material,
  upper: boolean,
  fortified: boolean,
  outbuilding = false,
): number {
  const base = materialPriceS(rules, variants, material, upper);
  if (INHERENTLY_FORTIFIED.includes(material)) return base;
  if (!fortified && !outbuilding) return base;
  const own = ext(rules).fortifiedMaterialsS?.[material];
  const fp = own ? num(upper ? own.upper : own.ground) : base * (num(rules.fortifiedFactor) || 1);
  if (fortified) return fp;
  return fp * num(ext(rules).outbuildingFactor);
}

/** Anteil, den der Bauherr als Grundherr/Lehnsmann spart (R&S S. 186) */
export function lordDiscount(p: Pick<Project, 'lordship' | 'rules'>): number {
  if (p.lordship === 'grundherr') return Math.min(1, num(ext(p.rules).lordDiscount));
  if (p.lordship === 'lehnsmann') return Math.min(1, num(ext(p.rules).vassalDiscount));
  return 0;
}

export function pavingPriceS(rules: RulePrices, variants: RuleVariants): number {
  return variants.paving === 'table' ? TABLE_VALUES.pavingS : num(rules.pavingS);
}

/** Fläche eines Geschosses in Rechtschritt. Das EG nutzt immer die Gebäudemaße (eine Quelle). */
export function floorDims(b: Building, index: number): { width: number; depth: number } {
  if (index === 0) return { width: num(b.width), depth: num(b.depth) };
  const f = b.floors[index];
  return { width: num(f?.width ?? b.width), depth: num(f?.depth ?? b.depth) };
}

export function floorArea(b: Building, index: number): number {
  const { width, depth } = floorDims(b, index);
  return width * depth;
}

export function groundArea(b: Building): number {
  return floorArea(b, 0);
}

export function totalFloorArea(b: Building): number {
  return b.floors.reduce((sum, _f, i) => sum + floorArea(b, i), 0);
}

export function topFloorArea(b: Building): number {
  return b.floors.length ? floorArea(b, b.floors.length - 1) : 0;
}

export function windowCostS(w: WindowGroup, rules: RulePrices, variants: RuleVariants): number {
  const price = num(rules.windowsS[w.type]);
  const count = num(w.count);
  const area = num(w.areaEach);
  const pieceTypes = w.type === 'Holzladen' || w.type === 'Ölpapier / Blase';
  if (pieceTypes && variants.smallWindows === 'perPiece') return count * price;
  return count * area * price;
}

export interface BuildingCost {
  groundArea: number;
  totalArea: number;
  shellGroundS: number;
  shellUpperS: number;
  shellS: number;
  furnitureS: number;
  roofS: number;
  windowsS: number;
  basementS: number;
  heatingS: number;
  orielsS: number;
  extrasS: number;
  /** Motte (Hügel unter dem Gebäude) */
  motteS: number;
  /** Ersparnis als Grundherr/Lehnsmann (negativ) */
  lordshipS: number;
  totalS: number;
  totalD: number;
}

export function buildingCost(b: Building, rules: RulePrices, variants: RuleVariants, discount = 0): BuildingCost {
  // Faktor für Beiwerk (nur Variante „alle Baukosten“) wie bisher: befestigt × unüblich
  const factor =
    (b.fortified ? num(rules.fortifiedFactor) || 1 : 1) * (b.unusual ? num(rules.unusualFactor) || 1 : 1);
  const unusual = b.unusual ? num(rules.unusualFactor) || 1 : 1;
  const outbuilding = !!b.outbuilding && !b.fortified;
  let shellGroundS = 0;
  let shellUpperS = 0;
  b.floors.forEach((f, i) => {
    const s = floorArea(b, i) * shellPriceS(rules, variants, f.material, i > 0, b.fortified, outbuilding) * unusual;
    if (i === 0) shellGroundS += s;
    else shellUpperS += s;
  });
  const shellS = shellGroundS + shellUpperS;
  const furnitureS = shellS * num(b.furnitureFactor);
  const roofS = b.fireproofRoof ? topFloorArea(b) * num(rules.roofS) : 0;
  const windowsS = b.windows.reduce((s, w) => s + windowCostS(w, rules, variants), 0);
  const basementPrice =
    b.basement.customPriceS !== undefined && b.basement.customPriceS !== null
      ? num(b.basement.customPriceS)
      : num(rules.basementS[b.basement.ground]);
  const basementS = num(b.basement.area) * basementPrice;
  const heatingS = num(b.hypocaustArea) * num(rules.hypocaustS);
  const orielsS = b.oriels.reduce((s, o) => s + num(o.count) * num(rules.orielsS[o.type]), 0);
  const extraFactor = variants.factorScope === 'allBuilding' ? factor : 1;
  const extrasS = dToS(num(b.extrasD), rules);
  const motteS = b.motte ? groundArea(b) * num(b.motte.height) * num(ext(rules).motteS) : 0;
  const gross =
    shellS + (furnitureS + roofS + windowsS + basementS + heatingS + orielsS) * extraFactor + extrasS + motteS;
  // Fronarbeit spart Baukosten, nicht Möbel und nicht manuell erfasste Sonstige Kosten (Auslegung)
  const lordshipS = -Math.min(1, num(discount)) * (gross - furnitureS * extraFactor - extrasS);
  const totalS = gross + lordshipS;
  return {
    groundArea: groundArea(b),
    totalArea: totalFloorArea(b),
    shellGroundS,
    shellUpperS,
    shellS,
    furnitureS: furnitureS * extraFactor,
    roofS: roofS * extraFactor,
    windowsS: windowsS * extraFactor,
    basementS: basementS * extraFactor,
    heatingS: heatingS * extraFactor,
    orielsS: orielsS * extraFactor,
    extrasS,
    motteS,
    lordshipS,
    totalS,
    totalD: sToD(totalS, rules),
  };
}

/** Gebäudekosten wie in der Kostenliste (inkl. Ersparnis als Grundherr) */
export function buildingCostP(b: Building, p: Project): BuildingCost {
  return buildingCost(b, p.rules, p.variants, lordDiscount(p));
}

/** Preis einer Toröffnung je nach Art */
export function gatePriceS(g: Gate, rules: RulePrices): number {
  const x = ext(rules);
  if (g.kind === 'Breites Tor') return num(x.wideGateS);
  if (g.kind === 'Mannloch') return num(x.posternS);
  return num(rules.gateS);
}

export function gateKindLabel(g: Gate): string {
  return g.kind ?? 'Tor';
}

export function gatehouseCostS(gate: Gate, rules: RulePrices, variants: RuleVariants): number {
  if (!gate.gatehouse) return 0;
  const floors = Math.floor(num(gate.gatehouse.floors));
  if (floors <= 0) return 0;
  const price = num(rules.gatehouseS[gate.gatehouse.material]);
  if (variants.gatehouse === 'textBaseIncludesFirstUpper') {
    return price * (1 + Math.max(0, floors - 2));
  }
  return price * floors;
}

/** Preis je Schritt der automatischen Umfriedung */
export function enclosurePricePerStepS(p: Project): number {
  const e = p.infrastructure.enclosure;
  const r = p.rules;
  const x = ext(r);
  if (e.type === 'Palisade') return num(r.palisadeS);
  if (e.type === 'Holzwall') return num(x.holzwallS) + (e.chambers ? num(x.holzwallChambersS) : 0);
  if (e.type === 'Wehrmauer')
    return (
      num(r.wallS) +
      Math.floor(num(e.additionalHeightLevels)) * num(r.wallExtraHeightS) +
      num(e.additionalThickness) * num(r.wallExtraThicknessS)
    );
  if (e.type === 'Wehrmauer massiv') {
    const t = 1 + num(e.additionalThickness);
    return t * (num(x.massiveWallS) + Math.floor(num(e.additionalHeightLevels)) * num(x.massiveWallExtraHeightS));
  }
  return 0;
}

/** Zinnen sind nur auf Holzwall und Wehrmauern möglich (R&S S. 184) */
export function crenellationAllowed(type: string): boolean {
  return type === 'Holzwall' || type === 'Wehrmauer' || type === 'Wehrmauer massiv';
}

export function landPricePerAreaS(p: Project): number {
  const custom = p.site.customPricePerAreaS;
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0) return custom;
  const range = p.rules.landRangeS[p.site.landType] ?? [0, 0];
  const pos = Math.min(1, Math.max(0, Number.isFinite(p.site.pricePosition) ? p.site.pricePosition : 0));
  return num(range[0]) + pos * (num(range[1]) - num(range[0]));
}

export interface LandSummary {
  siteArea: number;
  additionalArea: number;
  purchasedReserveArea: number;
  purchasedParcelArea: number;
  purchasedArea: number;
  pricePerAreaS: number;
}

/**
 * Erworbene Fläche: Kastellgrundstück + Zusatzfläche + erworbene Reserven + erworbene Parzellen,
 * soweit diese nicht bereits in Kastell oder erworbenen Reserven liegen (keine Doppelzählung).
 */
export function landSummary(p: Project): LandSummary {
  const site = siteRect(p.site);
  const siteArea = rectArea(site);
  const purchasedReserves: Zone[] = p.zones.filter((z) => z.kind === 'reserve' && z.purchased);
  const reserveRects = purchasedReserves.map((z) => ({ x: z.x, y: z.y, width: z.width, depth: z.depth }));
  const covered = [site, ...reserveRects];
  const purchasedReserveArea = unionArea(covered) - siteArea;
  const parcels: Parcel[] = p.parcels.filter((pa) => pa.purchased);
  const all = unionArea([...covered, ...parcels]);
  const purchasedParcelArea = all - unionArea(covered);
  const additionalArea = num(p.site.additionalLandArea);
  return {
    siteArea,
    additionalArea,
    purchasedReserveArea,
    purchasedParcelArea,
    purchasedArea: siteArea + additionalArea + purchasedReserveArea + purchasedParcelArea,
    pricePerAreaS: landPricePerAreaS(p),
  };
}

export type CostGroup = 'Gebäude' | 'Infrastruktur' | 'Grundstück';

export interface CostLine {
  id: string;
  group: CostGroup;
  category: string;
  label: string;
  refId?: string;
  phase: string;
  status: 'geplant' | 'bestehend';
  quantity: number;
  unit: string;
  unitPriceS: number;
  amountS: number;
  source: string;
  /**
   * Was sich an dieser Position direkt bearbeiten lässt: key = Objekt-ID oder 'enclosure' / 'land' /
   * 'infra-extras'; status 'full' inkl. „abgewählt“, 'basic' nur geplant/bestehend, false = nicht änderbar.
   */
  edit?: { key: string; status: 'full' | 'basic' | false };
}

/** Ist ein Gebäude eine kostenwirksame Instanz? (Vorlagen und abgewählte Gebäude zählen nicht) */
export function isActive(status: string): status is 'geplant' | 'bestehend' {
  return status === 'geplant' || status === 'bestehend';
}

/**
 * Zentrale, einzige Quelle aller Kostenpositionen. Sämtliche Summen (gesamt, je Phase, je Status,
 * je Gruppe) werden aus dieser Liste abgeleitet.
 */
export function costLines(p: Project): CostLine[] {
  const lines: CostLine[] = [];
  const r = p.rules;
  const v = p.variants;
  const defaultPhase = p.phases[0]?.name ?? UNDEFINED_PHASE;

  const disc = lordDiscount(p);
  const discFactor = 1 - disc;
  const discNote = disc > 0 ? ` · ${p.lordship === 'grundherr' ? 'Grundherr' : 'Lehnsmann'} −${Math.round(disc * 100)} %` : '';
  const firstInfra = lines.length;

  for (const b of p.buildings) {
    if (!isActive(b.status)) continue;
    const c = buildingCost(b, r, v, disc);
    lines.push({
      id: `b-${b.id}`,
      group: 'Gebäude',
      category: b.category,
      label: b.name,
      refId: b.id,
      edit: { key: b.id, status: 'full' },
      phase: b.phase || defaultPhase,
      status: b.status,
      quantity: c.totalArea,
      unit: 'Rechtschritt',
      unitPriceS: c.totalArea > 0 ? c.totalS / c.totalArea : 0,
      amountS: c.totalS,
      source: `S. 123–125${b.outbuilding && !b.fortified ? ' · Nebengebäude R&S S. 182' : ''}${b.motte ? ' · Motte R&S S. 185' : ''}${discNote}`,
    });
  }
  const infraStart = lines.length;
  void firstInfra;

  const inf = p.infrastructure;
  const enc = inf.enclosure;
  const encPhase = enc.phase || defaultPhase;
  const encStatus = enc.status === 'bestehend' ? 'bestehend' : 'geplant';
  const encActive = isActive(enc.status);
  const enclosed = enc.type !== 'Keine' && encActive;
  const geo = enclosureGeometry(enclosureFrame(p), inf.gates);
  const xr = ext(r);
  if (enclosed) {
    const price = enclosurePricePerStepS(p);
    lines.push({
      id: 'enclosure',
      edit: { key: 'enclosure', status: 'full' },
      group: 'Infrastruktur',
      category: enc.type,
      label: `${enc.type}${enc.type === 'Holzwall' && enc.chambers ? ' (Kammern)' : ''} (Umfang ${fmtPlain(geo.perimeter)} − Tore ${fmtPlain(geo.openings)} Schritt)`,
      phase: encPhase,
      status: encStatus,
      quantity: geo.length,
      unit: 'Schritt',
      unitPriceS: price,
      amountS: geo.length * price,
      source: enc.type === 'Holzwall' || enc.type === 'Wehrmauer massiv' ? 'R&S S. 183' : 'S. 124–125',
    });
    const cren = enc.crenellation ?? 'keine';
    if (cren !== 'keine' && crenellationAllowed(enc.type)) {
      const cp = num(xr.crenellationS[cren]);
      lines.push({
        id: 'enclosure-crenellation',
        edit: { key: 'enclosure', status: 'full' },
        group: 'Infrastruktur',
        category: 'Zinnenwehr',
        label: `Zinnenwehr (${cren})`,
        phase: encPhase,
        status: encStatus,
        quantity: geo.length,
        unit: 'Schritt',
        unitPriceS: cp,
        amountS: geo.length * cp,
        source: 'R&S S. 184',
      });
      if (enc.hoarding && cren === 'Stein') {
        lines.push({
          id: 'enclosure-hoarding',
          edit: { key: 'enclosure', status: 'full' },
          group: 'Infrastruktur',
          category: 'Schanzkleid',
          label: 'Schanzkleid',
          phase: encPhase,
          status: encStatus,
          quantity: geo.length,
          unit: 'Schritt',
          unitPriceS: num(xr.hoardingS),
          amountS: geo.length * num(xr.hoardingS),
          source: 'R&S S. 184–185',
        });
      }
    }
    for (const g of inf.gates) {
      const gp = gatePriceS(g, r);
      const wide = g.kind === 'Breites Tor';
      lines.push({
        id: `gate-${g.id}`,
        group: 'Infrastruktur',
        category: gateKindLabel(g),
        label: `${gateKindLabel(g)} ${sideLabel(g.side)}`,
        refId: g.id,
        edit: { key: g.id, status: false },
        phase: g.phase || encPhase,
        status: encStatus,
        quantity: 1,
        unit: 'Stück',
        unitPriceS: gp,
        amountS: gp,
        source: g.kind && g.kind !== 'Tor' ? 'R&S S. 184' : 'S. 125',
      });
      if (g.drawbridge && g.kind !== 'Mannloch') {
        const dp = num(wide ? xr.drawbridgeS.wide : xr.drawbridgeS.normal);
        lines.push({
          id: `drawbridge-${g.id}`,
          group: 'Infrastruktur',
          category: 'Zugbrücke',
          label: `Zugbrücke ${sideLabel(g.side)}`,
          refId: g.id,
          edit: { key: g.id, status: false },
          phase: g.phase || encPhase,
          status: encStatus,
          quantity: 1,
          unit: 'Stück',
          unitPriceS: dp,
          amountS: dp,
          source: 'R&S S. 184',
        });
      }
      if (g.gatehouse && num(g.gatehouse.floors) > 0) {
        const gh = gatehouseCostS(g, r, v);
        lines.push({
          id: `gatehouse-${g.id}`,
          group: 'Infrastruktur',
          category: 'Torhaus',
          label: `Torhaus ${sideLabel(g.side)} (${g.gatehouse.material}, ${g.gatehouse.floors} Geschosse)`,
          refId: g.id,
          edit: { key: g.id, status: false },
          phase: g.phase || encPhase,
          status: encStatus,
          quantity: num(g.gatehouse.floors),
          unit: 'Stockwerke',
          unitPriceS: num(g.gatehouse.floors) > 0 ? gh / num(g.gatehouse.floors) : 0,
          amountS: gh,
          source: 'S. 124–125',
        });
        if (g.portcullis && g.kind !== 'Mannloch') {
          const pp = num(wide ? xr.portcullisS.wide : xr.portcullisS.normal);
          lines.push({
            id: `portcullis-${g.id}`,
            group: 'Infrastruktur',
            category: 'Fallgatter',
            label: `Fallgatter ${sideLabel(g.side)}`,
            refId: g.id,
            edit: { key: g.id, status: false },
            phase: g.phase || encPhase,
            status: encStatus,
            quantity: 1,
            unit: 'Stück',
            unitPriceS: pp,
            amountS: pp,
            source: 'R&S S. 184',
          });
        }
      }
    }
  }

  // Erdwall und Graben (auch ohne Mauer möglich), Wassergraben als Verbindungsgraben
  const ew = enc.earthwork;
  if (ew?.enabled && encActive && num(ew.height) > 0) {
    const h = num(ew.height);
    const per = h * h * num(xr.earthworkS) + (ew.stakes ? num(xr.ditchStakesS) : 0);
    lines.push({
      id: 'earthwork',
      edit: { key: 'enclosure', status: 'full' },
      group: 'Infrastruktur',
      category: 'Erdwall und Graben',
      label: `Erdwall und Graben (${fmtPlain(h)} Schritt${ew.stakes ? ', mit Spitzpfählen' : ''})`,
      phase: encPhase,
      status: encStatus,
      quantity: geo.perimeter,
      unit: 'Schritt',
      unitPriceS: per,
      amountS: geo.perimeter * per,
      source: 'R&S S. 183',
    });
    if (num(ew.waterLinkLength) > 0) {
      const wp = h * h * num(xr.earthworkS);
      lines.push({
        id: 'moat-link',
        edit: { key: 'enclosure', status: 'full' },
        group: 'Infrastruktur',
        category: 'Wassergraben',
        label: `Wassergraben: Verbindung zum Gewässer (${fmtPlain(num(ew.waterLinkLength))} Schritt)`,
        phase: encPhase,
        status: encStatus,
        quantity: num(ew.waterLinkLength),
        unit: 'Schritt',
        unitPriceS: wp,
        amountS: num(ew.waterLinkLength) * wp,
        source: 'R&S S. 183',
      });
    }
  }

  for (const t of inf.turrets ?? []) {
    if (!isActive(t.status)) continue;
    const tp = num(xr.turretS[t.material]);
    lines.push({
      id: `turret-${t.id}`,
      group: 'Infrastruktur',
      category: 'Türmchen',
      label: `${t.name} (${t.material})`,
      refId: t.id,
      edit: { key: t.id, status: 'full' },
      phase: t.phase || defaultPhase,
      status: t.status,
      quantity: 1,
      unit: 'Stück',
      unitPriceS: tp,
      amountS: tp,
      source: 'R&S S. 184',
    });
  }

  for (const w of inf.wells) {
    if (!isActive(w.status)) continue;
    const price = num(w.priceS) * (num(w.terrainFactor) || 1);
    lines.push({
      id: `well-${w.id}`,
      group: 'Infrastruktur',
      category: w.kind,
      label: w.name,
      refId: w.id,
      edit: { key: w.id, status: 'full' },
      phase: w.phase || defaultPhase,
      status: w.status,
      quantity: 1,
      unit: 'Stück',
      unitPriceS: price,
      amountS: price,
      source: 'S. 124',
    });
  }

  // Pflaster: Flächenunion, damit überlappende Pflasterflächen nicht doppelt zählen (je Phase/Status getrennt).
  const pavPrice = pavingPriceS(r, v);
  const counted: { x: number; y: number; width: number; depth: number }[] = [];
  for (const pv of inf.paving) {
    if (!isActive(pv.status)) continue;
    const before = unionArea(counted);
    counted.push(pv);
    const area = unionArea(counted) - before;
    lines.push({
      id: `paving-${pv.id}`,
      group: 'Infrastruktur',
      category: 'Pflaster',
      label: pv.name,
      refId: pv.id,
      edit: { key: pv.id, status: 'full' },
      phase: pv.phase || defaultPhase,
      status: pv.status,
      quantity: area,
      unit: 'Rechtschritt',
      unitPriceS: pavPrice,
      amountS: area * pavPrice,
      source: 'S. 124–125',
    });
  }

  // Befestigte Straßen: gleiche Flächenunion wie Pflaster, Überlappungen zählen nur einmal
  for (const rd of p.roads) {
    const surface = rd.surface ?? 'unbefestigt';
    if (surface === 'unbefestigt' || !isActive(rd.status ?? 'geplant')) continue;
    const before = unionArea(counted);
    counted.push(rd);
    const area = unionArea(counted) - before;
    const price = surface === 'gepflastert' ? pavPrice : num(rd.priceS);
    lines.push({
      id: `road-${rd.id}`,
      group: 'Infrastruktur',
      category: surface === 'gepflastert' ? 'Pflaster' : 'Straßenbelag',
      label: `${rd.name} (${surface === 'gepflastert' ? 'gepflastert' : rd.surfaceLabel?.trim() || 'eigener Belag'})`,
      refId: rd.id,
      edit: { key: rd.id, status: 'full' },
      phase: rd.phase || defaultPhase,
      status: rd.status === 'bestehend' ? 'bestehend' : 'geplant',
      quantity: area,
      unit: 'Rechtschritt',
      unitPriceS: price,
      amountS: area * price,
      source: surface === 'gepflastert' ? 'S. 124–125' : 'Planungsannahme',
    });
  }

  for (const cw of inf.courtyardWalls) {
    if (!isActive(cw.status)) continue;
    const len = polylineLength(cw.points);
    lines.push({
      id: `cwall-${cw.id}`,
      group: 'Infrastruktur',
      category: 'Hofmauer',
      label: cw.name,
      refId: cw.id,
      edit: { key: cw.id, status: 'full' },
      phase: cw.phase || defaultPhase,
      status: cw.status,
      quantity: len,
      unit: 'Schritt',
      unitPriceS: num(r.courtyardWallS),
      amountS: len * num(r.courtyardWallS),
      source: 'S. 124',
    });
  }

  for (const sw of inf.sewerSegments) {
    if (!isActive(sw.status)) continue;
    const len = polylineLength(sw.points);
    const secret = sw.kind === 'Geheimgang';
    const price =
      sw.customPriceS !== undefined ? num(sw.customPriceS) : num(secret ? xr.secretPassageS[sw.ground] : r.sewerS[sw.ground]);
    lines.push({
      id: `sewer-${sw.id}`,
      group: 'Infrastruktur',
      category: secret ? 'Geheimgang' : 'Kanal',
      label: sw.name,
      refId: sw.id,
      edit: { key: sw.id, status: 'full' },
      phase: sw.phase || defaultPhase,
      status: sw.status,
      quantity: len,
      unit: 'Schritt',
      unitPriceS: price,
      amountS: len * price,
      source: secret ? 'R&S S. 185' : 'S. 124',
    });
  }

  // Ersparnis als Grundherr/Lehnsmann auf alle Infrastruktur-Baukosten (manuelle Zusatzkosten ausgenommen)
  if (disc > 0) {
    for (const l of lines.slice(infraStart)) {
      l.amountS *= discFactor;
      l.unitPriceS *= discFactor;
      l.source += discNote;
    }
  }

  if (num(inf.extrasD) > 0) {
    lines.push({
      id: 'infra-extras',
      group: 'Infrastruktur',
      category: 'Sonstiges',
      label: 'Weitere Infrastruktur (manuell)',
      edit: { key: 'infra-extras', status: false },
      phase: inf.extrasPhase || defaultPhase,
      status: 'geplant',
      quantity: 1,
      unit: 'pauschal',
      unitPriceS: dToS(num(inf.extrasD), r),
      amountS: dToS(num(inf.extrasD), r),
      source: 'Planungsannahme',
    });
  }

  const land = landSummary(p);
  const landPhase = p.site.phase || defaultPhase;
  const landStatus = landBought(p) ? 'bestehend' : 'geplant';
  const landEdit = { key: 'land', status: 'basic' as const };
  lines.push({
    id: 'land',
    group: 'Grundstück',
    category: 'Boden',
    label: `Grund (${p.site.landType})`,
    edit: landEdit,
    phase: landPhase,
    status: landStatus,
    quantity: land.purchasedArea,
    unit: 'Rechtschritt',
    unitPriceS: land.pricePerAreaS,
    amountS: land.purchasedArea * land.pricePerAreaS,
    source: 'S. 121–124',
  });
  if (num(p.site.acquisitionExtrasD) > 0) {
    lines.push({
      id: 'land-extras',
      group: 'Grundstück',
      category: 'Erwerbsnebenkosten',
      label: 'Geschenke / Erwerbsnebenkosten',
      edit: landEdit,
      phase: landPhase,
      status: landStatus,
      quantity: 1,
      unit: 'pauschal',
      unitPriceS: dToS(num(p.site.acquisitionExtrasD), r),
      amountS: dToS(num(p.site.acquisitionExtrasD), r),
      source: 'S. 121',
    });
  }
  if (p.site.bribes && land.purchasedArea * land.pricePerAreaS > 0) {
    const f = num(xr.bribeFactor);
    lines.push({
      id: 'land-bribes',
      group: 'Grundstück',
      category: 'Bestechungen',
      label: `Bestechungen / Geschenke (${fmtPlain(f * 100)} % des Bodenpreises)`,
      edit: landEdit,
      phase: landPhase,
      status: landStatus,
      quantity: land.purchasedArea,
      unit: 'Rechtschritt',
      unitPriceS: land.pricePerAreaS * f,
      amountS: land.purchasedArea * land.pricePerAreaS * f,
      source: 'R&S S. 178',
    });
  }
  if (p.site.citizenship.enabled && num(p.site.citizenship.townInhabitants) > 0) {
    const s = num(p.site.citizenship.townInhabitants) / (num(r.hellerPerSilver) || 10);
    lines.push({
      id: 'citizenship',
      group: 'Grundstück',
      category: 'Bürgerrecht',
      label: `Bürgerrecht (1 H je Einwohner, ${p.site.citizenship.townInhabitants} Einw.)`,
      edit: landEdit,
      phase: landPhase,
      status: landStatus,
      quantity: num(p.site.citizenship.townInhabitants),
      unit: 'Einwohner',
      unitPriceS: 1 / (num(r.hellerPerSilver) || 10),
      amountS: s,
      source: 'S. 122',
    });
  }
  return lines;
}

export interface CostSummary {
  buildingsD: number;
  infrastructureD: number;
  landD: number;
  totalD: number;
  reserveD: number;
  budgetD: number;
  existingD: number;
  plannedD: number;
  byCategoryD: Record<string, number>;
  byPhase: PhaseSummary[];
  /** als bezahlt markierte Kostenpositionen (höchstens bis zu ihrem Betrag) */
  paidLinesD: number;
  /** weitere Zahlungen je Bauphase (Reiter Bauphasen) */
  extraPaidD: number;
  /** bereits bezahlt gesamt = Positionen + weitere Zahlungen */
  paidD: number;
  /** noch zu zahlen (ohne Reserve) */
  openD: number;
  /** noch zu zahlen inkl. Reserve */
  openBudgetD: number;
}

export interface PhaseSummary {
  phase: string;
  buildingsD: number;
  infrastructureD: number;
  landD: number;
  totalD: number;
  /** Phasenkosten inkl. anteiliger Kostenreserve (gleicher Prozentsatz wie gesamt) */
  withReserveD: number;
  existingD: number;
  plannedD: number;
  cumulativeD: number;
  /** bezahlt gesamt in dieser Phase (markierte Positionen + weitere Zahlungen) */
  paidD: number;
  paidLinesD: number;
  extraPaidD: number;
  openD: number;
}

/** Ist der Grund bereits gekauft? */
export function landBought(p: Project): boolean {
  return p.site.status === 'gekauft' || p.site.status === 'bestehend';
}

/** Grunderwerb, Nebenkosten und Bürgerrecht gelten als bezahlt, sobald der Grund gekauft ist */
export function autoPaid(p: Project, l: CostLine): boolean {
  return l.edit?.key === 'land' && landBought(p);
}

/** Bezahlter Betrag einer Kostenposition in Dukaten (begrenzt auf ihren aktuellen Betrag) */
export function linePaidD(p: Project, l: CostLine): number {
  if (autoPaid(p, l)) return sToD(l.amountS, p.rules);
  const paid = num(p.payments?.[l.id] ?? 0);
  return Math.max(0, Math.min(paid, sToD(l.amountS, p.rules)));
}

/** Zahlungsstand einer Kostenposition */
export function paymentState(p: Project, l: CostLine): 'bezahlt' | 'teilweise' | 'offen' {
  if (autoPaid(p, l)) return 'bezahlt';
  const amount = sToD(l.amountS, p.rules);
  const paid = num(p.payments?.[l.id] ?? 0);
  if (paid <= 0) return 'offen';
  return paid >= amount - 0.005 ? 'bezahlt' : 'teilweise';
}

export function summarize(p: Project, lines: CostLine[] = costLines(p)): CostSummary {
  const r = p.rules;
  const sum = (f: (l: CostLine) => boolean) => sToD(lines.filter(f).reduce((s, l) => s + l.amountS, 0), r);
  const buildingsD = sum((l) => l.group === 'Gebäude');
  const infrastructureD = sum((l) => l.group === 'Infrastruktur');
  const landD = sum((l) => l.group === 'Grundstück');
  const totalD = buildingsD + infrastructureD + landD;
  const reserveFraction = Number.isFinite(p.reserveFraction) && p.reserveFraction > 0 ? p.reserveFraction : 0;
  const reserveD = totalD * reserveFraction;
  const byCategoryD: Record<string, number> = {};
  for (const l of lines) byCategoryD[l.category] = (byCategoryD[l.category] ?? 0) + sToD(l.amountS, r);
  const phaseNames = [...p.phases.map((ph) => ph.name)];
  for (const l of lines) if (!phaseNames.includes(l.phase)) phaseNames.push(l.phase);
  let cumulative = 0;
  const paidOf = (f: (l: CostLine) => boolean) => lines.filter(f).reduce((s, l) => s + linePaidD(p, l), 0);
  const byPhase = phaseNames.map((phase) => {
    const totalPhaseD = sum((l) => l.phase === phase);
    cumulative += totalPhaseD;
    const paidLinesD = paidOf((l) => l.phase === phase);
    const extraPaidD = num(p.phases.find((ph) => ph.name === phase)?.paidD);
    return {
      phase,
      buildingsD: sum((l) => l.phase === phase && l.group === 'Gebäude'),
      infrastructureD: sum((l) => l.phase === phase && l.group === 'Infrastruktur'),
      landD: sum((l) => l.phase === phase && l.group === 'Grundstück'),
      totalD: totalPhaseD,
      withReserveD: totalPhaseD * (1 + reserveFraction),
      existingD: sum((l) => l.phase === phase && l.status === 'bestehend'),
      plannedD: sum((l) => l.phase === phase && l.status === 'geplant'),
      cumulativeD: cumulative,
      paidD: paidLinesD + extraPaidD,
      paidLinesD,
      extraPaidD,
      openD: Math.max(0, totalPhaseD - paidLinesD - extraPaidD),
    };
  });
  const paidLinesD = paidOf(() => true);
  const extraPaidD = byPhase.reduce((s, x) => s + x.extraPaidD, 0);
  const paidD = paidLinesD + extraPaidD;
  return {
    buildingsD,
    infrastructureD,
    landD,
    totalD,
    reserveD,
    budgetD: totalD + reserveD,
    existingD: sum((l) => l.status === 'bestehend'),
    plannedD: sum((l) => l.status === 'geplant'),
    byCategoryD,
    byPhase,
    paidLinesD,
    extraPaidD,
    paidD,
    openD: Math.max(0, totalD - paidD),
    openBudgetD: Math.max(0, totalD + reserveD - paidD),
  };
}

export function sideLabel(side: string): string {
  return ({ north: 'Nord', south: 'Süd', west: 'West', east: 'Ost' } as Record<string, string>)[side] ?? side;
}

function fmtPlain(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',');
}

/** Für Prüfzwecke: Gebäude, das vollständig auf erworbenem Grund liegt? */
export function onPurchasedLand(p: Project, rect: { x: number; y: number; width: number; depth: number }): boolean {
  const areas = [
    siteRect(p.site),
    ...p.zones.filter((z) => z.kind === 'reserve' && z.purchased),
    ...p.parcels.filter((pa) => pa.purchased),
  ];
  if (areas.some((a) => rectInside(rect, a))) return true;
  // Vereinigung prüfen: Rechteckfläche vollständig durch erworbene Flächen gedeckt
  const parts = areas.map((a) => intersection(a, rect)).filter((x): x is NonNullable<typeof x> => x !== null);
  return Math.abs(unionArea(parts) - rectArea(rect)) < 1e-6;
}
