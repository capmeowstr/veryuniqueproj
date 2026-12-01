# Evaluation

RackRelay estimates whether completed bikes will leave the rack before a cutoff, then ranks optional follow-ups by their possible effect on the next intake wave.

## Reproduce

From the directory containing `demo/` and `scripts/`, run:

```sh
node scripts/evaluate.mjs
```

Use `--forecast-only` to skip policy scenarios. Use `--write-model` to regenerate the browser’s fitted coefficients. The evaluation checks that the committed model matches the deterministic fit.

## Data and feature timing

All rows are generated in `scripts/synthetic.mjs`. The generator encodes hypothetical workshop behavior. It uses neither shop records nor externally collected personal data. Its structure includes a shared daily demand shock, interactions between promise status and age, and a nonlinear age effect. None of the daily shock values or simulator probabilities are available to the estimator.

A ticket enters the snapshot when the repair is complete and the initial ready notice has already been sent. All six features are known at the decision point. The follow-up field refers to subsequent outreach before the snapshot, and a pickup promise means that the customer has already said they intend to arrive by the cutoff. The outcome is a pickup between the snapshot and the cutoff with no additional follow-up in that window. Different synthetic tickets appear each day. The date determines whether the cutoff is on a weekend and defines the chronological split.

| Window | Synthetic dates | Tickets |
| --- | --- | ---: |
| Fit | 2024-01-01 to 2024-05-19 | 2,481 |
| Calibrate | 2024-05-20 to 2024-06-28 | 709 |
| Forecast holdout | 2024-06-29 to 2024-08-27 | 1,063 |

The estimator uses L2-regularized logistic regression. Age and follow-up age are log-transformed. An indicator distinguishes a missing follow-up from a same-day follow-up. The calibration set determines a single intercept adjustment, matching average predictions to its pickup rate. The baseline assigns the calibration-window pickup rate to every holdout ticket. Ticket references, consent status, and arbitrary bike labels are excluded from forecasting. Slot count serves as a proxy for pickup logistics, which a shop would need to check on its own data.

## Forecast results

All outcomes in this table are simulated. Brier score and log loss are lower when probabilistic forecasts perform better.

| Forecast | Brier ↓ | Log loss ↓ | Mean prediction | Observed holdout rate |
| --- | ---: | ---: | ---: | ---: |
| Constant calibration-window rate | 0.2345 | 0.6618 | 38.22% | 37.54% |
| Calibrated logistic model | 0.1847 | 0.5516 | 36.83% | 37.54% |

| Model probability band | Tickets | Mean prediction | Observed pickup |
| --- | ---: | ---: | ---: |
| 0–20% | 167 | 16.88% | 12.57% |
| 20–40% | 591 | 28.56% | 28.76% |
| 40–60% | 96 | 45.83% | 50.00% |
| 60–80% | 178 | 70.26% | 72.47% |
| 80–100% | 31 | 81.98% | 100.00% |

The five-band expected calibration error was 2.06 percentage points. The highest-probability group has only 31 examples. The constant baseline's 0.69-point error reflects a single probability band, so it describes how close the average rate is and offers no evidence about whether the baseline separates tickets.

## Policy tests

The policy simulator compares three actions on each identical rack and set of latent draws:

- Skip extra follow-ups.
- Prioritize oldest eligible tickets up to the agreed budget.
- Use the RackRelay recommendation at the same budget.

Each incoming repair requires one interchangeable slot. Other rack occupancy stays fixed. Every scenario uses a contribution of S$42 for each incoming repair that fits by the cutoff and S$3 per follow-up. These are editable planning assumptions. Net simulated contribution equals accepted incoming jobs times the assumed margin minus chosen follow-ups times the assumed cost. It represents capacity at a cutoff, including work that could be rescheduled later.

Scenarios use independent seeds from the forecast fit, with one daily shared shock and one common draw per ticket across policies. The standard scenario gives heterogeneous follow-up responses. The stress scenario has lower spontaneous pickup probabilities, more correlated pickup behavior, tighter racks, more incoming repairs, and weaker follow-up effects. The no-effect scenario keeps the usual operating mix and sets the actual simulated effect of contact to zero. The planner uses the same twofold assumed odds multiplier across all three suites. Thus the stress and no-effect results expose errors in the assumption that can occur even with a fitted spontaneous pickup model.

### Results from 1,800 simulated shifts

| Suite | Policy | Blocked drop-offs per shift ↓ | Shifts with any blockage ↓ | Follow-ups per shift ↓ | Net per shift (S$) ↑ |
| --- | --- | ---: | ---: | ---: | ---: |
| Standard | No contact | 1.08 | 36.7% | 0.00 | 229.88 |
| Standard | Oldest first | 0.91 | 32.2% | 3.34 | 226.79 |
| Standard | RackRelay | 0.88 | 33.8% | 1.36 | 234.36 |
| Lower pickup and tighter rack | No contact | 3.54 | 75.2% | 0.00 | 192.08 |
| Lower pickup and tighter rack | Oldest first | 3.46 | 74.3% | 3.26 | 185.45 |
| Lower pickup and tighter rack | RackRelay | 3.40 | 74.7% | 2.27 | 191.21 |
| Zero contact effect | No contact | 1.08 | 36.7% | 0.00 | 229.88 |
| Zero contact effect | Oldest first | 1.08 | 36.7% | 3.34 | 219.86 |
| Zero contact effect | RackRelay | 1.08 | 36.7% | 1.36 | 225.82 |

| Paired net difference per shift (S$) | RackRelay vs. oldest first | RackRelay vs. no outreach |
| --- | ---: | ---: |
| Standard | +7.57 [6.17, 8.79] | +4.48 [2.93, 6.01] |
| Lower pickup and tighter rack | +5.76 [4.52, 6.99] | −0.87 [−2.40, 0.50] |
| Zero contact effect | +5.96 [5.55, 6.37] | −4.07 [−4.46, −3.64] |

Intervals are the 2.5th and 97.5th percentiles of 1,000 paired resamples of synthetic shifts. They describe variation within the specified simulator. They do not measure real-world uncertainty. The standard policy saves outreach effort and avoids more blockages on average, while its chance of any blockage is higher than oldest-first. In the stress case the no-contact point estimate is higher. With zero effect, all three policies block the same jobs and paying for contact reduces contribution.

## Limits and a real-data path

Improving forecast scores under this generator demonstrates that the implementation learned its simulated signal. It establishes neither actual pickup accuracy nor causal effect in a real shop. The planner assumes conditional ticket independence when predicting total freed slots. Weather, transport access, or coordinated pickups could make shortages cluster. The rack abstraction assumes interchangeable slots and ignores the shape and physical adjacency needs of some bikes. Incoming jobs have a common margin and fitting one does not establish that the shop has mechanic time or parts for it.

For a shop pilot, timestamp snapshots and outcomes at a fixed decision time, capture ordinary pickup promises and prior outreach as known then, and split on dates while avoiding overlap from repeat tickets. Measure delayed bookings, forecast reliability by shift, and actual staff minutes. Estimate the effect of a follow-up with a randomized rollout among eligible tickets or shifts, accounting for shared rack constraints, willingness to contact, and customer experience.
