import { useStore } from '../state/store';
import { findFreeSpot, instantiateTemplate } from '../state/operations';
import { newId } from '../domain/defaults';
import { snap } from '../geometry/geometry';

/** Platziert einen Gebäudetyp als neues Gebäude (freier Platz im Kastell, sonst in der Vicus-Reserve). */
export function usePlaceTemplate() {
  const { project: p, update, select, notify, anchor } = useStore();
  return (tplId: string) => {
    const tpl = p.templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const reserve = p.zones.find((z) => z.kind === 'reserve');
    const swapped = tpl.rotation === 90 || tpl.rotation === 270;
    const size = { width: swapped ? tpl.depth : tpl.width, depth: swapped ? tpl.width : tpl.depth };
    // Mittig auf die zuletzt angeklickte Stelle; ohne Klick ein freier Platz im Kastell bzw. der Reserve
    const sn = (v: number) => snap(v, p.settings.grid, p.settings.snap);
    const spot = anchor
      ? { x: sn(anchor.x - size.width / 2), y: sn(anchor.y - size.depth / 2) }
      : findFreeSpot(p, size, { x: 0, y: 0, width: p.site.width, depth: p.site.depth }) ??
        (reserve ? findFreeSpot(p, size, reserve) : null);
    const id = newId('building');
    // in der gerade angezeigten Bauphase anlegen, sonst mit der Phase des Typs
    const filter = p.settings.phaseFilter;
    const extra = filter && p.phases.some((x) => x.name === filter) ? { phase: filter } : {};
    update((d) => void instantiateTemplate(d, tplId, spot ?? undefined, extra, id));
    select({ kind: 'building', id });
    notify(`${tpl.name} platziert${spot ? '' : ' (kein freier Platz gefunden – bitte verschieben)'}.`);
  };
}
