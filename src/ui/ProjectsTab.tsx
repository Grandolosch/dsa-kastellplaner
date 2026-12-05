import { useSort } from './sortable';
import { useState } from 'react';
import { useStore } from '../state/store';
import { deleteStoredProject, listProjects, loadStoredProject, saveProject } from '../state/storage';
import { createStartProject } from '../data/startProject';
import { newId } from '../domain/defaults';

export function ProjectsTab() {
  const { project, replace, notify } = useStore();
  const ps = useSort<ReturnType<typeof listProjects>[number]>({ name: (e) => e.name, date: (e) => new Date(e.updatedAt).getTime() });
  const [, force] = useState(0);
  const entries = listProjects();
  const refresh = () => force((x) => x + 1);

  const open = (id: string) => {
    saveProject(project);
    const res = loadStoredProject(id);
    if (res.ok) {
      replace(res.project);
      notify(res.migrated ? 'Projekt geladen und auf das aktuelle Schema migriert (Original gesichert).' : 'Projekt geladen.');
    } else notify(res.error, 'error');
  };

  return (
    <div className="projects">
      <div className="btn-row">
        <button
          onClick={() => {
            saveProject(project);
            const copy = { ...JSON.parse(JSON.stringify(project)), id: newId('projekt'), name: `${project.name} (Kopie)` };
            saveProject(copy);
            replace(copy);
            notify('Duplikat angelegt und geöffnet.');
          }}
          data-testid="duplicate-project"
        >
          Aktuelles Projekt duplizieren
        </button>
        <button
          onClick={() => {
            saveProject(project);
            const fresh = { ...createStartProject(), id: newId('projekt'), name: 'Söldnerkastell – Grundausbau (neu)' };
            saveProject(fresh);
            replace(fresh);
            notify('Neues Projekt aus dem Startprojekt angelegt.');
          }}
        >
          Neues Projekt aus Startprojekt
        </button>
      </div>
      <table className="grid">
        <thead><tr>{ps.th('name', 'Projekt')}{ps.th('date', 'Zuletzt gespeichert')}<th /></tr></thead>
        <tbody>
          {ps.sort(entries).map((e) => (
            <tr key={e.id} className={e.id === project.id ? 'selected' : ''}>
              <td>{e.name}{e.id === project.id ? ' (geöffnet)' : ''}</td>
              <td>{new Date(e.updatedAt).toLocaleString('de-DE')}</td>
              <td className="btn-row tight">
                {e.id !== project.id && <button onClick={() => open(e.id)}>Öffnen</button>}
                {e.id !== project.id && (
                  <button
                    className="danger"
                    onClick={() => {
                      if (window.confirm(`Projekt „${e.name}“ aus dem lokalen Speicher löschen? Dies kann nicht rückgängig gemacht werden.`)) {
                        deleteStoredProject(e.id);
                        refresh();
                      }
                    }}
                  >
                    Löschen
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Projekte werden automatisch im Browser (localStorage) dieses Rechners gespeichert. Für eine dauerhafte Sicherung
        bitte zusätzlich „Datei speichern“ (JSON) verwenden.
      </p>
    </div>
  );
}
