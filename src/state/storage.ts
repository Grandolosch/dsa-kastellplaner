import type { Project } from '../domain/types';
import { loadProject } from '../domain/migrate';
import { SCHEMA_VERSION } from '../domain/types';

/**
 * Lokale Persistenz (localStorage). Mehrere Projekte, Autosave, keine Cloud.
 * Bei fehlerhaften oder migrierten Einträgen bleibt das Original als Sicherung erhalten.
 */

const PREFIX = 'kastellplaner';
const INDEX_KEY = `${PREFIX}:index`;
const LAST_KEY = `${PREFIX}:last`;
const projectKey = (id: string) => `${PREFIX}:project:${id}`;
const backupKey = (id: string, tag: string) => `${PREFIX}:backup:${id}:${tag}`;

export interface ProjectIndexEntry {
  id: string;
  name: string;
  updatedAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function store(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function listProjects(s: StorageLike | null = store()): ProjectIndexEntry[] {
  if (!s) return [];
  try {
    const raw = s.getItem(INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(entries: ProjectIndexEntry[], s: StorageLike) {
  s.setItem(INDEX_KEY, JSON.stringify(entries));
}

export function saveProject(p: Project, s: StorageLike | null = store()): { ok: true } | { ok: false; error: string } {
  if (!s) return { ok: false, error: 'Lokaler Speicher nicht verfügbar.' };
  try {
    s.setItem(projectKey(p.id), JSON.stringify(p));
    const idx = listProjects(s).filter((e) => e.id !== p.id);
    idx.unshift({ id: p.id, name: p.name, updatedAt: new Date().toISOString() });
    writeIndex(idx, s);
    s.setItem(LAST_KEY, p.id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Speichern fehlgeschlagen: ${(e as Error).message}` };
  }
}

export type LoadResult = { ok: true; project: Project; migrated: boolean } | { ok: false; error: string };

export function loadStoredProject(id: string, s: StorageLike | null = store()): LoadResult {
  if (!s) return { ok: false, error: 'Lokaler Speicher nicht verfügbar.' };
  const raw = s.getItem(projectKey(id));
  if (!raw) return { ok: false, error: 'Projekt nicht gefunden.' };
  try {
    const parsed = JSON.parse(raw);
    const migrated = parsed?.schemaVersion !== SCHEMA_VERSION;
    const project = loadProject(parsed);
    if (migrated) {
      // Original vor der Migration sichern – keine stillen Datenverluste.
      s.setItem(backupKey(id, `v${parsed?.schemaVersion}`), raw);
    }
    return { ok: true, project, migrated };
  } catch (e) {
    s.setItem(backupKey(id, 'defekt'), raw);
    return { ok: false, error: `Gespeichertes Projekt konnte nicht geladen werden (Sicherung angelegt): ${(e as Error).message}` };
  }
}

export function lastProjectId(s: StorageLike | null = store()): string | null {
  return s?.getItem(LAST_KEY) ?? null;
}

export function deleteStoredProject(id: string, s: StorageLike | null = store()): void {
  if (!s) return;
  s.removeItem(projectKey(id));
  writeIndex(listProjects(s).filter((e) => e.id !== id), s);
}
