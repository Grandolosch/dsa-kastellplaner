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
  const groups: CostGroup[] = ['Gebäude', 'Infrastruktur', 'Grundstück'];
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
        </p>
      </div>
      <div className="table-wrap">
        <table className="grid" data-testid="cost-lines">
          <thead>
            <tr><th>Gruppe</th><th>Position</th><th>Phase</th><th>Status</th><th className="num">Menge</th><th>Einheit</th><th className="num">Preis (S/Einheit)</th><th className="num">Betrag</th><th>Quelle</th></tr>
          </thead>
          <tbody>
            {groups.flatMap((g) =>
              derived.lines.filter((l) => l.group === g).map((l) => (
                <tr key={l.id} onClick={() => l.refId && l.group === 'Gebäude' && select({ kind: 'building', id: l.refId })}>
                  <td>{g}</td>
                  <td>{l.label}</td>
                  <td>{l.phase}</td>
                  <td>{l.status}</td>
                  <td className="num">{formatNum(l.quantity)}</td>
                  <td>{l.unit}</td>
                  <td className="num">{formatNum(l.unitPriceS)}</td>
                  <td className="num">{formatD(sToD(l.amountS, p.rules))}</td>
                  <td className="muted">{l.source}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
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
                <td>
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
