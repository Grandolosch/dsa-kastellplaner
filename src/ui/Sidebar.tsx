import { useMemo, useState } from 'react';
import { useStore, isSelected } from '../state/store';
import { buildingCostP, paymentState } from '../rules/costs';
import { paidClass } from './PaidCell';
import { formatD, formatNum } from './format';
import { categoryColor, categoryLabel } from './colors';
import { createTemplate, findFreeSpot, newItemPhase } from '../state/operations';
import { usePlaceTemplate } from './usePlaceTemplate';
import { newId } from '../domain/defaults';
import { snap } from '../geometry/geometry';
import { BUILDING_STATUSES } from '../domain/types';

export function Sidebar() {
  const { project: p, derived, selection, select, update, notify, focus, anchor } = useStore();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');
  const [phase, setPhase] = useState('');
  const [status, setStatus] = useState('');
  const categories = useMemo(() => Array.from(new Set(p.buildings.map((b) => b.category))), [p.buildings]);
  const filtered = p.buildings.filter(
    (b) =>
      (!query || b.name.toLowerCase().includes(query.toLowerCase())) &&
      (!cat || b.category === cat) &&
      (!phase || b.phase === phase) &&
      (!status || b.status === status),
  );
  // Neue Elemente: gerade gefilterte Bauphase, sonst „Undefiniert“
  const firstPhase = newItemPhase(p);
  const lineById = new Map(derived.lines.map((l) => [l.id, l]));
  const paidLine = (id: string) => {
    const l = lineById.get(`b-${id}`);
    return l ? paidClass(paymentState(p, l)) : '';
  };
  // Einfügepunkt: letzter Klick im Plan, sonst Mitte des Grundstücks
  const center = anchor ?? { x: Math.round(p.site.width / 2), y: Math.round(p.site.depth / 2) };
  const sn = (v: number) => snap(v, p.settings.grid, p.settings.snap);
  /** Rechteck der Größe w × h mittig auf den Einfügepunkt setzen */
  const around = (w: number, h: number) => ({ x: sn(center.x - w / 2), y: sn(center.y - h / 2) });

  const placeTemplate = usePlaceTemplate();

  return (
    <aside className="sidebar" aria-label="Gebäudekatalog und Werkzeuge">
      <div className="panel-title">Gebäude ({p.buildings.length})</div>
      <input
        className="search"
        placeholder="Suchen …"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Gebäude suchen"
        data-testid="catalog-search"
      />
      <div className="filters">
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter Kategorie">
          <option value="">alle Typen</option>
          {categories.map((c) => (
            <option key={c} value={c}>{categoryLabel(c)}</option>
          ))}
        </select>
        <select value={phase} onChange={(e) => setPhase(e.target.value)} aria-label="Filter Bauphase">
          <option value="">alle Phasen</option>
          {p.phases.map((ph) => (
            <option key={ph.id} value={ph.name}>{ph.name}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter Status">
          <option value="">alle Status</option>
          {BUILDING_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      <ul className="catalog" data-testid="catalog-list">
        {filtered.map((b) => (
          <li key={b.id}>
            <button
              onDoubleClick={() => focus({ kind: 'building', id: b.id })}
              title="Klick: auswählen · Doppelklick: im Plan zeigen"
              className={`catalog-item ${isSelected(selection, 'building', b.id) ? 'selected' : ''} ${b.status} ${paidLine(b.id)}`}
              onClick={(e) =>
                select(
                  e.shiftKey
                    ? isSelected(selection, 'building', b.id)
                      ? selection.filter((x) => x.id !== b.id)
                      : [...selection, { kind: 'building', id: b.id }]
                    : { kind: 'building', id: b.id },
                )
              }
            >
              <span className="swatch" style={{ background: categoryColor(b.category) }} />
              <span className="ci-name">{b.name}</span>
              <span className="ci-cost">{formatD(buildingCostP(b, p).totalD)}</span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && <li className="muted">Keine Treffer.</li>}
      </ul>

      <details className="section" open>
        <summary>Gebäudetypen ({p.templates.length})</summary>
        <p className="muted small">Eigene Typen kosten nichts, bis sie platziert werden. Name anklicken zum Bearbeiten.</p>
        <button
          className="full"
          onClick={() => {
            const id = newId('tpl');
            update((d) => void createTemplate(d, id));
            select({ kind: 'template', id });
            notify('Neuer Gebäudetyp angelegt – rechts Maße, Bauweise und Ausstattung festlegen, dann platzieren.');
          }}
          data-testid="new-type"
        >
          + Neuer Gebäudetyp
        </button>
        <ul className="templates">
          {p.templates.map((t) => (
            <li key={t.id} className={isSelected(selection, 'template', t.id) ? 'selected' : ''}>
              <button className="link tpl-name" title={`${t.name} bearbeiten${t.note ? ` – ${t.note}` : ''}`} onClick={() => select({ kind: 'template', id: t.id })} data-testid={`edit-${t.id}`}>
                {t.name}
              </button>
              <span className="muted small">{formatNum(t.width * t.depth)} RS</span>
              <button onClick={() => placeTemplate(t.id)} title="Als neues Gebäude in den Plan setzen" data-testid={`place-${t.id}`}>
                Platzieren
              </button>
            </li>
          ))}
        </ul>
      </details>

      <details className="section" open>
        <summary>Werkzeuge</summary>
        <p className="muted small" data-testid="anchor-hint">
          {anchor ? `Neue Elemente entstehen an der zuletzt angeklickten Stelle (X ${Math.round(anchor.x)}, Y ${Math.round(anchor.y)}).` : 'Tipp: In den Plan klicken – dort entstehen neue Elemente.'}
        </p>
        <div className="tools">
          <button onClick={() => select({ kind: 'site', id: 'site' })}>Grundstück & Umfriedung</button>
          <button
            onClick={() => {
              const id = newId('building');
              update((d) => {
                const spot = anchor
                  ? around(10, 6)
                  : findFreeSpot(d as typeof p, { width: 10, depth: 6 }, { x: 0, y: 0, width: d.site.width, depth: d.site.depth }) ?? center;
                d.buildings.push({
                  id,
                  name: 'Neues Gebäude',
                  category: 'sonstiges',
                  status: 'geplant',
                  phase: firstPhase,
                  ...spot,
                  width: 10,
                  depth: 6,
                  rotation: 0,
                  floors: [{ material: 'Fachwerk' }],
                  fortified: false,
                  unusual: false,
                  furnitureFactor: d.rules.furnitureDefault,
                  fireproofRoof: true,
                  windows: [{ type: 'Holzladen', count: 6, areaEach: 1 }],
                  basement: { area: 0, ground: 'normal' },
                  hypocaustArea: 0,
                  oriels: [],
                  extrasD: 0,
                  capacity: { soldiers: 0, weibel: 0, captains: 0 },
                  note: '',
                });
              });
              select({ kind: 'building', id });
            }}
            data-testid="add-building"
          >
            + Gebäude
          </button>
          <button
            onClick={() => {
              const id = newId('well');
              update((d) => void d.infrastructure.wells.push({ id, name: `Brunnen ${d.infrastructure.wells.length + 1}`, ...center, priceS: d.rules.wellRangeS[1], terrainFactor: 1, kind: 'Brunnen', phase: firstPhase, status: 'geplant' }));
              select({ kind: 'well', id });
            }}
          >
            + Brunnen/Zisterne
          </button>
          <button
            onClick={() => {
              const id = newId('turret');
              update((d) => void d.infrastructure.turrets.push({ id, name: `Türmchen ${d.infrastructure.turrets.length + 1}`, ...center, material: 'Stein', phase: firstPhase, status: 'geplant' }));
              select({ kind: 'turret', id });
            }}
            title="1,5 × 1,5 Schritt, drei Stockwerke (R&S S. 184)"
            data-testid="add-turret"
          >
            + Türmchen
          </button>
          <button
            onClick={() => {
              const id = newId('paving');
              update((d) => void d.infrastructure.paving.push({ id, name: `Pflaster ${d.infrastructure.paving.length + 1}`, ...around(10, 10), width: 10, depth: 10, phase: firstPhase, status: 'geplant' }));
              select({ kind: 'paving', id });
            }}
          >
            + Pflasterfläche
          </button>
          <button
            onClick={() => {
              const id = newId('cwall');
              update((d) => void d.infrastructure.courtyardWalls.push({ id, name: `Hofmauer ${d.infrastructure.courtyardWalls.length + 1}`, points: [{ x: center.x - 10, y: center.y }, { x: center.x + 10, y: center.y }], phase: firstPhase, status: 'geplant' }));
              select({ kind: 'cwall', id });
            }}
          >
            + Hofmauer
          </button>
          <button
            onClick={() => {
              const id = newId('sewer');
              update((d) => void d.infrastructure.sewerSegments.push({ id, name: `Kanal ${d.infrastructure.sewerSegments.length + 1}`, points: [{ x: center.x, y: center.y }, { x: center.x, y: center.y + 20 }], ground: 'normal', phase: firstPhase, status: 'geplant' }));
              select({ kind: 'sewer', id });
            }}
          >
            + Kanalstrecke
          </button>
          <button
            onClick={() => {
              const id = newId('sewer');
              update((d) => void d.infrastructure.sewerSegments.push({ id, name: `Geheimgang ${d.infrastructure.sewerSegments.filter((x) => x.kind === 'Geheimgang').length + 1}`, points: [{ x: center.x, y: center.y }, { x: center.x + 30, y: center.y }], ground: 'normal', phase: firstPhase, status: 'geplant', kind: 'Geheimgang' }));
              select({ kind: 'sewer', id });
            }}
            title="Unterirdischer Gang, 1 Schritt breit, 2 hoch (R&S S. 185)"
            data-testid="add-secret"
          >
            + Geheimgang
          </button>
          <button
            onClick={() => {
              const id = newId('parcel');
              const reserve = p.zones.find((z) => z.kind === 'reserve');
              const area = p.housingStandards.defaultParcelArea;
              const w = 18;
              const dpt = Math.max(1, Math.round((area / w) * 100) / 100);
              const base = reserve ?? { x: 0, y: p.site.depth + 2, width: p.site.width, depth: 40 };
              const existing = p.parcels.length;
              const perRow = Math.max(1, Math.floor(base.width / (w + 2)));
              const x = anchor ? around(w, dpt).x : base.x + 1 + (existing % perRow) * (w + 2);
              const y = anchor ? around(w, dpt).y : base.y + 1 + Math.floor(existing / perRow) * (dpt + 2);
              update((d) => void d.parcels.push({ id, name: `Parzelle ${existing + 1}`, x, y, width: w, depth: dpt, purchased: false, phase: firstPhase }));
              select({ kind: 'parcel', id });
            }}
            title="Vorschlag 180 Rechtschritt (Planungsannahme), in der Vicus-Reserve"
          >
            + Parzelle
          </button>
          <button
            onClick={() => {
              const id = newId('road');
              update((d) => void d.roads.push({ id, name: 'Neuer Weg', ...around(20, 3), width: 20, depth: 3, phase: firstPhase }));
              select({ kind: 'road', id });
            }}
          >
            + Weg/Straße
          </button>
          <button
            onClick={() => {
              const id = newId('zone');
              update((d) => void d.zones.push({ id, name: 'Neue Zone', ...around(20, 20), width: 20, depth: 20, kind: 'zone', purchased: false, income: { mode: 'keine', amountD: 0, period: 'jahr', note: '' } }));
              select({ kind: 'zone', id });
            }}
          >
            + Zone/Reserve
          </button>
        </div>
      </details>
    </aside>
  );
}
