import { useStore, type SelectionItem } from '../state/store';
import { newItemPhase } from '../state/operations';
import { BuildingEditor } from './BuildingEditor';
import { CheckField, NumberField, Section, SelectField, TextField } from './controls';
import { formatArea, formatD, formatLen, formatNum } from './format';
import { BUILDING_STATUSES, GROUNDS, LAND_TYPES, ORIEL_TYPES, SIDES, DEFAULT_LEASE_RATE, ROAD_SURFACES } from '../domain/types';
import type { Draft } from 'immer';
import type { Project } from '../domain/types';
import { enclosureGeometry, polylineLength, rectArea, sideLength, footprintRect, intersection, unionArea, enclosureFrame } from '../geometry/geometry';
import { enclosurePricePerStepS, gatehouseCostS, landBought, landPricePerAreaS, landSummary, sideLabel, sToD, isActive } from '../rules/costs';
import { newId, UNDEFINED_PHASE } from '../domain/defaults';
import { IssueList } from './IssueList';
import { PhaseSelect } from './PhaseSelect';
import { zoneAnnualIncomeD, zoneLandValueD } from '../rules/income';

export function Inspector() {
  const { project: p, selection } = useStore();
  if (selection.length === 0) return <Overview />;
  if (selection.length > 1) return <MultiSelection items={selection} />;
  const sel = selection[0];
  switch (sel.kind) {
    case 'building': {
      const b = p.buildings.find((x) => x.id === sel.id);
      return b ? <BuildingEditor key={b.id} b={b} /> : <Overview />;
    }
    case 'site':
      return <SiteEditor />;
    case 'gate':
      return <GateEditor id={sel.id} />;
    case 'well':
      return <WellEditor id={sel.id} />;
    case 'paving':
      return <PavingEditor id={sel.id} />;
    case 'cwall':
    case 'sewer':
      return <LineEditor id={sel.id} kind={sel.kind} />;
    case 'parcel':
      return <ParcelEditor id={sel.id} />;
    case 'zone':
      return <ZoneEditor id={sel.id} />;
    case 'road':
      return <RoadEditor id={sel.id} />;
    case 'template': {
      const t = p.templates.find((x) => x.id === sel.id);
      return t ? <BuildingEditor key={t.id} b={{ ...t, x: 0, y: 0 }} kind="template" /> : <Overview />;
    }
  }
}

function Overview() {
  const { project: p, derived, select } = useStore();
  const s = derived.summary;
  const pop = derived.population;
  const counts = { fehler: 0, warnung: 0, hinweis: 0 };
  for (const i of derived.issues) counts[i.level]++;
  return (
    <div className="editor">
      <h2>Projektübersicht</h2>
      <table className="mini">
        <tbody>
          <tr><td>Gebäude ({p.buildings.filter((b) => isActive(b.status)).length} aktiv)</td><td>{formatD(s.buildingsD)}</td></tr>
          <tr><td>Infrastruktur</td><td>{formatD(s.infrastructureD)}</td></tr>
          <tr><td>Grundstück inkl. Nebenkosten</td><td>{formatD(s.landD)}</td></tr>
          <tr className="sum"><td>Gesamt</td><td data-testid="overview-total">{formatD(s.totalD)}</td></tr>
          <tr><td>Reserve ({formatNum(p.reserveFraction * 100)} %)</td><td>{formatD(s.reserveD)}</td></tr>
          <tr className="sum"><td>Budget</td><td>{formatD(s.budgetD)}</td></tr>
          <tr className="pay-row paid"><td>✔ bereits bezahlt</td><td data-testid="overview-paid">{formatD(s.paidD)}</td></tr>
          <tr className="pay-row open"><td>noch zu zahlen</td><td data-testid="overview-open">{formatD(s.openD)}</td></tr>
          <tr className="pay-row open"><td>noch zu zahlen inkl. Reserve</td><td>{formatD(s.openBudgetD)}</td></tr>
          {derived.income.annualD > 0 && (
            <>
              <tr><td>Erträge (Zonen und Vermietung) pro Jahr</td><td>{formatD(derived.income.annualD)}</td></tr>
              <tr><td>Kosten gedeckt nach</td><td>{formatNum(Math.round(derived.income.paybackYears! * 10) / 10)} Jahren</td></tr>
            </>
          )}
        </tbody>
      </table>
      <div className="kv">
        <span>Truppe</span><span>{pop.troopsTotal} ({p.troops.soldiers} Söldner, {p.troops.weibel} Weibel, {p.troops.captains} Hauptleute)</span>
        <span>Kasernenplätze</span><span>{pop.capacity.soldiers + pop.capacity.weibel} + {pop.capacity.captains} Dienstwohnungen</span>
        <span>Familienstand</span><span>{p.familyStatusKnown ? 'erfasst' : 'unbekannt (nicht erfasst)'}</span>
        <span>Prüfprotokoll</span><span>{counts.fehler} Fehler · {counts.warnung} Warnungen · {counts.hinweis} Hinweise</span>
      </div>
      <div className="btn-row">
        <button onClick={() => select({ kind: 'site', id: 'site' })}>Grundstück & Umfriedung bearbeiten</button>
      </div>
      <p className="muted small">
        Klicken Sie ein Objekt im Plan oder in der Gebäudeliste an, um es zu bearbeiten. Ziehen verschiebt, die Griffe
        ändern die Größe. Mausrad zoomt, Ziehen auf freier Fläche verschiebt die Ansicht. Umschalt+Klick wählt mehrere.
      </p>
    </div>
  );
}

function MultiSelection({ items }: { items: SelectionItem[] }) {
  const { project: p, update, select } = useStore();
  const buildingIds = items.filter((i) => i.kind === 'building').map((i) => i.id);
  return (
    <div className="editor">
      <h2>{items.length} Objekte ausgewählt</h2>
      <p className="muted">Gemeinsam verschieben per Drag oder Pfeiltasten.</p>
      {buildingIds.length > 0 && (
        <>
          <SelectField
            label="Status für alle Gebäude"
            value={'' as string}
            options={[{ value: '', label: '– wählen –' }, ...BUILDING_STATUSES.map((s) => ({ value: s, label: s }))]}
            onChange={(v) => v && update((d) => { for (const b of d.buildings) if (buildingIds.includes(b.id)) b.status = v as typeof b.status; })}
          />
          <PhaseSelect
            label="Bauphase für alle Gebäude"
            value={(() => { const ph = new Set(p.buildings.filter((b) => buildingIds.includes(b.id)).map((b) => b.phase)); return ph.size === 1 ? [...ph][0] : ''; })()}
            onChange={(v) => v && update((d) => { for (const b of d.buildings) if (buildingIds.includes(b.id)) b.phase = v; })}
          />
          <button className="danger" onClick={() => { update((d) => { d.buildings = d.buildings.filter((b) => !buildingIds.includes(b.id)); }); select(null); }}>
            {buildingIds.length} Gebäude löschen
          </button>
        </>
      )}
    </div>
  );
}

function useUpd() {
  const { update } = useStore();
  return (key: string) => (recipe: (d: Draft<Project>) => void) => update(recipe, key);
}

export function SiteEditor() {
  const { project: p, derived, update, select } = useStore();
  const u = useUpd();
  const land = landSummary(p);
  const geo = enclosureGeometry(enclosureFrame(p), p.infrastructure.gates);
  const enc = p.infrastructure.enclosure;
  const [min, max] = p.rules.landRangeS[p.site.landType];
  return (
    <div className="editor" data-testid="site-editor">
      <h2>Grundstück & Umfriedung</h2>
      <Section title="Kastellgrundstück">
        <div className="grid2">
          <NumberField label="Breite" unit="Schritt" min={1} value={p.site.width} onChange={(v) => u('site-w')((d) => void (d.site.width = v))} testId="site-width" />
          <NumberField label="Tiefe" unit="Schritt" min={1} value={p.site.depth} onChange={(v) => u('site-d')((d) => void (d.site.depth = v))} testId="site-depth" />
        </div>
        <div className="kv"><span>Fläche</span><span>{formatArea(land.siteArea)}</span></div>
        <SelectField label="Lage (Bodenpreis)" value={p.site.landType} options={LAND_TYPES} onChange={(v) => u('site-lt')((d) => void (d.site.landType = v))} title="S. 121–124" testId="land-type" />
        <SelectField
          label="Bodenpreis festlegen"
          value={typeof p.site.customPricePerAreaS === 'number' ? 'direkt' : 'spanne'}
          options={[
            { value: 'spanne', label: 'Position in der Regelspanne (%)' },
            { value: 'direkt', label: 'direkter Wert (S je Rechtschritt)' },
          ]}
          onChange={(v) => u('site-pm')((d) => void (d.site.customPricePerAreaS = v === 'direkt' ? landPricePerAreaS(p) : null))}
          testId="land-price-mode"
        />
        {typeof p.site.customPricePerAreaS === 'number' ? (
          <>
            <NumberField label="Bodenpreis" unit="S/Rechtschritt" min={0} value={p.site.customPricePerAreaS} onChange={(v) => u('site-cp')((d) => void (d.site.customPricePerAreaS = v))} title={`Regelspanne ${min}–${max} S (S. 121–124); 10 S = 1 D`} testId="land-price-direct" />
            <div className="kv"><span>entspricht</span><span data-testid="land-price">{formatNum(landPricePerAreaS(p))} S = {formatNum(p.site.customPricePerAreaS / 10)} D/Rechtschritt</span></div>
            {(p.site.customPricePerAreaS < min || p.site.customPricePerAreaS > max) && (
              <p className="hint warn small">Eigener Wert liegt außerhalb der Regelspanne {min}–{max} S (Abweichung von der Quelle).</p>
            )}
          </>
        ) : (
          <NumberField label={`Preisposition in der Spanne ${min}–${max} S`} percent min={0} max={1} value={p.site.pricePosition} onChange={(v) => u('site-pp')((d) => void (d.site.pricePosition = v))} title="0 % = Minimum, 100 % = Maximum" />
        )}
        {typeof p.site.customPricePerAreaS !== 'number' && <div className="kv"><span>Bodenpreis</span><span data-testid="land-price">{formatNum(landPricePerAreaS(p))} S/Rechtschritt</span></div>}
        <NumberField label="Zusätzlich erworbene Fläche (ohne Geometrie)" unit="Rechtschritt" min={0} value={p.site.additionalLandArea} onChange={(v) => u('site-add')((d) => void (d.site.additionalLandArea = v))} />
        <NumberField label="Geschenke / Erwerbsnebenkosten" unit="D" min={0} value={p.site.acquisitionExtrasD} onChange={(v) => u('site-ex')((d) => void (d.site.acquisitionExtrasD = v))} title="In einer Baronie mindestens etwa in Höhe des Bodenpreises (S. 121)" />
        <CheckField label="Bürgerrecht erwerben (1 H je Einwohner, S. 122)" checked={p.site.citizenship.enabled} onChange={(v) => u('site-cit')((d) => void (d.site.citizenship.enabled = v))} />
        {p.site.citizenship.enabled && (
          <NumberField label="Einwohner der Stadt" min={0} integer value={p.site.citizenship.townInhabitants} onChange={(v) => u('site-citn')((d) => void (d.site.citizenship.townInhabitants = v))} />
        )}
        <div className="kv">
          <span>Erworbene Fläche gesamt</span><span>{formatArea(land.purchasedArea)}</span>
          <span>davon Reserven/Parzellen</span><span>{formatArea(land.purchasedReserveArea + land.purchasedParcelArea)}</span>
          <span>Grundkosten</span><span>{formatD(derived.summary.landD)}</span>
        </div>
        <div className="grid2">
          <PhaseSelect value={p.site.phase || p.phases[0]?.name || UNDEFINED_PHASE} onChange={(v) => u('site-ph')((d) => void (d.site.phase = v))} label="Bauphase Grunderwerb" />
          <SelectField
            label="Grund"
            value={landBought(p) ? 'gekauft' : 'geplant'}
            options={[{ value: 'geplant', label: 'geplant' }, { value: 'gekauft', label: 'gekauft' }]}
            onChange={(v) => u('site-st')((d) => void (d.site.status = v))}
            testId="land-status"
          />
        </div>
        {landBought(p) && (
          <div className="hint small paid-text">
            Grund gekauft: Grundkosten, Nebenkosten und Bürgerrecht zählen als bereits entstanden und bezahlt.
          </div>
        )}
      </Section>
      <Section title={enc.custom ? 'Umfriedung (eigene Maße)' : 'Umfriedung (automatisch entlang der Grundstücksgrenze)'}>
        <SelectField label="Art" value={enc.type} options={['Keine', 'Palisade', 'Wehrmauer'] as const} onChange={(v) => u('enc-t')((d) => void (d.infrastructure.enclosure.type = v))} testId="enclosure-type" />
        {enc.type === 'Wehrmauer' && (
          <div className="grid2">
            <NumberField label="Weitere 3-Schritt-Stockwerke" min={0} integer value={enc.additionalHeightLevels} onChange={(v) => u('enc-h')((d) => void (d.infrastructure.enclosure.additionalHeightLevels = v))} title="0 = 3 Schritt, 1 = 6 Schritt (160 S je Schritt und Stockwerk)" />
            <NumberField label="Zusätzliche Dicke" unit="Schritt" min={0} value={enc.additionalThickness} onChange={(v) => u('enc-th')((d) => void (d.infrastructure.enclosure.additionalThickness = v))} title="Auslegung: +100 S je Schritt Länge und zusätzlichem Schritt Dicke" />
          </div>
        )}
        <CheckField
          label="Eigene Maße (statt Grundstücksgrenze)"
          checked={!!enc.custom}
          testId="enclosure-custom"
          onChange={(v) => u('enc-c')((d) => {
            d.infrastructure.enclosure.custom = v ? { x: 0, y: 0, width: d.site.width, depth: d.site.depth } : undefined;
          })}
          title="Die Umfriedung als eigenes Rechteck: Lage und Größe frei wählbar, z. B. eine Palisade nur um den Kernbereich"
        />
        {enc.custom && (() => {
          const c = enc.custom;
          const setC = (key: 'x' | 'y' | 'width' | 'depth') => (v: number) => u(`enc-${key}`)((d) => {
            const cc = d.infrastructure.enclosure.custom;
            if (cc) cc[key] = v;
          });
          return (
            <>
              <div className="grid2">
                <NumberField label="Breite (W–O)" unit="Schritt" min={1} value={c.width} onChange={setC('width')} testId="enclosure-width" />
                <NumberField label="Tiefe (N–S)" unit="Schritt" min={1} value={c.depth} onChange={setC('depth')} testId="enclosure-depth" />
                <NumberField label="Lage X (Westkante)" unit="Schritt" value={c.x} onChange={setC('x')} testId="enclosure-x" />
                <NumberField label="Lage Y (Nordkante)" unit="Schritt" value={c.y} onChange={setC('y')} testId="enclosure-y" />
              </div>
              <div className="btn-row">
                <button onClick={() => u('enc-fit')((d) => void (d.infrastructure.enclosure.custom = { x: 0, y: 0, width: d.site.width, depth: d.site.depth }))}>An Grundstück anpassen</button>
              </div>
              <div className="hint">Tore sitzen auf den Seiten dieses Rechtecks (Abstand ab der West- bzw. Nordecke). Länge und Kosten richten sich nach dem Umfang.</div>
            </>
          );
        })()}
        <div className="grid2">
          <PhaseSelect value={enc.phase} onChange={(v) => u('enc-ph')((d) => void (d.infrastructure.enclosure.phase = v))} />
          <SelectField label="Status" value={enc.status} options={BUILDING_STATUSES} onChange={(v) => u('enc-st')((d) => void (d.infrastructure.enclosure.status = v))} />
        </div>
        <div className="kv">
          <span>Umfang</span><span>{formatLen(geo.perimeter)}</span>
          <span>Toröffnungen</span><span>− {formatLen(geo.openings)}</span>
          <span>Länge</span><span data-testid="enclosure-length">{formatLen(enc.type === 'Keine' ? 0 : geo.length)}</span>
          <span>Preis</span><span>{formatNum(enclosurePricePerStepS(p))} S/Schritt</span>
          <span>Kosten</span><span>{formatD(enc.type === 'Keine' ? 0 : sToD(geo.length * enclosurePricePerStepS(p), p.rules))}</span>
        </div>
        {enc.type === 'Keine' && p.infrastructure.gates.length > 0 && (
          <div className="hint">Ohne Umfriedung werden Tore und Torhäuser nicht berechnet (im Plan blass dargestellt).</div>
        )}
      </Section>
      <Section title={`Tore (${p.infrastructure.gates.length})`}>
        <ul className="plain">
          {p.infrastructure.gates.map((g) => (
            <li key={g.id}>
              <button className="link" onClick={() => select({ kind: 'gate', id: g.id })}>
                Tor {sideLabel(g.side)} bei {formatNum(g.offset)} Schritt, {formatNum(g.width)} breit
                {g.gatehouse ? `, Torhaus ${g.gatehouse.material} (${g.gatehouse.floors} G)` : ''}
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => {
          const id = newId('gate');
          update((d) => void d.infrastructure.gates.push({ id, side: 'north', offset: Math.min(20, d.site.width / 2), width: d.rules.gateStandardWidth, gatehouse: null, phase: newItemPhase(d) }));
          select({ kind: 'gate', id });
        }}>+ Tor</button>
      </Section>
      <Section title="Weitere Infrastruktur">
        <NumberField label="Weitere Infrastruktur (manuell)" unit="D" min={0} value={p.infrastructure.extrasD} onChange={(v) => u('inf-ex')((d) => void (d.infrastructure.extrasD = v))} title="Freier Betrag, keine Regelposition" />
        {p.infrastructure.extrasD > 0 && (
          <PhaseSelect value={p.infrastructure.extrasPhase || p.phases[0]?.name || UNDEFINED_PHASE} onChange={(v) => u('inf-exph')((d) => void (d.infrastructure.extrasPhase = v))} />
        )}
        <NumberField label="Kostenreserve" percent min={0} value={p.reserveFraction} onChange={(v) => u('reserve')((d) => void (d.reserveFraction = v))} title="Planungsannahme, Standard 10 %; nicht als bezahlte Baukosten behandelt" />
      </Section>
    </div>
  );
}

function GateEditor({ id }: { id: string }) {
  const { project: p, update, select } = useStore();
  const g = p.infrastructure.gates.find((x) => x.id === id);
  if (!g) return null;
  const set = (key: string, f: (x: NonNullable<typeof g>) => void) =>
    update((d) => { const x = d.infrastructure.gates.find((y) => y.id === id); if (x) f(x); }, `gate:${id}:${key}`);
  const len = sideLength(enclosureFrame(p), g.side);
  return (
    <div className="editor">
      <h2>Tor {sideLabel(g.side)}</h2>
      <SelectField label="Seite" value={g.side} options={SIDES.map((s) => ({ value: s, label: sideLabel(s) }))} onChange={(v) => set('side', (x) => { x.side = v; x.offset = Math.min(x.offset, sideLength(enclosureFrame(p), v) - x.width / 2); })} />
      <NumberField label={`Lage der Tormitte (0–${formatNum(len)})`} unit="Schritt" min={0} max={len} value={g.offset} onChange={(v) => set('off', (x) => void (x.offset = v))} title="Nord/Süd: von Westen gemessen; West/Ost: von Norden gemessen" />
      <NumberField label="Breite" unit="Schritt" min={0.5} value={g.width} onChange={(v) => set('w', (x) => void (x.width = v))} title="Standard 3 Schritt (S. 125); Öffnung wird von der Umfriedung abgezogen" />
      <PhaseSelect value={g.phase} onChange={(v) => set('ph', (x) => void (x.phase = v))} />
      <CheckField label="Torhaus" checked={!!g.gatehouse} onChange={(v) => set('gh', (x) => void (x.gatehouse = v ? { material: 'Holz', floors: 2 } : null))} title="Wird dem Tor zugeordnet und nicht als normales Gebäude abgerechnet" />
      {g.gatehouse && (
        <div className="grid2">
          <SelectField label="Material" value={g.gatehouse.material} options={ORIEL_TYPES} onChange={(v) => set('ghm', (x) => void (x.gatehouse!.material = v))} />
          <NumberField label="Stockwerke inkl. EG" min={1} integer value={g.gatehouse.floors} onChange={(v) => set('ghf', (x) => void (x.gatehouse!.floors = v))} />
        </div>
      )}
      <div className="kv">
        <span>Tor</span><span>{formatD(p.infrastructure.enclosure.type === 'Keine' ? 0 : sToD(p.rules.gateS, p.rules))}</span>
        <span>Torhaus</span><span>{formatD(p.infrastructure.enclosure.type === 'Keine' ? 0 : sToD(gatehouseCostS(g, p.rules, p.variants), p.rules))}</span>
        <span>Grundfläche Torhaus</span><span>ca. 2 × 4 Schritt (S. 125)</span>
      </div>
      <button className="danger" onClick={() => { update((d) => { d.infrastructure.gates = d.infrastructure.gates.filter((x) => x.id !== id); }); select(null); }}>Tor löschen</button>
    </div>
  );
}

function WellEditor({ id }: { id: string }) {
  const { project: p, update, select } = useStore();
  const w = p.infrastructure.wells.find((x) => x.id === id);
  if (!w) return null;
  const set = (key: string, f: (x: NonNullable<typeof w>) => void) =>
    update((d) => { const x = d.infrastructure.wells.find((y) => y.id === id); if (x) f(x); }, `well:${id}:${key}`);
  return (
    <div className="editor">
      <h2>{w.name}</h2>
      <TextField label="Name" value={w.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <div className="grid2">
        <SelectField label="Art" value={w.kind} options={['Brunnen', 'Zisterne'] as const} onChange={(v) => set('k', (x) => void (x.kind = v))} />
        <SelectField label="Status" value={w.status} options={BUILDING_STATUSES} onChange={(v) => set('s', (x) => void (x.status = v))} />
        <NumberField label="X" unit="Schritt" value={w.x} onChange={(v) => set('x', (x) => void (x.x = v))} />
        <NumberField label="Y" unit="Schritt" value={w.y} onChange={(v) => set('y', (x) => void (x.y = v))} />
        <NumberField label="Preis" unit="S" min={0} value={w.priceS} onChange={(v) => set('p', (x) => void (x.priceS = v))} title={`Regel: ${p.rules.wellRangeS[0]}–${p.rules.wellRangeS[1]} S je nach Gelände (S. 124)`} />
        <NumberField label="Geländefaktor" min={1} value={w.terrainFactor} onChange={(v) => set('f', (x) => void (x.terrainFactor = v))} title="Ungeeignetes Gelände bis etwa ×10" />
      </div>
      <PhaseSelect value={w.phase} onChange={(v) => set('ph', (x) => void (x.phase = v))} />
      <div className="kv"><span>Kosten</span><span>{formatD(sToD(w.priceS * (w.terrainFactor || 1), p.rules))}</span></div>
      <button className="danger" onClick={() => { update((d) => { d.infrastructure.wells = d.infrastructure.wells.filter((x) => x.id !== id); }); select(null); }}>Löschen</button>
    </div>
  );
}

function RectFields({ r, onChange }: { r: { x: number; y: number; width: number; depth: number }; onChange: (k: 'x' | 'y' | 'width' | 'depth', v: number) => void }) {
  return (
    <div className="grid2">
      <NumberField label="X" unit="Schritt" value={r.x} onChange={(v) => onChange('x', v)} />
      <NumberField label="Y" unit="Schritt" value={r.y} onChange={(v) => onChange('y', v)} />
      <NumberField label="Breite" unit="Schritt" min={0.1} value={r.width} onChange={(v) => onChange('width', v)} />
      <NumberField label="Tiefe" unit="Schritt" min={0.1} value={r.depth} onChange={(v) => onChange('depth', v)} />
    </div>
  );
}

function PavingEditor({ id }: { id: string }) {
  const { project: p, derived, update, select } = useStore();
  const pv = p.infrastructure.paving.find((x) => x.id === id);
  if (!pv) return null;
  const set = (key: string, f: (x: NonNullable<typeof pv>) => void) =>
    update((d) => { const x = d.infrastructure.paving.find((y) => y.id === id); if (x) f(x); }, `pav:${id}:${key}`);
  const line = derived.lines.find((l) => l.refId === id);
  return (
    <div className="editor">
      <h2>{pv.name}</h2>
      <TextField label="Name" value={pv.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <RectFields r={pv} onChange={(k, v) => set(k, (x) => void (x[k] = v))} />
      <div className="grid2">
        <SelectField label="Status" value={pv.status} options={BUILDING_STATUSES} onChange={(v) => set('s', (x) => void (x.status = v))} />
        <PhaseSelect value={pv.phase} onChange={(v) => set('ph', (x) => void (x.phase = v))} />
      </div>
      <div className="kv">
        <span>Fläche</span><span>{formatArea(rectArea(pv))}</span>
        <span>berechnet (ohne Überschneidung)</span><span>{formatArea(line?.quantity ?? 0)}</span>
        <span>Kosten</span><span>{formatD(sToD(line?.amountS ?? 0, p.rules))}</span>
      </div>
      <button className="danger" onClick={() => { update((d) => { d.infrastructure.paving = d.infrastructure.paving.filter((x) => x.id !== id); }); select(null); }}>Löschen</button>
    </div>
  );
}

function LineEditor({ id, kind }: { id: string; kind: 'cwall' | 'sewer' }) {
  const { project: p, update, select } = useStore();
  const list = kind === 'cwall' ? p.infrastructure.courtyardWalls : p.infrastructure.sewerSegments;
  const l = list.find((x) => x.id === id);
  if (!l) return null;
  const set = (key: string, f: (x: Draft<NonNullable<typeof l>>) => void) =>
    update((d) => {
      const lst = kind === 'cwall' ? d.infrastructure.courtyardWalls : d.infrastructure.sewerSegments;
      const x = lst.find((y) => y.id === id);
      if (x) f(x as Draft<NonNullable<typeof l>>);
    }, `line:${id}:${key}`);
  const len = polylineLength(l.points);
  const sewer = kind === 'sewer' ? p.infrastructure.sewerSegments.find((x) => x.id === id)! : null;
  const priceS = sewer ? (sewer.customPriceS ?? p.rules.sewerS[sewer.ground]) : p.rules.courtyardWallS;
  return (
    <div className="editor">
      <h2>{l.name}</h2>
      <TextField label="Name" value={l.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <div className="grid2">
        <SelectField label="Status" value={l.status} options={BUILDING_STATUSES} onChange={(v) => set('s', (x) => void (x.status = v))} />
        <PhaseSelect value={l.phase} onChange={(v) => set('ph', (x) => void (x.phase = v))} />
      </div>
      {sewer && (
        <div className="grid2">
          <SelectField label="Boden" value={sewer.ground} options={GROUNDS} onChange={(v) => set('g', (x) => void ((x as Draft<NonNullable<typeof sewer>>).ground = v))} />
          <NumberField label="Individueller Preis" unit="S/Schritt" min={0} value={sewer.customPriceS ?? 0} onChange={(v) => set('cp', (x) => void ((x as Draft<NonNullable<typeof sewer>>).customPriceS = v > 0 ? v : undefined))} title="0 = Regelpreis; Fels 600–1.000 S" />
        </div>
      )}
      <h4>Punkte (Schritt)</h4>
      {l.points.map((pt, i) => (
        <div className="row3" key={i}>
          <NumberField label={`P${i + 1} X`} value={pt.x} onChange={(v) => set(`px${i}`, (x) => void (x.points[i].x = v))} />
          <NumberField label="Y" value={pt.y} onChange={(v) => set(`py${i}`, (x) => void (x.points[i].y = v))} />
          <span />
          {l.points.length > 2 && <button className="icon" onClick={() => set(`prm${i}`, (x) => void x.points.splice(i, 1))}>✕</button>}
        </div>
      ))}
      <button onClick={() => set('padd', (x) => { const last = x.points[x.points.length - 1] ?? { x: 0, y: 0 }; x.points.push({ x: last.x + 10, y: last.y }); })}>+ Punkt</button>
      <div className="kv">
        <span>Länge</span><span>{formatLen(len)}</span>
        <span>Preis</span><span>{formatNum(priceS)} S/Schritt</span>
        <span>Kosten</span><span>{formatD(sToD(len * priceS, p.rules))}</span>
      </div>
      <button className="danger" onClick={() => {
        update((d) => {
          if (kind === 'cwall') d.infrastructure.courtyardWalls = d.infrastructure.courtyardWalls.filter((x) => x.id !== id);
          else d.infrastructure.sewerSegments = d.infrastructure.sewerSegments.filter((x) => x.id !== id);
        });
        select(null);
      }}>Löschen</button>
    </div>
  );
}

function ParcelEditor({ id }: { id: string }) {
  const { project: p, derived, update, select } = useStore();
  const pa = p.parcels.find((x) => x.id === id);
  if (!pa) return null;
  const set = (key: string, f: (x: NonNullable<typeof pa>) => void) =>
    update((d) => { const x = d.parcels.find((y) => y.id === id); if (x) f(x); }, `parcel:${id}:${key}`);
  const inside = p.buildings.filter((b) => isActive(b.status) && intersection(footprintRect(b), pa));
  const built = unionArea(inside.map((b) => intersection(footprintRect(b), pa)!));
  const area = rectArea(pa);
  return (
    <div className="editor">
      <h2>{pa.name}</h2>
      <TextField label="Name" value={pa.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <RectFields r={pa} onChange={(k, v) => set(k, (x) => void (x[k] = v))} />
      <CheckField label="Grund erworben" checked={pa.purchased} onChange={(v) => set('pu', (x) => void (x.purchased = v))} title="Erst erworbene Parzellen verursachen Grundstückskosten (keine Doppelzählung mit erworbenen Reserven)" />
      <SelectField label="Haushalt" value={pa.householdId ?? ''} options={[{ value: '', label: '– keiner –' }, ...p.households.map((h) => ({ value: h.id, label: h.name }))]} onChange={(v) => set('hh', (x) => void (x.householdId = v || undefined))} />
      <PhaseSelect value={pa.phase} onChange={(v) => set('ph', (x) => void (x.phase = v))} />
      <div className="kv">
        <span>Parzellenfläche</span><span>{formatArea(area)}</span>
        <span>bebaut</span><span>{formatArea(built)}</span>
        <span>Garten / Ausbaureserve</span><span>{formatArea(Math.max(0, area - built))}</span>
      </div>
      <IssueList issues={derived.issues.filter((i) => i.refId === id)} compact />
      <button className="danger" onClick={() => { update((d) => { d.parcels = d.parcels.filter((x) => x.id !== id); }); select(null); }}>Parzelle löschen</button>
    </div>
  );
}

function ZoneEditor({ id }: { id: string }) {
  const { project: p, update, select } = useStore();
  const z = p.zones.find((x) => x.id === id);
  if (!z) return null;
  const set = (key: string, f: (x: NonNullable<typeof z>) => void) =>
    update((d) => { const x = d.zones.find((y) => y.id === id); if (x) f(x); }, `zone:${id}:${key}`);
  return (
    <div className="editor">
      <h2>{z.name}</h2>
      <TextField label="Name" value={z.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <SelectField label="Art" value={z.kind} options={[{ value: 'zone', label: 'Zone (nur Planung)' }, { value: 'reserve', label: 'Reservefläche (Grund)' }]} onChange={(v) => set('k', (x) => void (x.kind = v))} />
      {z.kind === 'reserve' && (
        <CheckField label="Grund erworben" checked={z.purchased} onChange={(v) => set('pu', (x) => void (x.purchased = v))} title="Nicht erworbene Reserven kosten nichts und gelten nicht als bebaut" />
      )}
      <RectFields r={z} onChange={(k, v) => set(k, (x) => void (x[k] = v))} />
      <div className="kv"><span>Fläche</span><span>{formatArea(rectArea(z))}</span></div>
      <Section title="Ertragswert (z. B. Untervermietung, Pacht)">
        <SelectField
          label="Berechnung"
          value={z.income.mode}
          options={[
            { value: 'keine', label: 'kein Ertrag' },
            { value: 'pauschal', label: 'Pauschalbetrag' },
            { value: 'proRechtschritt', label: 'Betrag je Rechtschritt' },
            { value: 'bodenwert', label: 'Pacht aus geschätztem Bodenpreis' },
          ]}
          onChange={(v) =>
            set('im', (x) => {
              x.income.mode = v;
              if (v === 'bodenwert') {
                if (x.income.landPriceS === undefined) x.income.landPriceS = landPricePerAreaS(p);
                if (x.income.leaseRate === undefined) x.income.leaseRate = DEFAULT_LEASE_RATE;
              }
            })
          }
          testId="zone-income-mode"
        />
        {z.income.mode === 'bodenwert' && (
          <>
            <div className="grid2">
              <NumberField
                label="Geschätzter Bodenpreis"
                unit="S/Rechtschritt"
                min={0}
                value={z.income.landPriceS ?? 0}
                onChange={(v) => set('ilp', (x) => void (x.income.landPriceS = v))}
                title={`Bodenpreis des Kastellgrundstücks derzeit ${formatNum(landPricePerAreaS(p))} S/Rechtschritt; 10 S = 1 D`}
                testId="zone-income-landprice"
              />
              <NumberField
                label="Pachtsatz pro Jahr"
                percent
                min={0}
                max={1}
                value={z.income.leaseRate ?? DEFAULT_LEASE_RATE}
                onChange={(v) => set('ilr', (x) => void (x.income.leaseRate = v))}
                title="Anteil des Bodenwerts, der jährlich als Pacht eingenommen wird (Planungsannahme)"
                testId="zone-income-leaserate"
              />
            </div>
            <button className="link" onClick={() => set('ilp', (x) => void (x.income.landPriceS = landPricePerAreaS(p)))}>
              Bodenpreis des Kastellgrundstücks übernehmen ({formatNum(landPricePerAreaS(p))} S)
            </button>
            <div className="kv"><span>Bodenwert der Zone</span><span data-testid="zone-land-value">{formatD(zoneLandValueD(z))}</span></div>
            <TextField label="Notiz (Pächter, Nutzung)" value={z.income.note} onChange={(v) => set('in', (x) => void (x.income.note = v))} />
          </>
        )}
        {(z.income.mode === 'pauschal' || z.income.mode === 'proRechtschritt') && (
          <>
            <div className="grid2">
              <NumberField
                label={z.income.mode === 'pauschal' ? 'Betrag' : 'Betrag je Rechtschritt'}
                unit="D"
                min={0}
                value={z.income.amountD}
                onChange={(v) => set('ia', (x) => void (x.income.amountD = v))}
                testId="zone-income-amount"
              />
              <SelectField label="Zeitraum" value={z.income.period} options={[{ value: 'jahr', label: 'pro Jahr' }, { value: 'monat', label: 'pro Monat' }]} onChange={(v) => set('ip', (x) => void (x.income.period = v))} />
            </div>
            <TextField label="Notiz (Mieter, Nutzung)" value={z.income.note} onChange={(v) => set('in', (x) => void (x.income.note = v))} />
          </>
        )}
        <div className="kv">
          <span>Ertrag pro Jahr</span><span data-testid="zone-income-year">{formatD(zoneAnnualIncomeD(z))}</span>
          <span>Ertrag pro Monat</span><span>{formatD(zoneAnnualIncomeD(z) / 12)}</span>
        </div>
        <p className="muted small">Eigene Planungsannahme, keine DSA-Regel. Wird getrennt von den Baukosten ausgewiesen.</p>
        {z.kind === 'reserve' && !z.purchased && z.income.mode !== 'keine' && (
          <div className="hint warn">Der Grund dieser Reserve ist nicht erworben – Vermietung setzt in der Regel Besitz voraus.</div>
        )}
      </Section>
      <button className="danger" onClick={() => { update((d) => { d.zones = d.zones.filter((x) => x.id !== id); }); select(null); }}>Löschen</button>
    </div>
  );
}

function RoadEditor({ id }: { id: string }) {
  const { project: p, derived, update, select } = useStore();
  const r = p.roads.find((x) => x.id === id);
  if (!r) return null;
  const set = (key: string, f: (x: NonNullable<typeof r>) => void) =>
    update((d) => { const x = d.roads.find((y) => y.id === id); if (x) f(x); }, `road:${id}:${key}`);
  return (
    <div className="editor">
      <h2>{r.name}</h2>
      <TextField label="Name" value={r.name} onChange={(v) => set('n', (x) => void (x.name = v))} />
      <RectFields r={r} onChange={(k, v) => set(k, (x) => void (x[k] = v))} />
      <div className="kv"><span>Fläche</span><span>{formatArea(rectArea(r))}</span></div>
      <SelectField
        label="Art / Belag"
        value={r.surface ?? 'unbefestigt'}
        options={ROAD_SURFACES}
        onChange={(v) =>
          set('sf', (x) => {
            x.surface = v;
            if (v === 'eigener' && x.priceS === undefined) x.priceS = 0;
          })
        }
        testId="road-surface"
      />
      {r.surface === 'eigener' && (
        <div className="grid2">
          <TextField label="Belag" value={r.surfaceLabel ?? ''} onChange={(v) => set('sl', (x) => void (x.surfaceLabel = v))} />
          <NumberField label="Preis" unit="S/Rechtschritt" min={0} value={r.priceS ?? 0} onChange={(v) => set('sp', (x) => void (x.priceS = v))} title="Eigener Preis – keine DSA-Regel (Planungsannahme)" testId="road-price" />
        </div>
      )}
      <div className="grid2">
        <PhaseSelect value={r.phase || p.phases[0]?.name || UNDEFINED_PHASE} onChange={(v) => set('ph', (x) => void (x.phase = v))} testId="road-phase" />
        {r.surface && r.surface !== 'unbefestigt' ? (
          <SelectField label="Status" value={r.status ?? 'geplant'} options={BUILDING_STATUSES} onChange={(v) => set('st', (x) => void (x.status = v))} />
        ) : <div />}
      </div>
      {r.surface && r.surface !== 'unbefestigt' && (
        <>
          <div className="kv">
            <span>Kosten Belag</span>
            <span data-testid="road-cost">{formatD(sToD(derived.lines.find((l) => l.id === `road-${r.id}`)?.amountS ?? 0, p.rules))}</span>
          </div>
          <p className="muted small">
            {r.surface === 'gepflastert'
              ? 'Pflasterpreis wie Hofpflaster (S. 124–125, Regelvariante unter Regelpreise). Überschneidungen mit Pflasterflächen werden nur einmal berechnet.'
              : 'Eigener Belag: Preis ist eine Planungsannahme, keine DSA-Regel.'}
          </p>
        </>
      )}
      {(r.surface ?? 'unbefestigt') === 'unbefestigt' && <p className="muted small">Unbefestigte Straßen kosten nichts.</p>}
      <button className="danger" onClick={() => { update((d) => { d.roads = d.roads.filter((x) => x.id !== id); }); select(null); }}>Löschen</button>
    </div>
  );
}
