import { model } from "./model-data.mjs";

export const featureNames = [
  "days since ready (log scale)",
  "no follow-up since ready notice",
  "days since last follow-up (log scale)",
  "promised pickup by cutoff",
  "Saturday/Sunday cutoff",
  "takes two rack slots",
];

export function pickupFeatures(row, weekend) {
  return [
    Math.log1p(Math.min(row.ready_days, 45)) / Math.log(46),
    Number(row.days_since_contact === null),
    Math.log1p(Math.min(row.days_since_contact ?? 0, 45)) / Math.log(46),
    Number(row.promised),
    Number(weekend),
    Number(row.slots === 2),
  ];
}

export function sigmoid(z) {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const expZ = Math.exp(z);
  return expZ / (1 + expZ);
}

export function pickupLogit(row, weekend, weights = model.weights) {
  return pickupFeatures(row, weekend).reduce(
    (score, feature, index) => score + weights[index + 1] * feature,
    weights[0],
  );
}

// Probability of pickup between the decision time and cutoff with no additional prompt.
export function predictPickup(row, weekend) {
  return sigmoid(model.calibrationOffset + pickupLogit(row, weekend));
}
