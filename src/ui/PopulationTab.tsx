import { produce } from 'immer';
import { useStore } from '../state/store';
import { CheckField, NumberField, SelectField, TextField } from './controls';
import { householdSize, housingNeed, rankLabel, suggestTemplateId } from '../population/population';
import { RANKS, type Household, type HousingStandards } from '../domain/types';
import { newId } from '../domain/defaults';
import { formatArea, formatNum } from './format';
import { findFreeSpot, instantiateTemplate, newItemPhase } from '../state/operations';
import { footprintRect } from '../geometry/geometry';
import { isActive, totalFloorArea } from '../rules/costs';
import { ext } from '../rules/source';

const STANDARD_LABELS: [keyof HousingStandards, string, string][] = [
  ['soldierSingleHouse', 'Söldner Einzelhaus (optional)', 'Rechtschritt'],
  ['couple', 'Paar', 'Rechtschritt'],
  ['smallFamily', 'kleine Familie', 'Rechtschritt'],
  ['largeFamily', 'große Familie', 'Rechtschritt'],
  ['veryLargeFamily', 'sehr große Familie', 'Rechtschritt'],
  ['weibelRoom', 'Weibel allein (Zimmer)', 'Rechtschritt'],
  ['weibelFamily', 'Weibel Familie', 'Rechtschritt'],
  ['weibelLargeFamily', 'Weibel größere Familie', 'Rechtschritt'],
  ['captainQuarters', 'Hauptmann Dienstwohnung', 'Rechtschritt'],
  ['captainFamilyHouse', 'Hauptmann Familienhaus', 'Rechtschritt'],
  ['smallFamilyFrom', 'kleine Familie ab', 'Personen'],
  ['largeFamilyFrom', 'große Familie ab', 'Personen'],
  ['veryLargeFamilyFrom', 'sehr große Familie ab', 'Personen'],
  ['defaultParcelArea', 'Parzellenvorschlag', 'Rechtschritt'],
];

export function PopulationTab() {
  const { project: p, derived, update, notify, focus } = useStore();
  const pop = derived.population;
  const setH = (id: string, key: string, f: (h: Household) => void) =>
    update((d) => { const h = d.households.find((x) => x.id === id); if (h) f(h as Household); }, `hh:${id}:${key}`);

  const placeHouses = (h: Household) => {
    const tplId = suggestTemplateId(p, h);
    if (!tplId) return;
    const tpl = p.templates.find((t) => t.id === tplId)!;
    const existing = p.buildings.filter((b) => b.householdId === h.id && isActive(b.status) && !b.parentId).length;
    const missing = Math.max(0, h.count - existing);
    if (missing === 0) return notify('Für diesen Haushalt sind bereits alle Häuser zugeordnet.');
    const ok = window.confirm(
      `${missing} × „${tpl.name}“ (${formatNum(tpl.width * tpl.depth)} Rechtschritt) mit je einer Parzelle (${formatNum(p.housingStandards.defaultParcelArea)} Rechtschritt, nicht erworben) im Vicus anlegen?\n\nDie Häuser werden als geplant eingetragen und damit kostenwirksam. Rückgängig mit Strg+Z.`,
    );
    if (!ok) return;
    let placed = 0;
    // Plan außerhalb des Stores berechnen (rein), dann als ein Undo-Schritt übernehmen
    const next = produce(p, (d) => {
      const reserve = d.zones.find((z) => z.kind === 'reserve') ?? { x: 0, y: d.site.depth + 4, width: d.site.width, depth: 120 };
      const parcelW = Math.max(tpl.width + 2, 12);
      const parcelD = Math.max(tpl.depth + 2, Math.round((d.housingStandards.defaultParcelArea / parcelW) * 100) / 100);
      for (let i = 0; i < missing; i++) {
        // nächste freie Parzellenposition im Raster der Reserve
        const occupied = [...d.parcels];
        let spot: { x: number; y: number } | null = null;
        for (let y = reserve.y + 1; y + parcelD <= reserve.y + reserve.depth && !spot; y += parcelD + 1) {
          for (let x = reserve.x + 1; x + parcelW <= reserve.x + reserve.width; x += parcelW + 1) {
            const r = { x, y, width: parcelW, depth: parcelD };
            const clash = occupied.some((o) => o.x < r.x + r.width && r.x < o.x + o.width && o.y < r.y + r.depth && r.y < o.y + o.depth);
            const bclash = d.buildings.some((b) => { const f = footprintRect(b); return f.x < r.x + r.width && r.x < f.x + f.width && f.y < r.y + r.depth && r.y < f.y + f.depth; });
            if (!clash && !bclash) { spot = { x, y }; break; }
          }
        }
        if (!spot) break;
        const parcelId = newId('parcel');
        d.parcels.push({ id: parcelId, name: `Parzelle ${d.parcels.length + 1}`, x: spot.x, y: spot.y, width: parcelW, depth: parcelD, purchased: false, householdId: h.id, phase: newItemPhase(d as typeof p) });
        const pos = findFreeSpot(d as typeof p, tpl, { x: spot.x, y: spot.y, width: parcelW, depth: parcelD }) ?? { x: spot.x + 1, y: spot.y + 1 };
        instantiateTemplate(d as typeof p, tplId, pos, { householdId: h.id, name: `${tpl.name} – ${h.name} ${existing + i + 1}`, phase: newItemPhase(d as typeof p) });
        placed++;
      }
    });
    if (placed > 0) update(() => next);
    notify(placed === missing ? `${placed} Häuser platziert.` : `Nur ${placed} von ${missing} Häusern platziert – Reservefläche voll.`, placed === missing ? 'info' : 'error');
  };

  return (
    <div className="population">
      <div className="pop-col">
        <h4>Truppe</h4>
        <div className="grid2">
          <NumberField label="Söldner" min={0} integer value={p.troops.soldiers} onChange={(v) => update((d) => void (d.troops.soldiers = v), 'tr-s')} />
          <NumberField label="Weibel" min={0} integer value={p.troops.weibel} onChange={(v) => update((d) => void (d.troops.weibel = v), 'tr-w')} />
          <NumberField label="Hauptleute" min={0} integer value={p.troops.captains} onChange={(v) => update((d) => void (d.troops.captains = v), 'tr-c')} />
          <NumberField label="Kompanien" min={0} integer value={p.troops.companies} onChange={(v) => update((d) => void (d.troops.companies = v), 'tr-k')} title="Planungsannahme" />
          <NumberField label="Weitere zivile Einwohner" min={0} integer value={p.civilians} onChange={(v) => update((d) => void (d.civilians = v), 'civ')} title="Händler, Handwerker usw. außerhalb der Truppe" />
        </div>
        <CheckField label="Familienstand erfasst" checked={p.familyStatusKnown} onChange={(v) => update((d) => void (d.familyStatusKnown = v))} title="Ohne Haken gilt: unbekannt – nicht „alle unverheiratet“" />
        <h4>Auswertung</h4>
        <div className="kv" data-testid="population-summary">
          <span>Truppenstärke</span><span>{pop.troopsTotal}</span>
          <span>Angehörige (außerhalb der Truppe)</span><span>{p.familyStatusKnown || p.households.length ? pop.relatives : 'unbekannt'}</span>
          <span>Zivile Einwohner</span><span>{pop.civilians}</span>
          <span>Einwohner gesamt</span><span data-testid="pop-total">{p.familyStatusKnown || p.households.length ? pop.totalInhabitants : `${pop.totalInhabitants}+ (Angehörige unbekannt)`}</span>
          <span>Kasernenplätze Söldner / Weibel</span><span>{pop.capacity.soldiers} / {pop.capacity.weibel}</span>
          <span>Barackenbewohner</span><span data-testid="pop-barracks">{pop.barrackResidents.total} ({pop.barrackResidents.soldiers} S, {pop.barrackResidents.weibel} W)</span>
          <span>Freie Plätze (Reserve)</span><span>{pop.freeBeds.soldiers} S / {pop.freeBeds.weibel} W / {pop.freeBeds.captains} Dienstwhg.</span>
          <span>Dienstwohnungen genutzt</span><span>{pop.quartersUsedByCaptains} von {pop.capacity.captains}</span>
          <span>Vicus-Häuser benötigt</span><span data-testid="pop-vicus">{pop.vicusHousesNeeded}</span>
          <span>zugeordnet / fehlend</span><span>{pop.vicusHousesAssigned} / {pop.vicusHousesMissing}</span>
          <span>Wohnfläche Vicus (Bedarf)</span><span>{formatArea(pop.vicusAreaNeeded)}</span>
          <span>Parzellen</span><span>{p.parcels.length} ({p.parcels.filter((x) => x.purchased).length} erworben)</span>
        </div>
        {pop.warnings.map((w) => <div key={w} className="hint warn">{w}</div>)}
        <p className="muted small">Baracken bleiben militärische Reserve, auch wenn Bewohner in den Vicus ziehen.</p>
      </div>

      <div className="pop-col wide">
        <h4>Haushalte (aggregiert oder einzeln)</h4>
        <div className="table-wrap">
          <table className="grid compact-inputs" data-testid="household-table">
            <thead>
              <tr><th>Name</th><th>Rang</th><th className="num">Anzahl</th><th className="num">Truppe je HH</th><th className="num">Partner</th><th className="num">Kinder</th><th className="num">Weitere</th><th>Unterkunft</th><th>Daten</th><th>Bedarf</th><th>Häuser</th><th /></tr>
            </thead>
            <tbody>
              {p.households.map((h) => {
                const need = housingNeed(h, p.housingStandards);
                const houses = p.buildings.filter((b) => b.householdId === h.id && isActive(b.status) && !b.parentId).length;
                return (
                  <tr key={h.id}>
                    <td><TextField label="" value={h.name} onChange={(v) => setH(h.id, 'n', (x) => void (x.name = v))} /></td>
                    <td><SelectField label="" value={h.rank} options={RANKS.map((r) => ({ value: r, label: rankLabel(r) }))} onChange={(v) => setH(h.id, 'r', (x) => void (x.rank = v))} /></td>
                    <td><NumberField label="" min={0} integer value={h.count} onChange={(v) => setH(h.id, 'c', (x) => void (x.count = v))} /></td>
                    <td><NumberField label="" min={0} integer value={h.troopMembers} onChange={(v) => setH(h.id, 't', (x) => void (x.troopMembers = v))} title="Truppenmitglieder je Haushalt; 2 wenn beide Partner dienen (nicht doppelt zählen)" /></td>
                    <td><NumberField label="" min={0} integer value={h.partners} onChange={(v) => setH(h.id, 'p', (x) => void (x.partners = v))} title="Partner außerhalb der Truppe" /></td>
                    <td><NumberField label="" min={0} integer value={h.children} onChange={(v) => setH(h.id, 'k', (x) => void (x.children = v))} /></td>
                    <td><NumberField label="" min={0} integer value={h.others} onChange={(v) => setH(h.id, 'o', (x) => void (x.others = v))} /></td>
                    <td><SelectField label="" value={h.housing} options={[{ value: 'kaserne', label: 'Kaserne' }, { value: 'dienstwohnung', label: 'Dienstwohnung' }, { value: 'vicus', label: 'Vicus-Haus' }]} onChange={(v) => setH(h.id, 'hs', (x) => void (x.housing = v))} /></td>
                    <td><SelectField label="" value={h.dataStatus} options={[{ value: 'annahme', label: 'Planungsannahme' }, { value: 'erfasst', label: 'erfasst' }]} onChange={(v) => setH(h.id, 'ds', (x) => void (x.dataStatus = v))} /></td>
                    <td className="small">{householdSize(h)} Pers. · {need.label}{need.area ? ` ${formatNum(need.area)} RS` : ''}</td>
                    <td className="small">
                      {h.housing === 'vicus' ? (
                        <>
                          {houses}/{h.count}{' '}
                          {houses < h.count && <button onClick={() => placeHouses(h)} title="Schlägt eine passende Vorlage vor und platziert sie nach Bestätigung">Häuser platzieren…</button>}
                          {houses > 0 && <button className="link" onClick={() => { const b = p.buildings.find((x) => x.householdId === h.id); if (b) focus({ kind: 'building', id: b.id }); }}>zeigen</button>}
                        </>
                      ) : '–'}
                    </td>
                    <td><button className="icon" title="Haushalt entfernen" onClick={() => update((d) => {
                      d.households = d.households.filter((x) => x.id !== h.id);
                      for (const b of d.buildings) if (b.householdId === h.id) b.householdId = undefined;
                      for (const pa of d.parcels) if (pa.householdId === h.id) pa.householdId = undefined;
                    })}>✕</button></td>
                  </tr>
                );
              })}
              {p.households.length === 0 && (
                <tr><td colSpan={12} className="muted">Keine Haushalte erfasst. Familienstand {p.familyStatusKnown ? 'erfasst: keine Familien' : 'unbekannt'}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="btn-row">
          <button onClick={() => update((d) => void d.households.push({ id: newId('hh'), name: `Haushalt ${d.households.length + 1}`, rank: 'soldier', count: 1, troopMembers: 1, partners: 1, children: 0, others: 0, housing: 'vicus', dataStatus: 'annahme', note: '' }))} data-testid="add-household">+ Haushalt</button>
          <button
            onClick={() => update((d) => {
              const mk = (name: string, rank: Household['rank'], count: number, housing: Household['housing']): Household => ({ id: newId('hh'), name, rank, count, troopMembers: 1, partners: 1, children: 2, others: 0, housing, dataStatus: 'annahme', note: 'Testszenario Abschnitt 9 – keine Ist-Daten' });
              d.households.push(mk('Söldnerfamilien (Szenario)', 'soldier', 70, 'vicus'), mk('Weibelfamilien (Szenario)', 'weibel', 10, 'vicus'), mk('Hauptmannsfamilien (Szenario)', 'captain', 3, 'dienstwohnung'));
            })}
            title="Hypothetisches Beispiel: 70 Söldner, 10 Weibel, 3 Hauptleute mit Partner und 2 Kindern"
          >
            Beispielszenario einfügen
          </button>
        </div>
      </div>

      <div className="pop-col">
        <h4>Wohnstandards (Spielannahmen)</h4>
        <div className="grid2">
          {STANDARD_LABELS.map(([k, label, unit]) => (
            <NumberField key={k} label={label} unit={unit === 'Rechtschritt' ? 'RS' : unit} min={0} value={p.housingStandards[k]} onChange={(v) => update((d) => void (d.housingStandards[k] = v), `hs:${k}`)} />
          ))}
        </div>
        <p className="muted small">Keine automatische Ableitung „Fläche = Personen“. Die Haushaltsgröße übersteuert den Rang; bei Platzmangel wird gewarnt statt ausgebaut.</p>
        <SpaceNeed />
      </div>
    </div>
  );
}


/** Platzbedarf einer Burg nach Ritterburgen & Spelunken S. 180 (Richtwerte inkl. Küche, Latrinen, Rüstkammer) */
function SpaceNeed() {
  const { project: p, derived, update } = useStore();
  const sp = ext(p.rules).space;
  const plan = p.spacePlanning ?? { nobles: 0, servants: 0, soldiers: derived.population.troopsTotal, horses: 0, hounds: 0 };
  const set = (k: keyof typeof plan) => (v: number) =>
    update((d) => void (d.spacePlanning = { ...(d.spacePlanning ?? plan), [k]: v }), `space:${k}`);
  const need = plan.nobles * sp.noble + (plan.servants + plan.soldiers) * sp.servant + plan.horses * sp.horse + plan.hounds * sp.hound;
  const available = p.buildings.filter((b) => isActive(b.status)).reduce((a, b) => a + totalFloorArea(b), 0);
  const diff = available - need;
  return (
    <div data-testid="space-need">
      <h4>Platzbedarf nach R&S (S. 180)</h4>
      <div className="grid2">
        <NumberField label={`Vornehme (je ${sp.noble} RS)`} min={0} integer value={plan.nobles} onChange={set('nobles')} title="Burgherr, Familie, Würdenträger" testId="space-nobles" />
        <NumberField label={`Gesinde (je ${sp.servant} RS)`} min={0} integer value={plan.servants} onChange={set('servants')} title="Knechte, Mägde, Zofen, Pagen" testId="space-servants" />
        <NumberField label={`Soldaten/Büttel (je ${sp.servant} RS)`} min={0} integer value={plan.soldiers} onChange={set('soldiers')} title="Vorgabe: Truppenstärke" />
        <NumberField label={`Reitpferde (je ${sp.horse} RS)`} min={0} integer value={plan.horses} onChange={set('horses')} title="inkl. Sattel, Zaumzeug, Winterfutter" testId="space-horses" />
        <NumberField label={`Jagdhunde/-pardel (je ${sp.hound} RS)`} min={0} integer value={plan.hounds} onChange={set('hounds')} />
      </div>
      <div className="kv">
        <span>Bedarf</span><span data-testid="space-need-total">{formatArea(need)}</span>
        <span>Nutzfläche aktiver Gebäude</span><span>{formatArea(available)}</span>
        <span>{diff >= 0 ? 'Reserve' : 'Fehlbedarf'}</span><span className={diff >= 0 ? 'paid-text' : 'warn-text'}>{formatArea(Math.abs(diff))}</span>
      </div>
      <p className="muted small">Richtwerte aus dem Regelwerk inklusive Versorgungs-, Arbeits- und Aufenthaltsräumen; die Wohnstandards oben sind davon unabhängige Planungsannahmen für den Vicus.</p>
    </div>
  );
}
