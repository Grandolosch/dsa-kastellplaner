import type { Issue } from '../rules/checks';
import { useStore, type SelectionKind } from '../state/store';
import { kindOfId } from './mapObjects';
import { GotoButton } from './GotoButton';

const LEVEL_LABEL = { fehler: 'Fehler', warnung: 'Warnung', hinweis: 'Hinweis' } as const;

export function IssueList({ issues, compact }: { issues: Issue[]; compact?: boolean }) {
  const { project: p, focus } = useStore();
  const kindOf = (refId: string): SelectionKind | null => kindOfId(p, refId);
  if (issues.length === 0) return <p className="muted">Keine Meldungen.</p>;
  return (
    <ul className={`issues ${compact ? 'compact' : ''}`} data-testid="issues">
      {issues.map((i) => {
        const kind = i.refId ? kindOf(i.refId) : null;
        return (
          <li key={i.id} className={`issue ${i.level}`}>
            <span className="badge">{LEVEL_LABEL[i.level]}</span>
            {kind && <GotoButton id={i.refId!} kind={kind} />}
            {kind && !compact ? (
              <button className="link" onClick={() => focus({ kind, id: i.refId! })} title="Auswählen und im Plan zeigen">{i.message}</button>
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
