import raw from './startprojekt.json';
import { loadProject } from '../domain/migrate';
import type { Project } from '../domain/types';

/** Startprojekt (schemaVersion 1 aus Excel V2) → aktuelles Schema. Liefert jedes Mal eine frische Kopie. */
export function createStartProject(): Project {
  const p = loadProject({ ...(raw as object), id: 'start-soeldnerkastell' });
  return p;
}

/** Sollwerte aus startprojekt.json (Abschnitt 8) */
export const EXPECTED = (raw as { expected: Record<string, number> }).expected;
