import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';
import { autoPaid, paymentState, sToD, type CostLine } from '../rules/costs';
import { setLinePayment } from '../state/operations';
import { NumberField } from './controls';
import { formatD } from './format';

/** Zeilenklasse für den Zahlungsstand (grün = bezahlt, hellgrün = teilweise) */
export function paidClass(state: 'bezahlt' | 'teilweise' | 'offen'): string {
  return state === 'bezahlt' ? 'paid' : state === 'teilweise' ? 'part-paid' : '';
}

/**
 * Zelle „bezahlt“: Häkchen markiert die ganze Position als bezahlt; mit showAmount lässt sich
 * zusätzlich ein Teilbetrag eintragen.
 */
export function PaidCell({ line, showAmount = false }: { line: CostLine; showAmount?: boolean }) {
  const { project: p, update } = useStore();
  const state = paymentState(p, line);
  const amountD = sToD(line.amountS, p.rules);
  const paid = p.payments?.[line.id] ?? 0;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'teilweise';
  }, [state]);
  if (autoPaid(p, line)) {
    return (
      <div className="cell-flex paid-cell" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked disabled title="Grund gekauft – gilt automatisch als bezahlt" aria-label={`${line.label} bezahlt (gekauft)`} data-testid={`paid-${line.id}`} />
        {showAmount && <span className="small paid-text">gekauft</span>}
      </div>
    );
  }
  const set = (v: number | null) => update((d) => void setLinePayment(d, line.id, v), `pay:${line.id}`);
  return (
    <div className="cell-flex paid-cell" onClick={(e) => e.stopPropagation()}>
      <input
        ref={ref}
        type="checkbox"
        checked={state === 'bezahlt'}
        onChange={(e) => set(e.target.checked ? amountD : null)}
        title={state === 'teilweise' ? `teilweise bezahlt: ${formatD(paid)} von ${formatD(amountD)} – Häkchen setzt den vollen Betrag` : state === 'bezahlt' ? 'bezahlt – Häkchen entfernen setzt auf offen' : 'als bezahlt markieren'}
        aria-label={`${line.label} bezahlt`}
        data-testid={`paid-${line.id}`}
      />
      {showAmount && (
        <NumberField label="" min={0} value={Math.round(paid * 100) / 100} onChange={(v) => set(v)} title="Bezahlter Betrag in Dukaten (Teilzahlung möglich)" testId={`paid-amount-${line.id}`} />
      )}
    </div>
  );
}
