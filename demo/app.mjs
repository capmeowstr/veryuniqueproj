import { buildPlan, exclusion, exportQueue, parseCSV, summarize } from './planner.mjs';
import { sample } from './sample.mjs';

const byId = id => document.getElementById(id);
const form = byId('plan-form');
const input = byId('import-file');
const loadStatus = byId('load-status');
const formError = byId('form-error');
const metrics = byId('metrics');
const sensitivity = byId('sensitivity');
const queue = byId('queue');
const queueStatus = byId('queue-status');
const exportButton = byId('export');
const currency = new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD', currencyDisplay: 'code' });
const percent = new Intl.NumberFormat('en-SG', { style: 'percent', maximumFractionDigits: 1 });
const esc = value => String(value).replace(/[&<>"']/g, symbol => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[symbol]);
const number = amount => (Math.abs(amount) < 0.005 ? 0 : amount).toFixed(2);
const money = amount => currency.format(Math.abs(amount) < 0.005 ? 0 : amount);

let rows;
let plan;
let config;
let reviewed = new Set();
let importVersion = 0;

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resetPlan(message = 'Build a pickup plan to review an outreach list.') {
  plan = undefined;
  reviewed = new Set();
  exportButton.disabled = true;
  metrics.innerHTML = '<p class="empty-note">Build a plan to see expected rack pressure.</p>';
  sensitivity.textContent = '';
  queue.innerHTML = '<p class="empty-note">' + esc(message) + '</p>';
  queueStatus.textContent = '';
}

function loadCsv(text, label) {
  rows = parseCSV(text);
  const slots = rows.reduce((total, row) => total + row.slots, 0);
  loadStatus.textContent = label + ' · ' + rows.length + ' ready bikes using ' + slots + ' rack slots.';
}

function metric(label, value, detail) {
  return '<div class="metric"><span>' + esc(label) + '</span><strong>' + esc(value)
    + '</strong><span class="metric-detail">' + esc(detail) + '</span></div>';
}

function project(value) {
  return summarize(rows, config, reviewed, value);
}

function projectionNet(projected) {
  return (plan.baseline.expectedBlocked - projected.expectedBlocked) * config.margin - reviewed.size * config.contactCost;
}

function renderReview() {
  const projected = reviewed.size === plan.selected.length ? plan.planned : project(config.oddsMultiplier);
  metrics.innerHTML = [
    metric('Expected blocked drop-offs', number(projected.expectedBlocked),
      number(plan.baseline.expectedBlocked) + ' without these follow-ups'),
    metric('Chance any drop-off is blocked', percent.format(projected.risk),
      percent.format(plan.baseline.risk) + ' without these follow-ups'),
    metric('Estimated net contribution', money(projectionNet(projected)),
      'Compared with no added follow-ups'),
  ].join('');
  const weakOdds = (1 + config.oddsMultiplier) / 2;
  sensitivity.textContent = 'Same selected tickets under other reminder assumptions. No effect '
    + money(-reviewed.size * config.contactCost) + ' net. Halfway to the assumed odds multiplier ('
    + Number(weakOdds.toFixed(3)) + '×) ' + money(projectionNet(project(weakOdds)))
    + ' net. These are scenarios from a synthetic model.';
  exportButton.disabled = !reviewed.size;
  queueStatus.textContent = reviewed.size
    ? reviewed.size + ' of ' + plan.selected.length + ' suggested tickets marked for export.'
    : 'No tickets marked for export.';
}

function renderQueue() {
  const selected = new Set(plan.selected.map(row => row.ticket));
  const remaining = plan.tickets.filter(row => !selected.has(row.ticket));
  const suggestions = plan.selected.map(row => '<tr><td><input type="checkbox" data-ticket="'
    + esc(row.ticket) + '" aria-label="Include ' + esc(row.ticket) + ' in export" checked></td><th scope="row">'
    + esc(row.ticket) + '<br><small>' + esc(row.bike) + '</small></th><td>' + row.slots
    + '</td><td>' + percent.format(row.probability) + '</td><td>' + percent.format(row.withReminder)
    + '</td><td>' + money(row.net) + '</td></tr>').join('');
  queue.innerHTML = (suggestions
    ? '<table aria-label="Suggested follow-ups"><thead><tr><th scope="col">Export</th><th scope="col">Ticket</th>'
      + '<th scope="col">Slots</th><th scope="col">Natural pickup</th><th scope="col">With follow-up*</th>'
      + '<th scope="col">Added net*</th></tr></thead><tbody>' + suggestions + '</tbody></table>'
      + '<p class="empty-note">* Scenario estimates. Added net is the marginal gain at the ticket’s original position in the queue.</p>'
    : '<p class="empty-note">' + (plan.eligibleCount
      ? 'No follow-up passes the limits and contribution assumptions for this shift.'
      : 'No eligible follow-ups for this rack snapshot.') + '</p>')
    + (remaining.length ? '<details><summary>Other ready tickets (' + remaining.length + ')</summary><ul>'
      + remaining.map(row => '<li><strong>' + esc(row.ticket) + '</strong> ' + esc(row.bike) + ' · '
        + esc(exclusion(row) || 'Eligible, outside the recommended queue') + '</li>').join('')
      + '</ul></details>' : '');
}

function runPlan() {
  formError.textContent = '';
  try {
    if (!rows) throw new Error('Load the sample or a valid rack snapshot CSV first.');
    config = Object.fromEntries(['capacity', 'occupied', 'incoming', 'budget', 'oddsMultiplier', 'margin', 'contactCost']
      .map(id => [id, byId(id).valueAsNumber]));
    config.weekend = byId('weekend').checked;
    plan = buildPlan(rows, config);
    reviewed = new Set(plan.selected.map(row => row.ticket));
    renderQueue();
    renderReview();
  } catch (error) {
    resetPlan();
    formError.textContent = error.message;
  }
}

byId('sample').addEventListener('click', () => {
  importVersion++;
  input.value = '';
  formError.textContent = '';
  resetPlan();
  loadCsv(sample, 'Sample workshop');
  runPlan();
});

input.addEventListener('change', async () => {
  const [file] = input.files;
  if (!file) return;
  const version = ++importVersion;
  input.value = '';
  rows = undefined;
  resetPlan();
  formError.textContent = '';
  loadStatus.textContent = 'Reading rack snapshot…';
  try {
    if (file.size > 64 * 1024) throw new Error('Use a CSV file smaller than 64 KB.');
    const text = await file.text();
    if (version === importVersion) loadCsv(text, 'CSV loaded');
  } catch (error) {
    if (version !== importVersion) return;
    loadStatus.textContent = 'CSV could not be loaded.';
    formError.textContent = error.message;
  }
});

byId('download-template').addEventListener('click', () => download('rackrelay-sample.csv', sample));
form.addEventListener('input', () => {
  formError.textContent = '';
  if (plan) resetPlan('Shift inputs changed. Build a new plan to continue.');
});
form.addEventListener('submit', event => {
  event.preventDefault();
  runPlan();
});
queue.addEventListener('change', event => {
  const ticket = event.target.dataset.ticket;
  if (!plan || !plan.selected.some(row => row.ticket === ticket)) return;
  if (event.target.checked) reviewed.add(ticket);
  else reviewed.delete(ticket);
  renderReview();
});
exportButton.addEventListener('click', () => {
  if (!plan || !reviewed.size) return;
  download('rackrelay-pickup-list.csv', exportQueue(plan.selected.filter(row => reviewed.has(row.ticket))));
  queueStatus.textContent = 'Exported ' + reviewed.size + ' tickets for review in your shop system.';
});
