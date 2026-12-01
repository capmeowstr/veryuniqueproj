import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { sample } from '../demo/sample.mjs';

const mime = { html: 'text/html', mjs: 'text/javascript', css: 'text/css' };
const server = createServer(async (request, response) => {
  const name = request.url === '/' ? 'index.html' : request.url.slice(1);
  if (!/^[a-z.-]+\.(html|mjs|css)$/.test(name)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const asset = await readFile(new URL('../demo/' + name, import.meta.url));
    response.writeHead(200, { 'Content-Type': mime[name.split('.').at(-1)] }).end(asset);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const address = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch();
  const errors = [];
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  desktop.on('pageerror', error => errors.push(error.message));
  await desktop.goto(address);
  await desktop.getByRole('button', { name: 'Load sample' }).click();
  assert.match(await desktop.locator('#metrics').innerText(), /2\.58[\s\S]*70\.6%/);
  assert.equal(await desktop.getByRole('table', { name: 'Suggested follow-ups' }).getByRole('row').count(), 5);
  await mkdir('screenshots', { recursive: true });
  await desktop.screenshot({ path: 'screenshots/workshop.png', fullPage: true });

  await desktop.getByRole('checkbox', { name: 'Include RR-624 in export' }).uncheck();
  assert.match(await desktop.locator('#metrics').innerText(), /2\.09/);
  const pending = desktop.waitForEvent('download');
  await desktop.getByRole('button', { name: 'Export contact list' }).click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'rackrelay-pickup-list.csv');
  const csv = await readFile(await download.path(), 'utf8');
  assert.match(csv, /"RR-636","Black e-bike"/);
  assert.match(csv, /"RR-643","Orange tandem"/);
  assert.match(csv, /"RR-633","Teal city bike"/);
  assert.doesNotMatch(csv, /RR-624|RR-635|RR-638|RR-639|RR-640/);

  await desktop.locator('#import-file').setInputFiles({
    name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from('invalid header'),
  });
  await desktop.getByText('CSV could not be loaded.').waitFor();
  assert.equal(await desktop.getByRole('button', { name: 'Export contact list' }).isDisabled(), true);

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobile.on('pageerror', error => errors.push(error.message));
  await mobile.goto(address);
  await mobile.locator('#import-file').setInputFiles({
    name: 'snapshot.csv', mimeType: 'text/csv', buffer: Buffer.from(sample),
  });
  await mobile.getByText(/CSV loaded.*13 ready bikes/).waitFor();
  await mobile.getByRole('button', { name: 'Build pickup plan' }).click();
  assert.match(await mobile.locator('#queue-status').innerText(), /4 of 4/);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('Desktop and mobile Chromium journeys passed.');
} finally {
  await browser?.close();
  server.close();
}
