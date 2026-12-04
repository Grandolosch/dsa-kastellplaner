import type { Household, HousingStandards, Project, Rank } from '../domain/types';
import { isActive, num } from '../rules/costs';

/**
 * Bevölkerung und Wohnraum. Alle Wohnstandards sind Planungsannahmen (keine DSA-Regel).
 * Truppenmitglieder werden nie doppelt gezählt: Ein Haushalt mit zwei Truppenmitgliedern
 * erhöht die Truppenstärke nicht, Angehörige zählen nur, wenn sie nicht selbst in der Truppe sind.
 */

export function householdSize(h: Household): number {
  return num(h.troopMembers) + num(h.partners) + num(h.children) + num(h.others);
}

export function rankLabel(rank: Rank): string {
  return { soldier: 'Söldner', weibel: 'Weibel', captain: 'Hauptmann', civil: 'Zivil' }[rank];
}

/** Wohnraumbedarf (Rechtschritt) eines Haushalts. Die Haushaltsgröße übersteuert den Rang. */
export function housingNeed(h: Household, s: HousingStandards): { area: number; label: string } {
  const size = householdSize(h);
  const familyArea = (): { area: number; label: string } => {
    if (size >= s.veryLargeFamilyFrom) return { area: s.veryLargeFamily, label: 'sehr große Familie' };
    if (size >= s.largeFamilyFrom) return { area: s.largeFamily, label: 'große Familie' };
    if (size >= s.smallFamilyFrom) return { area: s.smallFamily, label: 'kleine Familie' };
    if (size >= 2) return { area: s.couple, label: 'Paar' };
    return { area: s.soldierSingleHouse, label: 'Einzelhaus' };
  };
  switch (h.rank) {
    case 'soldier':
      if (h.housing === 'kaserne') return { area: 0, label: 'Gemeinschaftsstube' };
      return familyArea();
    case 'weibel':
      if (h.housing === 'kaserne') return { area: s.weibelRoom, label: 'Weibelzimmer' };
      if (size >= s.largeFamilyFrom) {
        const f = familyArea();
        return f.area > s.weibelLargeFamily ? f : { area: s.weibelLargeFamily, label: 'Weibel größere Familie' };
      }
      return { area: s.weibelFamily, label: 'Weibel Familie' };
    case 'captain':
      if (h.housing === 'dienstwohnung') return { area: s.captainQuarters, label: 'Dienstwohnung' };
      if (h.housing === 'kaserne') return { area: s.captainQuarters, label: 'Dienstwohnung' };
      return size >= s.veryLargeFamilyFrom
        ? { area: Math.max(s.captainFamilyHouse, s.veryLargeFamily), label: 'Hauptmann Familienhaus (groß)' }
        : { area: s.captainFamilyHouse, label: 'Hauptmann Familienhaus' };
    case 'civil':
      return familyArea();
  }
}

export interface PopulationSummary {
  troopsTotal: number;
  /** Truppenmitglieder, die in erfassten Haushalten wohnen (nach Rang) */
  inHouseholds: Record<Rank, number>;
  relatives: number;
  civilians: number;
  totalInhabitants: number;
  capacity: { soldiers: number; weibel: number; captains: number };
  barrackResidents: { soldiers: number; weibel: number; total: number };
  quartersUsedByCaptains: number;
  freeBeds: { soldiers: number; weibel: number; captains: number };
  vicusHouseholds: number;
  vicusHousesNeeded: number;
  vicusHousesAssigned: number;
  vicusHousesMissing: number;
  vicusAreaNeeded: number;
  familyStatusKnown: boolean;
  householdsRecorded: boolean;
  warnings: string[];
}

export function populationSummary(p: Project): PopulationSummary {
  const t = p.troops;
  const troopsTotal = num(t.soldiers) + num(t.weibel) + num(t.captains);
  const inHouseholds: Record<Rank, number> = { soldier: 0, weibel: 0, captain: 0, civil: 0 };
  let relatives = 0;
  let vicusHouseholds = 0;
  let vicusAreaNeeded = 0;
  const warnings: string[] = [];
  for (const h of p.households) {
    const c = num(h.count);
    const members = h.rank === 'civil' ? 0 : num(h.troopMembers) * c;
    inHouseholds[h.rank] += members;
    relatives += c * (num(h.partners) + num(h.children) + num(h.others)) + (h.rank === 'civil' ? c * num(h.troopMembers) : 0);
    if (h.housing === 'vicus') {
      vicusHouseholds += c;
      vicusAreaNeeded += c * housingNeed(h, p.housingStandards).area;
    }
  }
  // Kapazität aus aktiven Gebäuden
  const capacity = { soldiers: 0, weibel: 0, captains: 0 };
  for (const b of p.buildings) {
    if (!isActive(b.status)) continue;
    capacity.soldiers += num(b.capacity.soldiers);
    capacity.weibel += num(b.capacity.weibel);
    capacity.captains += num(b.capacity.captains);
  }
  const vicusMembers = (rank: Rank) =>
    p.households
      .filter((h) => h.rank === rank && h.housing === 'vicus')
      .reduce((s, h) => s + num(h.count) * num(h.troopMembers), 0);
  const soldiersInBarracks = Math.max(0, num(t.soldiers) - vicusMembers('soldier'));
  const weibelInBarracks = Math.max(0, num(t.weibel) - vicusMembers('weibel'));
  const captainsUsingQuarters = Math.max(0, num(t.captains) - vicusMembers('captain'));

  for (const rank of ['soldier', 'weibel', 'captain'] as Rank[]) {
    const max = rank === 'soldier' ? t.soldiers : rank === 'weibel' ? t.weibel : t.captains;
    if (inHouseholds[rank] > num(max))
      warnings.push(
        `Mehr ${rankLabel(rank)} in Haushalten erfasst (${inHouseholds[rank]}) als Truppenstärke (${max}).`,
      );
  }
  if (soldiersInBarracks > capacity.soldiers)
    warnings.push(`Zu wenig Mannschaftsplätze: ${soldiersInBarracks} Söldner, ${capacity.soldiers} Plätze.`);
  if (weibelInBarracks > capacity.weibel)
    warnings.push(`Zu wenig Weibelzimmer: ${weibelInBarracks} Weibel, ${capacity.weibel} Zimmer.`);
  if (captainsUsingQuarters > capacity.captains)
    warnings.push(`Zu wenig Dienstwohnungen: ${captainsUsingQuarters} Hauptleute, ${capacity.captains} Wohnungen.`);

  // Haushalte mit count > 1: zugeordnete Häuser je Haushalt zählen
  let vicusHousesAssigned = 0;
  for (const h of p.households) {
    if (h.housing !== 'vicus') continue;
    const houses = p.buildings.filter((b) => isActive(b.status) && b.householdId === h.id && !b.parentId).length;
    vicusHousesAssigned += Math.min(houses, num(h.count));
  }
  const civilians = num(p.civilians);
  return {
    troopsTotal,
    inHouseholds,
    relatives,
    civilians,
    totalInhabitants: troopsTotal + relatives + civilians,
    capacity,
    barrackResidents: { soldiers: soldiersInBarracks, weibel: weibelInBarracks, total: soldiersInBarracks + weibelInBarracks },
    quartersUsedByCaptains: captainsUsingQuarters,
    freeBeds: {
      soldiers: capacity.soldiers - soldiersInBarracks,
      weibel: capacity.weibel - weibelInBarracks,
      captains: capacity.captains - captainsUsingQuarters,
    },
    vicusHouseholds,
    vicusHousesNeeded: vicusHouseholds,
    vicusHousesAssigned,
    vicusHousesMissing: Math.max(0, vicusHouseholds - vicusHousesAssigned),
    vicusAreaNeeded,
    familyStatusKnown: p.familyStatusKnown,
    householdsRecorded: p.households.length > 0,
    warnings,
  };
}

/** Passende Vorlage für einen Haushalt (nur Vorschlag – löst keine Kosten aus). */
export function suggestTemplateId(p: Project, h: Household): string | null {
  const need = housingNeed(h, p.housingStandards).area;
  if (need <= 0) return null;
  const candidates = p.templates
    .filter((t) => t.category === 'familienhaus')
    .map((t) => ({ t, area: t.width * t.depth }))
    .sort((a, b) => a.area - b.area);
  const prefer = (pred: (name: string) => boolean) =>
    candidates.find((c) => pred(c.t.name) && c.area >= need - 1e-9);
  const byRank =
    h.rank === 'captain'
      ? prefer((n) => n.startsWith('Hauptmann'))
      : h.rank === 'weibel'
        ? prefer((n) => n.startsWith('Weibel'))
        : prefer((n) => n.startsWith('Söldner'));
  return (byRank ?? candidates.find((c) => c.area >= need - 1e-9) ?? candidates[candidates.length - 1])?.t.id ?? null;
}
