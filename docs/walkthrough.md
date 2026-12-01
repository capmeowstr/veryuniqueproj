# Walk through a workshop shift

Open the demo and choose **Load sample**. It fills the planner with 13 fictional completed jobs using 16 rack slots. By default the shop has 24 slots, with 7 in use outside the ready queue. Eight one-slot drop-offs are scheduled after the cutoff and the staff limit is four follow-ups.

| Sample setting | Value |
| --- | ---: |
| Reminder odds multiplier | 1.9× |
| Contribution per accepted drop-off | S$48.00 |
| Cost per follow-up | S$1.50 |

The on-screen decision is computed from those settings.

| Scenario | Expected blocked drop-offs | Chance any are blocked | Net contribution vs. no added follow-ups |
| --- | ---: | ---: | ---: |
| No new follow-ups | 2.58 | 84.1% | S$0.00 |
| All four under the assumed reminder effect | 1.90 | 70.6% | S$26.37 |
| Same four with the weaker 1.45× effect | 2.20 | 77.1% | S$12.15 |
| Same four with zero effect | 2.58 | 84.1% | −S$6.00 |
| First ticket removed by staff, under the assumed effect | 2.09 | 75.1% | S$18.69 |

The initial queue begins with **RR-624** (Forest cargo bike). It takes two slots, and the estimated pickup probability moves from 21.6% to 34.4% under the 1.9× odds assumption. The queue also includes RR-636, RR-643 and RR-633. Expand **Other ready tickets** to see why RR-635 is excluded (already agreed), RR-638 is excluded (permission) and RR-639 is excluded (recent follow-up).

To fit a shorter staff shift, uncheck **RR-624** and select **Export contact list**. The file contains:

```csv
"ticket","bike","slots","ready_days","action"
"RR-636","Black e-bike","2","6","Confirm collection before intake cutoff"
"RR-643","Orange tandem","2","12","Confirm collection before intake cutoff"
"RR-633","Teal city bike","1","1","Confirm collection before intake cutoff"
```

Before outreach, look up each ticket in the shop system and check current contact permission and status. If a customer confirms a pickup after the snapshot, refresh the CSV and rebuild the plan. The app’s export is a reviewable worklist.

To check the import flow, select **Download CSV template**, then select that CSV through **Import CSV**. Build the plan with the same settings and compare the result. Editing a shift input clears the prior queue until you build again. An invalid CSV clears the previous snapshot so old recommendations cannot be exported as if they came from the latest file.

All estimates here are calculations on the committed sample; these repairs and outcomes are fictional.
