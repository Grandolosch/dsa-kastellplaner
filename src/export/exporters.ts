import type { Project } from '../domain/types';
import { buildingCost, buildingCostP, costLines, linePaidD, paymentState, summarize, sToD, landSummary } from '../rules/costs';
import { footprintRect, gateCenter, gatehouseRect, gateInterval, niceLength, enclosureFrame } from '../geometry/geometry';
import { RULE_BOOKS, RULE_META, getRuleValue, sourceRules, VARIANT_INFO } from '../rules/source';
import { populationSummary } from '../population/population';
import { projectIssues } from '../rules/checks';
import { buildingAnnualRentD, incomeSummary, zoneAnnualIncomeD, zoneLandValueD } from '../rules/income';
import { DEFAULT_LEASE_RATE, DEFAULT_RENT_RATE } from '../domain/types';
import { MAP_MODES, paintBuildings } from '../ui/mapModes';

const formatPct = (x: number) => `${Math.round(x * 1000) / 10} %`;

/** Reine Exportfunktionen (ohne DOM), testbar in Node. */

export function projectToJson(p: Project): string {
  return JSON.stringify(p, null, 2);
}

const de2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '0,00');
const deN = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace('.', ',') : '0');

function csvCell(v: string | number): string {
  const s = typeof v === 'number' ? deN(v) : v;
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV im deutschen Excel-Format (Semikolon, Dezimalkomma, UTF-8 mit BOM). */
export function buildingsCsv(p: Project): string {
  const head = ['ID', 'Name', 'Kategorie', 'Status', 'Phase', 'X (Schritt)', 'Y (Schritt)', 'Breite (Schritt)', 'Tiefe (Schritt)', 'Drehung (°)', 'Geschosse', 'Material', 'Nutzfläche (Rechtschritt)', 'Rohbau (D)', 'Möbel (D)', 'Dach (D)', 'Fenster (D)', 'Keller (D)', 'Heizung (D)', 'Erker (D)', 'Sonstiges (D)', 'Summe (D)'];
  const rows = p.buildings.map((b) => {
    const c = buildingCostP(b, p);
    const d = (s: number) => de2(sToD(s, p.rules));
    return [b.id, b.name, b.category, b.status, b.phase, b.x, b.y, b.width, b.depth, b.rotation, b.floors.length, b.floors.map((f) => f.material).join(' / '), c.totalArea, d(c.shellS), d(c.furnitureS), d(c.roofS), d(c.windowsS), d(c.basementS), d(c.heatingS), d(c.orielsS), d(c.extrasS), de2(c.totalD)];
  });
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}

export function costLinesCsv(p: Project): string {
  const lines = costLines(p);
  const s = summarize(p, lines);
  const head = ['Gruppe', 'Kategorie', 'Position', 'Phase', 'Status', 'Menge', 'Einheit', 'Preis (S/Einheit)', 'Betrag (D)', 'Quelle'];
  const rows: (string | number)[][] = lines.map((l) => [l.group, l.category, l.label, l.phase, l.status, l.quantity, l.unit, l.unitPriceS, de2(sToD(l.amountS, p.rules)), l.source]);
  rows.push([], ['Summe', '', 'Gebäude', '', '', '', '', '', de2(s.buildingsD), '']);
  rows.push(['Summe', '', 'Infrastruktur', '', '', '', '', '', de2(s.infrastructureD), '']);
  rows.push(['Summe', '', 'Grundstück', '', '', '', '', '', de2(s.landD), '']);
  rows.push(['Summe', '', 'Gesamt', '', '', '', '', '', de2(s.totalD), '']);
  rows.push(['Summe', '', `Budget inkl. ${deN(p.reserveFraction * 100)} % Reserve`, '', '', '', '', '', de2(s.budgetD), '']);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}

export interface SvgOptions {
  /** 'print': echte Druckgröße in mm nach Maßstab; 'preview': Pixelgröße */
  mode: 'preview' | 'print';
  /** Maßstab 1:n für Druck (z. B. 500 → 1 Schritt = 2 mm) */
  scaleDenominator: number;
  /** Pixel je Schritt im Vorschaumodus */
  pxPerStep: number;
  includeReserves: boolean;
  labels: boolean;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Eigenständiges SVG in Weltkoordinaten (viewBox in Schritt) mit Maßstabsleiste und Nordpfeil. */
export function renderPlanSvg(p: Project, opt: SvgOptions): { svg: string; widthSteps: number; heightSteps: number } {
  const margin = 8;
  // Kartenmodus: Gebäudefarben wie im Plan; „Nutzung“ behält die neutrale Druckfärbung nach Status
  const mode = p.settings.mapMode ?? 'nutzung';
  const painted = mode !== 'nutzung' ? paintBuildings(p, mode) : null;
  const legend = painted ? 20 : 14;
  let maxY = p.site.depth;
  let maxX = p.site.width;
  if (opt.includeReserves) {
    for (const z of p.zones) maxY = Math.max(maxY, z.y + z.depth);
    for (const z of p.zones) maxX = Math.max(maxX, z.x + z.width);
  }
  for (const pa of p.parcels) maxY = Math.max(maxY, pa.y + pa.depth);
  for (const b of p.buildings) {
    const r = footprintRect(b);
    maxY = Math.max(maxY, r.y + r.depth);
    maxX = Math.max(maxX, r.x + r.width);
  }
  const vx = -margin;
  const vy = -margin;
  const vw = maxX + 2 * margin;
  const vh = maxY + 2 * margin + legend;
  const sizeAttr =
    opt.mode === 'print'
      ? `width="${(vw * 1000) / opt.scaleDenominator}mm" height="${(vh * 1000) / opt.scaleDenominator}mm"`
      : `width="${Math.round(vw * opt.pxPerStep)}" height="${Math.round(vh * opt.pxPerStep)}"`;
  const f = 1.6; // Schriftgröße in Schritt
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" ${sizeAttr} font-family="Segoe UI, Arial, sans-serif">`);
  parts.push(`<title>${esc(p.name)} – Lageplan (Einheit: Schritt)</title>`);
  parts.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#ffffff"/>`);
  if (opt.includeReserves)
    for (const z of p.zones)
      parts.push(`<rect x="${z.x}" y="${z.y}" width="${z.width}" height="${z.depth}" fill="${z.kind === 'reserve' ? (z.purchased ? '#eef3e6' : '#f5f5f0') : '#eef2f6'}" stroke="#9a9a8a" stroke-width="0.25" stroke-dasharray="${z.kind === 'reserve' && !z.purchased ? '1.5 1' : 'none'}"/>` +
        (opt.labels ? `<text x="${z.x + 1}" y="${z.y + 2.5}" font-size="${f}" fill="#6b6b5e">${esc(z.name)}</text>` : ''));
  parts.push(`<rect x="0" y="0" width="${p.site.width}" height="${p.site.depth}" fill="#f7f5ee" stroke="#555" stroke-width="0.2"/>`);
  for (const pa of p.parcels) parts.push(`<rect x="${pa.x}" y="${pa.y}" width="${pa.width}" height="${pa.depth}" fill="${pa.purchased ? '#f3ecd9' : 'none'}" stroke="#a08a5a" stroke-width="0.2" stroke-dasharray="0.8 0.5"/>`);
  for (const r of p.roads) {
    const fill = r.surface === 'gepflastert' ? '#c9c1ad' : r.surface === 'eigener' ? '#d6c9a3' : '#e3ddcc';
    parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.depth}" fill="${fill}"/>`);
  }
  for (const pv of p.infrastructure.paving) if (pv.status !== 'abgewählt') parts.push(`<rect x="${pv.x}" y="${pv.y}" width="${pv.width}" height="${pv.depth}" fill="#cfc8b6" stroke="#9c9480" stroke-width="0.15"/>`);
  // Umfriedung mit Toröffnungen
  const enc = p.infrastructure.enclosure;
  if (enc.type !== 'Keine') {
    const massive = enc.type === 'Wehrmauer' || enc.type === 'Wehrmauer massiv';
    const sw = massive ? 1 + enc.additionalThickness : enc.type === 'Holzwall' ? 2 : 0.6;
    const col = massive ? (enc.type === 'Wehrmauer massiv' ? '#55524c' : '#6d6a63') : '#7a5a35';
    const fr = enclosureFrame(p);
    const sides = [
      { side: 'north' as const, x: fr.x, y: fr.y, dx: 1, dy: 0, len: fr.width },
      { side: 'south' as const, x: fr.x, y: fr.y + fr.depth, dx: 1, dy: 0, len: fr.width },
      { side: 'west' as const, x: fr.x, y: fr.y, dx: 0, dy: 1, len: fr.depth },
      { side: 'east' as const, x: fr.x + fr.width, y: fr.y, dx: 0, dy: 1, len: fr.depth },
    ];
    for (const s of sides) {
      const gaps = p.infrastructure.gates.filter((g) => g.side === s.side).map((g) => gateInterval(enclosureFrame(p), g)).sort((a, b) => a[0] - b[0]);
      let cur = 0;
      const seg = (a: number, b: number) => parts.push(`<line x1="${s.x + s.dx * a}" y1="${s.y + s.dy * a}" x2="${s.x + s.dx * b}" y2="${s.y + s.dy * b}" stroke="${col}" stroke-width="${sw}" stroke-linecap="square"/>`);
      for (const [a, b] of gaps) {
        if (a > cur) seg(cur, a);
        cur = Math.max(cur, b);
      }
      if (cur < s.len) seg(cur, s.len);
    }
    for (const g of p.infrastructure.gates) {
      if (g.gatehouse && g.gatehouse.floors > 0) {
        const r = gatehouseRect(enclosureFrame(p), g);
        parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.depth}" fill="#b49a74" stroke="#333" stroke-width="0.15"/>`);
      }
      const c = gateCenter(enclosureFrame(p), g);
      parts.push(`<circle cx="${c.x}" cy="${c.y}" r="0.5" fill="#333"/>`);
    }
  }
  for (const b of p.buildings) {
    const r = footprintRect(b);
    const dash = b.status === 'abgewählt' ? ' stroke-dasharray="1 0.6"' : '';
    const pb = painted?.paint.get(b.id);
    const fill = b.status === 'abgewählt' ? 'none' : pb ? pb.fill : b.status === 'bestehend' ? '#9fb3c8' : '#cdd8e4';
    parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.depth}" fill="${fill}" stroke="#2b3a4a" stroke-width="0.2"${dash}/>`);
    if (pb?.band && b.status !== 'abgewählt') parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${Math.min(r.depth / 3, Math.max(r.depth / 5, 1))}" fill="${pb.band}" stroke="#2b3a4a" stroke-width="0.12"/>`);
    if (opt.labels) {
      const vertical = r.depth > r.width * 1.4;
      const cx = r.x + r.width / 2;
      const cy = r.y + r.depth / 2;
      const fs = Math.min(f, Math.max(0.6, (vertical ? r.depth : r.width) / Math.max(4, b.name.length * 0.6)));
      parts.push(`<text x="${cx}" y="${cy}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#1d2833"${vertical ? ` transform="rotate(-90 ${cx} ${cy})"` : ''}>${esc(b.name)}</text>`);
    }
  }
  for (const l of p.infrastructure.courtyardWalls) parts.push(`<polyline points="${l.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}" fill="none" stroke="#7d7466" stroke-width="0.5"/>`);
  for (const l of p.infrastructure.sewerSegments) parts.push(`<polyline points="${l.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}" fill="none" stroke="#4f7a8a" stroke-width="0.35" stroke-dasharray="1.2 0.6"/>`);
  for (const w of p.infrastructure.wells) parts.push(`<circle cx="${w.x}" cy="${w.y}" r="1.2" fill="#8fb3c9" stroke="#2b3a4a" stroke-width="0.15"/>`);
  for (const t of p.infrastructure.turrets) if (t.status !== 'abgewählt') parts.push(`<rect x="${t.x - 0.75}" y="${t.y - 0.75}" width="1.5" height="1.5" fill="${t.material === 'Stein' ? '#a9a39a' : '#b8956a'}" stroke="#2b3a4a" stroke-width="0.15"/>`);

  // Maßstabsleiste in Weltkoordinaten
  const barLen = niceLength(p.site.width / 4);
  const by = maxY + margin + 4;
  parts.push(`<g><rect x="0" y="${by}" width="${barLen / 2}" height="1" fill="#222"/><rect x="${barLen / 2}" y="${by}" width="${barLen / 2}" height="1" fill="#fff" stroke="#222" stroke-width="0.15"/>`);
  parts.push(`<text x="0" y="${by + 3.2}" font-size="${f}">0</text><text x="${barLen}" y="${by + 3.2}" font-size="${f}" text-anchor="middle">${barLen} Schritt</text></g>`);
  const scaleText = opt.mode === 'print' ? `Maßstab 1:${opt.scaleDenominator} (1 Schritt ≈ 1 m)` : 'Vorschau – nicht maßstäblich gedruckt';
  parts.push(`<text x="${barLen + 8}" y="${by + 1}" font-size="${f}" fill="#444">${esc(p.name)} · ${scaleText}</text>`);
  if (painted) {
    // Legende des Kartenmodus unter der Maßstabsleiste
    let lx = 0;
    const ly = by + 6;
    parts.push(`<text x="0" y="${ly + 1.2}" font-size="${f}" fill="#444">${esc(MAP_MODES.find((m) => m.value === mode)?.label ?? mode)}:</text>`);
    lx = 12;
    for (const e of painted.legend) {
      parts.push(`<rect x="${lx}" y="${ly}" width="1.6" height="1.6" fill="${e.color}" stroke="#2b3a4a" stroke-width="0.1"/><text x="${lx + 2.2}" y="${ly + 1.3}" font-size="${f}" fill="#333">${esc(e.label)}</text>`);
      lx += 4 + e.label.length * f * 0.55;
    }
  }
  // Nordpfeil
  const nx = maxX - 2;
  parts.push(`<g transform="translate(${nx} ${by - 2})"><polygon points="0,0 2,5 0,4 -2,5" fill="#222"/><text x="0" y="8" font-size="${f}" text-anchor="middle">N</text></g>`);
  parts.push('</svg>');
  return { svg: parts.join('\n'), widthSteps: vw, heightSteps: vh };
}

/** XLSX mit Eingaben, Einzelkosten, Infrastruktur, Regeln und Zusammenfassung. */
export async function buildXlsx(p: Project): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kastellplaner';
  wb.created = new Date();
  const lines = costLines(p);
  const s = summarize(p, lines);
  const D = '#,##0.00 "D"';
  const bold = { bold: true } as const;

  const sum = wb.addWorksheet('Zusammenfassung');
  sum.columns = [{ width: 44 }, { width: 18 }];
  sum.addRow([p.name]).font = { bold: true, size: 14 };
  sum.addRow(['Quelle: Tempel, Türme und Tavernen (DSA 3), S. 121–125. Beträge in Dukaten (10 S = 1 D).']);
  sum.addRow([]);
  const rows: [string, number][] = [
    ['Gebäude', s.buildingsD],
    ['Infrastruktur', s.infrastructureD],
    ['Grundstück inkl. Nebenkosten', s.landD],
    ['Gesamt ohne Reserve', s.totalD],
    [`Kostenreserve ${p.reserveFraction * 100} %`, s.reserveD],
    ['Budget inkl. Reserve', s.budgetD],
    ['davon bestehend', s.existingD],
    ['davon geplant', s.plannedD],
    ['bereits bezahlt', s.paidD],
    ['noch zu zahlen (ohne Reserve)', s.openD],
    ['noch zu zahlen inkl. Reserve', s.openBudgetD],
  ];
  for (const [k, v] of rows) {
    const r = sum.addRow([k, v]);
    r.getCell(2).numFmt = D;
    if (k.startsWith('Gesamt') || k.startsWith('Budget')) r.font = bold;
  }
  sum.addRow([]);
  sum.addRow(['Bauphase', 'Gebäude', 'Infrastruktur', 'Grundstück', 'Summe', 'mit Reserve', 'kumuliert', 'bezahlt']).font = bold;
  for (const ph of s.byPhase) {
    const r = sum.addRow([ph.phase, ph.buildingsD, ph.infrastructureD, ph.landD, ph.totalD, ph.withReserveD, ph.cumulativeD, ph.paidD]);
    for (let i = 2; i <= 8; i++) r.getCell(i).numFmt = D;
  }
  for (let i = 3; i <= 8; i++) sum.getColumn(i).width = 16;
  const inc = incomeSummary(p, s.totalD);
  sum.addRow([]);
  const ir = sum.addRow(['Erträge aus Zonen und Vermietung pro Jahr (Planungsannahme)', inc.annualD]);
  ir.getCell(2).numFmt = D;
  if (inc.paybackYears !== null) sum.addRow(['Kosten gedeckt nach (Jahren)', Math.round(inc.paybackYears * 10) / 10]);
  const pop = populationSummary(p);
  sum.addRow([]);
  sum.addRow(['Truppenstärke', pop.troopsTotal]);
  sum.addRow(['Kasernenplätze (Söldner/Weibel)', `${pop.capacity.soldiers} / ${pop.capacity.weibel}`]);
  sum.addRow(['Dienstwohnungen', pop.capacity.captains]);
  sum.addRow(['Familienstand', p.familyStatusKnown ? 'erfasst' : 'unbekannt']);

  const bs = wb.addWorksheet('Gebäude');
  bs.columns = [
    { header: 'ID', width: 16 }, { header: 'Name', width: 28 }, { header: 'Kategorie', width: 14 }, { header: 'Status', width: 10 },
    { header: 'Phase', width: 12 }, { header: 'X (Schritt)', width: 10 }, { header: 'Y (Schritt)', width: 10 }, { header: 'Breite (Schritt)', width: 12 },
    { header: 'Tiefe (Schritt)', width: 12 }, { header: 'Drehung', width: 8 }, { header: 'Geschosse / Material', width: 26 }, { header: 'Nutzfläche (RS)', width: 12 },
    { header: 'Befestigt', width: 9 }, { header: 'Unüblich', width: 9 }, { header: 'Möbelanteil', width: 10 }, { header: 'Dach feuerfest', width: 10 },
    { header: 'Fenster', width: 22 }, { header: 'Keller (RS)', width: 10 }, { header: 'Hypokaustum (RS)', width: 12 }, { header: 'Erker', width: 14 },
    { header: 'Rohbau (D)', width: 12 }, { header: 'Möbel (D)', width: 12 }, { header: 'Dach (D)', width: 10 }, { header: 'Fenster (D)', width: 10 },
    { header: 'Keller (D)', width: 10 }, { header: 'Heizung (D)', width: 10 }, { header: 'Erker (D)', width: 10 }, { header: 'Sonstiges (D)', width: 10 }, { header: 'Summe (D)', width: 12 },
  ];
  bs.getRow(1).font = bold;
  for (const b of p.buildings) {
    const c = buildingCostP(b, p);
    const d = (x: number) => sToD(x, p.rules);
    const r = bs.addRow([
      b.id, b.name, b.category, b.status, b.phase, b.x, b.y, b.width, b.depth, b.rotation,
      b.floors.map((f, i) => `${i === 0 ? 'EG' : `${i}.OG`} ${f.material}`).join(', '), c.totalArea,
      b.fortified ? 'ja' : 'nein', b.unusual ? 'ja' : 'nein', b.furnitureFactor, b.fireproofRoof ? 'ja' : 'nein',
      b.windows.map((w) => `${w.count}× ${w.type} à ${w.areaEach} RS`).join(', '), b.basement.area, b.hypocaustArea,
      b.oriels.map((o) => `${o.count}× ${o.type}`).join(', '),
      d(c.shellS), d(c.furnitureS), d(c.roofS), d(c.windowsS), d(c.basementS), d(c.heatingS), d(c.orielsS), d(c.extrasS), c.totalD,
    ]);
    for (let i = 21; i <= 29; i++) r.getCell(i).numFmt = '#,##0.00';
  }

  const ks = wb.addWorksheet('Kostenpositionen');
  ks.columns = [
    { header: 'Gruppe', width: 14 }, { header: 'Kategorie', width: 16 }, { header: 'Position', width: 44 }, { header: 'Phase', width: 12 },
    { header: 'Status', width: 10 }, { header: 'Menge', width: 10 }, { header: 'Einheit', width: 12 }, { header: 'Preis (S/Einheit)', width: 14 },
    { header: 'Betrag (D)', width: 14 }, { header: 'Quelle', width: 14 }, { header: 'bezahlt (D)', width: 12 }, { header: 'offen (D)', width: 12 },
  ];
  ks.getRow(1).font = bold;
  for (const l of lines) {
    const paid = linePaidD(p, l);
    const r = ks.addRow([l.group, l.category, l.label, l.phase, l.status, l.quantity, l.unit, l.unitPriceS, sToD(l.amountS, p.rules), l.source, paid, sToD(l.amountS, p.rules) - paid]);
    for (const c of [9, 11, 12]) r.getCell(c).numFmt = '#,##0.00';
    if (paid > 0) r.getCell(11).font = { color: { argb: 'FF2F7D32' }, bold: paymentState(p, l) === 'bezahlt' };
  }

  const zs = wb.addWorksheet('Vermietung und Erträge');
  zs.columns = [
    { header: 'ID', width: 16 }, { header: 'Name', width: 28 }, { header: 'Art', width: 10 }, { header: 'Fläche (RS)', width: 12 },
    { header: 'erworben', width: 9 }, { header: 'Ertragsart', width: 16 }, { header: 'Betrag (D)', width: 12 }, { header: 'Zeitraum / Basis', width: 22 },
    { header: 'Ertrag pro Jahr (D)', width: 16 }, { header: 'Notiz', width: 36 },
  ];
  zs.getRow(1).font = bold;
  for (const z of p.zones) {
    const m = z.income.mode;
    const lease = m === 'bodenwert';
    const modeLabel = m === 'pauschal' ? 'pauschal' : m === 'proRechtschritt' ? 'je Rechtschritt' : lease ? `Pacht ${formatPct(z.income.leaseRate ?? DEFAULT_LEASE_RATE)} vom Bodenwert` : 'kein Ertrag';
    const r = zs.addRow([
      z.id, z.name, z.kind, z.width * z.depth, z.purchased ? 'ja' : 'nein', modeLabel,
      lease ? zoneLandValueD(z) : z.income.amountD,
      lease ? `Bodenwert (${z.income.landPriceS ?? 0} S/RS)` : z.income.period === 'monat' ? 'Monat' : 'Jahr',
      zoneAnnualIncomeD(z), z.income.note,
    ]);
    r.getCell(7).numFmt = '#,##0.00';
    r.getCell(9).numFmt = '#,##0.00';
  }
  for (const b of p.buildings) {
    if (!b.rental || b.rental.mode === 'keine') continue;
    const area = buildingCost(b, p.rules, p.variants).totalArea;
    const r = zs.addRow([
      b.id, b.name, `Gebäude (${b.status})`, area, '', b.rental.mode === 'pauschal' ? 'Miete pauschal' : b.rental.mode === 'prozentBaupreis' ? `Miete ${formatPct(b.rental.rate ?? DEFAULT_RENT_RATE)} vom Baupreis` : 'Miete je RS Nutzfläche',
      b.rental.mode === 'prozentBaupreis' ? buildingCost(b, p.rules, p.variants).totalD : b.rental.amountD,
      b.rental.mode === 'prozentBaupreis' ? 'Baupreis, pro Jahr' : b.rental.period === 'monat' ? 'Monat' : 'Jahr', buildingAnnualRentD(b, p), b.rental.note,
    ]);
    r.getCell(7).numFmt = '#,##0.00';
    r.getCell(9).numFmt = '#,##0.00';
  }
  const zt = zs.addRow(['', 'Summe', '', '', '', '', '', '', inc.annualD, 'Planungsannahme, keine DSA-Regel']);
  zt.font = bold;
  zt.getCell(9).numFmt = '#,##0.00';

  const is = wb.addWorksheet('Infrastruktur');
  is.columns = [{ width: 34 }, { width: 18 }, { width: 40 }];
  const land = landSummary(p);
  const inf = p.infrastructure;
  const infRows: [string, string | number, string?][] = [
    ['Kastell Breite × Tiefe (Schritt)', `${p.site.width} × ${p.site.depth}`],
    ['Grundstückslage', p.site.landType],
    ['Preisposition', p.site.pricePosition],
    ['Eigener Bodenpreis (S/Rechtschritt)', typeof p.site.customPricePerAreaS === 'number' ? p.site.customPricePerAreaS : 'aus Regelspanne'],
    ['Erworbene Fläche (Rechtschritt)', land.purchasedArea],
    ['Bodenpreis (S/Rechtschritt)', land.pricePerAreaS],
    ['Erwerbsnebenkosten (D)', p.site.acquisitionExtrasD],
    ['Umfriedung', inf.enclosure.type],
    ['Wehrmauer Zusatzstockwerke', inf.enclosure.additionalHeightLevels],
    ['Wehrmauer Zusatzdicke (Schritt)', inf.enclosure.additionalThickness],
  ];
  for (const r of infRows) is.addRow(r);
  is.addRow([]);
  is.addRow(['Tore', 'Seite / Mitte / Breite', 'Torhaus']).font = bold;
  for (const g of inf.gates) is.addRow([g.id, `${g.side} / ${g.offset} / ${g.width}`, g.gatehouse ? `${g.gatehouse.material}, ${g.gatehouse.floors} Geschosse` : '–']);
  is.addRow(['Brunnen', 'X / Y', 'Preis S × Faktor']).font = bold;
  for (const w of inf.wells) is.addRow([w.name, `${w.x} / ${w.y}`, `${w.priceS} × ${w.terrainFactor}`]);
  for (const t of inf.turrets ?? []) is.addRow([t.name, `${t.x} / ${t.y}`, `Türmchen ${t.material}`]);
  is.addRow(['Pflaster', 'X / Y / B / T', 'Status']).font = bold;
  for (const pv of inf.paving) is.addRow([pv.name, `${pv.x} / ${pv.y} / ${pv.width} / ${pv.depth}`, pv.status]);
  is.addRow(['Hofmauern / Kanäle', 'Punkte', '']).font = bold;
  for (const l of [...inf.courtyardWalls, ...inf.sewerSegments]) is.addRow([l.name, l.points.map((pt) => `(${pt.x}|${pt.y})`).join(' '), '']);

  const rs = wb.addWorksheet('Regelpreise');
  rs.columns = [{ header: 'Regel', width: 36 }, { header: 'Wert', width: 10 }, { header: 'Original', width: 10 }, { header: 'Einheit', width: 30 }, { header: 'Art', width: 16 }, { header: 'Seite', width: 18 }, { header: 'Anmerkung', width: 60 }];
  rs.getRow(1).font = bold;
  const book = p.ruleBook ?? 'ttt';
  rs.addRow([`Regelwerk: ${RULE_BOOKS[book].label}`]);
  for (const m of RULE_META.filter((x) => !x.only || x.only === book))
    rs.addRow([m.label, getRuleValue(p.rules, m.path), getRuleValue(sourceRules(book), m.path), m.unit, m.kind, [m.page !== '–' ? `TTT ${m.page}` : '', m.rus ? `R&S ${m.rus}` : ''].filter(Boolean).join(' · '), m.note ?? '']);
  rs.addRow([]);
  rs.addRow(['Variante', 'Gewählt']).font = bold;
  for (const [k, info] of Object.entries(VARIANT_INFO)) rs.addRow([info.label, (info.options as Record<string, string>)[(p.variants as unknown as Record<string, string>)[k]]]);
  rs.addRow([]);
  rs.addRow(['Bodenpreise (S/Rechtschritt)', 'Min', 'Max']).font = bold;
  for (const [lt, [mn, mx]] of Object.entries(p.rules.landRangeS)) rs.addRow([lt, mn, mx]);

  const ps = wb.addWorksheet('Bevölkerung');
  ps.columns = [{ header: 'Haushalt', width: 28 }, { header: 'Rang', width: 10 }, { header: 'Anzahl', width: 8 }, { header: 'Truppe je HH', width: 12 }, { header: 'Partner', width: 8 }, { header: 'Kinder', width: 8 }, { header: 'Weitere', width: 8 }, { header: 'Unterkunft', width: 14 }, { header: 'Daten', width: 14 }];
  ps.getRow(1).font = bold;
  for (const h of p.households) ps.addRow([h.name, h.rank, h.count, h.troopMembers, h.partners, h.children, h.others, h.housing, h.dataStatus]);

  const pr = wb.addWorksheet('Prüfprotokoll');
  pr.columns = [{ header: 'Stufe', width: 10 }, { header: 'Meldung', width: 100 }, { header: 'Quelle', width: 12 }];
  pr.getRow(1).font = bold;
  for (const i of projectIssues(p)) pr.addRow([i.level, i.message, i.source ?? '']);

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
