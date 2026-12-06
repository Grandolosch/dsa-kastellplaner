import type { Building, Material, Project } from '../domain/types';
import {
  enclosureGeometry,
  footprintRect,
  gatehouseRect,
  intersection,
  pointInRect,
  rectArea,
  rectsOverlap,
  siteRect,
  unionArea,
  rectInside,
  enclosureFrame,
  EPS,
} from '../geometry/geometry';
import { crenellationAllowed, floorDims, groundArea, isActive, landSummary, num, onPurchasedLand, sideLabel, summarize } from './costs';
import { populationSummary } from '../population/population';

export type IssueLevel = 'fehler' | 'warnung' | 'hinweis';

export interface Issue {
  id: string;
  level: IssueLevel;
  message: string;
  refId?: string;
  source?: string;
}

const MASONRY: Material[] = ['Steinbau', 'Edler Steinbau'];

/** Tragregel S. 123: darf `upper` auf `lower` ruhen? */
export function canRestOn(upper: Material, lower: Material): boolean {
  switch (upper) {
    case 'Bretterbau':
    case 'Bohlenbau':
      return true;
    case 'Fachwerk':
      return lower === 'Fachwerk' || MASONRY.includes(lower) || lower === 'Schüttmauern' || lower === 'Zwergenguss';
    case 'Lehmbau':
      return lower === 'Lehmbau' || MASONRY.includes(lower) || lower === 'Schüttmauern' || lower === 'Zwergenguss';
    case 'Steinbau':
    case 'Edler Steinbau':
      return MASONRY.includes(lower) || lower === 'Zwergenguss';
    // R&S S. 182: Schüttwerk nur auf Schüttwerk oder (gleich dickem) Mauerwerk, Gussstein nur auf Gussstein
    case 'Schüttmauern':
      return lower === 'Schüttmauern' || MASONRY.includes(lower);
    case 'Zwergenguss':
      return lower === 'Zwergenguss';
  }
}

export function buildingIssues(b: Building, _p?: Project): Issue[] {
  const out: Issue[] = [];
  const add = (level: IssueLevel, key: string, message: string, source?: string) =>
    out.push({ id: `${b.id}-${key}`, level, message: `${b.name}: ${message}`, refId: b.id, source });

  const numericFields: [string, number][] = [
    ['Breite', b.width],
    ['Tiefe', b.depth],
    ['Möbelanteil', b.furnitureFactor],
    ['Kellerfläche', b.basement.area],
    ['Hypokaustum', b.hypocaustArea],
    ['Sonstige Kosten', b.extrasD],
  ];
  for (const [label, v] of numericFields) {
    if (!Number.isFinite(v)) add('fehler', `nan-${label}`, `${label} ist keine gültige Zahl (wird als 0 gerechnet).`);
    else if (v < 0) add('fehler', `neg-${label}`, `${label} ist negativ (wird als 0 gerechnet).`);
  }
  if (!(b.width > 0) || !(b.depth > 0)) add('fehler', 'size', 'Grundfläche ist 0 – Breite und Tiefe müssen > 0 sein.');
  for (const w of b.windows)
    if (!(w.count >= 0) || !(w.areaEach >= 0)) add('fehler', 'win', 'Ungültige Fensterangabe (negativ oder keine Zahl).');

  // Tragregeln je benachbarter Geschosspaarung
  for (let i = 1; i < b.floors.length; i++) {
    const lower = b.floors[i - 1].material;
    const upper = b.floors[i].material;
    if (!canRestOn(upper, lower))
      add('warnung', `stack-${i}`, `${upper} (Geschoss ${i + 1}) darf laut Regel nicht auf ${lower} ruhen.`, 'S. 123');
    const lowerDims = floorDims(b, i - 1);
    const upperDims = floorDims(b, i);
    if (upperDims.width * upperDims.depth > lowerDims.width * lowerDims.depth + 1e-9 ||
        upperDims.width > lowerDims.width + 1e-9 || upperDims.depth > lowerDims.depth + 1e-9)
      add('warnung', `overhang-${i}`, `Geschoss ${i + 1} ist größer als das tragende Geschoss darunter – Auskragung bitte bewusst prüfen.`);
  }
  const upperCount = b.floors.length - 1;
  const lehmUpper = b.floors.slice(1).filter((f) => f.material === 'Lehmbau').length;
  if (lehmUpper > 3) add('warnung', 'lehm', 'Ungebrannte Lehmziegel: ohne magische Hilfe höchstens drei Obergeschosse.', 'S. 123');
  if (b.floors.slice(1).some((f) => f.material === 'Bretterbau') && upperCount > 1)
    add('hinweis', 'bretter', 'Bretterbau: ohne Baumeister allenfalls ein Obergeschoss.', 'S. 123');
  if (b.unusual) add('hinweis', 'unusual', 'Regional unübliche Bauweise: Spielleitung muss sie zulassen; Baumeister nötig.', 'S. 123');
  if (b.floors.some((f) => f.material === 'Edler Steinbau'))
    add('hinweis', 'edel', 'Edler Steinbau: Preis „150 S bzw. 250 S und mehr“ – ggf. Regelpreis anpassen.', 'S. 123');
  // Ritterburgen & Spelunken
  if (b.fortified && b.floors.some((f) => f.material === 'Bretterbau'))
    add('warnung', 'bretter-wehr', 'Bretterbau ist für Befestigungen untauglich.', 'R&S S. 181');
  if (b.fortified && b.floors.some((f) => f.material === 'Edler Steinbau') && _p?.ruleBook === 'rus')
    add('hinweis', 'edel-wehr', 'Für befestigten edlen Steinbau nennt R&S keinen eigenen Preis – gerechnet: Grundpreis × Befestigungsfaktor.', 'R&S S. 182');
  if (b.outbuilding && b.fortified)
    add('hinweis', 'outb-fort', 'Als befestigt markiert – der Nachlass für unbefestigte Nebengebäude entfällt.', 'R&S S. 182');
  if (b.outbuilding && !b.fortified && b.floors.some((f) => f.material === 'Schüttmauern'))
    add('warnung', 'outb-schuett', 'Unbefestigte Nebengebäude: Schüttwerkmauern sind nicht wählbar.', 'R&S S. 182');
  if (b.floors.some((f) => f.material === 'Zwergenguss'))
    add('hinweis', 'guss', 'Zwergenguss: nur mit einem Zwergenbaumeister möglich; Preis „jenseits der 1.000 S, meist ein Vielfaches“.', 'R&S S. 182');
  if (b.motte) {
    if (b.floors.some((f) => !['Bretterbau', 'Bohlenbau', 'Fachwerk', 'Lehmbau'].includes(f.material)))
      add('warnung', 'motte-mat', 'Eine Motte trägt nur Holz-, Fachwerk- oder Lehmziegelbauten – Stein wäre zu schwer.', 'R&S S. 185');
    if (!(num(b.motte.height) > 0)) add('hinweis', 'motte-h', 'Motte ohne Höhe – es entstehen keine Kosten.', 'R&S S. 185');
  }

  const ga = groundArea(b);
  if (num(b.basement.area) > ga + 1e-9) add('warnung', 'basement', 'Kellerfläche größer als EG-Fläche.');
  if (num(b.hypocaustArea) > ga + 1e-9) add('warnung', 'hypo', 'Hypokaustum größer als EG-Fläche.');
  if (num(b.basement.area) + num(b.hypocaustArea) > ga + 1e-9)
    add('warnung', 'basement-hypo', 'Keller und Hypokaustum zusammen größer als EG – Hypokaustum nur dort, wo kein Keller darunter liegt.', 'S. 124');
  if (b.furnitureFactor !== 1 && b.furnitureFactor > 0 && Number.isFinite(b.furnitureFactor))
    add('hinweis', 'furn', `Möbelanteil ${Math.round(b.furnitureFactor * 100)} % ist eine Planungsoption (Regel: 100 %).`);
  if (b.basement.ground === 'fels' && b.basement.area > 0 && b.basement.customPriceS === undefined)
    add('hinweis', 'fels', 'Felskeller: „500 Taler und mehr“, ggf. unmöglich – individuellen Preis prüfen.', 'S. 124');
  return out;
}

export function projectIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const site = siteRect(p.site);
  const active = p.buildings.filter((b) => isActive(b.status));

  for (const b of p.buildings) out.push(...buildingIssues(b, p));

  // Kollisionen
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    const ra = footprintRect(a);
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      const rb = footprintRect(b);
      if (!rectsOverlap(ra, rb)) continue;
      const related = a.parentId === b.id || b.parentId === a.id;
      const ov = intersection(ra, rb);
      out.push({
        id: `col-${a.id}-${b.id}`,
        level: 'warnung',
        message: related
          ? `${a.name} und ${b.name}: Anbau überschneidet das Elterngebäude um ${fmt(rectArea(ov!))} Rechtschritt – Fläche würde doppelt gezählt.`
          : `${a.name} überschneidet ${b.name} (${fmt(rectArea(ov!))} Rechtschritt).`,
        refId: a.id,
      });
    }
    // Straßen
    for (const road of p.roads) {
      if (rectsOverlap(ra, road))
        out.push({ id: `road-${a.id}-${road.id}`, level: 'warnung', message: `${a.name} überbaut Straße „${road.name}“.`, refId: a.id });
    }
    // Grenzen / erworbener Grund
    if (!rectInside(ra, site)) {
      if (!onPurchasedLand(p, ra)) {
        const inReserve = p.zones.some((z) => z.kind === 'reserve' && rectsOverlap(ra, z));
        out.push({
          id: `bounds-${a.id}`,
          level: 'warnung',
          message: inReserve
            ? `${a.name} steht auf nicht erworbenem Reservegrund.`
            : `${a.name} liegt (teilweise) außerhalb der Grundstücksgrenze.`,
          refId: a.id,
        });
      }
    }
    // Torhäuser
    if (p.infrastructure.enclosure.type !== 'Keine') {
      for (const g of p.infrastructure.gates) {
        if (g.gatehouse && rectsOverlap(ra, gatehouseRect(enclosureFrame(p), g)))
          out.push({ id: `gh-${a.id}-${g.id}`, level: 'warnung', message: `${a.name} überschneidet das Torhaus ${sideLabel(g.side)}.`, refId: a.id });
      }
    }
    if (a.parentId && !p.buildings.some((x) => x.id === a.parentId))
      out.push({ id: `orphan-${a.id}`, level: 'hinweis', message: `${a.name}: Elterngebäude existiert nicht mehr.`, refId: a.id });
  }

  // Infrastruktur
  const inf = p.infrastructure;
  const geo = enclosureGeometry(enclosureFrame(p), inf.gates);
  const ec = inf.enclosure.custom;
  if (inf.enclosure.type !== 'Keine' && ec && (ec.x < -EPS || ec.y < -EPS || ec.x + ec.width > p.site.width + EPS || ec.y + ec.depth > p.site.depth + EPS))
    out.push({ id: 'enc-outside', level: 'warnung', message: 'Die Umfriedung ragt über das Grundstück hinaus.' });
  for (const [g1, g2] of geo.overlappingGates)
    out.push({ id: `gateov-${g1}-${g2}`, level: 'fehler', message: 'Tore überschneiden sich – Öffnung wird nur einmal abgezogen.', refId: g1 });
  for (const g of geo.gatesOutside)
    out.push({ id: `gateout-${g}`, level: 'fehler', message: 'Tor ragt über die Seitenlänge hinaus.', refId: g });
  for (const g of inf.gates) {
    if (Math.abs(g.width - p.rules.gateStandardWidth) > 1e-9)
      out.push({ id: `gatew-${g.id}`, level: 'hinweis', message: `Tor ${sideLabel(g.side)}: Breite ${fmt(g.width)} Schritt weicht vom Standard (${p.rules.gateStandardWidth}) ab; Preis bleibt Regelpreis je Tor.`, refId: g.id, source: 'S. 125' });
  }
  for (const g of inf.gates) {
    if (g.portcullis && !(g.gatehouse && g.gatehouse.floors > 0))
      out.push({ id: `portc-${g.id}`, level: 'warnung', message: `Tor ${sideLabel(g.side)}: Ein Fallgatter setzt ein Torhaus voraus – wird nicht berechnet.`, refId: g.id, source: 'R&S S. 184' });
    if (g.kind === 'Mannloch' && (g.drawbridge || g.portcullis))
      out.push({ id: `postern-${g.id}`, level: 'hinweis', message: `Mannloch ${sideLabel(g.side)}: Zugbrücke/Fallgatter werden beim Mannloch nicht berechnet.`, refId: g.id });
  }
  const enc = inf.enclosure;
  if ((enc.crenellation ?? 'keine') !== 'keine' && !crenellationAllowed(enc.type))
    out.push({ id: 'cren-type', level: 'warnung', message: 'Zinnenwehr ist nur auf Holzwall mit Schüttwerk oder Wehrmauern möglich – wird nicht berechnet.', source: 'R&S S. 184' });
  if (enc.hoarding && enc.crenellation !== 'Stein')
    out.push({ id: 'hoard', level: 'warnung', message: 'Ein Schanzkleid kann nur über Zinnenmauern aus Stein errichtet werden – wird nicht berechnet.', source: 'R&S S. 184' });
  for (const sw of inf.sewerSegments)
    if (sw.kind === 'Geheimgang' && sw.ground === 'nass')
      out.push({ id: `secret-${sw.id}`, level: 'hinweis', message: `${sw.name}: In sehr nassem oder sumpfigem Boden sind keine Geheimgänge möglich.`, refId: sw.id, source: 'R&S S. 185' });
  if (p.lordship && p.lordship !== 'keine')
    out.push({ id: 'lordship', level: 'hinweis', message: `Bauherr als ${p.lordship === 'grundherr' ? 'Grundherr: alle Baukosten halbiert (Frondienste)' : 'lehnsverbundener Adliger: ein Viertel gespart'}. Auslegung: Möbel und manuelle Zusatzkosten sind ausgenommen.`, source: 'R&S S. 186' });
  if (inf.enclosure.type === 'Keine' && inf.gates.length > 0)
    out.push({ id: 'gates-no-enclosure', level: 'hinweis', message: `Keine Umfriedung: ${inf.gates.length} Tore/Torhäuser bleiben als freie Objekte sichtbar, werden aber nicht berechnet.` });
  if (inf.enclosure.type === 'Palisade' && inf.gates.some((g) => g.gatehouse && g.gatehouse.material === 'Stein'))
    out.push({ id: 'gh-material', level: 'hinweis', message: 'Torhaus-Material soll zur umgebenden Wehr passen (S. 125).' });
  const [wMin, wMax] = p.rules.wellRangeS;
  for (const w of inf.wells) {
    if (w.priceS < wMin || w.priceS > wMax)
      out.push({ id: `wellp-${w.id}`, level: 'hinweis', message: `${w.name}: Preis ${fmt(w.priceS)} S außerhalb der Spanne ${wMin}–${wMax} S.`, refId: w.id, source: 'S. 124' });
    if (w.terrainFactor > 10)
      out.push({ id: `wellf-${w.id}`, level: 'hinweis', message: `${w.name}: Geländefaktor > 10 – Regel nennt „leicht das Zehnfache“.`, refId: w.id });
    if (!pointInRect(w, site) && !onPurchasedLand(p, { x: w.x, y: w.y, width: 0, depth: 0 }))
      out.push({ id: `wello-${w.id}`, level: 'warnung', message: `${w.name} liegt außerhalb des erworbenen Grundes.`, refId: w.id });
  }
  if (inf.sewerSegments.length > 0)
    if (inf.sewerSegments.some((x) => x.kind !== 'Geheimgang'))
      out.push({ id: 'sewer', level: 'hinweis', message: 'Kanalanschluss nur in wenigen Städten verfügbar und genehmigungspflichtig (Magistrat).', source: 'S. 124' });
  for (const pv of inf.paving)
    if (!(pv.width > 0) || !(pv.depth > 0))
      out.push({ id: `pav-${pv.id}`, level: 'fehler', message: `${pv.name}: Fläche ist 0 oder ungültig.`, refId: pv.id });

  // Grundstück
  const land = landSummary(p);
  const s = summarize(p);
  if (p.site.landType === 'Baronie / Ödland') {
    if (land.purchasedArea < 10000)
      out.push({ id: 'land-acre', level: 'warnung', message: 'Ödland in einer Baronie: sinnvoll ist mindestens ein Acker (10.000 Rechtschritt) als Kaufgröße.', source: 'S. 121' });
    if (num(p.site.acquisitionExtrasD) < s.landD - 1e-9)
      out.push({ id: 'land-gifts', level: 'warnung', message: 'Ödland in einer Baronie: Bestechungen/Geschenke mindestens etwa in Höhe des Bodenpreises ansetzen.', source: 'S. 121' });
  }
  if (p.site.landType === 'Echte Wildnis')
    out.push({ id: 'land-wild', level: 'hinweis', message: 'Echte Wildnis: keine direkten Erwerbskosten – rechtliche Lage (Baronie, Nachbarn) klären; nicht jede Wildnis ist herrenlos.', source: 'S. 121' });
  if (['Kleinstadt', 'Mittelstadt', 'Großstadt', "Gareth / Vinsalt / Al'Anfa"].includes(p.site.landType) && !p.site.citizenship.enabled)
    out.push({ id: 'land-citizen', level: 'hinweis', message: 'Stadt: Grunderwerb setzt in der Regel Bürgerrecht voraus (optional 1 H je Einwohner).', source: 'S. 122' });

  // Parzellen
  for (const pa of p.parcels) {
    const inside = active.filter((b) => rectsOverlap(footprintRect(b), pa));
    const built = unionArea(inside.map((b) => intersection(footprintRect(b), pa)!));
    if (built > rectArea(pa) + 1e-9)
      out.push({ id: `parcel-${pa.id}`, level: 'warnung', message: `${pa.name}: Bebauung größer als Parzelle.`, refId: pa.id });
    if (!pa.purchased && inside.length > 0 && !onPurchasedLand(p, pa))
      out.push({ id: `parcelbuy-${pa.id}`, level: 'warnung', message: `${pa.name}: bebaut, aber nicht erworben.`, refId: pa.id });
  }

  // Bevölkerung
  const pop = populationSummary(p);
  for (const [i, w] of pop.warnings.entries()) out.push({ id: `pop-${i}`, level: 'warnung', message: w });
  if (!p.familyStatusKnown)
    out.push({ id: 'pop-unknown', level: 'hinweis', message: 'Familienstand der Truppe ist nicht erfasst (unbekannt, nicht „alle unverheiratet“).' });
  if (pop.vicusHousesMissing > 0)
    out.push({ id: 'pop-houses', level: 'warnung', message: `${pop.vicusHousesMissing} Haushalt(e) mit Wohnwunsch im Vicus haben noch kein zugeordnetes Haus.` });

  if (!(p.reserveFraction >= 0)) out.push({ id: 'reserve', level: 'fehler', message: 'Kostenreserve ungültig.' });
  return out;
}

function fmt(n: number): string {
  return n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}
