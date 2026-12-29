// Finds the APRS SDR picker on Settings > Comms through the settings search, in both apps.
const { chromium } = require('/Users/barry/code/sentinel-split/baseline/node_modules/playwright');
(async () => { const browser = await chromium.launch();
  for (const [label, port] of [['full', 8300], ['comms', 8340]]) {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 1800 } })).newPage(); await page.goto(`http://127.0.0.1:${port}/settings/comms`); await page.waitForTimeout(1800);
    const tabs = await page.locator('#settings-panel a:visible, #settings-panel nav button:visible, #settings-panel [role=tab]:visible').allInnerTexts();
    await page.getByPlaceholder(/search all settings/i).fill('APRS SDR'); await page.waitForTimeout(1500);
    const pickers = page.locator('[aria-haspopup=listbox]:visible,[role=combobox]:visible'); const options = [];
    for (let index = 0; index < await pickers.count(); index++) { const name = await pickers.nth(index).getAttribute('aria-label'); await pickers.nth(index).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(300); options.push([name, await page.locator('[role=option]:visible').allInnerTexts()]); await page.keyboard.press('Escape'); }
    console.log(label, JSON.stringify({ tabs, options })); await page.screenshot({ path: `shots/${label}_comms_aprs_search.png` });
  } await browser.close(); })();
