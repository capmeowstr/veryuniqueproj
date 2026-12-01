import { predictPickup } from './forecast.mjs';

export const limits = { rows: 80, budget: 12 };
export const csvFields = ['ticket', 'bike', 'ready_days', 'days_since_contact', 'promised', 'contact_ok', 'slots'];

function readRecords(text) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
        closed = true;
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"') {
      if (field || closed) throw new Error('Unexpected quote in CSV field.');
      quoted = true;
      continue;
    }
    if (character === ',' || character === '\n' || character === '\r') {
      record.push(field);
      field = '';
      closed = false;
      if (character !== ',') {
        if (character === '\r' && text[index + 1] === '\n') index++;
        records.push(record);
        record = [];
      }
      continue;
    }
    if (closed) throw new Error('Expected a separator after a quoted CSV field.');
    field += character;
  }
  if (quoted) throw new Error('Unclosed quoted CSV field.');
  if (record.length || field || closed) records.push([...record, field]);
  return records.filter(row => row.length !== 1 || row[0].trim());
}

function integer(value, min, max, field) {
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new Error(field + ' must be a whole number from ' + min + ' to ' + max + '.');
  }
  return Number(value);
}

function flag(value, field) {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  throw new Error(field + ' must be yes or no.');
}

export function parseCSV(text) {
  const [header, ...records] = readRecords(text.replace(/^\uFEFF/, ''));
  if (header?.length !== csvFields.length || !csvFields.every((name, index) => header[index].trim() === name)) {
    throw new Error('The CSV header must be ' + csvFields.join(', ') + '. Use the CSV template.');
  }
  if (records.length > limits.rows) throw new Error('Use at most ' + limits.rows + ' ready jobs per shift.');
  const seen = new Set();
  return records.map((cells, index) => {
    try {
      if (cells.length !== csvFields.length) throw new Error('Expected seven columns.');
      const [ticket, bike, ready, contact, promised, contactOK, slots] = cells.map(cell => cell.trim());
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(ticket)) {
        throw new Error('Ticket IDs must be 1–32 characters and use letters, numbers, dots, hyphens or underscores, starting with a letter or number.');
      }
      if (seen.has(ticket)) throw new Error('Duplicate ticket ID ' + ticket + '.');
      if (!bike || bike.length > 60 || /[\u0000-\u001f\u007f]/.test(bike)) {
        throw new Error('Bike label must be 1–60 printable characters on one line.');
      }
      const readyDays = integer(ready, 0, 365, 'Ready days');
      const contactDays = contact === '' ? null : integer(contact, 0, readyDays, 'Days since contact');
      seen.add(ticket);
      return { ticket, bike, ready_days: readyDays, days_since_contact: contactDays,
        promised: flag(promised, 'Promised'), contact_ok: flag(contactOK, 'Contact permission'),
        slots: integer(slots, 1, 2, 'Slots') };
    } catch (error) {
      throw new Error('CSV record ' + (index + 2) + '. ' + error.message);
    }
  });
}

export function exclusion(row) {
  if (!row.contact_ok) return 'No outreach permission';
  if (row.promised) return 'Pickup already agreed before cutoff';
  if (row.ready_days < 1) return 'Ready today';
  if (row.days_since_contact !== null && row.days_since_contact < 2) return 'Follow-up sent in the last two days';
  return '';
}

export function eligible(row) {
  return exclusion(row) === '';
}

export function validateConfig(rows, config) {
  const counts = { capacity: [1, 200, 'Rack capacity'], occupied: [0, 200, 'Other occupied slots'],
    incoming: [0, 200, 'Incoming jobs'], budget: [0, limits.budget, 'Contact budget'] };
  for (const [key, [min, max, name]] of Object.entries(counts)) {
    if (!Number.isInteger(config[key]) || config[key] < min || config[key] > max) {
      throw new Error(name + ' must be a whole number from ' + min + ' to ' + max + '.');
    }
  }
  const numbers = { oddsMultiplier: [1, 5, 'Reminder odds multiplier'],
    margin: [0, 10000, 'Contribution per booking'], contactCost: [0, 1000, 'Cost per contact'] };
  for (const [key, [min, max, name]] of Object.entries(numbers)) {
    if (!Number.isFinite(config[key]) || config[key] < min || config[key] > max) {
      throw new Error(name + ' must be between ' + min + ' and ' + max + '.');
    }
  }
  if (typeof config.weekend !== 'boolean') throw new Error('Specify whether the cutoff is on a weekend.');
  const readySlots = rows.reduce((total, row) => total + row.slots, 0);
  if (readySlots + config.occupied > config.capacity) {
    throw new Error('The jobs use ' + (readySlots + config.occupied) + ' rack slots before pickups. Reconcile the rack count or increase capacity.');
  }
}

export function withReminder(probability, oddsMultiplier) {
  return (probability * oddsMultiplier) / (1 - probability + probability * oddsMultiplier);
}

function forecast(rows, weekend) {
  return rows.map(row => ({ ...row, probability: predictPickup(row, weekend) }));
}

function rackMetrics(tickets, config, selected, oddsMultiplier) {
  const readySlots = tickets.reduce((total, row) => total + row.slots, 0);
  const shortage = Math.max(0, readySlots + config.occupied + config.incoming - config.capacity);
  const distribution = new Float64Array(readySlots + 1);
  distribution[0] = 1;
  let processed = 0;
  let expectedPickups = 0;
  let expectedFreedSlots = 0;
  for (const row of tickets) {
    const chance = selected.has(row.ticket) ? withReminder(row.probability, oddsMultiplier) : row.probability;
    expectedPickups += chance;
    expectedFreedSlots += chance * row.slots;
    // Descending updates preserve the previous stage's lower-index probabilities.
    for (let freed = processed + row.slots; freed >= 0; freed--) {
      distribution[freed] = distribution[freed] * (1 - chance)
        + (freed >= row.slots ? distribution[freed - row.slots] * chance : 0);
    }
    processed += row.slots;
  }
  let expectedBlocked = 0;
  let risk = 0;
  for (let freed = 0; freed < Math.min(shortage, distribution.length); freed++) {
    expectedBlocked += (shortage - freed) * distribution[freed];
    risk += distribution[freed];
  }
  return { expectedBlocked, risk: Math.min(1, risk), expectedPickups, expectedFreedSlots };
}

export function summarize(rows, config, selectedTickets = [], oddsMultiplier = config.oddsMultiplier) {
  return rackMetrics(forecast(rows, config.weekend), config, new Set(selectedTickets), oddsMultiplier);
}

export function buildPlan(rows, config) {
  validateConfig(rows, config);
  const tickets = forecast(rows, config.weekend);
  const candidates = tickets.filter(eligible).sort((left, right) => (
    right.ready_days - left.ready_days || left.ticket.localeCompare(right.ticket, 'en')
  ));
  const selected = [];
  const chosen = new Set();
  const baseline = rackMetrics(tickets, config, chosen, 1);
  let planned = baseline;
  while (selected.length < config.budget) {
    let best;
    for (const row of candidates) {
      if (chosen.has(row.ticket)) continue;
      chosen.add(row.ticket);
      const after = rackMetrics(tickets, config, chosen, config.oddsMultiplier);
      chosen.delete(row.ticket);
      const prevented = planned.expectedBlocked - after.expectedBlocked;
      const net = prevented * config.margin - config.contactCost;
      if (net > (best?.net ?? 1e-9) + (best ? 1e-9 : 0)) best = { row, after, prevented, net };
    }
    if (!best) break;
    const { row, after, prevented, net } = best;
    chosen.add(row.ticket);
    selected.push({ ...row, withReminder: withReminder(row.probability, config.oddsMultiplier), prevented, net });
    planned = after;
  }
  return { selected, baseline, planned, tickets, eligibleCount: candidates.length };
}

function csvText(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text.trimStart()) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function exportQueue(selected) {
  return [
    ['ticket', 'bike', 'slots', 'ready_days', 'action'],
    ...selected.map(row => [row.ticket, row.bike, row.slots, row.ready_days, 'Confirm collection before intake cutoff']),
  ].map(record => record.map(csvText).join(',')).join('\r\n') + '\r\n';
}
