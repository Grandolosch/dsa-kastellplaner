import { useStore } from '../state/store';
import { findFreeSpot, instantiateTemplate } from '../state/operations';
import { newId } from '../domain/defaults';

/** Platziert einen Gebäudetyp als neues Gebäude (freier Platz im Kastell, sonst in der Vicus-Reserve). */
export function usePlaceTemplate() {
  const { project: p, update, select, notify } = useStore();
  return (tplId: string) => {
    const tpl = p.templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const reserve = p.zones.find((z) => z.kind === 'reserve');
    const swapped = tpl.rotation === 90 || tpl.rotation === 270;
    const size = { width: swapped ? tpl.depth : tpl.width, depth: swapped ? tpl.width : tpl.depth };
    const spot =
      findFreeSpot(p, size, { x: 0, y: 0, width: p.site.width, depth: p.site.depth }) ??
      (reserve ? findFreeSpot(p, size, reserve) : null);
    const id = newId('building');
    update((d) => void instantiateTemplate(d, tplId, spot ?? undefined, {}, id));
    select({ kind: 'building', id });
    notify(`${tpl.name} platziert${spot ? '' : ' (kein freier Platz gefunden – bitte verschieben)'}.`);
  };
}
