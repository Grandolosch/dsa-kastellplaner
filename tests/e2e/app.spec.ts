import { test, expect, type Page } from '@playwright/test';

/** Kritische Browserabläufe gegen die gebaute Anwendung (dist/ über scripts/serve.mjs). */

async function fresh(page: Page) {
  // Jeder Test läuft in einem neuen Browserkontext mit leerem localStorage.
  await page.goto('/');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
}

test('Startprojekt: 25 Gebäude, Kontrollsummen', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('[data-testid^="building-building-"]')).toHaveCount(25);
  await expect(page.getByTestId('header-budget')).toHaveText('38.315,20 D');
  await expect(page.getByTestId('table-buildings-total')).toHaveText('31.050,00 D');
});

test('Auswahl im Plan öffnet Editor; Resize aktualisiert Karte, Preis und Summen; Undo', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('building-building-01').click();
  await expect(page.getByTestId('building-editor')).toBeVisible();
  await expect(page.getByTestId('row-building-01')).toHaveClass(/selected/);
  await expect(page.getByTestId('building-cost')).toHaveText('2.730,00 D');

  const before = await page.getByTestId('building-building-01').locator('rect').first().boundingBox();
  await page.getByTestId('b-depth').fill('30');
  await expect(page.getByTestId('building-cost')).toHaveText('2.920,00 D');
  await expect(page.getByTestId('row-cost-building-01')).toHaveText('2.920,00 D');
  await expect(page.getByTestId('header-total')).toHaveText('35.022,00 D');
  const after = await page.getByTestId('building-building-01').locator('rect').first().boundingBox();
  expect(after!.height / before!.height).toBeCloseTo(30 / 28, 1);

  await page.getByTestId('b-depth').blur();
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  await page.getByTestId('redo').click();
  await expect(page.getByTestId('header-total')).toHaveText('35.022,00 D');
});

test('Klick in Tabelle markiert Planobjekt', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('row-building-11').click();
  await expect(page.getByTestId('building-editor')).toContainText('Kommandantur');
  await expect(page.getByTestId('building-building-11').locator('rect').first()).toHaveAttribute('stroke', 'var(--sel)');
});

test('Drag verschiebt Gebäude im Raster; Zoom ändert keine Domänendaten', async ({ page }) => {
  await fresh(page);
  const b = page.getByTestId('building-building-05').locator('rect').first();
  await b.click();
  await expect(page.getByTestId('b-x')).toHaveValue('64');
  const scale = Number(await page.getByTestId('map').locator('svg.map-svg').getAttribute('data-scale'));
  const box = (await b.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 10 * scale, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  // Raster 5 Schritt: 64 + 10 → 74 wird auf 75 gefangen
  await expect(page.getByTestId('b-x')).toHaveValue('75');
  await expect(page.getByTestId('b-y')).toHaveValue('10');

  await page.getByRole('button', { name: 'Vergrößern' }).click();
  await page.getByRole('button', { name: 'Vergrößern' }).click();
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 400);
  await expect(page.getByTestId('b-x')).toHaveValue('75');
  await expect(page.getByTestId('b-width')).toHaveValue('10');
  await expect(page.getByTestId('b-depth')).toHaveValue('28');
  await expect(page.getByTestId('building-cost')).toHaveText('2.730,00 D');
});

test('Vorlage platzieren erzeugt neue Instanz mit Kosten; Autosave übersteht Neuladen', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('place-tpl-building-27').click();
  await expect(page.locator('[data-testid^="building-building-"]')).toHaveCount(26);
  await expect(page.getByTestId('header-total')).toHaveText('35.432,00 D');
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('[data-testid^="building-building-"]')).toHaveCount(26);
  await expect(page.getByTestId('header-total')).toHaveText('35.432,00 D');
});

test('Ungültiger Import wird abgelehnt, Projekt bleibt unverändert', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('import-input').setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":2,"name":"x"}') });
  await expect(page.getByTestId('toast')).toContainText('Import abgelehnt');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  await expect(page.locator('[data-testid^="building-building-"]')).toHaveCount(25);
});

test('Export JSON und Re-Import (Roundtrip)', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('building-building-02').click();
  await page.getByTestId('b-width').fill('12');
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');
  const total = await page.getByTestId('header-total').textContent();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Datei speichern' }).click()]);
  const path = await download.path();
  await page.getByTestId('tab-projekte').click();
  await page.getByRole('button', { name: 'Neues Projekt aus Startprojekt' }).click();
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  await page.getByTestId('import-input').setInputFiles(path!);
  await expect(page.getByTestId('header-total')).toHaveText(total!);
});

test('Umfriedung umschalten ändert Infrastrukturkosten', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Grundstück & Umfriedung bearbeiten' }).click();
  await expect(page.getByTestId('enclosure-length')).toHaveText('548 Schritt');
  await page.getByTestId('enclosure-type').selectOption('Wehrmauer');
  await expect(page.getByTestId('header-total')).toHaveText(`${(34832 - 2192 + 6576).toLocaleString('de-DE')},00 D`);
  await page.getByTestId('enclosure-type').selectOption('Keine');
  await expect(page.getByTestId('header-total')).toHaveText(`${(34832 - 3782 + 750).toLocaleString('de-DE')},00 D`);
});

test('Zone mit Ertrag; Kosten nach Bauphase; neue Bauphase anlegen', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: '+ Zone/Reserve' }).click();
  await page.getByTestId('zone-income-mode').selectOption('pauschal');
  await page.getByTestId('zone-income-amount').fill('120');
  await expect(page.getByTestId('zone-income-year')).toHaveText('120,00 D');

  await page.getByTestId('tab-kosten').click();
  await expect(page.getByTestId('income-total')).toHaveText('120,00 D');
  await expect(page.getByTestId('phase-cost-table')).toBeVisible();
  await expect(page.getByTestId('phase-cost-table').locator('tr.sum td').nth(4)).toHaveText('34.832,00 D');

  page.once('dialog', (d) => d.accept('Ausbau'));
  await page.getByTestId('cost-new-phase').click();
  await expect(page.getByTestId('phase-cost-table')).toContainText('Ausbau');
  // Baukosten bleiben unberührt
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Bodenpreis direkt eingeben', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Grundstück & Umfriedung' }).first().click();
  await page.getByTestId('land-price-mode').selectOption('direkt');
  await page.getByTestId('land-price-direct').fill('5');
  await expect(page.getByTestId('land-price')).toHaveText('5 S = 0,5 D/Rechtschritt');
  // 19.200 RS × 5 S = 9.600 D zusätzlich
  await expect(page.getByTestId('header-total')).toHaveText('44.432,00 D');
});

test('Zone: Pacht aus geschätztem Bodenpreis', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: '+ Zone/Reserve' }).click();
  await page.getByTestId('zone-income-mode').selectOption('bodenwert');
  // 20 × 20 Schritt = 400 RS × 30 S = 1.200 D Bodenwert, 5 % = 60 D/Jahr
  await page.getByTestId('zone-income-landprice').fill('30');
  await expect(page.getByTestId('zone-land-value')).toHaveText('1.200,00 D');
  await expect(page.getByTestId('zone-income-year')).toHaveText('60,00 D');
  await page.getByTestId('zone-income-leaserate').fill('10');
  await expect(page.getByTestId('zone-income-year')).toHaveText('120,00 D');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Gebäudeliste nach Spalte sortieren', async ({ page }) => {
  await fresh(page);
  const firstRow = () => page.getByTestId('building-table').locator('tbody tr').first();
  await page.getByTestId('sort-total').click();
  const asc = await firstRow().getAttribute('data-testid');
  await page.getByTestId('sort-total').click();
  const desc = await firstRow().getAttribute('data-testid');
  expect(asc).not.toBe(desc);
  await expect(page.getByTestId('building-table').locator('th.sorted')).toHaveCount(1);
  // Summe bleibt unabhängig von der Sortierung
  await expect(page.getByTestId('table-buildings-total')).toHaveText('31.050,00 D');
});

test('Eigenen Gebäudetyp anlegen, platzieren und vermieten; Reiter Vermietung', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('new-type').click();
  await page.getByTestId('b-name').fill('Taverne');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D'); // Typ kostet nichts
  await page.getByTestId('b-rental').check();
  await page.getByTestId('b-rental-amount').fill('40');
  await page.getByTestId('tpl-place').click();
  await expect(page.getByTestId('building-editor')).toContainText('Taverne');
  await expect(page.getByTestId('b-rental-year')).toHaveText('40,00 D');
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');

  await page.getByTestId('tab-vermietung').click();
  await expect(page.getByTestId('rental-table')).toContainText('Taverne');
  await expect(page.getByTestId('rental-total')).toHaveText('40,00 D');
  // weiteres Gebäude über den Reiter markieren, Miete als % vom Baupreis (Lagerhaus 1: 600 D)
  await page.getByTestId('rental-add').selectOption({ label: 'Lagerhaus 1' });
  await page.getByTestId('b-rental-mode').selectOption('prozentBaupreis');
  await expect(page.getByTestId('b-rental-year')).toHaveText('30,00 D'); // Vorschlag 5 %
  await page.getByTestId('b-rental-rate').fill('10');
  await expect(page.getByTestId('b-rental-year')).toHaveText('60,00 D');
  await expect(page.getByTestId('rental-total')).toHaveText('100,00 D');
});

test('Gebäudeliste direkt bearbeiten (Status, Phase, Maße) und zum Gebäude springen', async ({ page }) => {
  await fresh(page);
  // Status in der Tabelle auf „abgewählt“: Kosten entfallen sofort
  await page.getByTestId('cell-status-building-01').selectOption('abgewählt');
  await expect(page.getByTestId('header-total')).toHaveText('32.102,00 D');
  await page.getByTestId('cell-status-building-01').selectOption('geplant');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  // Maß in der Tabelle ändern
  await page.getByTestId('sort-total').click(); // sortiert – Zeilen dürfen beim Bearbeiten nicht springen
  const rowsBefore = await page.getByTestId('building-table').locator('tbody tr').evaluateAll((rs) => rs.map((r) => r.getAttribute('data-testid')));
  await page.getByTestId('cell-width-building-01').fill('12');
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');
  const rowsAfter = await page.getByTestId('building-table').locator('tbody tr').evaluateAll((rs) => rs.map((r) => r.getAttribute('data-testid')));
  expect(rowsAfter).toEqual(rowsBefore);
  // Phase in der Tabelle setzen
  await page.getByTestId('cell-phase-building-02').selectOption('Erweiterung');
  await page.getByTestId('tab-kosten').click();
  await expect(page.getByTestId('phase-cost-table')).toContainText('Erweiterung');
  // Sprung zum Gebäude aus dem Prüfprotokoll / der Liste
  await page.getByTestId('tab-gebaeude').click();
  await page.getByTestId('goto-building-05').click();
  await expect(page.getByTestId('focus-flash')).toBeVisible();
  await expect(page.getByTestId('building-editor')).toContainText('Mannschaftsbaracke 5');
});

test('Kosten: Phase und Status von Palisade und Grunderwerb direkt ändern', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('tab-kosten').click();
  await page.getByTestId('line-phase-enclosure').selectOption('Erweiterung');
  await page.getByTestId('line-status-land').selectOption('gekauft');
  await expect(page.getByTestId('line-phase-enclosure')).toHaveValue('Erweiterung');
  await expect(page.getByTestId('line-status-land')).toHaveValue('gekauft');
  await expect(page.getByTestId('paid-land')).toBeChecked(); // gekaufter Grund gilt als bezahlt
  await expect(page.getByTestId('paid-land')).toBeDisabled();
  // Palisade abwählen: Infrastrukturkosten sinken, Zeile verschwindet
  await page.getByTestId('line-status-enclosure').selectOption('abgewählt');
  await expect(page.getByTestId('line-status-enclosure')).toHaveCount(0);
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Bezahlte Positionen grün markieren; bezahlt/offen gesamt', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('paid-b-building-01').check();
  await expect(page.getByTestId('row-building-01')).toHaveClass(/\bpaid\b/);
  await page.keyboard.press('Escape'); // Übersicht rechts
  await page.locator('.map-svg').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('overview-paid')).toHaveText('2.730,00 D');
  await expect(page.getByTestId('overview-open')).toHaveText('32.102,00 D');
  await page.getByTestId('tab-kosten').click();
  await expect(page.getByTestId('paid-total')).toHaveText('2.730,00 D');
  await expect(page.getByTestId('open-total')).toHaveText('32.102,00 D');
  // Teilzahlung auf die Palisade
  await page.getByTestId('paid-amount-enclosure').fill('100');
  await expect(page.getByTestId('paid-total')).toHaveText('2.830,00 D');
  await expect(page.getByTestId('paid-enclosure')).not.toBeChecked();
  // Baukosten bleiben unverändert
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Straßenart einstellen: gepflastert kostet, unbefestigt nicht', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: '+ Weg/Straße' }).click();
  await expect(page.getByTestId('road-surface')).toHaveValue('unbefestigt');
  await page.getByTestId('road-surface').selectOption('gepflastert');
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');
  await page.getByTestId('road-surface').selectOption('eigener');
  await page.getByTestId('road-price').fill('0');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  await page.getByTestId('road-surface').selectOption('unbefestigt');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Neue Elemente entstehen an der zuletzt angeklickten Stelle', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('anchor-mark')).toHaveCount(0);
  // eine Stelle im sichtbaren Plan anklicken
  const map = await page.locator('.map-svg').boundingBox();
  await page.mouse.click(map!.x + map!.width * 0.85, map!.y + map!.height * 0.55);
  await expect(page.getByTestId('anchor-mark')).toBeVisible();
  const hint = await page.getByTestId('anchor-hint').textContent();
  const [, ax, ay] = hint!.match(/X (\d+), Y (\d+)/)!.map(Number);
  await page.getByTestId('add-building').click();
  // neues Gebäude 10 × 6 Schritt mittig auf dem Klickpunkt
  const x = Number(await page.getByTestId('b-x').inputValue());
  const y = Number(await page.getByTestId('b-y').inputValue());
  expect(Math.abs(x + 5 - ax)).toBeLessThanOrEqual(3); // Fangraster
  expect(Math.abs(y + 3 - ay)).toBeLessThanOrEqual(3);
});

test('Wege und Umfriedung folgen dem Bauphasen-Filter', async ({ page }) => {
  await fresh(page);
  const road = page.locator('g.obj', { has: page.locator('title', { hasText: 'Via praetoria' }) });
  await expect(road).toHaveAttribute('opacity', '1');
  await page.getByLabel('Planansicht nach Bauphase filtern').selectOption('Erweiterung');
  await expect(road).toHaveAttribute('opacity', '0.2');
  // Weg der Phase „Erweiterung“ zuordnen → im Filter wieder voll sichtbar
  await road.locator('rect').first().click();
  await page.getByTestId('road-phase').selectOption('Erweiterung');
  await expect(road).toHaveAttribute('opacity', '1');
});

test('Bauphase löschen: Inhalt wandert nach „Undefiniert“; neue Elemente standardmäßig Undefiniert', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('add-building').click();
  await expect(page.getByTestId('b-phase')).toHaveValue('Undefiniert');

  await page.getByTestId('tab-phasen').click();
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('phase-delete-Erweiterung').click();
  await expect(page.getByTestId('phase-delete-Erweiterung')).toHaveCount(0);
  await expect(page.getByTestId('phase-undefined')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('phase-delete-Erweiterung')).toBeVisible();
});

test('Maße der Palisade ändern', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Grundstück & Umfriedung bearbeiten' }).click();
  await expect(page.getByTestId('enclosure-length')).toHaveText('548 Schritt');
  await page.getByTestId('enclosure-custom').check();
  // ohne Änderung identisch mit der Grundstücksgrenze
  await expect(page.getByTestId('enclosure-length')).toHaveText('548 Schritt');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  const w = Number(await page.getByTestId('enclosure-width').inputValue());
  await page.getByTestId('enclosure-width').fill(String(w - 10));
  await page.getByTestId('enclosure-width').press('Enter');
  await expect(page.getByTestId('enclosure-length')).toHaveText('528 Schritt');
  await expect(page.getByTestId('header-total')).toHaveText('34.752,00 D');
  await page.getByTestId('enclosure-custom').uncheck();
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
});

test('Messwerkzeug misst Entfernungen', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('measure-toggle').click();
  await expect(page.getByTestId('measure-panel')).toBeVisible();
  const map = (await page.locator('.map-svg').boundingBox())!;
  const scale = Number(await page.locator('.map-svg').getAttribute('data-scale'));
  const x0 = map.x + map.width * 0.3;
  const y0 = map.y + map.height * 0.5;
  await page.keyboard.down('Alt');
  await page.mouse.click(x0, y0);
  await page.mouse.click(x0 + 300, y0);
  await page.mouse.click(x0 + 300, y0 + 150);
  await page.keyboard.up('Alt');
  const txt = (await page.getByTestId('measure-total').textContent())!;
  const total = Number(txt.replace(' Schritt', '').replace(/\./g, '').replace(',', '.'));
  expect(Math.abs(total - 450 / scale)).toBeLessThan(0.3);
  // im Messmodus wird nichts ausgewählt
  await expect(page.getByTestId('anchor-mark')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('measure-line')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('measure-panel')).toHaveCount(0);
});

test('R&S: Regelwerk umschalten, Grundherr, Türmchen, Tor-Arten', async ({ page }) => {
  await fresh(page);
  // Türmchen aus Stein: 1.600 S = 160 D
  await page.getByTestId('add-turret').click();
  await expect(page.getByTestId('turret-editor')).toBeVisible();
  await expect(page.getByTestId('header-total')).toHaveText('34.992,00 D');
  await page.getByTestId('turret-material').selectOption('Holz');
  await expect(page.getByTestId('header-total')).toHaveText('34.882,00 D');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');

  // Grundherr halbiert die Baukosten, ohne Grundherr wieder Ausgangswert
  await page.getByRole('button', { name: 'Grundstück & Umfriedung' }).first().click();
  await page.getByTestId('lordship').selectOption('grundherr');
  await expect(page.getByTestId('header-total')).not.toHaveText('34.832,00 D');
  await page.getByTestId('lordship').selectOption('keine');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');

  // Breites Tor: +50 D Torpreis, Öffnung 6 statt 3 Schritt (−3 Schritt Palisade à 4 D); Zugbrücke +150 D
  await page.locator('[data-testid^="gate-link-"]').first().click();
  await page.getByTestId('gate-kind').selectOption('Breites Tor');
  await expect(page.getByTestId('header-total')).toHaveText('34.870,00 D');
  await page.getByTestId('gate-drawbridge').check();
  await expect(page.getByTestId('header-total')).toHaveText('35.020,00 D');

  // Regelwerk R&S: Quelle wechselt, eigene Wehrbau-Preise erscheinen
  await page.getByTestId('tab-regeln').click();
  await page.getByTestId('rule-book').selectOption('rus');
  await expect(page.getByTestId('rule-book-source')).toContainText('Quelle: Ritterburgen');
  await expect(page.getByTestId('rule-extended.fortifiedMaterialsS.Steinbau.ground')).toHaveValue('160');
});

test('R&S: Platzbedarf und Personal', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('tab-bevoelkerung').click();
  await page.getByTestId('space-nobles').fill('12');
  await page.getByTestId('space-nobles').press('Tab');
  await page.getByTestId('space-horses').fill('16');
  await page.getByTestId('space-horses').press('Tab');
  await expect(page.getByTestId('space-need')).toBeVisible();
  const txt = await page.getByTestId('space-need-total').textContent();
  expect(txt).toMatch(/Rechtschritt|RS|m²/);

  await page.getByTestId('tab-vermietung').click();
  await page.getByTestId('staff-add').click();
  await expect(page.getByTestId('staff-total')).toHaveText('60,00 D');
});

test('Kartenmodi: Bauweise, Befestigung, Legende, bleibt gespeichert, Summen unverändert', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  const legend = page.getByTestId('map-legend');
  await expect(legend).toBeVisible();
  await page.getByTestId('map-mode').selectOption('bauweise');
  await expect(legend.locator('li[data-testid^="legend-"]').first()).toBeVisible();
  await expect(legend).toContainText(/Fachwerk|Bohlenbau|Steinbau|Lehmbau|Bretterbau/);
  await page.getByTestId('map-mode').selectOption('befestigung');
  await expect(legend).toContainText(/befestigt|unbefestigt/);
  await page.getByTestId('map-mode').selectOption('dach');
  await expect(legend).toContainText(/feuerfest|einfach/);
  await expect(legend).toContainText('RS');
  await page.getByTestId('map-mode').selectOption('kosten');
  await expect(legend).toContainText(' D');
  await expect(page.getByTestId('header-total')).toHaveText('34.832,00 D');
  await page.reload();
  await expect(page.getByTestId('map-mode')).toHaveValue('kosten');
  await page.getByTestId('map-mode').selectOption('nutzung');
  await expect(page.getByTestId('map-mode')).toHaveValue('nutzung');
});
