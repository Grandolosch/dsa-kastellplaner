import { useStore, isSelected } from '../state/store';
import { buildingCost, isActive } from '../rules/costs';
import { buildingAnnualRentD, zoneAnnualIncomeD, zoneLandValueD } from '../rules/income';
import { rectArea } from '../geometry/geometry';
import { formatD, formatNum } from './format';
import { useSort } from './sortable';
import { GotoButton } from './GotoButton';
import { DEFAULT_LEASE_RATE, DEFAULT_RENT_RATE, SALARY_ROLES, type SalaryRole, type StaffEntry } from '../domain/types';
import { ext } from '../rules/source';
import { newId } from '../domain/defaults';
import { NumberField, SelectField, TextField } from './controls';
import type { Project } from '../domain/types';

/** Jahressold eines Personaleintrags in S (eigener Wert oder Regelwert R&S S. 186) */
export function staffSalaryS(p: Project, e: StaffEntry): number {
  if (typeof e.salaryS === 'number') return e.salaryS;
  return e.role === 'eigene' ? 0 : ext(p.rules).salariesS[e.role] ?? 0;
}

interface RentRow {
  kind: 'building' | 'zone';
  id: string;
  name: string;
  tenant: string;
  basis: string;
  area: number;
  monthD: number;
  yearD: number;
  /** Baukosten (Gebäude) bzw. Bodenwert (Zone, falls aus Bodenpreis) */
  valueD: number | null;
  paybackYears: number | null;
  phase: string;
  inactive: boolean;
}

const period = (x: 'jahr' | 'monat') => (x === 'monat' ? 'pro Monat' : 'pro Jahr');

/** Reiter „Vermietung“: alle vermieteten bzw. verpachteten Gebäude und Zonen auf einen Blick. */
export function RentalTab() {
  const { project: p, derived, selection, select, update, notify } = useStore();
  const rows: RentRow[] = [];
  for (const b of p.buildings) {
    const r = b.rental;
    if (!r || r.mode === 'keine') continue;
    const c = buildingCost(b, p.rules, p.variants);
    const yearD = buildingAnnualRentD(b, p);
    rows.push({
      kind: 'building',
      id: b.id,
      name: b.name,
      tenant: r.note,
      basis:
        r.mode === 'pauschal'
          ? `${formatD(r.amountD)} ${period(r.period)}`
          : r.mode === 'prozentBaupreis'
            ? `${formatNum(Math.round((r.rate ?? DEFAULT_RENT_RATE) * 1000) / 10)} % vom Baupreis pro Jahr`
            : `${formatD(r.amountD)} je RS ${period(r.period)}`,
      area: c.totalArea,
      monthD: yearD / 12,
      yearD,
      valueD: c.totalD,
      paybackYears: yearD > 0 ? c.totalD / yearD : null,
      phase: b.phase,
      inactive: !isActive(b.status),
    });
  }
  for (const z of p.zones) {
    const inc = z.income;
    if (!inc || inc.mode === 'keine') continue;
    const yearD = zoneAnnualIncomeD(z);
    const lease = inc.mode === 'bodenwert';
    rows.push({
      kind: 'zone',
      id: z.id,
      name: z.name,
      tenant: inc.note,
      basis: lease
        ? `Pacht ${formatNum(Math.round((inc.leaseRate ?? DEFAULT_LEASE_RATE) * 1000) / 10)} % vom Bodenwert (${formatNum(inc.landPriceS ?? 0)} S/RS)`
        : inc.mode === 'pauschal'
          ? `${formatD(inc.amountD)} ${period(inc.period)}`
          : `${formatD(inc.amountD)} je RS ${period(inc.period)}`,
      area: rectArea(z),
      monthD: yearD / 12,
      yearD,
      valueD: lease ? zoneLandValueD(z) : null,
      paybackYears: null,
      phase: '',
      inactive: z.kind === 'reserve' && !z.purchased,
    });
  }
  const { sort, th } = useSort<RentRow>({
    kind: (r) => (r.kind === 'building' ? 'Gebäude' : 'Zone'),
    name: (r) => r.name,
    tenant: (r) => r.tenant,
    basis: (r) => r.basis,
    area: (r) => r.area,
    month: (r) => r.monthD,
    year: (r) => r.yearD,
    value: (r) => r.valueD,
    payback: (r) => r.paybackYears,
  });
  const unrented = p.buildings.filter((b) => isActive(b.status) && (!b.rental || b.rental.mode === 'keine'));
  const inc = derived.income;

  const markBuilding = (id: string) => {
    if (!id) return;
    update((d) => {
      const b = d.buildings.find((x) => x.id === id);
      if (b) b.rental = { mode: 'pauschal', amountD: b.rental?.amountD ?? 0, period: b.rental?.period ?? 'jahr', note: b.rental?.note ?? '' };
    });
    select({ kind: 'building', id });
    notify('Gebäude zur Vermietung markiert – rechts Miete und Mieter eintragen.');
  };

  return (
    <div className="rental-tab">
      <div className="btn-row">
        <label>
          Gebäude zur Vermietung markieren{' '}
          <select value="" onChange={(e) => markBuilding(e.target.value)} aria-label="Gebäude zur Vermietung markieren" data-testid="rental-add">
            <option value="">– Gebäude wählen –</option>
            {unrented.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </label>
        <span className="muted small">Zonen: Zone im Plan anklicken → „Ertragswert“.</span>
      </div>
      {rows.length === 0 ? (
        <p className="muted">Noch nichts vermietet oder verpachtet.</p>
      ) : (
        <div className="table-wrap">
          <table className="grid" data-testid="rental-table">
            <thead>
              <tr>
                {th('kind', 'Art')}
                {th('name', 'Name')}
                {th('tenant', 'Mieter / Nutzung')}
                {th('basis', 'Berechnung')}
                {th('area', 'Fläche (RS)', 'num')}
                {th('month', 'pro Monat', 'num')}
                {th('year', 'pro Jahr', 'num')}
                {th('value', 'Baukosten / Bodenwert', 'num')}
                {th('payback', 'gedeckt nach', 'num', 'Jahre, bis die Miete die Baukosten des Gebäudes deckt')}
              </tr>
            </thead>
            <tbody>
              {sort(rows).map((r) => (
                <tr
                  key={r.id}
                  className={`${isSelected(selection, r.kind, r.id) ? 'selected' : ''} ${r.inactive ? 'abgewählt' : ''}`}
                  onClick={() => select({ kind: r.kind, id: r.id })}
                  data-testid={`rental-row-${r.id}`}
                >
                  <td><div className="cell-flex"><GotoButton id={r.id} kind={r.kind} label={r.name} />{r.kind === 'building' ? 'Gebäude' : 'Zone'}</div></td>
                  <td>{r.name}{r.inactive && <span className="muted small"> ({r.kind === 'building' ? 'abgewählt' : 'Grund nicht erworben'})</span>}</td>
                  <td>{r.tenant}</td>
                  <td className="small">{r.basis}</td>
                  <td className="num">{formatNum(r.area)}</td>
                  <td className="num">{formatD(r.monthD)}</td>
                  <td className="num strong">{formatD(r.yearD)}</td>
                  <td className="num">{r.valueD !== null ? formatD(r.valueD) : ''}</td>
                  <td className="num">{r.paybackYears !== null ? `${formatNum(Math.round(r.paybackYears * 10) / 10)} J.` : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Summe (Gebäude {formatD(inc.buildingsD)} · Zonen {formatD(inc.zonesD)})</td>
                <td className="num">{formatD(inc.annualD / 12)}</td>
                <td className="num strong" data-testid="rental-total">{formatD(inc.annualD)}</td>
                <td colSpan={2} className="num">
                  {inc.paybackYears !== null && `Gesamtkosten gedeckt nach ${formatNum(Math.round(inc.paybackYears * 10) / 10)} Jahren`}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <StaffSection incomeD={inc.annualD} />
      <p className="muted small">
        Mieten und Pachten sind Planungsannahmen und werden nie mit den Baukosten verrechnet. Richtwert laut R&S S. 180:
        Jahresmiete etwa 1/20 des Kaufwerts (= Vorschlag 5 %), ausgewürfelt Kaufwert / (2W6+13); üblich sind eine
        Jahresmiete Kaution und ein Jahr Vorauszahlung.
        Abgewählte Gebäude und Zonen auf nicht erworbenem Grund zählen nicht zur Summe bzw. sind markiert.
      </p>
    </div>
  );
}


/** Laufende Kosten: Personal mit Jahresbesoldung (R&S S. 186) */
function StaffSection({ incomeD }: { incomeD: number }) {
  const { project: p, update } = useStore();
  const staff = p.staff ?? [];
  const set = (id: string, key: string, f: (e: StaffEntry) => void) =>
    update((d) => { const e = d.staff?.find((x) => x.id === id); if (e) f(e as StaffEntry); }, `staff:${id}:${key}`);
  const totalS = staff.reduce((a, e) => a + staffSalaryS(p, e) * (e.count || 0), 0);
  const totalD = totalS / (p.rules.silverPerDucat || 10);
  return (
    <div className="staff" data-testid="staff">
      <h4>Personal und Besoldung (laufende Kosten, R&S S. 186)</h4>
      {staff.length > 0 && (
        <table className="grid">
          <thead>
            <tr><th>Amt</th><th>Bezeichnung</th><th className="num">Anzahl</th><th className="num">Sold S/Jahr</th><th className="num">Summe/Jahr</th><th /></tr>
          </thead>
          <tbody>
            {staff.map((e) => (
              <tr key={e.id}>
                <td>
                  <SelectField
                    label=""
                    value={e.role}
                    options={[...SALARY_ROLES.map((r) => ({ value: r, label: `${r} (${ext(p.rules).salariesS[r]} S)` })), { value: 'eigene', label: 'eigenes Amt' }]}
                    onChange={(v: SalaryRole | 'eigene') => set(e.id, 'role', (x) => { x.role = v; x.salaryS = undefined; if (v !== 'eigene') x.label = v; })}
                  />
                </td>
                <td><TextField label="" value={e.label} onChange={(v) => set(e.id, 'label', (x) => void (x.label = v))} /></td>
                <td className="num"><NumberField label="" min={0} integer value={e.count} onChange={(v) => set(e.id, 'count', (x) => void (x.count = v))} testId={`staff-count-${e.id}`} /></td>
                <td className="num">
                  <NumberField label="" min={0} value={staffSalaryS(p, e)} onChange={(v) => set(e.id, 'sal', (x) => void (x.salaryS = x.role !== 'eigene' && v === ext(p.rules).salariesS[x.role] ? undefined : v))} title="Regelwert R&S S. 186; eigene Werte überschreiben ihn" />
                </td>
                <td className="num">{formatD((staffSalaryS(p, e) * (e.count || 0)) / (p.rules.silverPerDucat || 10))}</td>
                <td><button className="icon" title="Entfernen" onClick={() => update((d) => void (d.staff = (d.staff ?? []).filter((x) => x.id !== e.id)))}>✕</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={4}>Besoldung gesamt</td><td className="num strong" data-testid="staff-total">{formatD(totalD)}</td><td /></tr>
          </tfoot>
        </table>
      )}
      <div className="btn-row">
        <button
          data-testid="staff-add"
          onClick={() => update((d) => void (d.staff = [...(d.staff ?? []), { id: newId('staff'), role: 'Soldat', label: 'Soldat', count: 1 }]))}
        >
          + Amt/Personal
        </button>
      </div>
      {staff.length > 0 && (
        <div className="kv">
          <span>Erträge pro Jahr</span><span>{formatD(incomeD)}</span>
          <span>Besoldung pro Jahr</span><span>− {formatD(totalD)}</span>
          <span>Ergebnis pro Jahr</span><span className={incomeD - totalD >= 0 ? 'paid-text' : 'warn-text'} data-testid="staff-net">{formatD(incomeD - totalD)}</span>
        </div>
      )}
      <p className="muted small">
        Hofhaltung nach Zahl der Untertanen: bis 100 Edlenhof, über 100 Baronie, über 10.000 Grafschaft, über 100.000 Landeshof.
        Besoldung ist ein laufender Posten und zählt nicht zu den Baukosten.
      </p>
    </div>
  );
}
