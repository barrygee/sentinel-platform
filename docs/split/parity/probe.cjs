// Opens each app's section page and Settings pages, and records what a user would see.
const { chromium } = require('/Users/barry/code/sentinel-split/baseline/node_modules/playwright');
const { readFileSync, writeFileSync } = require('node:fs');
const apps = readFileSync('apps.sh', 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('|'));
const describePage = () => {
  const visible = (element) => !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
  const nameOf = (element) => (element.getAttribute('aria-label') || element.innerText || element.getAttribute('title') || element.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  const collect = (selector) => [...new Set([...document.querySelectorAll(selector)].filter(visible).map(nameOf).filter(Boolean))];
  return { title: document.title, url: location.pathname, headings: collect('h1,h2,h3,h4,[role=heading]'), nav: collect('nav a, nav button'), tabs: collect('[role=tab]'), buttons: collect('button'), fields: collect('input,select,textarea,[role=combobox],[role=switch]'), text: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300) };
};
(async () => {
  const browser = await chromium.launch();
  for (const [app, port] of apps) {
    const base = `http://127.0.0.1:${port}`;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const seeded = app === 'space' ? 'n/a' : (await context.request.post(`${base}/api/sdr/radios`, { headers: { 'Sec-Fetch-Site': 'same-origin' }, data: { name: 'Parity Radio', host: '127.0.0.1', port: 59999 } })).status();
    const page = await context.newPage();
    const failures = new Set(), errors = new Set();
    page.on('response', (response) => { if (response.status() >= 400) failures.add(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`); });
    page.on('requestfailed', (request) => { if (!/ERR_ABORTED/.test(request.failure()?.errorText)) failures.add(`FAILED ${new URL(request.url()).pathname}`); });
    page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.add(message.text().slice(0, 200)); });
    page.on('pageerror', (error) => errors.add('PAGEERROR ' + error.message.slice(0, 200)));
    const result = { app, seeded, pages: {} };
    const sections = app === 'full' ? ['air', 'space', 'sea', 'comms', 'sdr'] : [app];
    for (const path of ['/', ...sections.map((id) => `/${id}/`), '/settings/app', ...['air', 'space', 'sea', 'comms', 'sdr'].map((id) => `/settings/${id}`), '/docs']) {
      failures.clear(); errors.clear();
      await page.goto(base + path, { waitUntil: 'load' }).catch((error) => errors.add('GOTO ' + error.message));
      await page.waitForTimeout(3000);
      result.pages[path] = { ...(await page.evaluate(describePage)), failures: [...failures], errors: [...errors] };
      await page.screenshot({ path: `shots/${app}${path.replace(/\//g, '_')}.png` });
    }
    writeFileSync(`json/${app}.json`, JSON.stringify(result, null, 1));
    await context.close();
    console.log(app, 'seeded', seeded);
  }
  await browser.close();
})();
