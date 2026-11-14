# Job Card Board & Calendar — Final Flow

**Module:** `production_planning`  
**Routes:** Board + Calendar under Production → Production Planning  
**Related:** [production-planning-flow.md](./production-planning-flow.md) · [production-entry.md](./production-entry.md) · [formula.md](../formula.md)

This document is the **current source of truth** for Board and Calendar behaviour (including Load Wise, FIFO, manpower, and how `prod_entry` affects remain hours).

---

## 1. What each view means

| View | What you see | What it is for |
|------|----------------|----------------|
| **Board** | One column per machine; job-card (plan-line) cards stacked | Shop-floor queue: Start / Hold / Complete, drag reorder / move |
| **Calendar** | Machine rows × date × shift cells | Manpower assign + live FIFO paint of which JC owns each shift |
| **Load Wise** (Board only) | Same Board, columns sorted by load | Highest plan hours / JC count first |

**Important:** The same JC number can appear on **several machines** (Stage 1, Stage 2, Stage 3). That is correct — each column is one **plan line** (machine + stage), not a duplicate bug.

| Status on Board | Meaning |
|-----------------|--------|
| **Running / Planning / Hold** | This stage is open on that machine |
| **Pending** | Later stage — unlocked only after the previous stage is Complete |

---

## 2. End-to-end order

```
Engineering (Machine / Process / Prime)
        ↓
Maintain Job Card → authorize → prod_plan lines (per stage × machine)
        ↓
Board  →  Start / Hold / Complete  (status on that plan line)
        ↓
Calendar → assign manpower (prod_plan_manpower: machine + date + shift)
        ↓
FIFO paints JC onto manpower cells (client-side; no extra table)
        ↓
prod_entry  ←  Hold action  +  shift-end cron (System)
        ↓
logged_hours (per machine) reduce remain → Board / Calendar / Manpower drawer
```

---

## 3. Board — final rules

### Columns

- One column per machine (attribute-scoped users only see allowed machines).
- Cards in a column = plan lines for that `maccode`, board FIFO order.

### Modes (toolbar)

| Mode | Behaviour |
|------|-----------|
| **Comfort** | Default machine order, wide columns |
| **Quick** | Default machine order, compact columns |
| **Load Wise** | Sort columns by load: **hours ↓**, then **JC count ↓**, then **shifts ↓** |

Choice is stored in `localStorage` (`production.jobCardBoard.mode`).

### FIFO actions

- Only the **first open** card in a machine column can **Start** (unless rules allow after Hold).
- **Running** locks reorder in that column until Hold.
- Drag to another machine only within the card’s process machines.

### Load numbers on a column header

`N JC · S (Hh)` = sum of **estimated** shifts/hours for plan lines on that machine (full need), not only what is visible in the current week.

---

## 4. Calendar — final rules

### Cells

- A cell exists when **manpower** is saved for `machine + date + shift`.
- Empty cell → **+** to open Update Manpower (add operators).
- Occupied cell → operators + **FIFO-attributed** JC (or “Manpower · No JC yet”).

### FIFO paint (same idea as Board queue)

For each machine, walk manpower cells in date/shift order:

1. Take the first plan-line JC on that machine that still has **remain hours**.
2. Fill `min(shift hours, remain)` into the cell.
3. If remain hits ~0 mid-cell and that shift has **setting_allow** → leftover can take the **next** JC; else show **WASTE + next**.
4. If no JC remain left for later cells → **Manpower · No JC yet** (operators booked, waiting for next JC / waste fill).

**Remain (per plan line / machine):**

```text
remain = max(0, est_hours − logged_hours_on_this_machine − manpower_already_painted)
```

### Machine sidebar label

```text
N JC · plan Xh · left Yh
```

| Part | Meaning |
|------|---------|
| **N JC** | How many plan lines sit on this machine |
| **plan Xh** | Sum of estimated hours (full need) |
| **left Yh** | Sum of remain hours after **this machine’s** logged production |

Visible week cards can be fewer than “plan” — earlier days outside the range may already have consumed hours.

### Update Manpower drawer

| Field | Meaning |
|-------|---------|
| **Required** | `est_hours` for that plan line |
| **Allotted** | `logged_hours` (this machine) + manpower hours painted to this JC — **never above Required** |
| **Free** | Hours still free to plan for this JC |

**Running** = current FIFO target JC on that machine.  
**Next** = following open JCs in board order once the current one is full / complete.

---

## 5. logged_hours — critical rule (final)

Production entries (`prod_entry`) feed remain hours.

| Rule | Detail |
|------|--------|
| Scope | **Per machine (plan line)** — Stage 2 time on machine B must **not** reduce Stage 1 remain on machine A |
| Soft-deleted rows | Ignored (`is_deleted = true`) |
| Net hours | From `shift_start` → `shift_end` (TIMESTAMP), with lunch so a full day shift matches Settings net hours (e.g. 10h) |

API sets `logged_hours` on each plan row from entries where `entry.machine = plan.maccode`.

---

## 6. Shift-end cron → `prod_entry` (final)

**File:** `backend/src/jobs/production/prodEntry.cron.js`

Runs every minute (IST) + short lookback + on server start.

### When a row is created

1. Shift **end time** has already passed (today or lookback days).
2. Manpower exists for that `date + shift + machine`.
3. No existing entry for same `machine + docdt + shift`.
4. Plan line on that machine is **planning / running / hold** only — **never pending**.
5. JC is required — **no null-JC** System rows.

### Progressive hours

```text
need   = qty × cycle math for this machine (planqty / cavity / cycle)
logged = sum of this JC’s entries on this machine only
hours  = min(shift.hours, remain)
```

If remain &lt; full shift → `shift_end` shortened.  
`created_by = System`.

### Manual Production Entry

Unchanged: user form still creates/edits entries; Target / Loose / OK qty are calculated and read-only where designed.

---

## 7. How to read “what is correct”

| Question | Answer |
|----------|--------|
| Why is the same JC on NF and T-2? | Different **stages** (plan lines). Pending on later machines until prior stage completes. |
| Why does the calendar show Waste / No JC yet? | Remain for the current JC is used up; operators are still booked. Use **+ next** when setting_allow allows. |
| Why does sidebar say 3 JC but I only see one JC this week? | Sidebar = **all** plan lines’ total plan/left. Calendar week = FIFO paint on **visible** manpower cells only. |
| Board Load Wise vs Comfort? | Only **column order** changes; data and FIFO rules stay the same. |
| Drawer Allotted vs calendar 10h cards? | Allotted = logged + **all** manpower slices for that JC on the machine (including days outside the current scroll). |

---

## 8. Key files

| Area | Path |
|------|------|
| Board + Calendar page | `frontend/.../job-card-board/Page.js` |
| FIFO / remain / manpower helpers | `frontend/.../job-card-board/board.js` |
| Calendar UI | `frontend/.../job-card-board/JobCardReportCalendar.js` |
| Manpower drawer | `frontend/.../job-card-board/ShiftOpDrawer.js` |
| Plan list + `logged_hours` | `backend/.../plan/controllers/plan.controller.helpers.js` |
| Shift-end cron | `backend/.../jobs/production/prodEntry.cron.js` |
| Shift net hours | `backend/.../core/lib/utils/shift/shiftHours.util.js` |
| Manual entry form | `frontend/.../production-entry/EntryModal.js` |

---

## 9. Ops checklist

1. Restart **backend** after cron / `logged_hours` changes.  
2. Hard-refresh **frontend** (Board + Calendar).  
3. Confirm Settings → Shifts: `hours`, `end_time`, `setting_allow`, `active_days`.  
4. Manpower must exist for the date/shift before Calendar paints a JC or cron writes `prod_entry`.
