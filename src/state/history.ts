import { produce, type Draft } from 'immer';
import type { Project } from '../domain/types';

/** Reiner Undo/Redo-Zustand – unabhängig von React testbar. */
export interface History {
  past: Project[];
  present: Project;
  future: Project[];
  /** Zusammenfassen schneller Folgeänderungen (z. B. Drag, Tippen) zu einem Schritt */
  lastKey: string | null;
  lastTime: number;
}

export const HISTORY_LIMIT = 200;
const COALESCE_MS = 1500;

export function initHistory(p: Project): History {
  return { past: [], present: p, future: [], lastKey: null, lastTime: 0 };
}

export function applyUpdate(
  h: History,
  recipe: (draft: Draft<Project>) => void | Project,
  key: string | null = null,
  now = Date.now(),
): History {
  const next = produce(h.present, recipe as (d: Draft<Project>) => void) as Project;
  if (next === h.present) return h;
  const coalesce =
    key !== null && key === h.lastKey && (key.startsWith('drag:') || now - h.lastTime < COALESCE_MS);
  return {
    past: coalesce ? h.past : [...h.past, h.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    lastKey: key,
    lastTime: now,
  };
}

export function undo(h: History): History {
  if (h.past.length === 0) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
    lastKey: null,
    lastTime: 0,
  };
}

export function redo(h: History): History {
  if (h.future.length === 0) return h;
  return {
    past: [...h.past, h.present],
    present: h.future[0],
    future: h.future.slice(1),
    lastKey: null,
    lastTime: 0,
  };
}
