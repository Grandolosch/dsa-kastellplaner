import { useState } from 'react';
import { useStore, isSelected } from '../state/store';
import { buildingCost, sToD, type CostGroup } from '../rules/costs';
import { formatArea, formatD, formatNum } from './format';
import { categoryLabel } from './colors';
import { PopulationTab } from './PopulationTab';
import { RulesTab } from './RulesTab';
import { IssueList } from './IssueList';
import { ProjectsTab } from './ProjectsTab';
import { NumberField, TextField } from './controls';
import { newId } from '../domain/defaults';
import { useCreatePhase } from './PhaseSelect';

const TABS = [
  ['gebaeude', 'Gebäudeliste'],
  ['kosten', 'Kosten'],
  ['bevoelkerung', 'Bevölkerung'],
  ['phasen', 'Bauphasen'],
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
        {tab === 'regeln' && <RulesTab />}
        {tab === 'pruefung' && <IssueList issues={derived.issues} />}
        {tab === 'projekte' && <ProjectsTab />}
      </div>
    </section>
  );
}

function BuildingTable() {
  const { project: p, derived, selection, select } = useStore();
  const d = (s: number) => formatNum(Math.round(sToD(s, p.rules) * 100) / 100);
  let sumArea = 0;
  return (
    <div className="table-wrap">
      <table className="grid" data-testid="building-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Typ</th>
            <th>Status</th>
            <th>Phase</th>
            <th className="num">X</th>
            <th className="num">Y</th>
            <th className="num">B × T</th>
            <th className="num">Fläche</th>
            <th>Geschosse</th>
            <th className="num">Rohbau</th>
            <th className="num">Möbel</th>
            <th className="num">Dach</th>
            <th className="num">Fenster</th>
            <th className="num">Keller</th>
            <th className="num">Heizung</th>
            <th className="num">Erker</th>
            <th className="num">Sonst.</th>
            <th className="num">Summe (D)</th>
          </tr>
        </thead>
        <tbody>
          {p.buildings.map((b) => {
            const c = buildingCost(b, p.rules, p.variants);
            if (b.status !== 'abgewählt') sumArea += c.totalArea;
            return (
              <tr
                key={b.id}
                className={`${isSelected(selection, 'building', b.id) ? 'selected' : ''} ${b.status}`}
                onClick={() => select({ kind: 'building', id: b.id })}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && select({ kind: 'building', id: b.id })}
                data-testid={`row-${b.id}`}
              >
                <td>{b.parentId ? '↳ ' : ''}{b.name}</td>
                <td>{categoryLabel(b.category)}</td>
                <td>{b.status}</td>
                <td>{b.phase}</td>
                <td className="num">{formatNum(b.x)}</td>
                <td className="num">{formatNum(b.y)}</td>
                <td className="num">{formatNum(b.width)} × {formatNum(b.depth)}</td>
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
                <td className="num strong" data-testid={`row-cost-${b.id}`}>{formatD(c.totalD)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={7}>Summe aktive Gebäude</td>
            <td className="num">{formatNum(sumArea)}</td>
            <td colSpan={9} />
            <td className="num strong" data-testid="table-buildings-total">{formatD(derived.summary.buildingsD)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CostsTab() {
  const { project: p, derived, select } = useStore();
  const s = derived.summary;
  const inc = derived.income;
  const [view, setView] = useState<'phase' | 'group'>('phase');
  const groups: CostGroup[] = ['Gebäude', 'Infrastruktur', 'Grundstück'];
  const createPhase = useCreatePhase();
  const lineRow = (l: (typeof derived.lines)[number]) => (
    <tr key={l.id} onClick={() => l.refId && l.group === 'Gebäude' && select({ kind: 'building', id: l.refId })}>
      <td>{l.group}</td>
      <td>{l.label}</td>
      <td>{l.phase}</td>
      <td>{l.status}</td>
      <td className="num">{formatNum(l.quantity)}</td>
      <td>{l.unit}</td>
      <td className="num">{formatNum(l.unitPriceS)}</td>
      <td className="num">{formatD(sToD(l.amountS, p.rules))}</td>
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
        <h4>Erträge aus Zonen (Planungsannahme)</h4>
        {inc.zones.length === 0 ? (
          <p className="muted small">Noch keine Erträge erfasst. Zone in der Karte anklicken und unter „Ertragswert“ z. B. eine Untervermietung eintragen.</p>
        ) : (
          <table className="mini" data-testid="income-summary">
            <tbody>
              {inc.zones.map((z) => (
                <tr key={z.id} onClick={() => select({ kind: 'zone', id: z.id })}><td>{z.name}</td><td>{formatD(z.annualD)}/Jahr</td></tr>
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
        </div>
        {view === 'phase' && (
          <table className="grid" data-testid="phase-cost-table">
            <thead>
              <tr><th>Bauphase</th><th className="num">Gebäude</th><th className="num">Infrastruktur</th><th className="num">Grundstück</th><th className="num">Summe</th><th className="num">mit Reserve</th><th className="num">kumuliert</th><th className="num">bezahlt</th><th className="num">offen</th></tr>
            </thead>
            <tbody>
              {s.byPhase.map((ph) => (
                <tr key={ph.phase}>
                  <td>{ph.phase}</td>
                  <td className="num">{formatD(ph.buildingsD)}</td>
                  <td className="num">{formatD(ph.infrastructureD)}</td>
                  <td className="num">{formatD(ph.landD)}</td>
                  <td className="num"><strong>{formatD(ph.totalD)}</strong></td>
                  <td className="num">{formatD(ph.withReserveD)}</td>
                  <td className="num">{formatD(ph.cumulativeD)}</td>
                  <td className="num">{formatD(ph.paidD)}</td>
                  <td className="num">{formatD(Math.max(0, ph.totalD - ph.paidD))}</td>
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
                <td className="num">{formatD(s.byPhase.reduce((a, x) => a + x.paidD, 0))}</td>
                <td />
              </tr>
            </tbody>
          </table>
        )}
        <table className="grid" data-testid="cost-lines">
          <thead>
            <tr><th>Gruppe</th><th>Position</th><th>Phase</th><th>Status</th><th className="num">Menge</th><th>Einheit</th><th className="num">Preis (S/Einheit)</th><th className="num">Betrag</th><th>Quelle</th></tr>
          </thead>
          <tbody>
            {view === 'group'
              ? groups.flatMap((g) => derived.lines.filter((l) => l.group === g).map(lineRow))
              : s.byPhase.flatMap((ph) => {
                  const ls = derived.lines.filter((l) => l.phase === ph.phase);
                  if (ls.length === 0) return [];
                  return [
                    <tr key={`h-${ph.phase}`} className="phase-head"><td colSpan={9}><strong>Bauphase: {ph.phase}</strong></td></tr>,
                    ...groups.flatMap((g) => ls.filter((l) => l.group === g).map(lineRow)),
                    <tr key={`s-${ph.phase}`} className="sum"><td colSpan={7}>Zwischensumme {ph.phase}</td><td className="num">{formatD(ph.totalD)}</td><td /></tr>,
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
          <tr><th>Phase</th><th className="num">Kosten</th><th className="num">davon bestehend</th><th className="num">davon geplant</th><th className="num">kumuliert</th><th className="num">bereits bezahlt (D)</th><th /></tr>
        </thead>
        <tbody>
          {derived.summary.byPhase.map((ph) => {
            const phase = p.phases.find((x) => x.name === ph.phase);
            const used = p.buildings.some((b) => b.phase === ph.phase);
            return (
              <tr key={ph.phase}>
                <td>
                  {phase ? (
                    <TextField label="" value={phase.name} onChange={(v) => update((d) => {
                      const old = phase.name;
                      const x = d.phases.find((y) => y.id === phase.id);
                      if (!x || !v) return;
                      x.name = v;
                      // Umbenennen konsistent auf alle Objekte übertragen
                      for (const b of d.buildings) if (b.phase === old) b.phase = v;
                      for (const t of d.templates) if (t.phase === old) t.phase = v;
                      const inf = d.infrastructure;
                      if (inf.enclosure.phase === old) inf.enclosure.phase = v;
                      for (const o of [...inf.gates, ...inf.wells, ...inf.paving, ...inf.courtyardWalls, ...inf.sewerSegments, ...d.parcels]) if (o.phase === old) o.phase = v;
                      if (d.settings.phaseFilter === old) d.settings.phaseFilter = v;
                    }, `phase:${phase.id}`)} />
                  ) : (
                    <span>{ph.phase} <em className="muted">(nicht definiert)</em></span>
                  )}
                </td>
                <td className="num">{formatD(ph.totalD)}</td>
                <td className="num">{formatD(ph.existingD)}</td>
                <td className="num">{formatD(ph.plannedD)}</td>
                <td className="num">{formatD(ph.cumulativeD)}</td>
                <td className="num">
                  {phase && <NumberField label="" min={0} value={phase.paidD} onChange={(v) => update((d) => { const x = d.phases.find((y) => y.id === phase.id); if (x) x.paidD = v; }, `paid:${phase.id}`)} title="Buchhaltung: bereits gezahlte Beträge (nicht Teil der Baukosten)" />}
                </td>
                <td className="nowrap">
                  {phase && (
                    <>
                      <button className="icon" title="Phase nach oben" disabled={p.phases[0]?.id === phase.id} onClick={() => update((d) => movePhase(d.phases, phase.id, -1))}>↑</button>
                      <button className="icon" title="Phase nach unten" disabled={p.phases[p.phases.length - 1]?.id === phase.id} onClick={() => update((d) => movePhase(d.phases, phase.id, 1))}>↓</button>
                    </>
                  )}
                  {phase && !used && derived.summary.byPhase.find((x) => x.phase === phase.name)?.totalD === 0 && (
                    <button className="icon" title="Leere Phase löschen" onClick={() => update((d) => { d.phases = d.phases.filter((x) => x.id !== phase.id); })}>✕</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="btn-row">
        <input placeholder="Neue Phase, z. B. Vicus I" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Bauphase" />
        <button disabled={!name.trim() || p.phases.some((x) => x.name === name.trim())} onClick={() => { update((d) => void d.phases.push({ id: newId('phase'), name: name.trim(), paidD: 0 })); setName(''); }}>+ Phase</button>
      </div>
      <p className="muted small">Die Planansicht lässt sich in der Kopfzeile nach Phase filtern. Gesamtfläche aktiver Gebäude: {formatArea(p.buildings.filter((b) => b.status !== 'abgewählt').reduce((a, b) => a + buildingCost(b, p.rules, p.variants).totalArea, 0))}.</p>
    </div>
  );
}
