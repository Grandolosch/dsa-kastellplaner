/** Deutsche Zahlendarstellung (34.832,00 D). */
const fmt2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtN = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

export function formatD(d: number): string {
  return `${fmt2.format(Number.isFinite(d) ? d : 0)} D`;
}
export function formatS(s: number): string {
  return `${fmt2.format(Number.isFinite(s) ? s : 0)} S`;
}
export function formatNum(n: number): string {
  return fmtN.format(Number.isFinite(n) ? n : 0);
}
export function formatArea(a: number): string {
  return `${fmtN.format(Number.isFinite(a) ? a : 0)} Rechtschritt`;
}
export function formatLen(l: number): string {
  return `${fmtN.format(Number.isFinite(l) ? l : 0)} Schritt`;
}
/** Parst deutsche oder englische Dezimalschreibweise; liefert NaN bei ungültiger Eingabe. */
export function parseNumber(text: string): number {
  const t = text.trim().replace(/\s/g, '');
  if (t === '') return NaN;
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(normalized);
}
