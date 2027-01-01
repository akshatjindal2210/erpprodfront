# Job Card Board & Calendar — Final Flow

**Module:** `production_planning`  
**Routes:** Board + Calendar under Production → Production Planning  
**Related:** [production-planning-flow.md](./production-planning-flow.md) · [process-filter-and-machine-move.md](./process-filter-and-machine-move.md) · [production-planning-code-flow.md](./production-planning-code-flow.md) · [system-end-consume-calendar.md](./system-end-consume-calendar.md) · [production-workflow.md](./production-workflow.md) · [production-entry.md](./production-entry.md) · [formula.md](../formula.md)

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
Board  →  Start / Hold / Complete  (status + prod_plan_log sessions)
        ↓
Calendar → assign manpower (prod_plan_mp: machine + date + shiftno + ss/se)
        ↓
Past paint = plan_log sessions ∩ MP shift windows; future = FIFO remain
        ↓
Done hours = prod_plan_log paint (not prod_entry)
        ↓
Production Entry (separate module) — optional shop-floor qty booking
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

### Order (`queue_seq`) + live dates

- Column / FIFO order = `queue_seq` (not rewritten system dates on drag).
- Drag updates **one** row via `POST /plan/reorder` (fractional mid — `queue_seq` only).
- `sys_start` / `sys_end` come from API live pack — API field names only, not DB columns.
- **Board UI sort** (`sortBoardColumn`): Running top → open by `queue_seq` → Complete last.
- **Calendar FIFO** (`sortPlanFifo`): open by `queue_seq` only (Complete last) — do **not** pin Running (avoids “Manpower / No JC” when Running starts later).
- Reorder toasts: `BOARD_REORDER_MSG` in `board.js` (keep in sync with `plan.model.js`).

### FIFO actions

- Only the **first open** card in a machine column can **Start** / **Hold** / **Extend** / **Complete**.
- **Start:** previous stage Running \| Hold \| Complete. **Complete:** all earlier stages Complete (anyone incl. SA).
- **Complete** = module **Add** (same as Start). SA may skip PE qty gate only. Stage Complete order still applies to everyone. See [module-crud-meaning.md](./module-crud-meaning.md).
- **Running** card itself cannot be dragged until Hold; other open cards may still reorder (Running must remain the top prefix).
- **Complete** cannot be moved.
- Drag to another machine only within that item's Product Master machines for the same stage and process. See [process-filter-and-machine-move.md](./process-filter-and-machine-move.md).
- View drawer: **RM Wire** = IMS `item_code` from `prod_plan.rm_itemdcode` (fallback to first JC stage that has wire); **RM Qty (KG)** = `rm_qty`.

### Confirm popups (Start / Hold / Complete / Extend)

Reuse shared `DeleteModal` (Yes / No + optional remark). Visual **tone** matches the action:

| Action | Tone | Board effect |
|--------|------|--------------|
| **Start** | Emerald + Play | Status → Running immediately |
| **Hold** | Amber + Pause | Sends `hold_request` — board stays Running until Approve |
| **Complete** | Slate + check | Status → Complete (SA) |
| **Extend** | Violet + Timer | `ExtendPlanDrawer` (hours + remark) → `extend_request` pending |

Remark is **optional**. Ctrl+S confirms when the modal is open.

### Load numbers on a column header

`N JC · S (Hh)` = sum of **estimated** shifts/hours for plan lines on that machine (full need), not only what is visible in the current week.

---

## 3b. Pending + Register (Hold / Extend)

Tabs on the same Board page: **Pending** (default) · **Register**.

### Pending tray

- Lists `hold_request` / `extend_request` with `approved IS NULL`.
- Toolbar **Approve** (Ctrl+A) → Accept / Reject drawer.
- **Hold** drawer = amber; **Extend** drawer = violet. Accept applies board change; Reject leaves board unchanged.

### Register (Board plan log)

- Full note text (wrap, no `…` truncate).
- Pending Hold / Extend rows enable toolbar: **Edit** · **Approve** · **Delete**.
- Other actions (Start / Complete / approved Hold / etc.) → buttons stay disabled.
- **Approve** needs `authorize` (same as Pending). **Edit** = add/edit/authorize. **Delete** = delete/authorize.
- Edit: change Extend hours and/or remark before approve. Delete: Yes/No confirm → remove pending log row (board unchanged).

| API | Role |
|-----|------|
| `POST /plan/extend` | Create Hold or Extend request |
| `POST /plan/extend/pending` | Pending list |
| `POST /plan/extend/approve` · `/reject` | Accept / Reject |
| `POST /plan/extend/update` | Edit pending hours / remark |
| `POST /plan/extend/delete` | Delete pending request |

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

## 6. Shift-end cron — removed

`prodEntry.cron.js` / `initProdEntryCron` deleted. Planning does **not** auto-create `prod_entry` at shift end.

Duration for Board / Calendar Done comes from `prod_plan_log` Start → Hold / Complete (`ts`, `min`, `mpdocno`).  
Manual Production Entry form is unchanged (separate product).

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
| Extend request drawer | `frontend/.../job-card-board/ExtendPlanDrawer.js` |
| Pending Hold / Extend | `frontend/.../job-card-board/ExtendPendingPanel.js` |
| Register (plan / MP log) | `frontend/.../job-card-board/PlanHistoryRegister.js` |
| Confirm popup tones | `frontend/.../ui/common/modals/DeleteModal.js` (`tone`: start \| hold \| complete \| extend \| danger) |
| Plan list + `logged_hours` | `backend/.../plan/controllers/plan.controller.helpers.js` |
| Plan log / Done minutes | `backend/.../plan/services/planLog.service.js` |
| Hold / Extend request · approve · edit · delete | `backend/.../plan/services/planExtend.service.js` |
| Stage Complete order | `backend/.../plan/utils/schedule/planSchedule.js` (`assertStageCompleteOrder`) |
| Shift net hours | `backend/.../core/lib/utils/shift/shiftHours.util.js` |
| Manual entry form | `frontend/.../production-entry/EntryModal.js` |

---

## 9. Ops checklist

1. Restart **backend** after plan-log / manpower / `logged_hours` / extend routes changes.  
2. Hard-refresh **frontend** (Board + Calendar + Pending + Register).  
3. Confirm Settings → Shifts: `hours`, `end_time`, `setting_allow`, `active_days`.  
4. Manpower must exist for the date/shift before Calendar can paint a JC on that cell.  
5. Hold → Pending or Register → Approve → board shows Hold; Register Edit/Delete only on pending rows.
