import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { createStartProject } from '../data/startProject';
import { ImportError, loadProject, parseProjectJson } from '../domain/migrate';
import { buildingCost, summarize } from '../rules/costs';
import { applyUpdate, initHistory, redo, undo } from '../state/history';
import { listProjects, loadStoredProject, saveProject, type StorageLike } from '../state/storage';
import { buildingsCsv, buildXlsx, costLinesCsv, projectToJson, renderPlanSvg } from '../export/exporters';
import raw from '../data/startprojekt.json';

class MemStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe('Migration und Import', () => {
  it('migriert startprojekt.json (v1) auf schemaVersion 2 ohne Datenverlust', () => {
    const p = createStartProject();
    expect(p.schemaVersion).toBe(4);
    expect(p.templates).toHaveLength(9);
    expect(p.zones.filter((z) => z.kind === 'reserve')).toHaveLength(2);
    expect(p.zones.every((z) => !z.purchased)).toBe(true);
    expect(p.households).toEqual([]);
    expect(p.familyStatusKnown).toBe(false);
    // EG-Maße nur einmal gespeichert
    expect(p.buildings[0].floors[0]).toEqual({ material: 'Fachwerk' });
    expect((raw as { buildings: unknown[] }).buildings).toHaveLength(25);
  });

  it('JSON-Roundtrip erhält IDs und Preise', () => {
    const p = createStartProject();
    const back = parseProjectJson(projectToJson(p));
    expect(back.buildings.map((b) => b.id)).toEqual(p.buildings.map((b) => b.id));
    expect(summarize(back).totalD).toBeCloseTo(34832);
    expect(back).toEqual(p);
  });

  it('lehnt ungültige Importe sauber ab', () => {
    expect(() => parseProjectJson('kein json')).toThrow(ImportError);
    expect(() => loadProject({ foo: 1 })).toThrow(/schemaVersion/);
    expect(() => loadProject({ schemaVersion: 99 })).toThrow(/unterstützt/);
    const p = createStartProject();
    const broken = JSON.parse(projectToJson(p));
    broken.buildings[0].width = -5;
    expect(() => loadProject(broken)).toThrow(/buildings\.0\.width/);
    const broken2 = JSON.parse(projectToJson(p));
    broken2.buildings[0].floors[0].material = 'Glaspalast';
    expect(() => loadProject(broken2)).toThrow(ImportError);
  });
});

describe('Persistenz', () => {
  it('Speichern/Laden erhält das Projekt, mehrere Projekte', () => {
    const s = new MemStorage();
    const p = createStartProject();
    const q = produce(p, (d) => {
      d.id = 'zweites';
      d.name = 'Zweites Projekt';
      d.buildings[0].depth = 30;
    });
    saveProject(p, s);
    saveProject(q, s);
    expect(listProjects(s).map((e) => e.id)).toEqual(['zweites', p.id]);
    const r = loadStoredProject('zweites', s);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.project.buildings[0].depth).toBe(30);
      expect(buildingCost(r.project.buildings[0], r.project.rules, r.project.variants).totalD).toBeCloseTo(2920);
    }
  });

  it('defekter Eintrag wird gesichert, nicht verworfen', () => {
    const s = new MemStorage();
    s.setItem('kastellplaner:project:x', '{"schemaVersion":2,"kaputt":true}');
    const r = loadStoredProject('x', s);
    expect(r.ok).toBe(false);
    expect(s.getItem('kastellplaner:backup:x:defekt')).toContain('kaputt');
    expect(s.getItem('kastellplaner:project:x')).toContain('kaputt');
  });

  it('migrierter Eintrag (v1) behält eine Sicherung des Originals', () => {
    const s = new MemStorage();
    s.setItem('kastellplaner:project:alt', JSON.stringify({ ...raw, id: 'alt' }));
    const r = loadStoredProject('alt', s);
    expect(r.ok && r.migrated).toBe(true);
    expect(s.getItem('kastellplaner:backup:alt:v1')).not.toBeNull();
  });
});

describe('Undo/Redo', () => {
  it('macht Änderungen rückgängig und wiederholt sie', () => {
    let h = initHistory(createStartProject());
    h = applyUpdate(h, (d) => void (d.buildings[0].depth = 30));
    expect(summarize(h.present).buildingsD).toBeCloseTo(31050 + 190);
    h = undo(h);
    expect(summarize(h.present).buildingsD).toBeCloseTo(31050);
    h = redo(h);
    expect(h.present.buildings[0].depth).toBe(30);
  });

  it('fasst Drag-Bewegungen zu einem Schritt zusammen', () => {
    let h = initHistory(createStartProject());
    for (let i = 1; i <= 5; i++) h = applyUpdate(h, (d) => void (d.buildings[0].x = 8 + i), 'drag:move:1', 1000 + i * 5000);
    expect(h.past).toHaveLength(1);
    h = undo(h);
    expect(h.present.buildings[0].x).toBe(8);
  });
});

describe('Exporte', () => {
  const p = createStartProject();

  it('CSV mit deutschem Format', () => {
    const csv = buildingsCsv(p);
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(26);
    expect(lines[1]).toContain('Mannschaftsbaracke 1');
    expect(lines[1]).toContain('2730,00');
    expect(costLinesCsv(p)).toContain('34832,00');
  });

  it('SVG in Weltkoordinaten mit Maßstab', () => {
    const preview = renderPlanSvg(p, { mode: 'preview', scaleDenominator: 500, pxPerStep: 4, includeReserves: false, labels: true });
    expect(preview.svg).toMatch(/viewBox="-8 -8 176 150"/);
    expect(preview.svg).toContain('Mannschaftsbaracke 1');
    expect(preview.svg).toContain('Schritt');
    const print = renderPlanSvg(p, { mode: 'print', scaleDenominator: 500, pxPerStep: 4, includeReserves: false, labels: false });
    // 176 Schritt bei 1:500 = 352 mm
    expect(print.svg).toContain('width="352mm"');
    expect((print.svg.match(/<rect /g) ?? []).length).toBeGreaterThan(25);
  });

  it('XLSX enthält alle Blätter', async () => {
    const buf = await buildXlsx(p);
    expect(buf.byteLength).toBeGreaterThan(5000);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Zusammenfassung', 'Gebäude', 'Kostenpositionen', 'Vermietung und Erträge', 'Infrastruktur', 'Regelpreise', 'Bevölkerung', 'Prüfprotokoll']);
    expect(wb.getWorksheet('Gebäude')!.rowCount).toBe(26);
    const total = wb.getWorksheet('Zusammenfassung')!.getRow(7).getCell(2).value;
    expect(total).toBeCloseTo(34832);
  });
});
