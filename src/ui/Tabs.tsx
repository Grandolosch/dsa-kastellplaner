import { useState } from 'react';
import { useStore, isSelected } from '../state/store';
import { buildingCost, linePaidD, paymentState, sToD, type CostGroup } from '../rules/costs';
import { PaidCell, paidClass } from './PaidCell';
import { formatArea, formatD, formatNum } from './format';
import { CATEGORY_LABELS, categoryLabel } from './colors';
import { PopulationTab } from './PopulationTab';
import { RulesTab } from './RulesTab';
import { IssueList } from './IssueList';
import { ProjectsTab } from './ProjectsTab';
import { RentalTab } from './RentalTab';
import { NumberField, SelectField, TextField } from './controls';
import { GotoButton } from './GotoButton';
import { kindOfId } from './mapObjects';
import { countInPhase, deletePhase, renamePhase, setObjectPhaseStatus } from '../state/operations';
import { BUILDING_STATUSES, type Building } from '../domain/types';
import { newId, UNDEFINED_PHASE } from '../domain/defaults';
import { PhaseSelect, useCreatePhase } from './PhaseSelect';
import { useSort } from './sortable';
import { buildingAnnualRentD } from '../rules/income';

const TABS = [
  ['gebaeude', 'Gebäudeliste'],
  ['kosten', 'Kosten'],
  ['bevoelkerung', 'Bevölkerung'],
  ['phasen', 'Bauphasen'],
  ['vermietung', 'Vermietung'],
  ['regeln', 'Regelpreise'],
  ['pruefung', 'Prüfprotokoll'],
  ['projekte', 'Projekte'],
] as const;

type TabId = (typeof TABS)[number][0];

export function BottomTabs() {
  const [tab, setTab] = useState<TabId>('gebaeude');
  const { derived } = useStore();
  const problems = derived.issues.filter((i) => i.level !== 'hinweis').length;
  return (
    <section className="bottom">
      <div className="tabbar" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'active' : ''}
            onClick={() => setTab(id)}
            data-testid={`tab-${id}`}
          >
            {label}
            {id === 'pruefung' && problems > 0 && <span className="count">{problems}</span>}
          </button>
        ))}
      </div>
      <div className="tabpanel" role="tabpanel">
        {tab === 'gebaeude' && <BuildingTable />}
        {tab === 'kosten' && <CostsTab />}
        {tab === 'bevoelkerung' && <PopulationTab />}
        {tab === 'phasen' && <PhasesTab />}
        {tab === 'vermietung' && <RentalTab />}
        {tab === 'regeln' && <RulesTab />}
        {tab === 'pruefung' && <IssueList issues={derived.issues} />}
        {tab === 'projekte' && <ProjectsTab />}
      </div>
    </section>
  );
}

function BuildingTable() {
  const { project: p, derived, selection, select, update } = useStore();
  const [edit, setEdit] = useState(true);
  // Änderung direkt in der Tabelle; Schlüssel je Feld fasst Tastenanschläge zu einem Undo-Schritt zusammen
  const setB = (id: string, field: string, recipe: (b: Building) => void) =>
    update((d) => {
      const b = d.buildings.find((x) => x.id === id);
      if (b) recipe(b as Building);
    }, `tbl:${id}:${field}`);
  const categories = Array.from(new Set([...Object.keys(CATEGORY_LABELS), ...p.buildings.map((x) => x.category), ...p.templates.map((x) => x.category)]));
  const d = (s: number) => formatNum(Math.round(sToD(s, p.rules) * 100) / 100);
  const lineOf = new Map(derived.lines.map((l) => [l.id, l]));
  const rows = p.buildings.map((b) => {
    const line = lineOf.get(`b-${b.id}`);
    return { b, c: buildingCost(b, p.rules, p.variants), rentD: buildingAnnualRentD(b, p), line, pay: line ? paymentState(p, line) : ('offen' as const) };
  });
  type Row = (typeof rows)[number];
  const { sort, th } = useSort<Row>({
    name: (r) => r.b.name,
    cat: (r) => categoryLabel(r.b.category),
    status: (r) => r.b.status,
    phase: (r) => p.phases.findIndex((x) => x.name === r.b.phase),
    x: (r) => r.b.x,
    y: (r) => r.b.y,
    size: (r) => r.b.width * r.b.depth,
    area: (r) => r.c.totalArea,
    floors: (r) => r.b.floors.map((f) => f.material).join(' / '),
    shell: (r) => r.c.shellS,
    furn: (r) => r.c.furnitureS,
    roof: (r) => r.c.roofS,
    win: (r) => r.c.windowsS,
    base: (r) => r.c.basementS,
    heat: (r) => r.c.heatingS,
    oriel: (r) => r.c.orielsS,
    extra: (r) => r.c.extrasS,
    rent: (r) => r.rentD || null,
    total: (r) => r.c.totalD,
    paid: (r) => ['offen', 'teilweise', 'bezahlt'].indexOf(r.pay),
  }, null, (r) => r.b.id);
  const sumArea = rows.filter((r) => r.b.status !== 'abgewählt').reduce((a, r) => a + r.c.totalArea, 0);
  return (
    <div className="table-wrap">
      <div className="btn-row table-tools">
        <label className="check">
          <input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} data-testid="table-edit" /> Direkt in der Tabelle bearbeiten
        </label>
        <span className="muted small">⌖ springt im Plan zum Gebäude · Zeile anklicken wählt es aus · Spaltenkopf sortiert</span>
      </div>
      <table className={`grid ${edit ? 'edit-table' : ''}`} data-testid="building-table">
        <thead>
          <tr>
            <th aria-label="Im Plan zeigen" />
            {th('name', 'Name')}
            {th('cat', 'Typ')}
            {th('status', 'Status')}
            {th('phase', 'Phase', undefined, 'Sortiert nach Reihenfolge der Bauphasen')}
            {th('x', 'X', 'num')}
            {th('y', 'Y', 'num')}
            {th('size', 'B × T', 'num', 'Sortiert nach Grundfläche')}
            {th('area', 'Fläche', 'num')}
            {th('floors', 'Geschosse')}
            {th('shell', 'Rohbau', 'num')}
            {th('furn', 'Möbel', 'num')}
            {th('roof', 'Dach', 'num')}
            {th('win', 'Fenster', 'num')}
            {th('base', 'Keller', 'num')}
            {th('heat', 'Heizung', 'num')}
            {th('oriel', 'Erker', 'num')}
            {th('extra', 'Sonst.', 'num')}
            {th('rent', 'Miete/Jahr', 'num', 'Mietertrag pro Jahr (Planungsannahme)')}
            {th('total', 'Summe (D)', 'num')}
            {th('paid', 'bezahlt', undefined, 'Als bezahlt markieren (grün)')}
          </tr>
        </thead>
        <tbody>
          {sort(rows).map(({ b, c, rentD, line, pay }) => (
            <tr
              key={b.id}
              className={`${isSelected(selection, 'building', b.id) ? 'selected' : ''} ${b.status} ${paidClass(pay)}`}
              onClick={() => select({ kind: 'building', id: b.id })}
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && select({ kind: 'building', id: b.id })}
              data-testid={`row-${b.id}`}
            >
              <td><GotoButton id={b.id} kind="building" label={b.name} /></td>
              {edit ? (
                <>
                  <td className="cell-name">
                    <div className="cell-flex">
                      {b.parentId ? <span title="Anbau">↳</span> : null}
                      <TextField label="" value={b.name} onChange={(v) => setB(b.id, 'name', (x) => void (x.name = v))} testId={`cell-name-${b.id}`} />
                      {b.rental && b.rental.mode !== 'keine' && <span className="tag rent" title="zur Vermietung markiert">Miete</span>}
                    </div>
                  </td>
                  <td className="cell-cat"><SelectField label="" value={b.category} options={categories.map((k) => ({ value: k, label: categoryLabel(k) }))} onChange={(v) => setB(b.id, 'cat', (x) => void (x.category = v))} /></td>
                  <td><SelectField label="" value={b.status} options={BUILDING_STATUSES} onChange={(v) => setB(b.id, 'status', (x) => void (x.status = v))} testId={`cell-status-${b.id}`} /></td>
                  <td><PhaseSelect label="" value={b.phase} onChange={(v) => setB(b.id, 'phase', (x) => void (x.phase = v))} testId={`cell-phase-${b.id}`} /></td>
                  <td className="num cell-num"><NumberField label="" value={b.x} onChange={(v) => setB(b.id, 'x', (x) => void (x.x = v))} /></td>
                  <td className="num cell-num"><NumberField label="" value={b.y} onChange={(v) => setB(b.id, 'y', (x) => void (x.y = v))} /></td>
                  <td className="num">
                    <div className="cell-flex cell-num">
                      <NumberField label="" min={0.1} value={b.width} onChange={(v) => setB(b.id, 'w', (x) => void (x.width = v))} title="Breite EG (Schritt)" testId={`cell-width-${b.id}`} />
                      ×
                      <NumberField label="" min={0.1} value={b.depth} onChange={(v) => setB(b.id, 'd', (x) => void (x.depth = v))} title="Tiefe EG (Schritt)" />
                    </div>
                  </td>
                </>
              ) : (
                <>
                  <td>{b.parentId ? '↳ ' : ''}{b.name}{b.rental && b.rental.mode !== 'keine' && <span className="tag rent" title="zur Vermietung markiert">Miete</span>}</td>
                  <td>{categoryLabel(b.category)}</td>
                  <td>{b.status}</td>
                  <td>{b.phase}</td>
                  <td className="num">{formatNum(b.x)}</td>
                  <td className="num">{formatNum(b.y)}</td>
                  <td className="num">{formatNum(b.width)} × {formatNum(b.depth)}</td>
                </>
              )}
              <td className="num">{formatNum(c.totalArea)}</td>
              <td>{b.floors.map((f) => f.material).join(' / ')}</td>
              <td className="num">{d(c.shellS)}</td>
              <td className="num">{d(c.furnitureS)}</td>
              <td className="num">{d(c.roofS)}</td>
              <td className="num">{d(c.windowsS)}</td>
              <td className="num">{d(c.basementS)}</td>
              <td className="num">{d(c.heatingS)}</td>
              <td className="num">{d(c.orielsS)}</td>
              <td className="num">{d(c.extrasS)}</td>
              <td className="num">{rentD > 0 ? formatD(rentD) : ''}</td>
              <td className="num strong" data-testid={`row-cost-${b.id}`}>{formatD(c.totalD)}</td>
              <td>{line ? <PaidCell line={line} /> : null}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={8}>Summe aktive Gebäude</td>
            <td className="num">{formatNum(sumArea)}</td>
            <td colSpan={9} />
            <td className="num">{derived.income.buildingsD > 0 ? formatD(derived.income.buildingsD) : ''}</td>
            <td className="num strong" data-testid="table-buildings-total">{formatD(derived.summary.buildingsD)}</td>
            <td className="small paid-text">{(() => {
              const paid = rows.reduce((a, r) => a + (r.line ? linePaidD(p, r.line) : 0), 0);
              return paid > 0 ? `${formatD(paid)} bezahlt` : '';
            })()}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CostsTab() {
  const { project: p, derived, select, selection, update } = useStore();
  const s = derived.summary;
  const inc = derived.income;
  const [view, setView] = useState<'phase' | 'group'>('phase');
  const groups: CostGroup[] = ['Gebäude', 'Infrastruktur', 'Grundstück'];
  const createPhase = useCreatePhase();
  type Line = (typeof derived.lines)[number];
  const lineSort = useSort<Line>({
    group: (l) => groups.indexOf(l.group),
    label: (l) => l.label,
    phase: (l) => p.phases.findIndex((x) => x.name === l.phase),
    status: (l) => l.status,
    qty: (l) => l.quantity,
    unit: (l) => l.unit,
    price: (l) => l.unitPriceS,
    amount: (l) => l.amountS,
    paid: (l) => ['offen', 'teilweise', 'bezahlt'].indexOf(paymentState(p, l)),
    source: (l) => l.source,
  });
  type Ph = (typeof s.byPhase)[number];
  const phaseSort = useSort<Ph>({
    phase: (x) => s.byPhase.indexOf(x),
    b: (x) => x.buildingsD,
    i: (x) => x.infrastructureD,
    l: (x) => x.landD,
    t: (x) => x.totalD,
    r: (x) => x.withReserveD,
    c: (x) => x.cumulativeD,
    paid: (x) => x.paidD,
    open: (x) => x.openD,
  });
  const [edit, setEdit] = useState(true);
  const setLine = (l: Line, field: 'phase' | 'status', v: string) =>
    update((d) => void setObjectPhaseStatus(d, l.edit!.key, field, v), `line:${l.edit!.key}:${field}`);
  const statusOptions = (l: Line) =>
    l.edit?.status === 'full'
      ? [{ value: 'geplant', label: 'geplant' }, { value: 'bestehend', label: 'bestehend' }, { value: 'abgewählt', label: 'abgewählt (entfällt)' }]
      : l.edit?.key === 'land'
        ? [{ value: 'geplant', label: 'geplant' }, { value: 'gekauft', label: 'gekauft' }]
        : [{ value: 'geplant', label: 'geplant' }, { value: 'bestehend', label: 'bestehend' }];
  // Grund: intern „bestehend“, angezeigt als „gekauft“
  const statusValue = (l: Line) => (l.edit?.key === 'land' && l.status === 'bestehend' ? 'gekauft' : l.status);
  const lineRow = (l: Line) => (
    <tr
      key={l.id}
      className={`${paidClass(paymentState(p, l))} ${l.refId && isSelected(selection, kindOfId(p, l.refId) ?? 'building', l.refId) ? 'selected' : ''}`}
      onClick={() => {
        const k = l.refId ? kindOfId(p, l.refId) : l.id === 'enclosure' || l.group === 'Grundstück' ? 'site' : null;
        if (k) select({ kind: k, id: l.refId ?? 'site' });
      }}
    >
      <td>{l.group}</td>
      <td><div className="cell-flex">{l.refId ? <GotoButton id={l.refId} label={l.label} /> : (l.id === 'enclosure' || l.group === 'Grundstück') && <GotoButton id="site" kind="site" label={l.label} />}<span>{l.label}</span></div></td>
      <td>{edit && l.edit ? <PhaseSelect label="" value={l.phase} onChange={(v) => setLine(l, 'phase', v)} testId={`line-phase-${l.id}`} /> : l.phase}</td>
      <td>
        {edit && l.edit?.status ? (
          <SelectField label="" value={statusValue(l)} options={statusOptions(l)} onChange={(v) => setLine(l, 'status', v)} testId={`line-status-${l.id}`} />
        ) : (
          <span title={l.edit && !l.edit.status ? 'Status folgt der Umfriedung bzw. ist nicht getrennt wählbar' : undefined}>{statusValue(l)}</span>
        )}
      </td>
      <td className="num">{formatNum(l.quantity)}</td>
      <td>{l.unit}</td>
      <td className="num">{formatNum(l.unitPriceS)}</td>
      <td className="num">{formatD(sToD(l.amountS, p.rules))}</td>
      <td><PaidCell line={l} showAmount={edit} /></td>
      <td className="muted">{l.source}</td>
    </tr>
  );
  return (
    <div className="cost-tab">
      <div className="cost-summary">
        <table className="mini" data-testid="cost-summary">
          <tbody>
            <tr><td>Gebäude</td><td>{formatD(s.buildingsD)}</td></tr>
            <tr><td>Infrastruktur</td><td>{formatD(s.infrastructureD)}</td></tr>
            <tr><td>Grundstück inkl. Nebenkosten</td><td>{formatD(s.landD)}</td></tr>
            <tr className="sum"><td>Gesamt ohne Reserve</td><td data-testid="cost-total">{formatD(s.totalD)}</td></tr>
            <tr><td>Kostenreserve {formatNum(p.reserveFraction * 100)} % (Planungsannahme)</td><td>{formatD(s.reserveD)}</td></tr>
            <tr className="sum"><td>Budget inkl. Reserve</td><td data-testid="cost-budget">{formatD(s.budgetD)}</td></tr>
            <tr><td>davon bestehend (bereits entstanden)</td><td>{formatD(s.existingD)}</td></tr>
            <tr><td>davon geplant</td><td>{formatD(s.plannedD)}</td></tr>
          </tbody>
        </table>
        <h4>Zahlungen</h4>
        <table className="mini pay-summary" data-testid="pay-summary">
          <tbody>
            <tr className="paid"><td>✔ bereits bezahlt</td><td data-testid="paid-total">{formatD(s.paidD)}</td></tr>
            {s.extraPaidD > 0 && <tr className="muted small"><td>davon weitere Zahlungen (Bauphasen)</td><td>{formatD(s.extraPaidD)}</td></tr>}
            <tr className="sum open"><td>noch zu zahlen</td><td data-testid="open-total">{formatD(s.openD)}</td></tr>
            <tr className="open"><td>noch zu zahlen inkl. Reserve</td><td>{formatD(s.openBudgetD)}</td></tr>
          </tbody>
        </table>
        <div className="pay-bar" title={`${formatNum(Math.round((s.paidD / (s.totalD || 1)) * 1000) / 10)} % bezahlt`}>
          <div style={{ width: `${Math.min(100, (s.paidD / (s.totalD || 1)) * 100)}%` }} />
        </div>
        <p className="muted small">Positionen rechts in der Spalte „bezahlt“ abhaken (grün markiert); Teilbeträge über das Betragsfeld.</p>
        <h4>Erträge aus Zonen und Vermietung (Planungsannahme)</h4>
        {inc.items.length === 0 ? (
          <p className="muted small">Noch keine Erträge erfasst. Zone oder Gebäude anklicken und unter „Ertragswert“ bzw. „Vermietung“ einen Betrag eintragen.</p>
        ) : (
          <table className="mini" data-testid="income-summary">
            <tbody>
              {inc.items.map((z) => (
                <tr key={z.id} onClick={() => select({ kind: z.kind, id: z.id })}><td>{z.kind === 'building' ? '🏠 ' : ''}{z.name}</td><td>{formatD(z.annualD)}/Jahr</td></tr>
              ))}
              <tr className="sum"><td>Summe pro Jahr</td><td data-testid="income-total">{formatD(inc.annualD)}</td></tr>
              {inc.paybackYears !== null && <tr><td>Kosten (ohne Reserve) gedeckt nach</td><td>{formatNum(Math.round(inc.paybackYears * 10) / 10)} Jahren</td></tr>}
            </tbody>
          </table>
        )}
        <h4>Nach Kostenart</h4>
        <table className="mini">
          <tbody>
            {Object.entries(s.byCategoryD).filter(([, v]) => v !== 0).map(([k, v]) => (
              <tr key={k}><td>{categoryLabel(k)}</td><td>{formatD(v)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Nicht enthalten: Spezialwerkzeuge, Tiere, Bewaffnung, Betriebsmittel, laufender Unterhalt. Wehrbau-Möblierung
          umfasst laut S. 124 Grundproviant für 2 Monate, keine Bewaffnung. Kein gesonderter Arbeitslohn (keine Regelgrundlage).
          Erträge werden nie mit den Baukosten verrechnet.
        </p>
      </div>
      <div className="table-wrap">
        <div className="btn-row">
          <label>
            Gliederung{' '}
            <select value={view} onChange={(e) => setView(e.target.value as 'phase' | 'group')} aria-label="Gliederung der Kostenpositionen" data-testid="cost-view">
              <option value="phase">nach Bauphase</option>
              <option value="group">nach Kostengruppe</option>
            </select>
          </label>
          <button onClick={createPhase} data-testid="cost-new-phase">+ Neue Bauphase</button>
          <label className="check">
            <input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} /> Phase/Status direkt bearbeiten
          </label>
        </div>
        {view === 'phase' && (
          <table className="grid" data-testid="phase-cost-table">
            <thead>
              <tr>
                {phaseSort.th('phase', 'Bauphase')}
                {phaseSort.th('b', 'Gebäude', 'num')}
                {phaseSort.th('i', 'Infrastruktur', 'num')}
                {phaseSort.th('l', 'Grundstück', 'num')}
                {phaseSort.th('t', 'Summe', 'num')}
                {phaseSort.th('r', 'mit Reserve', 'num')}
                {phaseSort.th('c', 'kumuliert', 'num')}
                {phaseSort.th('paid', 'bezahlt', 'num')}
                {phaseSort.th('open', 'offen', 'num')}
              </tr>
            </thead>
            <tbody>
              {phaseSort.sort(s.byPhase).map((ph) => (
                <tr key={ph.phase}>
                  <td>{ph.phase}</td>
                  <td className="num">{formatD(ph.buildingsD)}</td>
                  <td className="num">{formatD(ph.infrastructureD)}</td>
                  <td className="num">{formatD(ph.landD)}</td>
                  <td className="num"><strong>{formatD(ph.totalD)}</strong></td>
                  <td className="num">{formatD(ph.withReserveD)}</td>
                  <td className="num">{formatD(ph.cumulativeD)}</td>
                  <td className="num paid-text">{formatD(ph.paidD)}</td>
                  <td className="num">{formatD(ph.openD)}</td>
                </tr>
              ))}
              <tr className="sum">
                <td>Gesamt</td>
                <td className="num">{formatD(s.buildingsD)}</td>
                <td className="num">{formatD(s.infrastructureD)}</td>
                <td className="num">{formatD(s.landD)}</td>
                <td className="num"><strong>{formatD(s.totalD)}</strong></td>
                <td className="num">{formatD(s.budgetD)}</td>
                <td />
                <td className="num paid-text">{formatD(s.paidD)}</td>
                <td className="num">{formatD(s.openD)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <table className="grid" data-testid="cost-lines">
          <thead>
            <tr>
              {lineSort.th('group', 'Gruppe')}
              {lineSort.th('label', 'Position')}
              {lineSort.th('phase', 'Phase')}
              {lineSort.th('status', 'Status')}
              {lineSort.th('qty', 'Menge', 'num')}
              {lineSort.th('unit', 'Einheit')}
              {lineSort.th('price', 'Preis (S/Einheit)', 'num')}
              {lineSort.th('amount', 'Betrag', 'num')}
              {lineSort.th('paid', 'bezahlt')}
              {lineSort.th('source', 'Quelle')}
            </tr>
          </thead>
          <tbody>
            {view === 'group'
              ? lineSort.state
                ? lineSort.sort(derived.lines).map(lineRow)
                : groups.flatMap((g) => derived.lines.filter((l) => l.group === g).map(lineRow))
              : s.byPhase.flatMap((ph) => {
                  const ls = derived.lines.filter((l) => l.phase === ph.phase);
                  if (ls.length === 0) return [];
                  // innerhalb jeder Bauphase sortieren; ohne Sortierung nach Kostengruppe
                  const ordered = lineSort.state ? lineSort.sort(ls) : groups.flatMap((g) => ls.filter((l) => l.group === g));
                  return [
                    <tr key={`h-${ph.phase}`} className="phase-head"><td colSpan={10}><strong>Bauphase: {ph.phase}</strong></td></tr>,
                    ...ordered.map(lineRow),
                    <tr key={`s-${ph.phase}`} className="sum"><td colSpan={7}>Zwischensumme {ph.phase}</td><td className="num">{formatD(ph.totalD)}</td><td className="num small paid-text" colSpan={2}>{ph.paidLinesD > 0 ? `bezahlt ${formatD(ph.paidLinesD)} · offen ${formatD(ph.totalD - ph.paidLinesD)}` : ''}</td></tr>,
                  ];
                })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function movePhase(list: { id: string }[], id: string, dir: -1 | 1): void {
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const [x] = list.splice(i, 1);
  list.splice(j, 0, x);
}

function PhasesTab() {
  const { project: p, derived, update } = useStore();
  const [name, setName] = useState('');
  return (
    <div className="phases">
      <table className="grid">
        <thead>
          <tr><th>Phase</th><th className="num">Kosten</th><th className="num">davon bestehend</th><th className="num">davon geplant</th><th className="num">kumuliert</th><th className="num" title="als bezahlt markierte Positionen dieser Phase">bezahlte Positionen</th><th className="num" title="Zahlungen, die keiner einzelnen Position zugeordnet sind (z. B. Anzahlungen)">weitere Zahlungen (D)</th><th className="num">noch offen</th><th /></tr>
        </thead>
        <tbody>
          {derived.summary.byPhase.map((ph) => {
            const phase = p.phases.find((x) => x.name === ph.phase);
            const isUndef = ph.phase === UNDEFINED_PHASE;
            const count = countInPhase(p, ph.phase);
            return (
              <tr key={ph.phase}>
                <td>
                  {phase && !isUndef ? (
                    <TextField label="" value={phase.name} onChange={(v) => update((d) => void renamePhase(d, phase.id, v), `phase:${phase.id}`)} />
                  ) : (
                    isUndef
                      ? <span data-testid="phase-undefined"><em>{UNDEFINED_PHASE}</em> <span className="muted small">(ohne Bauphase · Standard für neue Elemente)</span></span>
                      : <span>{ph.phase} <em className="muted">(nicht definiert)</em></span>
                  )}
                </td>
                <td className="num">{formatD(ph.totalD)}</td>
                <td className="num">{formatD(ph.existingD)}</td>
                <td className="num">{formatD(ph.plannedD)}</td>
                <td className="num">{formatD(ph.cumulativeD)}</td>
                <td className="num paid-text">{formatD(ph.paidLinesD)}</td>
                <td className="num">
                  {phase && <NumberField label="" min={0} value={phase.paidD} onChange={(v) => update((d) => { const x = d.phases.find((y) => y.id === phase.id); if (x) x.paidD = v; }, `paid:${phase.id}`)} title="Zahlungen ohne Zuordnung zu einer Position, z. B. Anzahlungen (nicht Teil der Baukosten)" />}
                </td>
                <td className="num">{formatD(ph.openD)}</td>
                <td className="nowrap">
                  {phase && (
                    <>
                      <button className="icon" title="Phase nach oben" disabled={p.phases[0]?.id === phase.id} onClick={() => update((d) => movePhase(d.phases, phase.id, -1))}>↑</button>
                      <button className="icon" title="Phase nach unten" disabled={p.phases[p.phases.length - 1]?.id === phase.id} onClick={() => update((d) => movePhase(d.phases, phase.id, 1))}>↓</button>
                    </>
                  )}
                  {phase && (!isUndef || (count === 0 && !phase.paidD)) && (
                    <button
                      className="icon"
                      data-testid={`phase-delete-${phase.name}`}
                      title={isUndef ? 'Leere Kategorie „Undefiniert“ entfernen' : count > 0 ? `Phase löschen – ${count} Element(e) wandern nach „${UNDEFINED_PHASE}“` : 'Phase löschen'}
                      onClick={() => {
                        if (count > 0 && !window.confirm(`Bauphase „${phase.name}“ löschen?\n\n${count} Element(e) werden in die Kategorie „${UNDEFINED_PHASE}“ verschoben${phase.paidD ? `, die Pauschalzahlung (${formatD(phase.paidD)}) ebenfalls` : ''}.\nRückgängig mit Strg+Z.`)) return;
                        update((d) => void deletePhase(d, phase.id));
                      }}
                    >✕</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="btn-row">
        <input placeholder="Neue Phase, z. B. Vicus I" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Bauphase" />
        <button disabled={!name.trim() || name.trim() === UNDEFINED_PHASE || p.phases.some((x) => x.name === name.trim())} onClick={() => { update((d) => void d.phases.push({ id: newId('phase'), name: name.trim(), paidD: 0 })); setName(''); }}>+ Phase</button>
      </div>
      <p className="muted small">Die Planansicht lässt sich in der Kopfzeile nach Phase filtern. Gesamtfläche aktiver Gebäude: {formatArea(p.buildings.filter((b) => b.status !== 'abgewählt').reduce((a, b) => a + buildingCost(b, p.rules, p.variants).totalArea, 0))}.</p>
    </div>
  );
}
