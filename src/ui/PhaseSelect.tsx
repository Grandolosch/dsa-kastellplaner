import { useStore } from '../state/store';
import { SelectField } from './controls';
import { newId, UNDEFINED_PHASE } from '../domain/defaults';

const NEW = '__neue_phase__';

/** Fragt nach einem Namen und legt eine neue Bauphase an. Liefert den Namen oder null. */
export function useCreatePhase() {
  const { project, update, notify } = useStore();
  return (): string | null => {
    const raw = window.prompt('Name der neuen Bauphase (z. B. „Vicus I“, „Familienanbauten“):', '');
    const name = raw?.trim();
    if (!name) return null;
    if (project.phases.some((ph) => ph.name === name) || name === UNDEFINED_PHASE) {
      notify(`Bauphase „${name}“ gibt es bereits – sie wird verwendet.`);
      return name;
    }
    const id = newId('phase');
    update((d) => void d.phases.push({ id, name, paidD: 0 }));
    notify(`Bauphase „${name}“ angelegt.`);
    return name;
  };
}

/** Auswahl der Bauphase mit Eintrag „+ Neue Bauphase …“. */
export function PhaseSelect({ value, onChange, label = 'Bauphase', testId }: { value: string; onChange: (name: string) => void; label?: string; testId?: string }) {
  const { project } = useStore();
  const create = useCreatePhase();
  const names = project.phases.map((ph) => ph.name);
  if (value && !names.includes(value)) names.push(value);
  if (!names.includes(UNDEFINED_PHASE)) names.push(UNDEFINED_PHASE);
  return (
    <SelectField
      label={label}
      value={value}
      options={[...names.map((n) => ({ value: n, label: n })), { value: NEW, label: '+ Neue Bauphase …' }]}
      onChange={(v) => {
        if (v === NEW) {
          const name = create();
          if (name) onChange(name);
        } else onChange(v);
      }}
      title="Bauphase wählen oder neu anlegen"
      testId={testId}
    />
  );
}
