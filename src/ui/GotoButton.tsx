import { useStore, type SelectionKind } from '../state/store';
import { kindOfId } from './mapObjects';

/** Knopf „im Plan zeigen“: wählt das Objekt aus und springt im Lageplan dorthin. */
export function GotoButton({ id, kind, label }: { id: string; kind?: SelectionKind | null; label?: string }) {
  const { project: p, focus } = useStore();
  const k = kind ?? kindOfId(p, id);
  if (!k) return null;
  return (
    <button
      type="button"
      className="goto icon"
      title={`${label ? `${label} ` : ''}im Plan zeigen`}
      aria-label={`${label ?? 'Objekt'} im Plan zeigen`}
      onClick={(e) => {
        e.stopPropagation();
        focus({ kind: k, id });
      }}
      data-testid={`goto-${id}`}
    >
      ⌖
    </button>
  );
}
