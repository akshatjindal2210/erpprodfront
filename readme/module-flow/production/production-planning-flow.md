# Production Planning — Flow

**In scope:** machine queue, manpower calendar, plan status (Start / Hold / Complete / Extend), Done hours from `prod_plan_log`.  
**Out of scope:** Production Entry (`prod_entry`). Planning does not create or drive shop-floor entries.

Related docs:

- [production-planning-code-flow.md](./production-planning-code-flow.md) — file/function map + runtime flow
- [production-workflow.md](./production-workflow.md) — pages, databases, columns
- [job-card-board.md](./job-card-board.md)
- [system-end-consume-calendar.md](./system-end-consume-calendar.md) — System End, Consume, minutes, calendar shift UI
- [migrations v5.2.9](../../../../backend/src/migrations/v5.2.9/5.2.9.md)
- [formula.md](../formula.md)

---

## 1. Purpose

| Planning owns | Planning does not own |
|---------------|------------------------|
| Machine queue (`queue_seq`) | Writing `prod_entry` |
| Manpower cells (`prod_plan_mp`) | OK qty / bins |
| Calendar paint (past = log sessions; future = FIFO) | Replacing Production Entry |
| Board Start / Hold / Complete / Extend | Automatic shop-floor booking |
| Done hours from plan-log paint | |

Plan-line status is for scheduling visibility only. Entry remains a separate module.

---

## 2. Permissions and attributes

**Module:** `production_planning` (Board, Calendar, Plan Table, Manpower, Pending Hold/Extend).  
**Separate module:** Maintain Job Card → `production_job_card`.

Users with type/role `super_admin` receive full module access through `useCanAccess`.

### 2.1 Module flags

| Permission | Board | Calendar / Manpower | Plan Table | Pending + Register (Hold / Extend) |
|------------|-------|---------------------|------------|--------------------------------------|
| **view** | Open page; see cards and columns | See calendar grid | See table | See pending list / Register |
| **add** | Start, Hold request, Extend request (first open card only) | Occupy manpower; waste “+ next JC” | — | Create request; **Edit** pending (with edit/authorize) |
| **edit** | Drag reorder; move machine (Product Master machines) | Open occupied cell; update operators (today / future) | Edit line where allowed | **Edit** pending hours / remark |
| **delete** | — | Clear cell (×) today / future | — | **Delete** pending request (Register) |
| **authorize** | — | — | — | **Accept / Reject** Hold and Extend (Pending + Register) |
| **super_admin** | **Complete** (+ all of the above) | Past MP mutate | — | Same as authorize + full |

Rules:

- Start / Hold / Extend / Complete appear only on the column’s **first open** card (FIFO).
- **Complete** = **Super Admin only** (not authorize). Previous stage must still be Complete for everyone incl. SA.
- Pending / Register Accept / Reject requires **authorize** (or super_admin).
- Register **Edit** / **Delete** only on pending `hold_request` / `extend_request` rows.
- Backend: Complete → SA; machine move → `can_edit`; Start / Hold request → `can_add` or `can_edit`; extend update → add/edit/authorize; extend delete → delete/authorize.

### 2.2 Calendar manpower date gates

Same tables/flow: `prod_plan_mp`, `prod_plan_mp_log`, `prod_plan_log`.

| User | Past | Today (incl. running shift) | Future |
|------|------|-------------------------------|--------|
| Normal (add/edit/delete only) | Locked | Locked | OK |
| Special **`calendar_mp_today`** | Locked | OK | OK |
| **super_admin** | OK | OK | OK |

Past JC paint = `prod_plan_log` Start → Hold/Complete interval only — **not** future FIFO.  

Frontend: `canMutateCalendarMpDate` / `canEditCalendarMpToday`.  
Backend: `assertMpMutateAllowed` → HTTP 403 when date not allowed.

### 2.3 Attribute machine scope (visibility)

Attribute scope answers **which machines the user can see**. It does not replace module permissions.

| Field | Meaning |
|-------|---------|
| `attribute_machine_scope === true` | Scope ON — only machines with matching attributes |
| User `attribute_ids[]` | Attributes on the user |
| Machine `attribute_ids[]` | Attributes on Machine Master |

| Case | Visible machines / cards |
|------|--------------------------|
| Scope OFF / unset | All planning machines |
| Scope ON + matching attributes | Only machines where user ∩ machine attributes overlap |
| Scope ON + user has no attribute ids | None (empty; no full-list leak) |
| Scope ON + machine has no attributes | That machine is hidden |
| **super_admin** | All machines (scope ignored) |

Implementation: `filterMachinesByUserAttributes` / `scopeBoardData` in `board.js`; loaded via `useJobCardBoard`.

### 2.4 How scope + permissions work together

Order of checks:

1. **Attribute scope** → filter machines / cards (what is visible).  
2. **Module flags** → what the user may do on those machines.  
3. **Past super_admin gate** → past manpower mutate only for super_admin.

| On scoped machines, if user has… | They can… |
|----------------------------------|-----------|
| **view** | See Board / Calendar / Table for those machines |
| **add** | Start, Hold request, Extend request, occupy manpower (first open card, stage gates) |
| **edit** | Drag reorder, move machine (Product Master machines), update operators (today / future) |
| **delete** | Clear calendar cell × (today / future; past only if super_admin) |
| **authorize** | **Accept / Reject** Hold and Extend (Pending + Register) |
| **super_admin** | **Complete** + full actions |

Examples:

| Setup | Outcome |
|-------|---------|
| Scope ON (Forging) + view only | Sees Forging machines only; cannot Start / Hold / approve |
| Scope ON + view + **add** | Sees Forging machines; can Start / Hold request / Extend / add manpower |
| Scope ON + view + add + **authorize** | Same as above, plus Pending/Register **Approve / Reject** (not Complete) |
| Scope ON + view + add + edit + delete + authorize | Full Hold/Extend actions on Forging; still no Complete |
| Scope OFF + same flags | Same actions on **all** machines |
| super_admin | All machines + Complete + past manpower edit / delete |

Helpers: `useCanAccess("production_planning", …)`, `isProductionSuperAdmin`, `filterMachinesByUserAttributes`.

---

## 3. Lifecycle

```
Maintain Job Card
  → saveJobCardPlan → prod_plan (+ queue_seq)
        ↓
Board / Calendar / Plan Table   ← production_planning
        ↓
Manpower (prod_plan_mp) + plan_log (Start / Hold / Complete)
        ↓
Done / past calendar paint = log **timestamp** sessions ∩ MP cells (stored `min` = Extend + Activity Log only)
        ↓
(Production Entry — separate; not written from Plan)
```

**Plan-line status:**

```
pending → planning → running ↔ hold → complete
```

- Hold button → `hold_request` → Pending approval → status `hold`.
- Stage N Running / Hold / Complete unlocks the next stage to `planning`.
- Complete requires prior stages Complete. Qty tolerance runs only if Production Entry rows already exist.

---

## 4. Core tables

| Table | Role |
|-------|------|
| `prod_jc` | Job card header |
| `prod_plan` | One row per process × machine (status, `seq`, setup/run min, act_*) |
| `prod_plan_mp` | Manpower cell (date × `shiftno` × machine × operators) + snapshotted `ss` / `se` |
| `prod_plan_log` | Ledger: Start / Hold / Complete / Extend / requests (`ts`, `min`, `mpdocno` → `prod_plan_mp.docno`) |
| `prod_plan_mp_log` | Manpower audit (Calendar Register) |

`sys_start` / `sys_end` are not stored. They are computed on read (`applyLiveSystemDates`).

---

## 5. Board

**UI:** `job-card-board/Page.js`, helpers in `board.js`.

| Topic | Behaviour |
|-------|-----------|
| FIFO actions | First open card only; lower cards hide action buttons |
| Running | Pinned to top until Hold; not reorderable while Running |
| Complete | `queue_seq = 0`; not reorderable |
| PL. DT / EST. DT | Backend `resolveBoardSchedule` → `pl_kind`: system · manpower · actual · final. **Est. Dt = System End** (`sys_end`) |
| Done / Consume | `done_min` (minutes) → screen `formatMinHours` clock (`1.30h` = 1h 30m); math uses `minToHours` |
| Legend | System · Manpower · Actual |

Date source of truth: `plan/utils/live-dates/planLiveDates.js` → `resolveBoardSchedule` / `liveSystemEndDate`.  
Frontend only renders (`cardScheduleDates`). After Actual Start, only Consume shrinks System End (not future MP paint).  
Detail: [system-end-consume-calendar.md](./system-end-consume-calendar.md).

---

## 6. Calendar

**UI:** `JobCardReportCalendar.js`, `ShiftOpDrawer.js`, `calendarColors.config.js`.

| Layer | Source |
|-------|--------|
| Need / queue | `/plan/table` cards |
| Cells | `/plan/shift-op/get` → `prod_plan_mp` (`ss`/`se` = stored shift clocks) |
| Past JC paint | `prod_plan_log` Start → Hold/Complete **`ts` ∩ each MP shift window** (`ss`/`se`); not wall-clock |
| Future paint | FIFO on open queue |
| Manpower mutate | **super_admin** = past+today+future · special `calendar_mp_today` = today+future · others = future only |
| Header | Left: shift code `A` + hours `8h`; right: Shift Master start—end times |
| Today / running | Today = soft mint; **running shift now** = indigo header + underline (body stays today green) |

Super_admin can plan past empty cells like today/future. Others: past locked.  
No shift-end cron: duration is only logged on Start / Hold / Complete.

---

## 7. Start / Hold / Complete (`prod_plan_log`)

| Step | Behaviour |
|------|-----------|
| Start | Anytime (no MP gate). If current day/night `prod_plan_mp` exists → log `mpdocno`; else `mpdocno` null (run = waste until MP booked) |
| Board Start button | First open Planning/Hold; manpower optional |
| Hold request | Confirm popup (amber) → log `hold_request` + session `min` (Start → now; with MP → ∩ paint, without MP → wall-clock) |
| Hold approve | Pending **or Register** → Accept → status Hold; action → `hold`; **no `prod_entry`** |
| Extend request | Extend drawer (violet) → `extend_request`; run_min unchanged until Approve |
| Extend approve | Pending **or Register** → Accept → add hours to `runmin`; action → `extend` |
| Register pending | Edit hours/remark · Approve (Ctrl+A) · Delete pending row |
| Board “On hold” | Live pause from `hold_since` + `hold_count` |
| Register MIN | Ledger `min` shown as `Nm (H.MMh)` clock-style (`90m (1.30h)`); do not overwrite stored `min` on list |
| Complete | SA only; confirm popup (slate) → log `complete`; set `act_end`; renumber open queue |

`ts` = event time. `datec` = row save time. Readers use `COALESCE(ts, datec)`.

---

## 8. Done hours (Consume)

| Layer | Field |
|-------|--------|
| Backend | Sessions painted on manpower → **minutes first** → `done_min`; hours = `min / 60` |
| Frontend | Screen: `formatMinHours` / `minToClockHours` (`.MM` = minutes). Math: `minToHours` / `doneHoursFromCard` |

Planning Done / FIFO remain do **not** use `prod_entry`.

---

## 9. APIs

Prefix: `/production/plan`.

| Area | Endpoint |
|------|----------|
| Board / table | `POST /table` |
| Update status / machine | `POST /update` |
| Reorder | `POST /reorder` |
| Manpower get / save / update / delete | `POST /shift-op/*` |
| Shifts | `POST /shifts` |
| Hold / Extend pending | `POST /extend` · `/extend/pending` · `/extend/approve` · `/extend/reject` · `/extend/update` · `/extend/delete` |

Module permission: `production_planning`.

---

## 10. Key files

| File | Role |
|------|------|
| `plan/utils/live-dates/planLiveDates.js` | Live system dates; System End; Pl / Est kind |
| `plan/utils/occupancy/planOccupancy.js` | Sessions; FIFO paint |
| `plan/services/planLog.service.js` | Log write; Done minutes; Register |
| `plan/services/planMp.service.js` | Manpower; past super_admin gate |
| `plan/services/planExtend.service.js` | Hold / Extend request · approve · edit · delete |
| `plan/models/plan.model.js` | Plan CRUD; queue; no entry write |
| `job-card-board/Page.js` | Board UI; FIFO buttons; confirm tones |
| `job-card-board/board.js` | FIFO helpers; attributes; `minToHours` |
| `job-card-board/ExtendPendingPanel.js` | Pending tray + shared Approve/Edit drawers |
| `job-card-board/PlanHistoryRegister.js` | Register; pending Edit / Approve / Delete |

---

## 11. Smoke checklist

1. Attribute-scoped user sees only tagged machines.  
2. Only the first open card shows Start / Hold / Extend / Complete.  
3. Hold → Pending **or Register** → Accept → status Hold; Register shows Hold + minutes; no new `prod_entry`.  
4. Register: select pending Hold/Extend → Edit hours/remark · Approve · Delete works; other rows keep buttons disabled.  
5. Past calendar cell: non–super-admin view only; super_admin can add / clear / update (same mp + mp_log).  
6. Board / table Done ≈ calendar painted hours (`done_min / 60`).  
7. Pl. Dt colours match legend (system / manpower / actual).
