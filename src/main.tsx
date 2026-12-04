import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoreProvider } from './state/store';
import { App } from './ui/App';
import { createStartProject } from './data/startProject';
import { lastProjectId, listProjects, loadStoredProject, saveProject } from './state/storage';
import type { Project } from './domain/types';
import './ui/styles.css';

function initialProject(): { project: Project; warning?: string } {
  const last = lastProjectId() ?? listProjects()[0]?.id;
  if (last) {
    const res = loadStoredProject(last);
    if (res.ok) return { project: res.project };
    // Defektes Projekt bleibt als Sicherung im Speicher; Startprojekt nur als neue ID öffnen
    const fresh = { ...createStartProject(), id: `start-${Date.now().toString(36)}` };
    return { project: fresh, warning: res.error };
  }
  const p = createStartProject();
  saveProject(p);
  return { project: p };
}

const { project, warning } = initialProject();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider initial={project} initialMessage={warning}>
      <App />
    </StoreProvider>
  </StrictMode>,
);
