import { UNDEFINED_PHASE } from '../domain/defaults';
import { useRef, useState } from 'react';
import { useStore } from '../state/store';
import { formatD } from './format';
import { parseProjectJson } from '../domain/migrate';
import { saveProject } from '../state/storage';
import { buildingsCsv, buildXlsx, costLinesCsv, projectToJson, renderPlanSvg } from '../export/exporters';
import { downloadBlob, downloadText, safeFilename, svgToPng } from '../export/download';
import { CheckField, NumberField, SelectField } from './controls';
import { MAP_MODES } from './mapModes';
import { useCreatePhase } from './PhaseSelect';

export function Header() {
  const { project: p, derived, update, undo, redo, canUndo, canRedo, replace, notify } = useStore();
  const createPhase = useCreatePhase();
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<'export' | 'settings' | null>(null);
  const [exportOpt, setExportOpt] = useState({ mode: 'preview' as 'preview' | 'print', scaleDenominator: 500, pxPerStep: 8, includeReserves: true, labels: true });
  const base = safeFilename(p.name);

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseProjectJson(text);
      // Bestehendes Projekt nie überschreiben: aktuelles sichern, Import ggf. mit neuer ID
      saveProject(p);
      if (imported.id === p.id && !window.confirm('Die Datei hat dieselbe Projekt-ID wie das geöffnete Projekt. Als Kopie importieren? (Abbrechen = aktuelles Projekt ersetzen)')) {
        replace(imported);
      } else {
        const copy = imported.id === p.id ? { ...imported, id: `${imported.id}-import-${Date.now().toString(36)}` } : imported;
        replace(copy);
      }
      notify(`„${imported.name}“ importiert.`);
    } catch (e) {
      notify(`Import abgelehnt: ${(e as Error).message}. Das geöffnete Projekt bleibt unverändert.`, 'error');
    }
  };

  const doExport = async (kind: 'json' | 'xlsx' | 'csv-b' | 'csv-k' | 'svg' | 'png') => {
    try {
      if (kind === 'json') downloadText(projectToJson(p), `${base}.kastell.json`, 'application/json');
      if (kind === 'csv-b') downloadText(buildingsCsv(p), `${base}_gebaeude.csv`, 'text/csv;charset=utf-8');
      if (kind === 'csv-k') downloadText(costLinesCsv(p), `${base}_kosten.csv`, 'text/csv;charset=utf-8');
      if (kind === 'xlsx') {
        const buf = await buildXlsx(p);
        downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${base}.xlsx`);
      }
      if (kind === 'svg') {
        const { svg } = renderPlanSvg(p, exportOpt);
        downloadText(svg, `${base}_lageplan${exportOpt.mode === 'print' ? `_1-${exportOpt.scaleDenominator}` : ''}.svg`, 'image/svg+xml');
      }
      if (kind === 'png') {
        const { svg, widthSteps, heightSteps } = renderPlanSvg(p, { ...exportOpt, mode: 'preview' });
        const blob = await svgToPng(svg, widthSteps * exportOpt.pxPerStep, heightSteps * exportOpt.pxPerStep);
        downloadBlob(blob, `${base}_lageplan_${exportOpt.pxPerStep}px.png`);
      }
      setMenu(null);
    } catch (e) {
      notify(`Export fehlgeschlagen: ${(e as Error).message}`, 'error');
    }
  };

  return (
    <header className="header">
      <div className="brand" title="Aventurischer Siedlungs- und Kastellplaner">⛫</div>
      <input
        className="project-name"
        value={p.name}
        onChange={(e) => update((d) => void (d.name = e.target.value), 'name')}
        aria-label="Projektname"
        data-testid="project-name"
      />
      <div className="btn-group">
        <button onClick={() => doExport('json')} title="Projekt als JSON-Datei speichern (dauerhafte Sicherung)">Datei speichern</button>
        <button onClick={() => fileRef.current?.click()} title="Projektdatei (JSON) laden – ungültige Dateien werden abgelehnt">Datei laden</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="import-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
      </div>
      <div className="btn-group">
        <button onClick={undo} disabled={!canUndo} title="Rückgängig (Strg+Z)" data-testid="undo">↶</button>
        <button onClick={redo} disabled={!canRedo} title="Wiederholen (Strg+Y)" data-testid="redo">↷</button>
      </div>
      <div className="btn-group menu-anchor">
        <button onClick={() => setMenu(menu === 'export' ? null : 'export')} aria-expanded={menu === 'export'}>Export ▾</button>
        {menu === 'export' && (
          <div className="menu" role="menu">
            <button onClick={() => doExport('xlsx')}>Excel (XLSX)</button>
            <button onClick={() => doExport('csv-b')}>CSV Gebäude</button>
            <button onClick={() => doExport('csv-k')}>CSV Kostenpositionen</button>
            <hr />
            <SelectField label="Plan-Export" value={exportOpt.mode} options={[{ value: 'preview', label: 'Vorschau (Pixel)' }, { value: 'print', label: 'Maßstäbliche Druckgröße (mm)' }]} onChange={(v) => setExportOpt({ ...exportOpt, mode: v })} />
            {exportOpt.mode === 'print' && <NumberField label="Maßstab 1:" min={10} integer value={exportOpt.scaleDenominator} onChange={(v) => setExportOpt({ ...exportOpt, scaleDenominator: v })} title="1:500 → 1 Schritt = 2 mm" />}
            <NumberField label="PNG-Auflösung" unit="px/Schritt" min={1} max={100} value={exportOpt.pxPerStep} onChange={(v) => setExportOpt({ ...exportOpt, pxPerStep: v })} />
            <CheckField label="Reserven zeigen" checked={exportOpt.includeReserves} onChange={(v) => setExportOpt({ ...exportOpt, includeReserves: v })} />
            <CheckField label="Beschriftung" checked={exportOpt.labels} onChange={(v) => setExportOpt({ ...exportOpt, labels: v })} />
            <button onClick={() => doExport('svg')}>Lageplan SVG</button>
            <button onClick={() => doExport('png')}>Lageplan PNG</button>
          </div>
        )}
      </div>
      <div className="btn-group">
        <label className="inline">
          Bauphase
          <select value={p.settings.phaseFilter ?? ''} onChange={(e) => {
            if (e.target.value === '__neue_phase__') {
              const name = createPhase();
              if (name) update((d) => void (d.settings.phaseFilter = name));
              return;
            }
            update((d) => void (d.settings.phaseFilter = e.target.value || null));
          }} aria-label="Planansicht nach Bauphase filtern">
            <option value="">alle</option>
            {p.phases.map((ph) => (
              <option key={ph.id} value={ph.name}>{ph.name}</option>
            ))}
            {!p.phases.some((ph) => ph.name === UNDEFINED_PHASE) && <option value={UNDEFINED_PHASE}>{UNDEFINED_PHASE}</option>}
            <option value="__neue_phase__">+ Neue Bauphase …</option>
          </select>
        </label>
      </div>
      <div className="btn-group menu-anchor">
        <button onClick={() => setMenu(menu === 'settings' ? null : 'settings')} aria-expanded={menu === 'settings'}>Ansicht ▾</button>
        {menu === 'settings' && (
          <div className="menu" role="menu">
            <SelectField label="Raster" value={String(p.settings.grid) as '1' | '5' | '10'} options={[{ value: '1', label: '1 Schritt' }, { value: '5', label: '5 Schritt' }, { value: '10', label: '10 Schritt' }]} onChange={(v) => update((d) => void (d.settings.grid = Number(v) as 1 | 5 | 10))} />
            <CheckField label="Raster anzeigen" checked={p.settings.showGrid} onChange={(v) => update((d) => void (d.settings.showGrid = v))} />
            <CheckField label="Am Raster fangen" checked={p.settings.snap} onChange={(v) => update((d) => void (d.settings.snap = v))} testId="snap" />
            <CheckField label="Namen anzeigen" checked={p.settings.showLabels} onChange={(v) => update((d) => void (d.settings.showLabels = v))} />
            <CheckField label="Maße der Auswahl" checked={p.settings.showDimensions} onChange={(v) => update((d) => void (d.settings.showDimensions = v))} />
            <CheckField label="Zonen & Reserven" checked={p.settings.showReserves} onChange={(v) => update((d) => void (d.settings.showReserves = v))} />
            <SelectField label="Kartenmodus" value={p.settings.mapMode ?? 'nutzung'} options={MAP_MODES.map((m) => ({ value: m.value, label: m.label }))} onChange={(v) => update((d) => void (d.settings.mapMode = v === 'nutzung' ? undefined : v))} />
          </div>
        )}
      </div>
      <div className="budget" title="Gesamtkosten und Budget inkl. Reserve">
        <span>Gesamt <strong data-testid="header-total">{formatD(derived.summary.totalD)}</strong></span>
        <span>Budget <strong data-testid="header-budget">{formatD(derived.summary.budgetD)}</strong></span>
        {derived.summary.paidD > 0 && (
          <span className="hdr-paid" title="Bereits bezahlt / noch zu zahlen (ohne Reserve)">
            ✔ <strong data-testid="header-paid">{formatD(derived.summary.paidD)}</strong> · offen <strong data-testid="header-open">{formatD(derived.summary.openD)}</strong>
          </span>
        )}
      </div>
    </header>
  );
}
