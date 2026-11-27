# Production Planning — Code & Operational Flow

**Module permission:** `production_planning`  
**API prefix:** `/production/plan`  
**Related:** [production-planning-flow.md](./production-planning-flow.md) · [production-workflow.md](./production-workflow.md) · [job-card-board.md](./job-card-board.md) · [system-end-consume-calendar.md](./system-end-consume-calendar.md)

This document maps **files → functions → runtime behaviour**. Planning does **not** write `prod_entry`.

---

## 1. Operational flow (runtime)

```
Maintain Job Card (authorize)
  → saveJobCardPlan → prod_plan (+ queue_seq / seq)
        ↓
Board / Calendar / Plan Table / Pending
        ↓
Manpower occupy → prod_plan_mp (ss / se snapshot) + prod_plan_mp_log
        ↓
Start / Hold / Complete → prod_plan_log (ts, min, mpdocno)
        ↓
Past calendar paint = log session ∩ MP shift window (ss/se)
Future paint = FIFO remain on open queue
        ↓
Done (Board) = sum of painted session hours → done_min
```

**Status path on a plan line:**

```
pending → planning → running ↔ hold → complete
```

- Hold button → `hold_request` → Pending Accept → action `hold` (same `min`).  
- Complete → `authorize`. No auto `prod_entry`.

---

## 2. Backend map (by file)

### 2.1 Tables (`backend/.../lib/config/tables/plan/`)

| File | Table | Purpose |
|------|-------|---------|
| `plan.table.js` | `prod_plan` | One row per JC × process × machine |
| `planManpower.table.js` | `prod_plan_mp` | Manpower cell + **`ss` / `se`** TIME snapshot |
| `planLog.table.js` | `prod_plan_log` | Board ledger (Start / Hold / Complete / Extend…) |
| `planMpLog.table.js` | `prod_plan_mp_log` | Manpower audit (Calendar Register) |

Migration rename/backfill for clocks: `migrations/v5.2.9/prodPlanMpShiftSnapshot.js`  
(`shift_start` / `sstart` → **`ss`**; `shift_end` / `send` → **`se`**).

### 2.2 Routes — `plan/routes/plan.route.js`

| Method path | Permission | Controller |
|-------------|------------|------------|
| `POST /table` | view | `getPlanningTable` |
| `POST /get` | view | `getPlanningLine` |
| `POST /update` | add / edit / authorize | `updatePlanningLine` |
| `POST /reorder` | edit | `reorderPlanningQueue` |
| `POST /delete` | delete | `deletePlanningLine` |
| `POST /log` | view | `getPlanLog` |
| `POST /mp-log` | view | `getMpLog` |
| `POST /extend` | add / edit | `requestPlanExtend` |
| `POST /extend/pending` | view | `getPendingPlanExtends` |
| `POST /extend/approve` | authorize | `approvePlanExtend` |
| `POST /extend/reject` | authorize | `rejectPlanExtend` |
| `POST /shifts` | view | `getPlanningShifts` |
| `POST /shift-op/get` | view | `getPlanningShiftOp` |
| `POST /shift-op/save` | add | `savePlanningShiftOp` |
| `POST /shift-op/update` | edit | `updatePlanningShiftOp` |
| `POST /shift-op/delete` | delete | `deletePlanningShiftOp` |
| `POST /employees/helper` | view | `getPlanningEmployeesHelper` |

Controller is HTTP-only (`plan.controller.js`). Business logic lives in services.

### 2.3 Services

| File | Key functions | Role |
|------|---------------|------|
| `plan.service.js` | `planTable`, `updateLine`, `reorderQueue`, `attachLoggedHours`, schedule helpers | Board/table payload; status gates; live dates attach |
| `planMp.service.js` | `getOp`, `saveOp`, `updateOp`, `deleteOp`, `mpShift`, `assertPastMpAllowed` | Calendar cells; snapshot **`ss`/`se`** on save; past SA gate |
| `planLog.service.js` | `findCurrentMpDocno`, `safePlanLog`, `attachLogDoneMinutes`, `sessionMinutesForPlanLog`, Register enrich | Ledger write; Done minutes; Hold min paint |
| `planExtend.service.js` | `requestExtend`, `requestHold`, `approve*`, `reject*` | Hold / Extend pending tray |

### 2.4 Models

| File | Key functions | Role |
|------|---------------|------|
| `plan.model.js` | CRUD, `reorderQueue`, status gates, RM wire | `prod_plan` persistence (`seq` ↔ API `queue_seq`) |
| `planManpower.model.js` | `listActiveShiftCodes`, `listShiftOps`, `appendShiftOpSegment`, `toApiRow` | `prod_plan_mp` CRUD; API `{ m,d,s,i,e,n,ss,se }` |
| `planLog.model.js` | insert / list / act windows / session events | `prod_plan_log` + `prod_plan_mp_log` |

### 2.5 Utils

| File | Key functions | Role |
|------|---------------|------|
| `occupancy/planOccupancy.js` | `buildPlanRunSessions`, `hoursPaintedBySession`, `buildAttributedOccupancy`, `snapClocks` | Past = log ∩ **ss/se**; future = FIFO |
| `live-dates/planLiveDates.js` | `applyLiveSystemDates`, `liveSystemEndDate`, `resolveBoardSchedule` | Pl. Dt / System End (`sys_end` = Est. Dt); kinds system · manpower · actual · final |
| `schedule/planSchedule.js` | Start / Complete stage gates | Previous-stage unlock rules |
| `shift/planShiftStats.js` | Shift stats helpers | Calendar / board load numbers |

---

## 3. Frontend map (by file)

Base: `frontend/src/apps/production/modules/job-card-board/`

| File | Role |
|------|------|
| `Page.js` | Board UI; FIFO Start / Hold / Complete / Extend; drag reorder / machine move; Calendar embed; Register tabs |
| `board.js` | FIFO helpers; attribute scope; `minToHours` / `doneHoursFromCard`; remain / paint helpers |
| `JobCardReportCalendar.js` | Calendar grid; past vs future paint; cell open / clear |
| `ShiftOpDrawer.js` | Occupy / edit operators; past SA rules; toast messages |
| `ViewDrawer.js` | Plan-line detail |
| `ExtendPlanDrawer.js` | Extend hours request |
| `ExtendPendingPanel.js` | Accept / Reject Hold & Extend |
| `PlanHistoryRegister.js` | Plan log + Manpower log register (filters, export, copy) |
| `useJobCardBoard.js` | Board data load / refresh |
| `ProductionFilters.js` | Shared filters (Calendar hides Status) |

Helpers:

- `frontend/.../lib/utils/superAdmin.js` → `isProductionSuperAdmin`
- Module access → `useCanAccess("production_planning", …)`

---

## 4. Data contracts (short)

### 4.1 Manpower API row (`prod_plan_mp`)

| Key | DB column | Meaning |
|-----|-----------|---------|
| `m` | `mac` | Machine code |
| `d` | `plandate` | Plan date |
| `s` | `shiftno` | Shift number (1…N) |
| `i` | `docno` | Row id |
| `e` | `emp` | Operator code(s) |
| `n` | `empname` | Operator name(s) |
| `ss` | `ss` | Shift start TIME (snapshot) |
| `se` | `se` | Shift end TIME (snapshot) |

### 4.2 Plan log session paint

| Field | Use |
|-------|-----|
| `action` | `start` → open; `hold` / `complete` → close |
| `ts` | Event time (prefer over `datec`) |
| `min` | Session minutes (painted on MP cells) |
| `mpdocno` | Links to `prod_plan_mp.docno` |
| `plandoc` | Links to `prod_plan.docno` |
| `oaction` | Previous action (Register) |

**Paint rule:** intersection of `[sessionStart, sessionEnd]` with each cell’s **`ss`–`se`** window. Not raw wall-clock alone.

### 4.3 Naming convention (shift clocks on MP)

| Full idea | Column |
|-----------|--------|
| shift start | **`ss`** |
| shift end | **`se`** |
| shift number | **`shiftno`** |

`prod_entry.shift_start` / `shift_end` stay TIMESTAMP on Entry — different product.

---

## 5. Permission & gate summary

| Action | Gate |
|--------|------|
| View Board / Calendar / Table / Pending | `view` |
| Start; Hold / Extend request; occupy MP | `add` (or edit where coded) |
| Reorder; machine move; update operators | `edit` |
| Clear calendar cell | `delete` |
| Complete; Pending Accept / Reject | `authorize` |
| Manpower mutate | **super_admin** all · `calendar_mp_today` today+future · others future only |
| Visible machines | Attribute scope (then permissions apply) |

---

## 6. Smoke checklist

1. Restart backend (runs `prodPlanMpShiftSnapshot` → columns `ss` / `se`).  
2. `SELECT docno, ss, se FROM prod_plan_mp LIMIT 5;`  
3. Occupy a cell → new row has `ss` / `se`.  
4. Start → Hold approve → Register shows minutes; **no** new `prod_entry`.  
5. Board Done ≈ calendar painted hours.  
6. Past cell: non-SA locked; SA can add / clear / update.  
7. First open card only shows Start / Hold / Complete / Extend.

---

## 7. Comment / message standards

- File headers state **tables + responsibility**.  
- User-facing toasts / API `message` strings: short, professional English (permission required, save/update/failed phrasing).  
- Prefer clarifying **why** in comments near gates (past SA, FIFO, paint ∩ shift), not restating the next line of code.
