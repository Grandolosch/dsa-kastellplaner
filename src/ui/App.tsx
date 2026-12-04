import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { MapView } from './MapView';
import { Inspector } from './Inspector';
import { BottomTabs } from './Tabs';
import { applyMove, snapshotFor } from './mapObjects';
import { deleteBuildings, duplicateBuilding, rotateBuilding } from '../state/operations';
import type { Rotation } from '../domain/types';
import { newId } from '../domain/defaults';

export function App() {
  const store = useStore();
  const { project: p, selection, update, undo, redo, select, message, notify } = store;
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Tastaturbedienung (nicht in Eingabefeldern)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (typing) return;
        e.preventDefault();
        undo();
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        if (typing) return;
        e.preventDefault();
        redo();
        return;
      }
      if (typing) return;
      if (e.key === 'Escape') select(null);
      const buildings = selection.filter((s) => s.kind === 'building').map((s) => s.id);
      if ((e.key === 'Delete' || e.key === 'Backspace') && buildings.length) {
        e.preventDefault();
        update((d) => deleteBuildings(d, buildings));
        select(null);
        notify(`${buildings.length} Gebäude gelöscht (Rückgängig mit Strg+Z).`);
      }
      if (mod && e.key.toLowerCase() === 'd' && buildings.length === 1) {
        e.preventDefault();
        const id = newId('building');
        update((d) => void duplicateBuilding(d, buildings[0], id));
        select({ kind: 'building', id });
      }
      if (e.key.toLowerCase() === 'r' && !mod && buildings.length === 1) {
        const b = p.buildings.find((x) => x.id === buildings[0]);
        if (b) update((d) => rotateBuilding(d, b.id, (((b.rotation + 90) % 360) as Rotation)));
      }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : p.settings.snap ? p.settings.grid : 1;
        const [dx, dy] = arrows[e.key];
        const snaps = selection.map((s) => snapshotFor(p, s.kind, s.id)).filter((x) => x !== null);
        update((d) => { for (const s of snaps) applyMove(d, s!, dx * step, dy * step); }, 'arrow-move');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p, selection, update, undo, redo, select, notify]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => store.notify('', 'info'), message.level === 'error' ? 9000 : 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);

  return (
    <div className="app">
      <Header />
      <main className="workspace">
        <Sidebar />
        <section className="center" aria-label="Lageplan">
          <MapView svgRef={svgRef} />
        </section>
        <aside className="inspector" aria-label="Eigenschaften">
          <Inspector />
        </aside>
      </main>
      <BottomTabs />
      {message && message.text && (
        <div className={`toast ${message.level}`} role="status" data-testid="toast">
          {message.text}
        </div>
      )}
    </div>
  );
}
