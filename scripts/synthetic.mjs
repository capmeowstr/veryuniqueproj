// Seeded shop histories and evaluation scenarios. No private records are used.
const START_UTC = Date.UTC(2024, 0, 1);
const DAY_MS = 86_400_000;
const BIKE_TYPES = [
  { type: "City bike", slots: 1 },
  { type: "Road bike", slots: 1 },
  { type: "Gravel bike", slots: 1 },
  { type: "Hybrid bike", slots: 1 },
  { type: "Cargo bike", slots: 2 },
  { type: "Long-tail e-bike", slots: 2 },
];

export const HISTORY_SEED = 619_817;
export const HISTORY_DAYS = 240;

export function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

function integer(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}

function makeRow(random, ticket) {
  const ageDraw = random();
  const readyDays = ageDraw < 0.62
    ? integer(random, 0, 6)
    : ageDraw < 0.91 ? integer(random, 7, 17) : integer(random, 18, 38);
  const bike = random() < 0.22
    ? BIKE_TYPES[integer(random, 4, 5)]
    : BIKE_TYPES[integer(random, 0, 3)];
  const hasFollowup = readyDays > 0 && random() < Math.min(0.82, 0.19 + 0.049 * readyDays);
  const daysSinceContact = hasFollowup ? integer(random, 0, readyDays) : null;
  return {
    ticket,
    bike: bike.type,
    ready_days: readyDays,
    days_since_contact: daysSinceContact,
    promised: random() < (readyDays < 5 ? 0.37 : 0.12),
    contact_ok: random() > 0.11,
    slots: bike.slots,
  };
}

function logistic(score) {
  return 1 / (1 + Math.exp(-score));
}

// Deliberately different from the estimator: has unobserved day shocks, interactions,
// non-monotone age behavior, and changes in the later scenario distribution.
function spontaneousPickup(row, weekend, dayShock, shifted) {
  const age = row.ready_days;
  const recent = row.days_since_contact !== null && row.days_since_contact <= 1;
  const score = 0.05
    - 0.73 * Math.log1p(age)
    + Number(age > 20) * 0.39
    - Number(row.slots === 2) * 0.4
    + Number(weekend) * 0.52
    + Number(recent) * 0.62
    + Number(row.promised) * (1.95 + (age > 7 ? 0.36 : 0))
    + dayShock
    + Number(shifted) * (-0.46 - Number(weekend) * 0.32);
  return logistic(score);
}

export function makeHistory(seed = HISTORY_SEED) {
  const random = makeRandom(seed);
  const records = [];
  for (let day = 0; day < HISTORY_DAYS; day += 1) {
    const cutoff = new Date(START_UTC + day * DAY_MS);
    const weekend = [0, 6].includes(cutoff.getUTCDay());
    const shock = (random() + random() - 1) * 0.74;
    const count = integer(random, 11, 24);
    for (let index = 0; index < count; index += 1) {
      const row = makeRow(random, `H${day}-${index}`);
      records.push({
        day,
        cutoff: cutoff.toISOString().slice(0, 10),
        weekend,
        row,
        pickedUp: Number(random() < spontaneousPickup(row, weekend, shock, false)),
      });
    }
  }
  return records;
}

export function makeScenarios(seed, count, { shifted = false, noEffect = false } = {}) {
  const random = makeRandom(seed);
  const scenarios = [];
  for (let index = 0; index < count; index += 1) {
    const cutoff = new Date(Date.UTC(2025, 1, 1) + index * DAY_MS);
    const weekend = [0, 6].includes(cutoff.getUTCDay());
    const shock = (random() + random() - 1) * (shifted ? 1.16 : 0.74);
    const size = integer(random, 7, 14);
    const rows = Array.from({ length: size }, (_, rowIndex) => (
      makeRow(random, `S${index}-${rowIndex}`)
    ));
    const occupied = integer(random, 3, 12);
    const queuedSlots = rows.reduce((total, row) => total + row.slots, 0);
    const spare = integer(random, 0, shifted ? 3 : 5);
    const config = {
      capacity: occupied + queuedSlots + spare,
      occupied,
      incoming: integer(random, 4, shifted ? 12 : 9),
      budget: integer(random, 2, 5),
      weekend,
      oddsMultiplier: 2,
      margin: 42,
      contactCost: 3,
    };
    const outcomes = rows.map((row) => {
      const probability = spontaneousPickup(row, weekend, shock, shifted);
      // Responses are heterogeneous and shared latent draws compare every policy.
      const multiplier = noEffect ? 1 : shifted
        ? (row.ready_days > 9 ? 1.12 : 1.52)
        : (row.ready_days > 9 ? 1.55 : row.promised ? 1.35 : 2.55);
      return {
        draw: random(),
        probability,
        contactedProbability: multiplier * probability / (1 - probability + multiplier * probability),
      };
    });
    scenarios.push({ rows, config, outcomes });
  }
  return scenarios;
}
