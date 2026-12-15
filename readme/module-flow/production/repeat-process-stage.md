# Same process in more than one stage

Some items need one process twice, e.g. **Rolling in Stage 1 and again in Stage 3**. Never twice in the same stage.
Production tells the two apart by **stage + process**, not process only.

See also: [eng-item-process.md](../engineering/eng-item-process.md) · [production-entry.md](./production-entry.md) · [job-card-board.md](./job-card-board.md)

## Setting

| | |
|---|---|
| Where | Settings → App Configuration → Engineering |
| Key | `eng_repeat_mid_process` (default **false**) |
| false | Each process once per plan (old lock) |
| true | A **MID** process (and its machines) can be picked again in another stage of the same Prime / Finish plan |

Always once, even when true: START, END and Connecting processes; a process twice in one stage; a prime process on the finish plan.
The backend checks the same rules on save (`buildStages` in `itemProcess.model.js`).

## DB

| Table | Change |
|---|---|
| `prod_plan` | Unique index `prod_plan_stage_uq` = (jobcard, **stage**, process, machine). Replaces `prod_plan_uq` (no stage). No data change. |
| `prod_entry` | New column `rstage` = stage of the run process (current stage). NULL on old rows. |

Both are applied on backend start. The next stage and the previous stage are worked out from the route, never stored.

## How production uses the stage

| Where | Rule |
|---|---|
| Maintain JC save (`syncPlanFromJobCard`) | One `prod_plan` row per stage + process + machine. Existing rows match by stage first, then by process + machine, so status and start/end times stay when stages are renumbered. |
| Status (`processPlanStatus.js`) | Status key `stage\|process:machine`. Picks without a stage keep the old `process:machine` key. |
| Board (`board.js`) | A card moves only to the machines of **its own stage**. |
| Board machine move (`updatePlanLine`) | The clash check includes the stage. |
| Entry route (`entry.service.js`) | Each step = stage + process. Plan steps keep the JC stage; Connecting / Finish steps continue the numbers. Next process = the next step. |
| Production Entry (`EntryModal.js`) | Run stage comes from the plan line (machine, running line first) and is saved as `rstage`. "Fill from previous entry" takes the step after the previous entry's stage. |
| Complete qty check (`producedQtyForPlanLine`) | Counts only this stage's entries. |
| Route Card tick | Each stage ticks from its own entry. |
| Bin gate (backend + `entryBinLedger.js`) | Input bin must come from the **previous stage**; output bin must be this stage's. |

The last three rules apply **only when the process repeats in that job card**. Other items work by process only, exactly as before, so old entries and renumbered plans are not affected.

## Limits

- A process repeated only inside the finish stages: the bin gate checks the process, not the stage.
- If the setting is turned off after repeat plans were saved, those plans need the repeat removed before they can be edited and saved again. Production keeps running them.

## Test (before setting it to true)

1. Test item: Rolling in Stage 1 and Stage 3. Try different machines, then the same machine.
2. Maintain JC: two lines with separate statuses.
3. Board: the Stage 3 card cannot move to the Stage 1 machine.
4. Production Entry: Stage 1 and Stage 3 each show the right next process.
5. Bin: Stage 3 refuses a Stage 1 bin.
6. Route Card: each stage has its own tick. The Complete qty check counts only that stage's entries.
7. Run the same flow on an **old job card**. Nothing should change.
