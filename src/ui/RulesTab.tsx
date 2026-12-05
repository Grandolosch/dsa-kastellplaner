import { useSort } from './sortable';
import { useStore } from '../state/store';
import { getRuleValue, LAND_META, RULE_META, setRuleValue, SOURCE_RULES, VARIANT_INFO } from '../rules/source';
import { NumberField, SelectField } from './controls';
import { formatNum } from './format';
import { LAND_TYPES, type RuleVariants } from '../domain/types';

export function RulesTab() {
  const { project: p, update } = useStore();
  const rs = useSort<(typeof RULE_META)[number]>({
    label: (m) => m.label,
    unit: (m) => m.unit,
    orig: (m) => getRuleValue(SOURCE_RULES, m.path),
    kind: (m) => (getRuleValue(p.rules, m.path) !== getRuleValue(SOURCE_RULES, m.path) ? 'Override' : m.kind),
    page: (m) => m.page,
    note: (m) => m.note,
  });
  return (
    <div className="rules">
      <div className="rules-variants">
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
          Quelle: Tempel, Türme und Tavernen (DSA 3), Anhang 1, gedruckte S. 121–125. 10 S = 1 D. Intern wird in
          Silbertalern ohne Zwischenrundung gerechnet; Anzeige auf 2 Dezimalstellen gerundet.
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
            {rs.sort(RULE_META).map((m) => {
              const cur = getRuleValue(p.rules, m.path);
              const orig = getRuleValue(SOURCE_RULES, m.path);
              const changed = cur !== orig;
              return (
                <tr key={m.path} className={changed ? 'changed' : ''}>
                  <td>{m.label}</td>
                  <td className="num"><NumberField label="" min={0} value={cur} onChange={(v) => update((d) => setRuleValue(d.rules, m.path, v), `rule:${m.path}`)} testId={`rule-${m.path}`} /></td>
                  <td className="small">{m.unit}</td>
                  <td className="num muted">{formatNum(orig)}</td>
                  <td><span className={`kind kind-${m.kind}`}>{changed ? 'Override' : m.kind}</span></td>
                  <td className="small">{m.page}</td>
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
