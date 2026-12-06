import { useSort } from './sortable';
import { useStore } from '../state/store';
import { getRuleValue, LAND_META, RULE_BOOKS, RULE_META, setRuleValue, sourceRules, VARIANT_INFO } from '../rules/source';
import { NumberField, SelectField } from './controls';
import { formatNum } from './format';
import { LAND_TYPES, type RuleBook, type RuleVariants } from '../domain/types';

export function RulesTab() {
  const { project: p, update, notify } = useStore();
  const book: RuleBook = p.ruleBook ?? 'ttt';
  const SOURCE_RULES = sourceRules(book);
  const pageOf = (m: (typeof RULE_META)[number]) => (book === 'rus' ? (m.rus ? `R&S ${m.rus}` : `TTT ${m.page}`) : m.page !== '–' ? m.page : m.rus ? `R&S ${m.rus}` : '–');
  const meta = RULE_META.filter((m) => !m.only || m.only === book);
  const switchBook = (next: RuleBook) => {
    if (next === book) return;
    const changed = meta.some((m) => !Object.is(getRuleValue(p.rules, m.path), getRuleValue(SOURCE_RULES, m.path)));
    if (changed && !window.confirm(`Regelwerk auf „${RULE_BOOKS[next].label}“ umstellen?\n\nAlle Regelpreise werden auf dessen Originalwerte gesetzt; eigene Änderungen an Regelpreisen gehen verloren (Rückgängig mit Strg+Z).`)) return;
    update((d) => {
      d.ruleBook = next === 'ttt' ? undefined : next;
      d.rules = JSON.parse(JSON.stringify(sourceRules(next)));
    });
    notify?.(`Regelwerk: ${RULE_BOOKS[next].label}`);
  };
  const rs = useSort<(typeof RULE_META)[number]>({
    label: (m) => m.label,
    unit: (m) => m.unit,
    orig: (m) => getRuleValue(SOURCE_RULES, m.path),
    kind: (m) => (!Object.is(getRuleValue(p.rules, m.path), getRuleValue(SOURCE_RULES, m.path)) ? 'Override' : m.kind),
    page: (m) => pageOf(m),
    note: (m) => m.note,
  });
  return (
    <div className="rules">
      <div className="rules-variants">
        <h4>Regelwerk</h4>
        <SelectField
          label="Preise und Regeln nach"
          value={book}
          options={(Object.keys(RULE_BOOKS) as RuleBook[]).map((k) => ({ value: k, label: RULE_BOOKS[k].label }))}
          onChange={(v) => switchBook(v)}
          testId="rule-book"
        />
        <p className="muted small" data-testid="rule-book-source">
          Quelle: {RULE_BOOKS[book].label}, {RULE_BOOKS[book].source}.
          {book === 'rus'
            ? ' Unterschied zu TTT: befestigte Bauweisen haben eigene Preise (Bohlenbau OG 65, Lehmbau OG 130, Steinbau EG 160 S statt Faktor × 2).'
            : ' Befestigte Bauweisen: Grundpreis × 2. Zusätzliche Bauteile (Türmchen, Zugbrücke, Erdwall …) stammen aus R&S.'}
        </p>
        <h4>Auslegungen und Varianten</h4>
        {(Object.keys(VARIANT_INFO) as (keyof RuleVariants)[]).map((k) => (
          <SelectField
            key={k}
            label={VARIANT_INFO[k].label}
            value={p.variants[k]}
            options={Object.entries(VARIANT_INFO[k].options).map(([value, label]) => ({ value, label }))}
            onChange={(v) => update((d) => void ((d.variants as Record<string, string>)[k] = v))}
            testId={`variant-${k}`}
          />
        ))}
        <p className="muted small">
          10 S = 1 D. Intern wird in Silbertalern ohne Zwischenrundung gerechnet; Anzeige auf 2 Dezimalstellen gerundet.
        </p>
        <h4>Bodenpreise ({LAND_META.unit}, {LAND_META.page})</h4>
        <table className="grid">
          <thead><tr><th>Lage</th><th className="num">Min</th><th className="num">Max</th><th>Original</th><th /></tr></thead>
          <tbody>
            {LAND_TYPES.map((lt) => {
              const [mn, mx] = p.rules.landRangeS[lt];
              const [omn, omx] = SOURCE_RULES.landRangeS[lt];
              const changed = mn !== omn || mx !== omx;
              return (
                <tr key={lt} className={changed ? 'changed' : ''}>
                  <td>{lt}</td>
                  <td><NumberField label="" min={0} value={mn} onChange={(v) => update((d) => void (d.rules.landRangeS[lt][0] = v), `land:${lt}:0`)} /></td>
                  <td><NumberField label="" min={0} value={mx} onChange={(v) => update((d) => void (d.rules.landRangeS[lt][1] = v), `land:${lt}:1`)} /></td>
                  <td className="muted">{omn}–{omx}</td>
                  <td>{changed && <button className="link" onClick={() => update((d) => void (d.rules.landRangeS[lt] = [omn, omx]))}>zurücksetzen</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-wrap">
        <table className="grid" data-testid="rules-table">
          <thead>
            <tr>
              {rs.th('label', 'Regel')}
              <th className="num" title="Während der Eingabe nicht sortierbar">Wert</th>
              {rs.th('unit', 'Einheit')}
              {rs.th('orig', 'Original', 'num')}
              {rs.th('kind', 'Art')}
              {rs.th('page', 'Seite')}
              {rs.th('note', 'Anmerkung')}
              <th />
            </tr>
          </thead>
          <tbody>
            {rs.sort(meta).map((m) => {
              const cur = getRuleValue(p.rules, m.path);
              const orig = getRuleValue(SOURCE_RULES, m.path);
              const changed = !Object.is(cur, orig);
              return (
                <tr key={m.path} className={changed ? 'changed' : ''}>
                  <td>{m.label}</td>
                  <td className="num"><NumberField label="" min={0} value={cur} onChange={(v) => update((d) => setRuleValue(d.rules, m.path, v), `rule:${m.path}`)} testId={`rule-${m.path}`} /></td>
                  <td className="small">{m.unit}</td>
                  <td className="num muted">{formatNum(orig)}</td>
                  <td><span className={`kind kind-${m.kind}`}>{changed ? 'Override' : m.kind}</span></td>
                  <td className="small">{pageOf(m)}</td>
                  <td className="small muted">{m.note}</td>
                  <td>{changed && <button className="link" onClick={() => update((d) => setRuleValue(d.rules, m.path, orig))}>zurücksetzen</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
