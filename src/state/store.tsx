import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { Draft } from 'immer';
import type { Project } from '../domain/types';
import { applyUpdate, initHistory, redo, undo, type History } from './history';
import { costLines, summarize, type CostLine, type CostSummary } from '../rules/costs';
import { projectIssues, type Issue } from '../rules/checks';
import { populationSummary, type PopulationSummary } from '../population/population';
import { saveProject } from './storage';
import { incomeSummary, type IncomeSummary } from '../rules/income';

export type SelectionKind =
  | 'building'
  | 'gate'
  | 'well'
  | 'turret'
  | 'paving'
  | 'cwall'
  | 'sewer'
  | 'parcel'
  | 'zone'
  | 'road'
  | 'template'
  | 'site';

export interface SelectionItem {
  kind: SelectionKind;
  id: string;
}

interface State {
  history: History;
  selection: SelectionItem[];
  message: { text: string; level: 'info' | 'error' } | null;
  /** Anfrage an den Plan, zu einem Objekt zu springen (n zählt hoch, damit Wiederholungen wirken) */
  focus: (SelectionItem & { n: number }) | null;
  /** Zuletzt im Plan angeklickte Stelle (Weltkoordinaten); dort entstehen neue Elemente */
  anchor: { x: number; y: number } | null;
}

type Action =
  | { type: 'update'; recipe: (d: Draft<Project>) => void | Project; key: string | null }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'replace'; project: Project }
  | { type: 'select'; selection: SelectionItem[] }
  | { type: 'message'; message: State['message'] }
  | { type: 'focus'; item: SelectionItem }
  | { type: 'anchor'; point: { x: number; y: number } | null };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'update':
      return { ...state, history: applyUpdate(state.history, action.recipe, action.key) };
    case 'undo':
      return { ...state, history: undo(state.history) };
    case 'redo':
      return { ...state, history: redo(state.history) };
    case 'replace':
      return { ...state, history: initHistory(action.project), selection: [] };
    case 'select':
      return { ...state, selection: action.selection };
    case 'message':
      return { ...state, message: action.message };
    case 'anchor':
      return { ...state, anchor: action.point };
    case 'focus':
      return { ...state, selection: [action.item], focus: { ...action.item, n: (state.focus?.n ?? 0) + 1 } };
  }
}

export interface Derived {
  lines: CostLine[];
  summary: CostSummary;
  issues: Issue[];
  population: PopulationSummary;
  income: IncomeSummary;
}

interface Ctx {
  project: Project;
  derived: Derived;
  selection: SelectionItem[];
  canUndo: boolean;
  canRedo: boolean;
  message: State['message'];
  update: (recipe: (d: Draft<Project>) => void | Project, key?: string) => void;
  undo: () => void;
  redo: () => void;
  replace: (p: Project) => void;
  select: (s: SelectionItem[] | SelectionItem | null) => void;
  notify: (text: string, level?: 'info' | 'error') => void;
  /** Objekt auswählen und im Plan dorthin springen (zentrieren, zoomen, kurz hervorheben) */
  focus: (item: SelectionItem) => void;
  focusRequest: State['focus'];
  /** Einfügepunkt für neue Elemente (letzter Klick im Plan) */
  anchor: State['anchor'];
  setAnchor: (point: { x: number; y: number } | null) => void;
}

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ initial, initialMessage, children }: { initial: Project; initialMessage?: string; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    history: initHistory(initial),
    selection: [],
    message: initialMessage ? { text: initialMessage, level: 'error' as const } : null,
    focus: null,
    anchor: null,
  }));
  const project = state.history.present;

  // Abgeleitete Daten: eine zentrale Berechnung für alle Ansichten.
  const derived = useMemo<Derived>(() => {
    const lines = costLines(project);
    const summary = summarize(project, lines);
    return {
      lines,
      summary,
      income: incomeSummary(project, summary.totalD),
      issues: projectIssues(project),
      population: populationSummary(project),
    };
  }, [project]);

  // Autosave (verzögert)
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const res = saveProject(project);
      if (!res.ok) dispatch({ type: 'message', message: { text: res.error, level: 'error' } });
    }, 400);
    return () => window.clearTimeout(saveTimer.current);
  }, [project]);

  // Vor dem Schließen sofort sichern
  useEffect(() => {
    const handler = () => saveProject(project);
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [project]);

  const update = useCallback((recipe: (d: Draft<Project>) => void | Project, key?: string) => {
    dispatch({ type: 'update', recipe, key: key ?? null });
  }, []);
  const select = useCallback((s: SelectionItem[] | SelectionItem | null) => {
    dispatch({ type: 'select', selection: s === null ? [] : Array.isArray(s) ? s : [s] });
  }, []);
  const notify = useCallback((text: string, level: 'info' | 'error' = 'info') => {
    dispatch({ type: 'message', message: { text, level } });
  }, []);

  const focus = useCallback((item: SelectionItem) => dispatch({ type: 'focus', item }), []);
  const setAnchor = useCallback((point: { x: number; y: number } | null) => dispatch({ type: 'anchor', point }), []);

  const value: Ctx = {
    project,
    derived,
    selection: state.selection,
    canUndo: state.history.past.length > 0,
    canRedo: state.history.future.length > 0,
    message: state.message,
    update,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    replace: (p) => dispatch({ type: 'replace', project: p }),
    select,
    notify,
    focus,
    focusRequest: state.focus,
    anchor: state.anchor,
    setAnchor,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreProvider fehlt');
  return ctx;
}

export function isSelected(sel: SelectionItem[], kind: SelectionKind, id: string): boolean {
  return sel.some((s) => s.kind === kind && s.id === id);
}
