import { useStore } from '../state/store';
import type { Building, Rotation } from '../domain/types';
import { DEFAULT_RENT_RATE } from '../domain/types';
import { BUILDING_STATUSES, GROUNDS, MATERIALS, ORIEL_TYPES, WINDOW_TYPES } from '../domain/types';
import { buildingCost, buildingCostP, floorArea, sToD } from '../rules/costs';
import { ext } from '../rules/source';
import { addAnnex, applyTemplateToInstances, deleteBuildings, deleteTemplate, duplicateBuilding, duplicateTemplate, rotateBuilding, saveAsTemplate } from '../state/operations';
import { buildingAnnualRentD } from '../rules/income';
import { usePlaceTemplate } from './usePlaceTemplate';

const NEW_CAT = '__neue_kategorie__';
import { CheckField, NumberField, Section, SelectField, TextField } from './controls';
import { formatArea, formatD, formatNum } from './format';
import { CATEGORY_LABELS } from './colors';
import { footprintRect } from '../geometry/geometry';
import { newId } from '../domain/defaults';
import { IssueList } from './IssueList';
import { PhaseSelect } from './PhaseSelect';

/**
 * Editor für ein platziertes Gebäude oder – mit kind = 'template' – für einen Gebäudetyp (Vorlage).
 * Gebäudetypen haben keine Lage im Plan und kosten nichts, bis sie platziert werden.
 */
export function BuildingEditor({ b, kind = 'building' }: { b: Building; kind?: 'building' | 'template' }) {
  const { project: p, derived, update, select, notify } = useStore();
  const isTpl = kind === 'template';
  const placeTemplate = usePlaceTemplate();
  const set = (recipe: (x: Building) => void, field: string) =>
    update((d) => {
      const x = isTpl ? d.templates.find((y) => y.id === b.id) : d.buildings.find((y) => y.id === b.id);
      if (x) recipe(x as Building);
    }, `${isTpl ? 't' : 'b'}:${b.id}:${field}`);
  const instances = isTpl ? p.buildings.filter((x) => x.templateId === b.id) : [];
  const rentD = buildingAnnualRentD({ ...b, status: 'geplant' }, p);
  const c = buildingCostP(b, p);
  // Mietgrundlage: Gebäudewert ohne Ersparnis durch Frondienste
  const cBase = buildingCost(b, p.rules, p.variants);
  const fp = footprintRect(b);
  // Alle Meldungen zu diesem Gebäude (Regeln, Kollision, Grenzen) aus dem zentralen Prüfprotokoll
  const issues = derived.issues.filter((i) => i.refId === b.id);
  const parent = b.parentId ? p.buildings.find((x) => x.id === b.parentId) : undefined;
  const annexes = p.buildings.filter((x) => x.parentId === b.id);
  const categories = Array.from(new Set([...Object.keys(CATEGORY_LABELS), ...p.buildings.map((x) => x.category), ...p.templates.map((x) => x.category), b.category]));

  return (
    <div className="editor" data-testid="building-editor">
      <div className="editor-head">
        <h2>{isTpl && <span className="muted small">Gebäudetyp · </span>}{b.name}</h2>
        <div className="cost-big" data-testid="building-cost" title={isTpl ? 'Kosten je platziertem Gebäude dieses Typs' : 'Gesamtkosten dieses Gebäudes'}>
          {formatD(c.totalD)}
        </div>
      </div>
      {isTpl && (
        <>
          <div className="hint">
            Gebäudetyp: kostet nichts, bis er platziert wird. Jedes platzierte Gebäude ist eine eigene Kopie.
            {instances.length > 0 ? ` Bisher ${instances.length}× platziert.` : ' Noch nicht platziert.'}
          </div>
          <div className="btn-row">
            <button className="primary" onClick={() => placeTemplate(b.id)} data-testid="tpl-place">Im Plan platzieren</button>
            <button onClick={() => {
              const id = newId('tpl');
              update((d) => void duplicateTemplate(d, b.id, id));
              select({ kind: 'template', id });
            }}>Duplizieren</button>
            {instances.length > 0 && (
              <button
                onClick={() => {
                  if (!window.confirm(`Bauweise, Maße, Ausstattung, Kapazität und Vermietung dieses Typs auf alle ${instances.length} platzierten Gebäude übertragen? Name, Lage, Status und Bauphase bleiben. (Rückgängig mit Strg+Z)`)) return;
                  update((d) => void applyTemplateToInstances(d, b.id));
                  notify(`Auf ${instances.length} Gebäude übertragen.`);
                }}
                title="Änderungen am Typ auf alle bereits platzierten Gebäude dieses Typs übertragen"
                data-testid="tpl-apply"
              >
                Auf {instances.length} platzierte übertragen
              </button>
            )}
            <button className="danger" onClick={() => {
              update((d) => void deleteTemplate(d, b.id));
              select(null);
              notify(`Gebäudetyp „${b.name}“ gelöscht – platzierte Gebäude bleiben erhalten (Rückgängig mit Strg+Z).`);
            }}>Löschen</button>
          </div>
        </>
      )}
      {!isTpl && <div className="btn-row">
        <button onClick={() => {
          const id = newId('building');
          update((d) => void duplicateBuilding(d, b.id, id));
          select({ kind: 'building', id });
        }} title="Kopieren (Strg+D): neue ID, eigener Preis">Kopieren</button>
        <button onClick={() => {
          const id = newId('building');
          update((d) => void addAnnex(d, b.id, undefined, id));
          { select({ kind: 'building', id }); notify('Anbau angelegt – eigene Kosten, keine zusätzliche Haushaltskapazität.'); }
        }} title="Anbau an dieses Gebäude (erhöht die Grundfläche, nicht die Haushaltszahl)">+ Anbau</button>
        <button onClick={() => {
          const id = newId('tpl');
          update((d) => void saveAsTemplate(d, b.id, id));
          notify('Als Gebäudetyp gespeichert – im Katalog links unter „Gebäudetypen“.');
        }} title="Als eigenen Gebäudetyp speichern (wiederverwendbar)" data-testid="save-as-type">Als Gebäudetyp</button>
        <button className="danger" onClick={() => { update((d) => deleteBuildings(d, [b.id])); select(null); notify(`${b.name} gelöscht (Rückgängig mit Strg+Z).`); }} title="Löschen (Entf)">Löschen</button>
      </div>}
      {!isTpl && b.templateId && p.templates.some((t) => t.id === b.templateId) && (
        <div className="hint small">
          Typ: <button className="link" onClick={() => select({ kind: 'template', id: b.templateId! })}>{p.templates.find((t) => t.id === b.templateId)!.name}</button>
        </div>
      )}

      <Section title="Allgemein">
        <TextField label="Name" value={b.name} onChange={(v) => set((x) => void (x.name = v), 'name')} testId="b-name" />
        <div className="grid2">
          <SelectField
            label="Kategorie"
            value={b.category}
            options={[...categories.map((k) => ({ value: k, label: CATEGORY_LABELS[k] ?? k })), { value: NEW_CAT, label: '+ Neue Kategorie …' }]}
            onChange={(v) => {
              if (v !== NEW_CAT) return set((x) => void (x.category = v), 'cat');
              const name = window.prompt('Name der neuen Kategorie (z. B. „Taverne“, „Mietshaus“):', '')?.trim();
              if (name) set((x) => void (x.category = name), 'cat');
            }}
            testId="b-category"
          />
          {!isTpl && <SelectField label="Status" value={b.status} options={BUILDING_STATUSES} onChange={(v) => set((x) => void (x.status = v), 'status')} title="geplant / bestehend (bereits entstanden) / abgewählt (nicht berechnet)" testId="b-status" />}
          <PhaseSelect value={b.phase} onChange={(v) => set((x) => void (x.phase = v), 'phase')} label={isTpl ? 'Bauphase (Vorschlag)' : 'Bauphase'} testId="b-phase" />
          {isTpl ? <div /> : parent ? (
            <div className="field"><label>Anbau an</label><button className="link" onClick={() => select({ kind: 'building', id: parent.id })}>{parent.name}</button></div>
          ) : <div />}
        </div>
        {annexes.length > 0 && (
          <div className="hint">Anbauten: {annexes.map((a) => (
            <button key={a.id} className="link" onClick={() => select({ kind: 'building', id: a.id })}>{a.name}</button>
          ))}</div>
        )}
      </Section>

      <Section title={isTpl ? 'Maße' : 'Lage und Maße'}>
        <div className="grid2">
          {!isTpl && <NumberField label="X (links)" unit="Schritt" value={b.x} onChange={(v) => set((x) => void (x.x = v), 'x')} testId="b-x" title="Linke Kante in Schritt vom Ursprung (links oben)" />}
          {!isTpl && <NumberField label="Y (oben)" unit="Schritt" value={b.y} onChange={(v) => set((x) => void (x.y = v), 'y')} testId="b-y" />}
          <NumberField label="Breite (EG)" unit="Schritt" min={0.1} value={b.width} onChange={(v) => set((x) => void (x.width = v), 'w')} testId="b-width" title="Unrotierte Breite des Erdgeschosses" />
          <NumberField label="Tiefe (EG)" unit="Schritt" min={0.1} value={b.depth} onChange={(v) => set((x) => void (x.depth = v), 'd')} testId="b-depth" />
        </div>
        <div className="field">
          <label>Drehung</label>
          <div className="btn-row tight">
            {([0, 90, 180, 270] as Rotation[]).map((r) => (
              <button key={r} className={b.rotation === r ? 'active' : ''} onClick={() => (isTpl ? set((x) => void (x.rotation = r), 'rot') : update((d) => rotateBuilding(d, b.id, r)))} aria-pressed={b.rotation === r}>{r}°</button>
            ))}
          </div>
        </div>
        <div className="kv">
          <span>Grundriss im Plan</span><span>{formatNum(fp.width)} × {formatNum(fp.depth)} Schritt</span>
          <span>Grundfläche EG</span><span data-testid="b-area">{formatArea(c.groundArea)}</span>
          <span>Nutzfläche gesamt</span><span>{formatArea(c.totalArea)}</span>
        </div>
      </Section>

      <Section title="Geschosse und Bauweise">
        {b.floors.map((f, i) => (
          <div className="floor-row" key={i}>
            <div className="floor-name"><strong>{i === 0 ? 'EG' : `${i}. OG`}</strong><span className="muted">{formatNum(floorArea(b, i))} RS</span></div>
            <SelectField label="Material" value={f.material} options={MATERIALS} onChange={(v) => set((x) => void (x.floors[i].material = v), `fm${i}`)} testId={`floor-${i}-material`} />
            {i > 0 ? (
              <>
                <NumberField label="Breite (Schritt)" min={0.1} value={f.width ?? b.width} onChange={(v) => set((x) => void (x.floors[i].width = v), `fw${i}`)} title="Abweichende OG-Breite (Standard: wie EG)" />
                <NumberField label="Tiefe (Schritt)" min={0.1} value={f.depth ?? b.depth} onChange={(v) => set((x) => void (x.floors[i].depth = v), `fd${i}`)} />
                <button className="icon" title="Geschoss entfernen" onClick={() => set((x) => void x.floors.splice(i, 1), `frm${i}`)}>✕</button>
              </>
            ) : (
              <span className="muted small floor-note">Maße = Gebäudemaße</span>
            )}
          </div>
        ))}
        <button onClick={() => set((x) => void x.floors.push({ material: x.floors[x.floors.length - 1].material }), 'fadd')} data-testid="add-floor">+ Obergeschoss</button>
        <div className="grid2">
          <CheckField
            label={p.ruleBook === 'rus' ? 'Befestigt (Wehrbau-Preise R&S)' : 'Befestigt (×2 Rohbau)'}
            checked={b.fortified}
            onChange={(v) => set((x) => void (x.fortified = v), 'fort')}
            title={p.ruleBook === 'rus' ? 'R&S S. 181–182: eigene Preise je Bauweise (z. B. Steinbau 160/200 S)' : 'S. 123: Kosten der Wand- und Mauerformen verdoppeln'}
            testId="b-fortified"
          />
          <CheckField label="Regional unüblich (×2)" checked={b.unusual} onChange={(v) => set((x) => void (x.unusual = v), 'unus')} title="S. 123: nur wenn die Spielleitung es zulässt" />
          <CheckField
            label={`Unbefestigtes Nebengebäude einer Burg (${Math.round(ext(p.rules).outbuildingFactor * 100)} % des Wehrbau-Preises)`}
            checked={!!b.outbuilding}
            onChange={(v) => set((x) => void (x.outbuilding = v || undefined), 'outb')}
            title="R&S S. 182: Scheunen, Ställe, Gesindehäuser innerhalb einer Burg kosten die Hälfte; fallen, sobald der Burghof erobert ist"
            testId="b-outbuilding"
          />
          <CheckField
            label="Steht auf einer Motte"
            checked={!!b.motte}
            onChange={(v) => set((x) => void (x.motte = v ? { height: x.motte?.height || 4 } : undefined), 'motte')}
            title={`R&S S. 185: Fläche der Oberseite × Höhe × ${ext(p.rules).motteS} S; nur Holz-, Fachwerk- oder Lehmbauten`}
            testId="b-motte"
          />
          {b.motte && (
            <NumberField label="Höhe der Motte" unit="Schritt" min={0} value={b.motte.height} onChange={(v) => set((x) => void (x.motte = { height: v }), 'motteh')} testId="b-motte-height" />
          )}
        </div>
      </Section>

      <Section title="Ausstattung (Beiwerk)">
        <div className="grid2">
          <NumberField label="Möbelanteil" percent min={0} value={b.furnitureFactor} onChange={(v) => set((x) => void (x.furnitureFactor = v), 'furn')} title="100 % = Regel S. 124 (Möbel kosten noch einmal so viel wie das Haus); andere Werte sind Planungsoption" testId="b-furniture" />
          <CheckField label="Feuerfestes Dach" checked={b.fireproofRoof} onChange={(v) => set((x) => void (x.fireproofRoof = v), 'roof')} title="15 S je Rechtschritt des obersten Geschosses (S. 125)" testId="b-roof" />
        </div>
        <h4>Fenster</h4>
        {b.windows.map((w, i) => (
          <div className="row3" key={i}>
            <SelectField label="Art" value={w.type} options={WINDOW_TYPES} onChange={(v) => set((x) => void (x.windows[i].type = v), `wt${i}`)} />
            <NumberField label="Anzahl" min={0} integer value={w.count} onChange={(v) => set((x) => void (x.windows[i].count = v), `wc${i}`)} testId={`window-${i}-count`} />
            <NumberField label="Fläche je" unit="RS" min={0} value={w.areaEach} onChange={(v) => set((x) => void (x.windows[i].areaEach = v), `wa${i}`)} title="Rechtschritt je Öffnung" />
            <button className="icon" title="Fenstergruppe entfernen" onClick={() => set((x) => void x.windows.splice(i, 1), `wrm${i}`)}>✕</button>
          </div>
        ))}
        <button onClick={() => set((x) => void x.windows.push({ type: 'Holzladen', count: 1, areaEach: 1 }), 'wadd')}>+ Fenstergruppe</button>
        <h4>Keller und Heizung</h4>
        <div className="grid2">
          <NumberField label="Kellerfläche" unit="Rechtschritt" min={0} value={b.basement.area} onChange={(v) => set((x) => void (x.basement.area = v), 'ba')} />
          <SelectField label="Kellerboden" value={b.basement.ground} options={GROUNDS.map((g) => ({ value: g, label: { normal: 'normales Erdreich', nass: 'nasser Boden', fels: 'Fels' }[g] }))} onChange={(v) => set((x) => void (x.basement.ground = v), 'bg')} />
          <NumberField label="Individueller Kellerpreis" unit="S/RS" min={0} value={b.basement.customPriceS ?? 0} onChange={(v) => set((x) => { x.basement.customPriceS = v > 0 ? v : undefined; }, 'bp')} title="0 = Regelpreis für den gewählten Boden" />
          <NumberField label="Hypokaustum" unit="Rechtschritt" min={0} value={b.hypocaustArea} onChange={(v) => set((x) => void (x.hypocaustArea = v), 'hy')} title="Beheizte EG-Fläche ohne Keller darunter (150 S/RS)" />
        </div>
        <h4>Erker</h4>
        {b.oriels.map((o, i) => (
          <div className="row3" key={i}>
            <SelectField label="Art" value={o.type} options={ORIEL_TYPES} onChange={(v) => set((x) => void (x.oriels[i].type = v), `ot${i}`)} />
            <NumberField label="Anzahl" min={0} integer value={o.count} onChange={(v) => set((x) => void (x.oriels[i].count = v), `oc${i}`)} />
            <span />
            <button className="icon" title="Erkergruppe entfernen" onClick={() => set((x) => void x.oriels.splice(i, 1), `orm${i}`)}>✕</button>
          </div>
        ))}
        <button onClick={() => set((x) => void x.oriels.push({ type: 'Holz', count: 1 }), 'oadd')}>+ Erker</button>
        <NumberField label="Sonstige Kosten" unit="D" value={b.extrasD} onChange={(v) => set((x) => void (x.extrasD = v), 'ex')} title="Freier Zusatzbetrag in Dukaten (z. B. Werkzeug, Inventar) – keine Regelposition" />
      </Section>

      <Section title="Kapazität und Haushalt">
        <div className="grid3">
          <NumberField label="Söldner" min={0} integer value={b.capacity.soldiers} onChange={(v) => set((x) => void (x.capacity.soldiers = v), 'cs')} title="Schlafplätze Mannschaft" />
          <NumberField label="Weibel" min={0} integer value={b.capacity.weibel} onChange={(v) => set((x) => void (x.capacity.weibel = v), 'cw')} />
          <NumberField label="Hauptleute" min={0} integer value={b.capacity.captains} onChange={(v) => set((x) => void (x.capacity.captains = v), 'cc')} title="Dienstwohnungen" />
        </div>
        {!b.parentId && !isTpl && (
          <SelectField
            label="Haushalt (Familienhaus)"
            value={b.householdId ?? ''}
            options={[{ value: '', label: '– keiner –' }, ...p.households.map((h) => ({ value: h.id, label: h.name }))]}
            onChange={(v) => set((x) => void (x.householdId = v || undefined), 'hh')}
          />
        )}
        {b.parentId && <div className="hint">Anbau: erhöht die Grundfläche, keine eigene Haushaltskapazität.</div>}
        <TextField label="Notiz" value={b.note} multiline onChange={(v) => set((x) => void (x.note = v), 'note')} />
      </Section>

      <Section title="Vermietung">
        <CheckField
          label="Zur Vermietung markiert"
          checked={!!b.rental && b.rental.mode !== 'keine'}
          onChange={(v) =>
            set((x) => {
              if (v) x.rental = { mode: x.rental?.mode && x.rental.mode !== 'keine' ? x.rental.mode : 'pauschal', amountD: x.rental?.amountD ?? 0, period: x.rental?.period ?? 'jahr', note: x.rental?.note ?? '' };
              else if (x.rental) x.rental.mode = 'keine';
            }, 'rent')
          }
          testId="b-rental"
        />
        {b.rental && b.rental.mode !== 'keine' && (
          <>
            <div className="grid2">
              <SelectField
                label="Berechnung"
                value={b.rental.mode}
                options={[
                  { value: 'pauschal', label: 'Pauschalbetrag' },
                  { value: 'prozentBaupreis', label: '% vom Baupreis pro Jahr' },
                  ...(b.rental.mode === 'proRechtschritt' ? [{ value: 'proRechtschritt' as const, label: 'je Rechtschritt Nutzfläche (alt)' }] : []),
                ]}
                onChange={(v) =>
                  set((x) => {
                    x.rental!.mode = v;
                    if (v === 'prozentBaupreis' && x.rental!.rate === undefined) x.rental!.rate = DEFAULT_RENT_RATE;
                  }, 'rm')
                }
                testId="b-rental-mode"
              />
              {b.rental.mode === 'prozentBaupreis' ? (
                <NumberField
                  label="Mietsatz pro Jahr"
                  percent
                  min={0}
                  value={b.rental.rate ?? DEFAULT_RENT_RATE}
                  onChange={(v) => set((x) => void (x.rental!.rate = v), 'rr')}
                  title={`Anteil der Baukosten (${formatD(cBase.totalD)}), der jährlich als Miete eingenommen wird`}
                  testId="b-rental-rate"
                />
              ) : (
                <>
                  <SelectField label="Zeitraum" value={b.rental.period} options={[{ value: 'jahr', label: 'pro Jahr' }, { value: 'monat', label: 'pro Monat' }]} onChange={(v) => set((x) => void (x.rental!.period = v), 'rp')} />
                  <NumberField label={b.rental.mode === 'pauschal' ? 'Miete' : 'Miete je Rechtschritt'} unit="D" min={0} value={b.rental.amountD} onChange={(v) => set((x) => void (x.rental!.amountD = v), 'ra')} testId="b-rental-amount" />
                </>
              )}
              <TextField label="Mieter / Nutzung" value={b.rental.note} onChange={(v) => set((x) => void (x.rental!.note = v), 'rn')} />
            </div>
            <div className="kv">
              {b.rental.mode === 'prozentBaupreis' && (<><span>Baupreis (Grundlage)</span><span>{formatD(cBase.totalD)}</span></>)}
              <span>Miete pro Jahr</span><span data-testid="b-rental-year">{formatD(rentD)}</span>
              <span>Miete pro Monat</span><span>{formatD(rentD / 12)}</span>
              {rentD > 0 && c.totalD > 0 && (<><span>Baukosten gedeckt nach</span><span>{formatNum(Math.round((c.totalD / rentD) * 10) / 10)} Jahren</span></>)}
            </div>
            {!isTpl && b.status === 'abgewählt' && <div className="hint">Abgewählt: Miete wird nicht eingerechnet.</div>}
          </>
        )}
        <p className="muted small">Planungsannahme, keine DSA-Regel. Wird getrennt von den Baukosten ausgewiesen.</p>
      </Section>

      <Section title="Kostenaufschlüsselung">
        <table className="mini" data-testid="cost-breakdown">
          <tbody>
            <Row label="Rohbau EG" s={c.shellGroundS} r={p.rules} />
            <Row label="Rohbau OG" s={c.shellUpperS} r={p.rules} />
            <Row label="Möblierung" s={c.furnitureS} r={p.rules} />
            <Row label="Feuerfestes Dach" s={c.roofS} r={p.rules} />
            <Row label="Fenster" s={c.windowsS} r={p.rules} />
            <Row label="Keller" s={c.basementS} r={p.rules} />
            <Row label="Hypokaustum" s={c.heatingS} r={p.rules} />
            <Row label="Erker" s={c.orielsS} r={p.rules} />
            <Row label="Sonstiges" s={c.extrasS} r={p.rules} />
            {c.motteS > 0 && <Row label="Motte" s={c.motteS} r={p.rules} />}
            {c.lordshipS < 0 && <Row label={p.lordship === 'grundherr' ? 'Grundherr (Frondienste)' : 'Lehnsmann'} s={c.lordshipS} r={p.rules} />}
            <tr className="sum"><td>Summe</td><td>{formatD(c.totalD)}</td></tr>
          </tbody>
        </table>
        {b.status === 'abgewählt' && <div className="hint">Abgewählt: wird nicht in die Summen eingerechnet.</div>}
      </Section>

      {!isTpl && issues.length > 0 && (
        <Section title={`Prüfhinweise (${issues.length})`}>
          <IssueList issues={issues} compact />
        </Section>
      )}
    </div>
  );
}

function Row({ label, s, r }: { label: string; s: number; r: { silverPerDucat: number } }) {
  if (!s) return null;
  return (
    <tr>
      <td>{label}</td>
      <td>{formatD(sToD(s, r))}</td>
    </tr>
  );
}
