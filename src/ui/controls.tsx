import { useEffect, useId, useState, type ReactNode } from 'react';
import { formatNum, parseNumber } from './format';

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  title?: string;
  /** Prozentdarstellung: Wert 0–1 wird als 0–100 angezeigt */
  percent?: boolean;
  integer?: boolean;
  disabled?: boolean;
  testId?: string;
}

/**
 * Zahlenfeld mit deutscher Dezimaldarstellung. Ungültige Eingaben (NaN, außerhalb min/max)
 * werden markiert und nicht übernommen – der Projektzustand bleibt gültig.
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  title,
  percent,
  integer,
  disabled,
  testId,
}: NumberFieldProps) {
  const id = useId();
  const display = (v: number) => formatNum(percent ? v * 100 : v).replace(/\./g, '');
  const [text, setText] = useState(display(value));
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!focused) {
      setText(display(value));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);

  const commit = (t: string) => {
    setText(t);
    let n = parseNumber(t);
    if (!Number.isFinite(n)) {
      setError('Bitte eine Zahl eingeben');
      return;
    }
    if (percent) n = n / 100;
    if (integer && !Number.isInteger(n)) {
      setError('Nur ganze Zahlen');
      return;
    }
    if (min !== undefined && n < min) {
      setError(`Mindestens ${formatNum(percent ? min * 100 : min)}`);
      return;
    }
    if (max !== undefined && n > max) {
      setError(`Höchstens ${formatNum(percent ? max * 100 : max)}`);
      return;
    }
    setError(null);
    if (n !== value) onChange(n);
  };

  return (
    <div className={`field ${error ? 'has-error' : ''}`} title={title}>
      <label htmlFor={id}>{label}</label>
      <div className="input-unit">
        <input
          id={id}
          data-testid={testId}
          inputMode="decimal"
          value={text}
          disabled={disabled}
          aria-invalid={!!error}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        {(unit || percent) && <span className="unit">{percent ? '%' : unit}</span>}
      </div>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  title,
  multiline,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  title?: string;
  multiline?: boolean;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="field" title={title}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} value={value} rows={2} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
      ) : (
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
      )}
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  title,
  testId,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[] | readonly T[];
  onChange: (v: T) => void;
  title?: string;
  testId?: string;
}) {
  const id = useId();
  const opts = (options as (T | { value: T; label: string })[]).map((o) =>
    typeof o === 'string' ? { value: o, label: o } : o,
  );
  return (
    <div className="field" title={title}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} data-testid={testId}>
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
  title,
  testId,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  title?: string;
  testId?: string;
}) {
  return (
    <label className="check" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      {label}
    </label>
  );
}

export function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="section" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="section-body">{children}</div>
    </details>
  );
}
