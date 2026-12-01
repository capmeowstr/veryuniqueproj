import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sample } from '../demo/sample.mjs';

const html = readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8');

test('sample and imported CSV can be reviewed, reprojected and exported', async () => {
  const nodes = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(match => [match[1], {
    innerHTML: '', textContent: '', value: '', disabled: true, dataset: {}, events: {},
    addEventListener(type, handler) { this.events[type] = handler; },
    fire(type, event = {}) { return this.events[type](event); },
  }]));
  const downloads = [];
  const urls = [];
  for (const match of html.matchAll(/<input id="([^"]+)" type="number" [^>]*value="([^"]+)"/g)) {
    nodes[match[1]].valueAsNumber = Number(match[2]);
  }
  nodes.weekend.checked = false;

  const originalDocument = globalThis.document;
  const originalCreateURL = URL.createObjectURL;
  const originalRevokeURL = URL.revokeObjectURL;
  globalThis.document = {
    getElementById: id => nodes[id],
    body: { append() {} },
    createElement: () => ({
      click() { downloads.push({ filename: this.download, content: urls.at(-1) }); },
      remove() {},
    }),
  };
  URL.createObjectURL = blob => {
    urls.push(blob);
    return 'blob:fixture';
  };
  URL.revokeObjectURL = () => {};

  try {
    await import('../demo/app.mjs');
    nodes.sample.fire('click');
    assert.match(nodes['load-status'].textContent, /13 ready bikes using 16 rack slots/);
    assert.match(nodes.metrics.innerHTML, /1\.90/);
    assert.match(nodes.metrics.innerHTML, /70\.6%/);
    assert.match(nodes.sensitivity.textContent, /No effect SGD\s*[-−]?6\.00|No effect -SGD\s*6\.00/);
    assert.equal(nodes.export.disabled, false);

    nodes.queue.fire('change', { target: { dataset: { ticket: 'RR-624' }, checked: false } });
    assert.match(nodes.metrics.innerHTML, /2\.09/);
    nodes.export.fire('click');
    const reviewed = await downloads[0].content.text();
    assert.equal(downloads[0].filename, 'rackrelay-pickup-list.csv');
    assert.match(reviewed, /"RR-636","Black e-bike"/);
    for (const ticket of ['RR-624', 'RR-635', 'RR-638', 'RR-639', 'RR-640']) assert.doesNotMatch(reviewed, new RegExp(ticket));

    nodes['plan-form'].fire('input');
    assert.equal(nodes.export.disabled, true);
    nodes.capacity.valueAsNumber = 20;
    nodes['plan-form'].fire('submit', { preventDefault() {} });
    assert.match(nodes['form-error'].textContent, /23 rack slots/);
    nodes.capacity.valueAsNumber = 24;

    nodes['import-file'].files = [{ size: 12, text: async () => 'invalid data' }];
    await nodes['import-file'].fire('change');
    assert.match(nodes['form-error'].textContent, /CSV header/);
    assert.equal(nodes.export.disabled, true);
    nodes['plan-form'].fire('submit', { preventDefault() {} });
    assert.match(nodes['form-error'].textContent, /valid rack snapshot/);

    nodes['import-file'].files = [{ size: sample.length, text: async () => sample.replace('Forest cargo bike', '<b>Cargo</b>') }];
    await nodes['import-file'].fire('change');
    nodes['plan-form'].fire('submit', { preventDefault() {} });
    assert.match(nodes.queue.innerHTML, /&lt;b&gt;Cargo&lt;\/b&gt;/);
    assert.equal(nodes.export.disabled, false);
  } finally {
    globalThis.document = originalDocument;
    URL.createObjectURL = originalCreateURL;
    URL.revokeObjectURL = originalRevokeURL;
  }
});
