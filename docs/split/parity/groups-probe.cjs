// Opens each settings group in turn (the page keeps one open at a time) and compares its contents.
const { chromium } = require('/Users/barry/code/sentinel-split/baseline/node_modules/playwright');
const { writeFileSync } = require('node:fs');
(async () => {
  const browser = await chromium.launch(); const report = {};
  const inspect = async (port, path) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1800 }, reducedMotion: 'reduce' }); const page = await context.newPage(); const failures = new Set();
    page.on('response', (response) => { if (response.status() >= 400) failures.add(`${response.status()} ${new URL(response.url()).pathname}`); });
    await page.goto(`http://127.0.0.1:${port}${path}`); await page.waitForTimeout(1800);
    const headers = page.locator('button[aria-expanded][aria-controls]').filter({ visible: true }); const names = (await headers.allInnerTexts()).map((name) => name.trim()).filter(Boolean); const groups = {};
    for (const name of names) {
      const header = page.locator('button[aria-expanded][aria-controls]').filter({ hasText: name }).first();
      if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(900);
      const region = page.locator(`[id="${await header.getAttribute('aria-controls')}"]`);
      const text = (await region.innerText().catch(() => 'NO REGION')).split('\n').map((line) => line.trim()).filter(Boolean);
      const controls = await region.locator('button,input,select,textarea').count().catch(() => -1); const pickers = region.locator('[aria-haspopup=listbox],[role=combobox]'); const options = [];
      for (let index = 0; index < await pickers.count(); index++) { await pickers.nth(index).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(250); options.push((await page.locator('[role=option]').filter({ visible: true }).allInnerTexts()).slice(0, 8)); await page.keyboard.press('Escape'); }
      groups[name] = { text, controls, options };
    }
    await context.close(); return { groups, failures: [...failures] };
  };
  for (const [id, port] of [['air', 8310], ['space', 8320], ['sea', 8330], ['comms', 8340], ['sdr', 8350]]) for (const path of [`/settings/${id}`, '/settings/app']) {
    const full = await inspect(8300, path), own = await inspect(port, path); report[`${id} ${path}`] = { full, own };
    console.log(`\n## ${id} ${path} groups: ${Object.entries(full.groups).map(([name, group]) => `${name}(${group.controls})`).join(', ')}`);
    for (const name of new Set([...Object.keys(full.groups), ...Object.keys(own.groups)])) { const a = full.groups[name], b = own.groups[name];
      if (!a || !b) { console.log('  group', name, a ? 'LOST' : 'GAINED'); continue; }
      const clean = (lines) => lines.filter((line) => !/^([0-9A-F]{2}:){5}|^\d+$/.test(line)); const lost = clean(a.text).filter((line) => !b.text.includes(line)), gained = clean(b.text).filter((line) => !a.text.includes(line));
      if (lost.length || gained.length || a.controls !== b.controls || JSON.stringify(a.options) !== JSON.stringify(b.options)) console.log(`  ${name}: controls ${a.controls}->${b.controls} lost ${JSON.stringify(lost.slice(0, 8))} gained ${JSON.stringify(gained.slice(0, 8))} options ${JSON.stringify(a.options)} -> ${JSON.stringify(b.options)}`); }
    if (own.failures.length) console.log('  failures', own.failures);
  }
  writeFileSync('json/groups.json', JSON.stringify(report, null, 1)); await browser.close();
})();
