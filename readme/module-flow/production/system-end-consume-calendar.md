# System End · Consume Hours · Calendar Shift UI

**Module:** `production_planning`  
**Related:** [production-planning-flow.md](./production-planning-flow.md) · [job-card-board.md](./job-card-board.md) · [production-planning-code-flow.md](./production-planning-code-flow.md)

---

## 1. Minutes vs hours (one rule)

| Layer | Rule |
|-------|------|
| **DB / ledger** | `prod_plan_log.min`, API `done_min` = **minutes** (2 decimals) |
| **Math hours** | `minToHours` = minutes ÷ 60 (true decimal, e.g. 110m → 1.83) — remain / System End only |
| **Screen hours** | `minToClockHours` / `formatMinHours` — fraction = **minutes** (0–59): `90m → 1.30h`, `110m → 1.50h`, `10m → 0.10h` |
| **Activity Log** | `90m (1.30h)`; does **not** overwrite DB `min` on list |

---

## 2. System End (= board Est. Dt)

**Source of truth (BE only):** `plan/utils/live-dates/planLiveDates.js`

| Function | Role |
|----------|------|
| `applyLiveSystemDates` | Pack machine queue → `sys_start` / packed span from `est_shifts` |
| `liveSystemEndDate` | Live **System End** from remaining hours |
| `resolveBoardSchedule` / `applyBoardSchedule` | `pl_dt` · `sys_end` · `est_dt` (= `sys_end`) · `pl_kind` |
| Occupancy `sched_by_jc` | Board overlay with MP window + booked hours |

**FE:** display only (`Page.js` `cardScheduleDates`, View drawer `detail.sys_end`).  
View: `planService.getById(docno)` — **no** MP forward from FE.

### Day average

`Machine.day_min × plan_pct` → `plan_day_hrs` (e.g. 600 min × 80% = **8h/day**).  
`est_shifts` = `ceil(est_hours / plan_day_hrs)` = **calendar days** (not Shift Master count).

### Three System End cases

| Case | Condition | Behaviour |
|------|-----------|-----------|
| **1** | No MP, no Actual Start | Machine **dayAvg** (e.g. 8h) / `est_shifts` from System start — e.g. 5 days. OK as-is. |
| **2** | MP planned | Pl from **MP start**. Walk **`by_day`** (day3 A+B = 16h, day4 A = 8h). Planned hours reduce pending; **leftover** after last MP day → dayAvg → System End. |
| **3** | Actual Start, **no** MP | Act. St. shows; run time = **waste** until MP. System End **slides from today** + remain/dayAvg (keeps moving if MP never booked). When MP added → Consume on shifts + case 2 capacity. |

Done cover = **Consume only** (`done_min`). After Start, only **today→future** MP days count as capacity (past via Consume).

**Calendar window:** Board/Calendar may show Week only, but System End loads **prefix + visible + suffix** MP (full planned week/month ahead), so 1 week / 1 month manpower still paces EST. DT.

**Board `/table`:** also loads MP `by_day` (machines → +120d) into `applyBoardSchedule`, so EST. DT on the card minus planned MP hours even before Calendar occupancy refresh.

### `pl_kind` (board labels)

| Kind | Pl. Dt | Est. Dt / System End |
|------|--------|----------------------|
| `system` | `sys_start` | live System End |
| `manpower` | MP start | live System End |
| `actual` | `act_start` | live System End |
| `final` | `act_start` | `act_end` |

---

## 3. Consume hours

**What it is:** time from **Start → Hold/Complete** sessions built from **timestamps only**, clipped to manpower shift windows (`prod_plan_mp` `ss`/`se`). Hold → next Start gap is **not** counted. Stored `prod_plan_log.min` is **not** used for Consume / past / calendar totals (Extend + Activity Log only).

| Piece | Behaviour |
|-------|-----------|
| Sessions | `buildPlanRunSessions` from Start/Hold/Complete **`ts`** (open Start → **now**; null `ts` skipped) |
| Attach | `attachLogDoneMinutes` → paint sessions ∩ MP → **`done_min`** (minutes first) |
| No MP / no overlap | Wall-clock `end_ts − start_ts` so Consume ≠ 0 |
| Hold ledger write | `sessionMinutesForPlanLog` still stores session minutes for Activity Log |
| Activity Log | Prefer stored `prod_plan_log.min`; live recompute only if `min` missing |
| Board / View | `doneHoursFromCard` / Consume Hours from API `done_min` |

**Simple example:** Start 10:00 → Hold 11:00 → Start 12:00 → Complete 12:30, MP 09:00–17:00 → Consume **1h 30m** (= 90 min).  
Start without MP → wall-clock Consume; calendar cell paint appears after MP is booked.

---

## 4. Start without manpower

- Start is **allowed anytime** (no MP gate).
- If current shift has `prod_plan_mp` → log links `mpdocno`.
- If not → `mpdocno` null; run time is **waste** until MP is booked.

---

## 5. Calendar shift header UI

**File:** `JobCardReportCalendar.js` · colors: `calendarColors.config.js`

### Header layout (same compact height)

```
A                 08:30—17:00
8h
```

- **Left:** `A` (shift code) + `8h` under it (unchanged sizes: 8px / 7px)
- **Right:** start—end clocks from Shift Master (`start_time` / `end_time`)

### Colors

| State | Look |
|-------|------|
| **Today** (all shifts that day) | Soft mint header · dark green body |
| **Running shift now** (clock inside start–end) | Soft **indigo** header + indigo underline; body stays today green |
| Other days | Default soft / holiday red |

Overnight shifts: `start > end` → window crosses midnight.

---

## 6. Key files

| File | Role |
|------|------|
| `backend/.../live-dates/planLiveDates.js` | Pack + System End + board schedule |
| `backend/.../occupancy/planOccupancy.js` | FIFO paint; `mp_by_jc`; `sched_by_jc` |
| `backend/.../planLog.service.js` | Log write; Done minutes; Register `min` |
| `backend/.../plan.service.js` | `/table`, `/get` — estimates, done, schedule |
| `frontend/.../board.js` | `minToClockHours` / `formatMinHours` (UI); `minToHours` / `doneHoursFromCard` (math) |
| `frontend/.../Page.js` | Board cards; `cardScheduleDates` |
| `frontend/.../ViewDrawer.js` | View System End from BE |
| `frontend/.../PlanHistoryRegister.js` | Activity Log `Nm (Xh)` |
| `frontend/.../JobCardReportCalendar.js` | Shift times + today / running colors |
| `frontend/.../calendarColors.config.js` | `today` / `live` palette |

---

## 7. Go-live smoke

1. **Board** — Running JC, 6 shifts, no consume → Est. Dt = act_start + 5 days (MP paint must not shorten).  
2. **Consume** — after Hold with MP → Consume hours rise; System End can shrink.  
3. **Planning + MP** — Pl. Dt = MP start; System End from remaining after booked hours.  
4. **Activity Log** — Hold `min` matches DB; `10m (0.10h)`, `90m (1.30h)`.  
5. **Calendar** — header `A`/`8h` + times; today mint; running shift indigo header.  
6. **View** — System End from `getById` only (no FE date math).
