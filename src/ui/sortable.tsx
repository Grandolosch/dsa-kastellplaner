import { useRef, useState, type ReactNode } from 'react';

/** Wert, nach dem eine Spalte sortiert wird */
export type SortValue = string | number | boolean | null | undefined;
export type SortAccessors<T> = Record<string, (row: T) => SortValue>;

export interface SortState {
  key: string;
  dir: 'asc' | 'desc';
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export function compareValues(a: SortValue, b: SortValue): number {
  // leere Werte immer ans Ende
  const ea = a === null || a === undefined || a === '';
  const eb = b === null || b === undefined || b === '';
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** Stabile Sortierung; ohne Sortierzustand bleibt die Originalreihenfolge */
export function sortRows<T>(rows: T[], acc: SortAccessors<T>, state: SortState | null): T[] {
  if (!state || !acc[state.key]) return rows;
  const f = acc[state.key];
  const sign = state.dir === 'asc' ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: f(r) }))
    .sort((x, y) => {
      const ex = x.v === null || x.v === undefined || x.v === '';
      const ey = y.v === null || y.v === undefined || y.v === '';
      // leere Werte bleiben unabhängig von der Richtung unten
      if (ex || ey) return ex === ey ? x.i - y.i : ex ? 1 : -1;
      return sign * compareValues(x.v, y.v) || x.i - y.i;
    })
    .map((x) => x.r);
}

/**
 * Sortierbare Tabelle: Klick auf eine Spaltenüberschrift sortiert aufsteigend, erneuter Klick
 * absteigend, ein dritter Klick stellt die ursprüngliche Reihenfolge wieder her.
 */
export function useSort<T>(acc: SortAccessors<T>, initial: SortState | null = null, idOf?: (row: T) => string) {
  const [state, setState] = useState<SortState | null>(initial);
  // Mit idOf bleibt die Reihenfolge eingefroren, solange sich Sortierung und Zeilenmenge nicht ändern –
  // so springen Zeilen nicht weg, während man in der Tabelle Werte bearbeitet.
  const snap = useRef<{ state: SortState; idsKey: string; pos: Map<string, number> } | null>(null);
  const toggle = (key: string) =>
    setState((s) => (!s || s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));
  const sort = (rows: T[]) => {
    if (!state) return rows;
    if (!idOf) return sortRows(rows, acc, state);
    const idsKey = rows.map(idOf).join('|');
    const sameSet = snap.current && snap.current.state === state && snap.current.idsKey.split('|').sort().join('|') === idsKey.split('|').sort().join('|');
    if (!sameSet) {
      const sorted = sortRows(rows, acc, state);
      snap.current = { state, idsKey, pos: new Map(sorted.map((r, i) => [idOf(r), i])) };
    }
    const pos = snap.current!.pos;
    return [...rows].sort((a, b) => (pos.get(idOf(a)) ?? 1e9) - (pos.get(idOf(b)) ?? 1e9));
  };
  // Renderfunktion (keine Komponente), damit der Knopf beim Neurendern den Fokus behält
  const th = (k: string, children: ReactNode, className?: string, title?: string) => {
    const active = state?.key === k;
    return (
      <th
        key={k}
        className={`sortable ${className ?? ''} ${active ? 'sorted' : ''}`}
        aria-sort={active ? (state!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        title={title ?? 'Klicken zum Sortieren'}
      >
        <button type="button" className="th-sort" onClick={() => toggle(k)} data-testid={`sort-${k}`}>
          {children}
          <span className="sort-ind" aria-hidden="true">{active ? (state!.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
        </button>
      </th>
    );
  };
  return { state, sort, th, toggle };
}
