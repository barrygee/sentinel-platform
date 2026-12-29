// Prints what each standalone app lost or gained against the full app, page by page.
const load = (app) => JSON.parse(require('node:fs').readFileSync(`json/${app}.json`, 'utf8'));
const full = load('full');
for (const app of ['air', 'space', 'sea', 'comms', 'sdr']) {
  const own = load(app); console.log(`\n##### ${app}`);
  for (const [path, page] of Object.entries(own.pages)) {
    const reference = full.pages[path]; if (!reference) continue;
    const line = [];
    if (page.url !== reference.url) line.push(`url ${reference.url} -> ${page.url}`);
    else for (const key of ['headings', 'nav', 'tabs', 'buttons', 'fields']) {
      const lost = reference[key].filter((name) => !page[key].includes(name)), gained = page[key].filter((name) => !reference[key].includes(name));
      if (lost.length) line.push(`${key} LOST ${JSON.stringify(lost.slice(0, 14))}${lost.length > 14 ? '+' + (lost.length - 14) : ''}`);
      if (gained.length) line.push(`${key} GAINED ${JSON.stringify(gained.slice(0, 8))}`);
    }
    const newFailures = page.failures.filter((failure) => !reference.failures.includes(failure));
    if (newFailures.length) line.push(`requests ${JSON.stringify(newFailures)}`);
    const newErrors = page.errors.filter((error) => !reference.errors.includes(error));
    if (newErrors.length) line.push(`errors ${JSON.stringify(newErrors.slice(0, 3))}`);
    console.log(`${path}: ${line.join('\n    ') || 'same'}`);
  }
}
console.log('\n##### full, failures present anyway');
for (const [path, page] of Object.entries(full.pages)) if (page.failures.length || page.errors.length) console.log(path, JSON.stringify(page.failures), JSON.stringify(page.errors.slice(0, 2)));
