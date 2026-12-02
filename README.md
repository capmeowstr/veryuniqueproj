# RackRelay

**Make room for the next repair.** RackRelay helps a small bike workshop decide which ready-to-collect tickets to follow up on before booked drop-offs arrive. It turns a rack snapshot into a staff-reviewed contact list and shows which assumptions drive the recommendation.

[Run the demo](#offline-quickstart) · [Walk through a shift](docs/walkthrough.md) · [Evaluation](docs/evaluation.md) · [Why this project](docs/decision.md)

## A morning at the repair shop

A single-location shop has a 24-slot rack. Thirteen finished bikes occupy 16 slots, work in progress occupies another 7, and eight drop-offs are booked. The service lead has time for four follow-ups.

1. **Load sample** to see the rack snapshot and forecast. Import your own CSV and choose **Build pickup plan** to use your inputs.
2. The demo suggests tickets **RR-624, RR-636, RR-643 and RR-633**. Expected blocked drop-offs move from **2.58 to 1.90** and the chance of any blocked drop-off moves from **84.1% to 70.6%** under the sample reminder assumption. Estimated net contribution is **S$26.37**. If follow-ups change nobody’s pickup time, the same four calls cost **S$6.00**.
3. Uncheck **RR-624** to test a shorter outreach list. Expected blocked drop-offs update to **2.09**. **Export contact list** writes the other three ticket IDs and a suggested action. Staff use their existing system to check and contact customers.

These are calculations from a fictional shift and a synthetic-data model. Greenwich Cycle Workshop says uncollected bikes can force it to turn away work. Unspokin in Singapore also flags limited storage during busy periods. [Greenwich Cycle Workshop](https://www.greenwichcycleworkshop.co.uk/workshop-tc.html) · [Unspokin](https://unspokin.com/pages/store-policy)

[![RackRelay sample shift showing the intake forecast, reminder assumptions, and four suggested tickets](docs/workshop-demo.webp)](docs/walkthrough.md)

## Offline quickstart

Clone the repository or [download and extract the source ZIP](https://github.com/capmeowstr/veryuniqueproj/archive/refs/heads/main.zip). From the repository folder, start a local server with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

On Windows, use `py -m http.server 8000 --bind 127.0.0.1` if the Python launcher is installed. Open [http://127.0.0.1:8000/demo/](http://127.0.0.1:8000/demo/) and select **Load sample**. CSV processing, calculations and export run in the browser. Use opaque ticket IDs and generic bike labels.

### Your rack snapshot

Download the template in the app or use this schema:

| Field | Meaning |
| --- | --- |
| `ticket` | Unique shop ID. Start with a letter or number. Use up to 32 letters, numbers, dots, underscores or hyphens. |
| `bike` | Short descriptive label, such as Blue hybrid |
| `ready_days` | Whole days since the first ready notice |
| `days_since_contact` | Whole days since the latest additional follow-up. Leave blank if there has been none. |
| `promised` | `yes` if collection is already agreed before the cutoff, otherwise `no` |
| `contact_ok` | `yes` only if staff may reach out this shift. Use `no` for opt-outs, holds or a collection arrangement after the cutoff. |
| `slots` | `1` for standard or `2` for oversized |

Include one row per bike ready for collection. Use one shared intake cutoff for the shift and count other occupied slots separately. A bike ready today or followed up less than two days ago is excluded from the recommended contact queue.

## How the decision works

```mermaid
flowchart TD
    A["Ready-bike CSV and shift inputs"] --> B["Validate snapshot and eligibility"]
    B --> C["Forecast natural pickup per ticket"]
    C --> D["Calculate rack risk with and without reminders"]
    D --> E["Build queue under cost and staff limits"]
    E --> F["Staff review and export"]
```

- **Forecast.** A regularized logistic model estimates pickup by cutoff with no new follow-up on the modeled shift. It uses ready age, follow-up recency, a pickup promise, weekend and rack footprint. Consent never enters the pickup forecast.
- **Decision.** The operator supplies a hypothetical reminder odds multiplier. An exact discrete convolution calculates the distribution of freed rack slots under independent pickups. RackRelay greedily adds an eligible ticket when its marginal expected avoided blockages multiplied by contribution per accepted repair exceed the cost per follow-up. The policy recalculates the queue one choice at a time.
- **Review.** Removing a suggestion recomputes risk, expected net contribution and the sensitivity scenarios for the retained tickets. The CSV is a worklist. Staff check the latest job and consent information before acting.

## Measured on synthetic data

| Later synthetic forecast holdout | Historical-rate baseline | RackRelay |
| --- | ---: | ---: |
| Brier score ↓ | 0.2345 | **0.1847** |
| Log loss ↓ | 0.6618 | **0.5516** |

The holdout has 1,063 tickets with cutoffs from 29 June to 27 August 2024. Across 600 standard simulated shifts, RackRelay averaged **S$7.57** more net contribution than oldest-first and **S$4.48** more than zero outreach. Its no-outreach comparison fell to **−S$0.87** with lower pickup and tighter racks, and **−S$4.07** when reminders had no effect. Each of those scenarios used another 600 simulated shifts. In the standard scenario, oldest-first had a slightly lower chance of any blockage. [Data generation, splits, policy results and stress cases](docs/evaluation.md)

With Node.js 22 or later:

```sh
node --test
node scripts/evaluate.mjs
node scripts/evaluate.mjs --write-model
git diff --exit-code -- demo/model-data.mjs
```

GitHub Actions runs the Node suite, regenerates the model, and exercises contact-list review, CSV download and mobile CSV import in Chromium. [Verification runs](https://github.com/capmeowstr/veryuniqueproj/actions/workflows/verify.yml)

## Limits and interview discussion

RackRelay uses original, seeded synthetic bike and shift records. No customer data or measured reminder effects are used. The assumed odds multiplier is the biggest business uncertainty. The capacity model treats rack slots as interchangeable and holds work-in-progress occupancy fixed. Shops with specific oversized bays, pickups clustered by weather or time of day, staggered arrivals, or bookings that can be deferred may see different outcomes. Greedy marginal selection has no general guarantee of finding the best value across all possible queues under richer operational constraints.

A shop pilot could randomize permitted follow-ups and record pickups before the cutoff, blocked or deferred drop-offs, and staff time. Pickup outcomes from the comparison group would let the shop check the natural pickup forecast. The difference between groups could inform a measured reminder effect.

[Research and selection memo](docs/decision.md) · [Synthetic evaluation](docs/evaluation.md)
