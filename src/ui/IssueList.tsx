import type { Issue } from '../rules/checks';
import { useStore, type SelectionKind } from '../state/store';

const LEVEL_LABEL = { fehler: 'Fehler', warnung: 'Warnung', hinweis: 'Hinweis' } as const;

export function IssueList({ issues, compact }: { issues: Issue[]; compact?: boolean }) {
  const { project: p, select } = useStore();
  const kindOf = (refId: string): SelectionKind | null => {
    if (p.buildings.some((b) => b.id === refId)) return 'building';
    if (p.infrastructure.gates.some((g) => g.id === refId)) return 'gate';
    if (p.infrastructure.wells.some((g) => g.id === refId)) return 'well';
    if (p.infrastructure.paving.some((g) => g.id === refId)) return 'paving';
    if (p.parcels.some((g) => g.id === refId)) return 'parcel';
    return null;
  };
  if (issues.length === 0) return <p className="muted">Keine Meldungen.</p>;
  return (
    <ul className={`issues ${compact ? 'compact' : ''}`} data-testid="issues">
      {issues.map((i) => {
        const kind = i.refId ? kindOf(i.refId) : null;
        return (
          <li key={i.id} className={`issue ${i.level}`}>
            <span className="badge">{LEVEL_LABEL[i.level]}</span>
            {kind && !compact ? (
              <button className="link" onClick={() => select({ kind, id: i.refId! })}>{i.message}</button>
            ) : (
              <span>{i.message}</span>
            )}
            {i.source && <span className="src">{i.source}</span>}
          </li>
        );
      })}
    </ul>
  );
}
