# ERP formulas (single file)

One place for important business calculation formulas across apps.  
Format: **formula → file path → example**.

**Module-flow home:** [README.md](./README.md)  
**Related flow docs:** [INVENTORY-AUDIT.md](./INVENTORY-AUDIT.md) · [production-planning-flow.md](./production/production-planning-flow.md)

---

## Contents

| Section | Topic |
|---------|--------|
| 1 | Settings — net shift hours |
| 2 | IMS — packing limit, auto deviation, stickers, forwarding |
| 3 | Production — JC time, FIFO/waste, entry qty, RM KG, cron |
| 4 | RM Store — coil split, issue FIFO, IPR, shared KG |
| 5 | HRMS — attendance |
| 6 | Task — CL Score % + open-task compile |
| 7 | Inventory audit score (IMS + RM) |
| 8 | Quick reference — what to edit |

---

## 1. Settings — net shift hours

Used by Production calendar, manpower FIFO, and shift-end cron.

**File:** `backend/src/apps/core/lib/utils/shift/shiftHours.util.js` → `netShiftHours`

```
mins   = end − start   (+ 24h if overnight)
mins  −= 30 if lunch
hours  = max(0.5, round(mins / 60, 1))
```

**Example:** 08:00–18:00, lunch on → 600 − 30 = 570 min → **9.5h**.

---

## 2. IMS

### 2.1 Monthly packing limit (shortage-based)

**File:** `backend/src/apps/ims/lib/utils/inventory/monthlyPackingLimit.js` → `evaluateMonthlyPackingLimit`  
**Config:** IMS app config → shortage qty tolerance %

```
schedule_balance = max(0, schedule_qty − dispatch_qty)
base             = shortage qty where status IN (1 Approved, 4 Accepted) for item + month
tolerance        = floor(base × tolerance%)
allowed          = base + tolerance
projected        = month_packing_used + current_packing
excess           = max(0, projected − allowed)
ok               = projected ≤ allowed
```

Rejected (2) and Cancelled (3) are excluded. Helper: `shortageApprovedQtySql` in `shortageStatus.js`.

**Example:** shortage `1000`, tol `10%` → allowed `1100`. Used `900` + pack `250` → excess `50`.

### 2.2 Auto packing deviation

**File:** `backend/.../shortage/controllers/shortage.controller.js` → `autoPackingDeviation`  
**API:** `POST .../shortage/auto-packing-deviation`  
**FE:** `frontend/.../ims/lib/config/endpoints.js` → `AUTO_PACKING_DEVIATION`

```
excess = ceil(excess_qty)
check  = FG_stock + current_packing − schedule_balance

Create Deviation when:
  excess ≥ 1  AND  (item Max unset OR check ≤ Max)
```

**Example:** excess `50`, FG `200`, packing `250`, schedule bal `400` → check `50`. Max `100` → create `+50`; Max `40` → skip.

Manual path: `POST .../shortage/packing-deviation` (same limit math).

### 2.3 Packing sticker / box breakdown

**File:** `backend/src/apps/ims/modules/box/controllers/box.controller.js`

```
full_boxes    = floor(total_qty / qty_per_box)
loose_qty     = total_qty % qty_per_box
total_stickers = full_boxes + (loose_qty > 0 ? 1 : 0)
```

**Example:** total `1050`, qty/box `100` → full `10`, loose `50`, stickers `11`.

### 2.4 Forwarding over-dispatch tolerance

**File:** `backend/.../forwarding-note/utils/items/forwardingNoteItemsWrite.js`  
**Config:** IMS → forwarding over-dispatch tolerance %

```
balance        = schedule − already_dispatched
maxExtra       = floor(schedule × tolerance%)     // when % > 0
toleranceCap   = balance + maxExtra
maxAllowedQty  = max(toleranceCap, standardFifoCapAtBalance)
```

`% = 0` / unset → previous FIFO full-box overshoot behaviour.  
FIFO pick of whole boxes: `forwardingAvailableStock.js` → `calculateFifoBoxes`.

---

## 3. Production

**Flow:** [production-planning-flow.md](./production/production-planning-flow.md)

### 3.1 JC / plan estimated time

**File:** `backend/.../jc/jobCardProductionTime.js`  
**Config:** `jobCard.config.js` → `SHIFT_HOURS`, `MULTI_JC_SPLIT_TIME`

```
cycles        = ceil(qty / cavity)
run_seconds   = cycles × maccycletime
total_seconds = setup_seconds + run_seconds
est_hours     = round(total_seconds / 3600, 1)
est_shifts    = ceil(total_seconds / (SHIFT_HOURS × 3600))
```

**Multi-JC split** (`MULTI_JC_SPLIT_TIME` + `multi_jc` + 2+ machines):  
setup / run / qty / cycles ÷ machine count (`applyMultiJcSplit`).

**Inverse (hours → qty):** `qtyFromSlotHours`

```
cycles = floor(hours × 3600 / maccycletime)
qty    = cycles × cavity
```

**Example:** qty `1000`, cavity `4`, cycle `30s`, setup `3600s` → est ≈ `3.1h`.

### 3.2 Board need / remain hours

**File:** `frontend/.../job-card-board/board.js`

```
jcNeedHours   = (est_setup + est_run) / 3600   // else est_hours / est_shifts×SHIFT_HOURS
jcRemainHours = max(0, need − logged_hours)
```

`logged_hours` = sum of non-deleted `prod_entry` hours.

### 3.3 Calendar FIFO + waste + next JC

**File:** `board.js` → `attributeFifoJcToOccupied`  
**Threshold:** `MIN_NEXT_JC_HOURS` (`0` / `1` / `2`) — change in `board.js` only  
**UI / gates:** `JobCardReportCalendar.js`, `ShiftOpDrawer.js`

No session / no extra table. Manpower = `prod_plan_manpower` (mac + date + shift). JC paint is live.

```
shiftHrs = Settings shift.hours   (from netShiftHours)
paint    = min(sliceLeft, remain, cellLeft)
wasteHrs = max(0, shiftHrs − sum painted)

Next JC on leftover (day+shift only, never JC-level):
  1) current JC remain ≈ 0 mid-cell
  2) this date+shift has setting_allow ON (+ active_days)
  3) leftover ≥ MIN_NEXT_JC_HOURS   // default 1
```

| `MIN_NEXT_JC_HOURS` | Meaning |
|--------------------|---------|
| `0` | Any leftover ≳ 0.05h |
| `1` | Default — skip float crumbs |
| `2` | Only if leftover ≥ 2h |

**Examples**

- Allow OFF, A remain 4h / shift 10h → A=4h, waste=6h  
- Allow ON, A 4h + B need 8h → A=4h + B=6h same cell  
- 07/11: remain 7.9h, leftover ≥ 1 → A=7.9h + next≈2.1h (sum 10)

Multi-JC UI always shows item / hours / ops / qty on every slice.

### 3.4 Production entry qty cascade

**File:** `frontend/.../production-entry/EntryModal.js` → `applyQty`, `breakdownSec`  
**Backend normalize:** `backend/.../entry/models/entry.model.js`

```
target  = floor((shift.hours × 3600) / cycle) × cavity
produce = clamp(prd_qty, 0 … target)
reject  = clamp(rej_qty, 0 … produce)
loose   = target − produce
ok      = produce − reject

breakdown_sec = (loose / cavity) × cycle    // lost time for shortfall
```

**Example:** 8h, cycle 30s, cavity 4 → target `3840`. Produce `3810` → loose `30`.  
Loose `30`, cavity `150`, cycle `60` → breakdown `12s`.

### 3.5 Shift-end cron entry hours — removed

Auto `prod_entry` at shift end is gone. Planning hours use `prod_plan_log` sessions (Start → Hold/Complete) painted on `prod_plan_mp` cells.

### 3.6 RM required KG (also RM Store / shortage / tooling)

**File:** `backend/.../jc/jobCard.config.js` → `issueQtyKg` / `ISSUE_QTY_EXTRA_PCT` (default **10**)

```
required_kg = (gweight × qty) × (1 + ISSUE_QTY_EXTRA_PCT/100)
```

Used by: Maintain JC, plan model, `primeItemShortage.js`, RM `erpItems.js`, tooling.

### Persistence (calendar)

| Data | Stored? |
|------|---------|
| Operator mac+date+shift | Yes — `prod_plan_manpower` |
| JC on calendar cell | No — live FIFO |
| Waste / next-JC intent | No session — day/shift `setting_allow` + remain |
| Hours done | Yes — `prod_entry` → `logged_hours` |

---

## 4. RM Store

### 4.1 Coil qty split (MRN / stock adjustment stickers)

**File:** `backend/src/apps/rmstore/lib/utils/coilQtySplit.js`  
**FE mirror:** `frontend/.../rmstore/lib/helpers/coilUid.js`  
**Constant:** `COIL_QTY_DIFF = { min: 4, max: 10 }`

```
EqualSplit:  base = floor(total / n); remainder +1 on first coils
autoSplit:   start from equal; neighbor gaps stay in 4…10 kg; sum always = total
             when total ≥ n → every coil qty ≥ 1
```

### 4.2 Issue request coil FIFO

**Files:** `issueRequestCoilReserve.js` · FE `IssueRequestModal.js` → `pickCoilsFifo`

```
Take whole coils in FIFO order until pickedQty ≥ target
(may overshoot one coil; dispatch typed qty capped separately)
```

### 4.3 IPR consume qty

**File:** `backend/.../rmstore/modules/coil/models/coil.model.js` → `deriveIprLineQtys`

```
if consume missing: consumed = original − remaining
```

### 4.4 Shared KG + coil audit

- KG: Production `issueQtyKg` via `erpItems.js` (see **Section 3.6**)  
- Audit score: same as **Section 7** (coil UIDs)  
- Shortage / packing deviation: **IMS only** (Section 2)

---

## 5. HRMS — attendance

**Change math only here:** `backend/src/apps/hrms/lib/attendanceCommon.js` → `computeAttendanceDerived`  
FE display: `frontend/src/apps/hrms/lib/attendanceUtils.js` · Live: `POST /hrms/attendance/calc`

```
total_minutes = In → Out
lunch         = 30 min if total ≥ 240
worked        = total − lunch
normal        = min(worked, default − lunch)

OT (full day):
  late = Out − default_out
  late ≤ buffer → OT = 0, Adjust = late
  late > buffer → OT = late, Adjust = 0

OT (half day): OT = max(0, worked − HD_normal)   // no buffer
```

Buffer = Settings → HRMS → `hrms_overtime_buffer_minutes` (default 30).  
Night: first punch ≥ `17:00` → Shift B; missing Out → next-day `08:00`.  
Shift B **default_out** always next calendar day (so day-pattern master 08:30–17:00 does not make OT = next-morning Out − same-day 17:00).  
Normal uses **clock span** of default In→Out (not timestamp distance).  
Full examples A/B/C/D: header of `attendanceCommon.js`.

---

## 6. Task — CL Report Score %

**File:** `backend/.../reports/helpers/reportScore.helper.js` → `REPORT_SCORE_FORMULAS`  
**UI:** `frontend/.../cl-task/report/ScoreFormulaPanel.js`

```
Person day %    = Σ(task_day% × weightage) ÷ Σ(weightage)   // missing = 0%
Day header %    = avg of users’ person day % that day
Person period % = avg of person day % over counted days
                  (skip holidays / Sunday rules)
Score % (card)  = avg of person period %

No-verify / scoring-off completed = 100%
Verified task                     = (rating ÷ 10) × 100%
```

**Example:** 80%×2 + 100%×1 → `(160+100)/3 = 86.7%`

### Open-task compile

**File:** `backend/.../reports/controllers/reportPanel.controller.js` → `openCompileScore`

```
avg      = mean(attempt scores)          // exclude awaiting/rejected
adjusted = max(1, round(avg − reject_count × 0.5, 1))
```

---

## 7. Inventory audit score (IMS + RM)

**Full design:** [INVENTORY-AUDIT.md](./INVENTORY-AUDIT.md)

```
matched = expected − missing.length
net     = max(0, matched − extra)
score%  = round((net / expected) × 100, 2)
```

**Example:** expected `80`, matched `40`, extra `10` → net `30` → **37.5%**

---

## 8. Quick reference — what to edit

| Change this | Edit this file |
|-------------|----------------|
| Shift net hours / lunch deduct | `shiftHours.util.js` → `netShiftHours` |
| Packing / auto deviation | `monthlyPackingLimit.js` + `autoPackingDeviation` |
| Shortage / forwarding tolerance % | IMS app config |
| Packing sticker box math | `box.controller.js` |
| JC estimated hours / multi-JC split | `jobCardProductionTime.js` + `MULTI_JC_SPLIT_TIME` |
| Calendar next JC leftover | `board.js` → `MIN_NEXT_JC_HOURS` |
| Entry target / loose / ok | `EntryModal.js` → `applyQty` |
| RM required KG % | `jobCard.config.js` → `ISSUE_QTY_EXTRA_PCT` |
| Coil qty neighbor gap | `coilQtySplit.js` → `COIL_QTY_DIFF` |
| Attendance OT / lunch / night | `attendanceCommon.js` |
| CL Score % | `reportScore.helper.js` |
| Open-task −0.5 / reject | `reportPanel.controller.js` → `openCompileScore` |
| Audit score % | IMS/RM `audit.model.js` |
