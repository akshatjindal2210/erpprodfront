# Sequence & Manpower — Process Filter and Machine Move

**Pages:** Production → Production Planning → **Sequence** (Board) and **Manpower** (Calendar)  
**Related:** [job-card-board.md](./job-card-board.md) · [production-planning-flow.md](./production-planning-flow.md) · [production-planning-code-flow.md](./production-planning-code-flow.md)

This document covers three behaviours:

1. Which processes appear in the **Process** filter.
2. Which machines are shown after a process is selected (**All machines / Load only**).
3. How a job card is moved from one machine to another on Sequence.

---

## 1. Process filter options

The Process dropdown lists only processes that are connected to at least one **active** machine in Engineering → Machine Master. This matches the processes seen when Machine Master is exported with its default Active view.

| Case | Shown in filter |
|------|-----------------|
| Process has an active machine | Yes |
| Machine or process is pending authorization, but the machine is active | Yes |
| All machines of the process are inactive | No |
| Process has no machine (for example BZP) | No |

### Flow

```text
Page.js
  └─ loadProcessFilterOptions(MODULE)            board.js
       ├─ POST process-master/helper  { filters: { approved: true } }   → all approved processes
       └─ POST process-master/helper  { machine_linked: true }          → processes on active machines
            └─ findMachineLinkedProcesses()      processMaster.model.js
  ├─ processOptions        → names for Calendar rows and export
  └─ processFilterOptions  → Process dropdown (Board, Calendar, Register)
```

`processFilterOptions` is the machine-linked processes plus the processes of the machines loaded on the page. The second part is also the fallback if the `machine_linked` request fails or the backend is older.

### Notes

- The **Machine** dropdown and the machines shown on each page are unchanged. They still use approved and active machines, limited by the user's machine attributes.
- The Process options are not limited by user attributes, so every user sees the same list.
- A process whose machines are all pending authorization appears in the list, but selecting it shows no machines until one is authorized.
- If an old link has a hidden process in `?process=`, that process stays in the list until it is cleared.

---

## 2. All machines / Load only

After a process is selected, a switch appears next to the active Process chip.

| Option | Machines shown |
|--------|----------------|
| **All machines** (default) | Every machine of the selected process, including idle ones |
| **Load only** | Only machines that have a job card for the selected process |

Example: selecting **Rolling** shows R-1 to R-9 in All machines. Load only shows just **R-6-M12**, where JC-14407 is planned.

### Flow

```text
ProductionFilters.js   switch writes ?load_only=1 to the URL
Page.js                reads loadOnly from useProductionFilterIds()
  ├─ processMachineIds = machineIdsForProcesses(cards, processIds, loadOnly ? [] : machines)
  │    └─ Sequence columns = these machines ∩ Machine filter
  └─ calMachines = loadOnly ? machines in processMachineIds : machines
       └─ Manpower grid, summary strip and export
```

- Both options respect the user's machine attributes and the Machine filter.
- The choice is stored in the URL like the other filters. A refresh keeps it, and opening the other page starts on All machines.
- The switch is only on Sequence and Manpower. The Planning Table does not show it.

---

## 3. Moving a job card to another machine

On Sequence, a job card can be dragged to another machine that is set in **Product Master** for that item's stage and process.

### Example

JC-14407 (item MS040), Stage 2 Rolling, is on **R-6-M12**.  
Product Master for MS040 has R-6-M12, R-5-M8 and R-9-M6 under Stage 2 Rolling.

| Drop on | Result |
|---------|--------|
| R-5-M8 or R-9-M6 | Moves |
| R-1-M4 | Blocked, and the message lists R-5 and R-9 |

### Flow

```text
POST /plan/table  { include_process_plans: true }
  └─ listPlanningTableRows → loadProductStages → slimProcessPlan   plan.service.js
       process_plans[JC] = [{ stage_no, process_id, machines, move_machines }]

Drag start
  └─ allowedMachineIdsForCard(card, machines)                     board.js
       allowed columns → green outline, other columns → faded

Drop on another machine   onBoardDragEnd                          Page.js
  ├─ canMoveCardToMachine() is false → info message, no change
  ├─ updatePlanLineMachine() → POST /plan/update { maccode }
  │    └─ updatePlanLine()                                        plan.model.js
  ├─ planService.reorder() → queue position on the new machine
  └─ reload board with updated dates
```

### Rules

- Edit permission is required.
- A **Running** card must be put on Hold first. A **Complete** card cannot move.
- Machines are matched by both `stage_no` and `process_id`, so a repeated process in another stage uses its own machines.
- A machine that already has another split card of the same JC and stage is not allowed.
- If Product Master returns no machines for that stage, the earlier rule applies: only the machines already on that JC stage, or any machine of the process when the card has none.

### What is saved

| Field | Change |
|-------|--------|
| `prod_plan.maccode` | New machine |
| `prod_plan.setupmin`, `runmin` | Recalculated with the new machine's speed and setup time |
| Approved Extend time | Kept on top of the new run time |
| `prod_plan.seq` | Position where the card was dropped |
| `prod_plan_log` | `machine` and `reorder` entries |

Done hours and produced quantity stay with the job card. Production Entry lists the JC on the new machine once it is Running there.

---

## 4. Key files

| Area | File |
|------|------|
| Board + Calendar page | `frontend/src/apps/production/modules/job-card-board/Page.js` |
| Filter and move helpers | `frontend/src/apps/production/modules/job-card-board/board.js` |
| Filter bar + switch | `frontend/src/apps/production/modules/job-card-board/ProductionFilters.js` |
| Machine-linked processes | `backend/src/apps/engineering/modules/process-master/` |
| `move_machines` in plan list | `backend/src/apps/production/modules/plan/services/plan.service.js` |
| Saving a machine move | `backend/src/apps/production/modules/plan/models/plan.model.js` |

---

## 5. Checks after deployment

1. Deploy the backend first, then the frontend.
2. Compare the Process filter with the active machines in Machine Master.
3. Select one process and switch between All machines and Load only on both pages.
4. Drag a Planning card and confirm that only its Product Master machines are highlighted.
