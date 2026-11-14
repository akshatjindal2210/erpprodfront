# Production Planning — Full Flow (JC → Plan → Manpower → Entry)

Future kaam ke liye: **kis page pe kya**, **formula kahan**, **DB column ka matlab**, **fetch / update / delete** kaise chalta hai.

**Board + Calendar final behaviour (Load Wise, FIFO, logged_hours, cron):** [job-card-board.md](./job-card-board.md)  
**All formulas (Production = Section 3):** [../formula.md](../formula.md)

**Permissions**

| Area | Module |
|------|--------|
| Maintain Job Card | `production_job_card` |
| Board · Calendar · Plan Table · Manpower | `production_planning` |

---

## 1. Big picture (order of life)

```
Engineering
  Machine Master  →  Process / Prime / Item Process Mapping
        ↓
Shortage Accept  →  stub prod_jc (optional)
        ↓
Maintain Job Card  →  process_plan + time estimate
        ↓
saveJobCardPlan → prod_plan rows + cascadePlanSysDates
        ↓
┌─────────────────┬──────────────────┬──────────────────┐
│ Job Card Board  │ Job Card Calendar│ Planning Table   │
│ machine columns │ date × shift     │ row list / edit  │
└────────┬────────┴────────┬─────────┴────────┬─────────┘
         │                 │                  │
         │    prod_plan_manpower (operators)  │
         │                 │                  │
         └────────┬────────┴──────────────────┘
                  ↓
         prod_entry  ←  Hold action  +  shift-end CRON
                  ↓
         logged_hours  →  FIFO remain on Board/Calendar
```

**Status chain (per plan line):**

```
pending → planning → running ↔ hold → complete
```

Jab **ek stage ki saari lines Complete** → next stage `pending` → `planning` (`unlockNextStage`).

---

## 2. Maintain Job Card

### Page / APIs

| What | Where |
|------|--------|
| UI | `frontend/src/apps/production/modules/jc/Page.js` |
| Create | `POST /production/jc/create` |
| Update | `POST /production/jc/update` |
| Approve | `POST /production/jc/approve` |
| BE controller | `backend/.../jc/controllers/jobCard.controller.js` |
| Sync plan | `saveJobCardPlan` → `syncPlanFromJobCard` (`plan.model.js`) |

### process_plan (UI picks)

Har stage:

- `stage_no`, `process_id`, `process_name`
- `machines[]` → `{ machine_id, machine_name, status? }`
- `rm_items[]` → ideally **one wire** `{ itemdcode / rm_item_dcode, qty }`

Save ke baad DB truth = `prod_plan` rows; UI plan often **rebuild** hota hai `buildProcessPlanFromPlanRows` se.

### Time formula (Maintain + Board same math)

**File:** `backend/.../jc/jobCardProductionTime.js`  
**Config:** `jobCard.config.js` → `SHIFT_HOURS = 8`, `MULTI_JC_SPLIT_TIME`

Machine Master se: `cavity`, `maccycletime` (duration), `setup_time` (seconds).

```
cycles        = ceil(qty / cavity)
run_seconds   = cycles × duration
total_seconds = setup_seconds + run_seconds
shifts        = ceil(total_seconds / (SHIFT_HOURS × 3600))   // 8h shifts
est_hours     = round(total_seconds / 3600, 1)
```

Agar `MULTI_JC_SPLIT_TIME` + multi machine → setup/run/qty machine count se divide.

Per plan line API pe: `est_setup_seconds`, `est_run_seconds`, `est_shifts`, `est_hours`  
(`planLineEstimate` / `attachPlanLineEstimates`).

---

## 3. Table: `prod_jc` (Job Card header)

Main fields (practical use):

| Column | Use |
|--------|-----|
| `docno` | Internal JC id |
| `pjobcardno` | Display JC no (`JC-14248`) — links all plan lines |
| `itemdcode` | Prime item |
| `planqty` | Piece qty for time calc |
| `jobcarddt` | JC document / earliest calendar gate for stage 1 |
| `status` / `approved` | Maintain + board visibility |

---

## 4. Table: `prod_plan` (one row = one process × machine)

**DDL:** `backend/.../lib/config/tables/plan/plan.table.js`  
**Model:** `backend/.../plan/models/plan.model.js`

| Column | Meaning | Who writes |
|--------|---------|------------|
| `docno` | Plan **line** PK — Board Start/Hold/Complete / DnD target | Insert on JC save |
| `pjobcardno` | JC link | JC sync |
| `proccode` | Process | JC sync |
| `maccode` | Machine | JC sync · Board drag |
| `stage_no` | 1, 2, … | JC sync |
| `status` | pending / planning / running / hold / complete | Sync · Board actions · unlock |
| `itemdcode` | RM item (wire) on this stage | Sync |
| `qty` | RM required **KG** (not piece qty) | Sync |
| `sys_start` / `sys_end` | System estimate window (cascade) | `cascadePlanSysDates` |
| `mp_start` / `mp_end` | Manpower / drag planned window | Calendar save · reorder · extend |
| `act_start` / `act_end` | Real shop timestamps | First **Running** / first **Complete** |
| audit | created/updated by/at | Always |

**Board “PL. DT”** = display of `COALESCE(mp_start, sys_start)` (with stage gate — never before `sys_start`).  
**Board “EST. DT”** ≈ `COALESCE(mp_end, sys_end)` (plus shift math helpers on FE).

### cascadePlanSysDates (simple rules)

**File:** `plan.model.js` → `cascadePlanSysDates`  
Chalta hai: JC save ke baad + plan list fetch pe (idempotent).

| Stage | sys_start | sys_end |
|-------|-----------|---------|
| **1** | `jobcarddt` | start + est shifts (by shifts/day) |
| **2+** | **previous stage sys_end + 1 day** | start + that stage’s est shifts |

Extra cleanup:

- Stage 2+ pe agar `mp_start` cascaded start se **pehle** hai → `mp_start`/`mp_end` clear (seed bug).
- `mp_end` same din as `mp_start` jab bahut shifts baki → premature end clear.
- Stage 2+ machine pe `plan_date < sys_start` wale **orphan manpower** rows delete.

**Matlab shop floor:** Stage 1 ka maal pehle; Stage 2 uske end ke baad.

### Plan APIs

| Action | API | Notes |
|--------|-----|--------|
| Fetch table/board | `POST /production/plan/table` | Cascade + estimates + `logged_hours` |
| Update line | `POST /production/plan/update` | status, maccode, mp_* |
| Delete line | `POST /production/plan/delete` | May reopen previous stage |
| Reorder column | `POST /production/plan/reorder` | Same-machine mp windows |

---

## 5. Job Card Board

**Page:** `frontend/.../job-card-board/Page.js`  
**Helpers:** `board.js`, `planTable.js` (`mapPlanRowToBoardCard`)

### Fetch

1. `fetchPlanLines()` → `/plan/table`
2. Map row → card: `date`, `estimate_date`, `mp_start`, `mp_end`, `sys_start`, `sys_end`, `est_*`, `logged_hours`, `process_plan`, `stage_no`

### PL. DT display (`CardBody`)

1. Is machine pe manpower se earliest date (`manpowerPlanDateByJc` key = `` `${mac}:${jc}` `` — **JC-wide nahi**).
2. Else card `date` (`mp_start || sys_start`).
3. Kabhi bhi `sys_start` se pehle mat dikhao (Stage 2 gate).

### Actions

| UI | Effect |
|----|--------|
| **Start** | status → `running` (+ `act_start` if first) |
| **Hold** | `running` → `hold` + **prod_entry** slice (`createEntryOnHold`) |
| **Complete** | → `complete` (+ `act_end`); stage done → unlock next |
| **Extend** | `mp_end` +1 shift worth of days |
| Drag same column | Reorder → rewrite `mp_start`/`mp_end` windows |
| Drag other machine | Only Maintain-selected machines for that process (`allowedMachineIdsForCard`) |

**FIFO column:** sirf top open card Start/Hold/Complete; Running pe drag lock.

---

## 6. Job Card Calendar

**UI:** `JobCardReportCalendar.js`  
**Drawer:** `ShiftOpDrawer.js`

### Two data layers

| Layer | Source |
|-------|--------|
| Cards / need hours | `/plan/table` (same as board) |
| Occupied cells | `/plan/shift-op/get` → `prod_plan_manpower` |

**Important:** Cell pe JC tab dikhega jab manpower occupy ho. Sirf `jobcarddt` se auto paint nahi.

### FIFO (`attributeFifoJcToOccupied`)

> **Full formulas + examples + file paths:** [../formula.md](../formula.md) Section 3

1. Machine ke occupied cells date/shift ASC.
2. Queue = plan order (Complete last; PL.DT / JC no).
3. Har cell pe `jcRemainHours = need − logged_hours` consume.
4. Pehla JC remain tak paint; leftover = **waste** by default.
5. Doosra JC usi cell pe tabhi jab **us day+shift** pe `setting_allow` ON aur leftover ≥ `MIN_NEXT_JC_HOURS` (default 1) — **JC-level setting nahi**, no session.
6. **`cell.date < cardPlanStartDate(card)`** → us JC ko mat lagao (Stage 2 pehle nahi).

`cardPlanStartDate` = `sys_start || mp_start || jobcarddt`.

### Waste hours + next JC (calc only — no session / extra table)

```
shiftHrs = Settings shift.hours
remain   = plan need − logged (FIFO JC)
paint    = min(cellLeft, remain, sliceLeft)   // clamp ≤ shiftHrs
wasteHrs = max(0, shiftHrs − sum painted)
```

**Example:** shift 10h, JC-A remain 4h, `setting_allow` ON, JC-B remain 8h  
→ **A=4h + B=6h** same card. OFF → A=4h, waste=6h.

Threshold: `board.js` → `MIN_NEXT_JC_HOURS` (change `0`/`1`/`2` wahan).

### Settings → Shift `setting_allow` (day + shift, not JC)

| Flag on that day/shift | Calendar |
|------|----------|
| **ON** | Naya JC / leftover pe next JC / setup (blue) OK |
| **OFF** | Sirf **continue** existing JC manpower; naya / next JC nahi; setup paint nahi |

### Colours (legend)

- **Blue** — setup · **JC start** (sirf pehli FIFO shift column) · multi JC same shift  
- **Grey** — normal manpower run (usi din ki next shifts bhi)  
- **Waste** — leftover hours strip  
- **Past** — locked history  

> JC start blue = `buildJcFirstPaintCellMap` → pehli `date:shift` cell only. Same day ki 2nd shift grey. 

### Manpower-only cell

Operator book hai, FIFO ne JC assign nahi kiya (jaise Stage 2 start se pehle) → label **Manpower / No JC yet**. Cascade orphan rows delete karta hai.

---

## 7. Table: `prod_plan_manpower`

**DDL:** `planManpower.table.js`  
**Model:** `planManpower.model.js`

| Column | Use |
|--------|-----|
| `id` | Row PK |
| `maccode` | Machine |
| `plan_date` | Calendar day |
| `shift_no` | 1-based index (active shifts order) |
| `emp_code` / `emp_name` | Operator(s) |
| audit | created/updated |

**Hours column nahi** — shift hours Settings se (`netShiftHours`).

### Manpower APIs

| Action | API | Model |
|--------|-----|--------|
| Get cell / range | `POST /plan/shift-op/get` | `getShiftOp` / `listShiftOps` |
| Save (add) | `POST /plan/shift-op/save` | `appendShiftOpSegment` |
| Update ops | `POST /plan/shift-op/update` | `updateShiftOpSegment` |
| Delete | `POST /plan/shift-op/delete` | `deleteShiftOpSegments` |

Compact API shape: `{ m, d, s, i, e, n? }` = mac, date, shift, id, emp_code, emp_name.

### After save → `mp_start` / `mp_end` (ShiftOpDrawer)

| Field | Rule |
|-------|------|
| `mp_start` | Pehla manpower din (start forward mat dhakelo on continue) |
| `mp_end` | **Sirf jab stage hours pure plan** (`remainAfter ≤ 0.05`); warna **null** |
| Gate | Date `< sys_start` → reject |
| Gate | `setting_allow` off + naya JC → reject |

---

## 8. Production Entry (`prod_entry`)

**DDL:** `entry.table.js`  
**Hold write:** `createEntryOnHold` in `plan.model.js`  
**Cron:** `backend/src/jobs/production/prodEntry.cron.js` → `runProdEntryAtShiftEnd`

### Kab insert hota hai

1. **Hold** — Running → Hold (current/last shift + operator).
2. **Shift-end cron** — har minute; jab IST time = shift `end_time`, har manpower cell ke liye entry (duplicate skip).

### Cron hours formula

```
need_hours   = (setup + ceil(qty/cavity)×cycle) / 3600
logged       = sum(existing prod_entry hours for JC)
remain       = need − logged
hours        = min(full_shift_hours, remain)     // last slice partial OK
if remain≈0  → insert only if setting_allow (waste / next JC path)
```

Useful columns: `docdt`, `jc`, `shift`, `shift_start`, `shift_end`, `machine`, `operator*`, `run_proc`, `next_proc`, `cavity`, `cycle`, `prd_qty`, `ok_qty`, `rej_qty`, …

**Board/Calendar `logged_hours`** = non-deleted entries ka sum → FIFO remain isse kam hota hai.

---

## 9. Planning Table View

**Page:** `frontend/.../plan/PlanTablePage.js`  
**Map:** `planTable.js` → `mapRow`

| Column | Field |
|--------|-------|
| Job Card No | `pjobcardno` |
| Prime Item | `prime_item_code` |
| Machine / Process / Stage | masters + `stage_no` |
| Qty | line qty |
| Sys Est Start / End | `sys_start` / `sys_end` |
| MP Plan Start / End | `mp_start` / `mp_end` |
| Actual Start / End | `act_start` / `act_end` |
| Status | badge |
| Created / Updated | audit |

Filter dates = `COALESCE(mp_start, sys_start)`.  
CRUD: view / edit drawer / delete — **Start/Hold/Complete yahan nahi** (Board pe).

---

## 10. Key files (quick index)

### Backend

| File | Role |
|------|------|
| `modules/jc/controllers/jobCard.controller.js` | Maintain JC HTTP |
| `modules/jc/jobCardProductionTime.js` | Time / shifts formula |
| `modules/jc/processPlanStatus.js` | Status enum + plan parse |
| `modules/plan/models/plan.model.js` | sync · cascade · update · reorder · unlock · hold entry |
| `modules/plan/models/planManpower.model.js` | Manpower CRUD · shifts list |
| `modules/plan/controllers/plan.controller*.js` | Plan + shift-op HTTP |
| `lib/config/tables/plan/*.js` | `prod_plan` / manpower DDL |
| `lib/config/tables/entry/entry.table.js` | `prod_entry` DDL |
| `jobs/production/prodEntry.cron.js` | Shift-end insert |

### Frontend

| File | Role |
|------|------|
| `modules/jc/Page.js` | Maintain Job Card |
| `modules/job-card-board/Page.js` | Board + Calendar shell |
| `modules/job-card-board/board.js` | FIFO · dates · actions helpers |
| `modules/job-card-board/JobCardReportCalendar.js` | Calendar grid |
| `modules/job-card-board/ShiftOpDrawer.js` | Manpower occupy |
| `modules/plan/PlanTablePage.js` | Planning table |
| `modules/plan/planTable.js` | API → card/row map |
| `lib/services/plan.js` / `jobCard.js` | Clients |

---

## 11. Mental checklist (bug / future work)

1. **Stage dates** — Stage 2 PL kabhi Stage 1 end se pehle nahi (`cascade` + calendar gate + board PL clamp).  
2. **PL. DT per machine** — `` `${mac}:${jc}` `` manpower map; same JC Stage 1 date Stage 2 pe copy mat karo.  
3. **MP End** — partial plan pe blank; full hours pe last day.  
4. **setting_allow** — naya / next JC vs continue-only.  
5. **Hours source** — Maintain formula = Board `est_*`; remain = need − `logged_hours`.  
6. **Truth tables** — structure `prod_plan`; operators `prod_plan_manpower`; shop log `prod_entry`.  
7. **Board DnD machines** — sirf Maintain-selected machines (Master ki saari same-process M/C nahi).

---

## 12. Related notes

- Older board snapshot: [`job-card-board.md`](./job-card-board.md) (partially outdated — prefer **this** file for current rules).  
- Version notes: `frontend/readme/version-notes/v5.2.4.md`, `v5.2.5.md`.
