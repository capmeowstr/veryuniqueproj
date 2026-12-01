# Why we built RackRelay

**Decision.** Build a pickup planning tool for independent bicycle workshops that share limited rack space between completed repairs and incoming work. At the start of a shift, the service lead loads the ready-to-collect tickets and enters rack capacity, other occupied slots and expected drop-offs. RackRelay estimates congestion and proposes a ranked, budget-limited reminder list for staff to review and export. A freed space has operational value when it lets the shop accept work it would otherwise defer or turn away.

## Options considered

Each score runs from 1 to 5. The five criteria carry equal weight. The scores reflect the evidence below and the feasibility of building and validating the proposed workflow. They are judgment calls based on desk research.

| Workflow | Unmet need | Financial value mechanism | Novelty against named alternatives | Data and evaluation feasibility | Demo clarity | Total / 25 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bicycle workshop pickup planning | 5 | 4 | 5 | 3 | 5 | **22** |
| Independent bakery second-bake planning | 4 | 5 | 3 | 4 | 5 | 21 |
| Boutique inn cancellation and waitlist matching | 4 | 4 | 2 | 4 | 5 | 19 |

### Bicycle workshop pickup planning

Greenwich Cycle Workshop explicitly connects uncollected bicycles with turning away work. Singapore’s Unspokin describes storage as especially scarce in busy periods and asks customers to collect within seven days. The two shop policies establish a concrete failure mode, with prevalence and cost still to be measured. [Greenwich Cycle Workshop](https://www.greenwichcycleworkshop.co.uk/workshop-tc.html) · [Unspokin](https://unspokin.com/pages/store-policy)

Bikebook Workshop supports capacity-limited bookings, job tracking and stage-based messages. Hubtiger supports tracking items ready for collection and managing pickup and delivery. DBRepairs is an open-source repair-ticket and status manager. RackRelay focuses on the shift-level choice of whom to remind when storage and staff outreach are limited. It uses a rack capacity estimate to make that choice reviewable from an exported snapshot. This differentiation reflects the documented features reviewed here. [Bikebook Workshop](https://bikebook.co.uk/workshop) · [Bikebook messaging](https://docs.bikebook.co.uk/en/articles/11313508-how-to-configure-your-messaging) · [Hubtiger](https://www.hubtiger.com/en-gb/blog/how-to-set-up-your-repair-shop-on-hubtigers-repair-software) · [DBRepairs](https://github.com/claudiodb007/DBRepairs)

### Independent bakery second-bake planning

A shop deciding whether to run a second bake balances perishable leftovers against lost sales. ReFED documents pressure to overstock to cover fluctuating foodservice demand. A retail bakery study used production quantity forecasting to address waste. ClearCOGS already delivers daily prep guidance, and DataBakery is a public implementation that forecasts sales across six bakery product groups. A timed second-bake plan with explicit capacity would narrow the idea. Daily sales are observable, but second-bake decisions also need within-day inventory and unmet demand, which ordinary sales data censor when a product sells out. [ReFED](https://refed.org/stakeholders/restaurants-and-foodservice) · [Retail bakery study](https://www.jstage.jst.go.jp/article/jsod/23/1/23_11/_article/-char/en) · [ClearCOGS](https://hs.clearcogs.com/en-us/faq/how-does-clearcogs-deliver-forecasts-to-restaurant-teams) · [DataBakery](https://github.com/HeldDerTierwelt/DataBakery)

### Boutique inn cancellation and waitlist matching

Research using hotel reservation records documents how cancellations distort demand forecasts. A small inn could recover some otherwise empty room nights by matching released inventory with waitlisted requests. The public Hotel Booking Demand datasets contain observed booking outcomes from two properties and can support a time-based cancellation evaluation. Offer responses would still require a simulation. Oracle OPERA Cloud and MyHotelLine already manage waitlists. The open-source OpenStay Planner also addresses room assignment, gaps and waitlist optimization, making this the closest overlap with an existing implementation. [Cancellation study](https://journals.sagepub.com/doi/full/10.1177/1938965519851466) · [Hotel Booking Demand datasets](https://pmc.ncbi.nlm.nih.gov/articles/PMC6297060/) · [Oracle OPERA Cloud](https://docs.oracle.com/en/industries/hospitality/opera-cloud/24.2/ocsuh/t_managing_reservations_waitlist.htm) · [MyHotelLine](https://www.myhotelline.com/faqs?tab=Hotel-PMS) · [OpenStay Planner](https://github.com/wnratt/openstay-planner)

## Data and decision boundaries

The Open Repair Alliance’s public data cover community repair events, item failures and repair outcomes. The workflow needs time-stamped workshop tickets, pickup outcomes, outreach history and capacity snapshots. We chose seeded synthetic records to make those inputs available reproducibly and keep customer information out of the demo. Shop policies motivate the problem. They supply no estimates of pickup probability or reminder response. [Open Repair Alliance](https://openrepair.org/open-data/how-to-use-the-open-repair-alliance-data/)

RackRelay’s regularized logistic model forecasts whether a bike would be collected naturally within the planning window. A hypothetical multiplier on pickup odds supplies the reminder scenario. The congestion calculation combines independent pickup probabilities into a discrete distribution, and the queue is selected greedily within the outreach budget. This assumes independent pickups and a common reminder effect. Weather, events and travel disruptions could move several pickups together. Actual reminder effects can vary by customer, channel and timing.

The chronological synthetic holdout measures forecast quality within the generator, while the policy simulation compares queues under its stated assumptions. Neither estimates the impact of reminders in a real workshop. The CSV export identifies records for staff review. Business impact would require actual occupancy and intake observations and an appropriately designed comparison of outreach policies.
