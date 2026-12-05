# Production — End-to-End Workflow

**Scope:** How Production pages connect, which databases they use, and which columns matter.  
**Related:** [production-planning-code-flow.md](./production-planning-code-flow.md) · [production-planning-flow.md](./production-planning-flow.md) · [production-entry.md](./production-entry.md) · [job-card-board.md](./job-card-board.md)

---

## 1. Big picture

```
Engineering masters (machine / process / item-process / attributes)
        ↓
Maintain Job Card  →  prod_jc + prod_plan
        ↓
Production Planning (Board · Calendar · Table · Pending · Register)
        ↓
  prod_plan_mp (operators + ss/se)
  prod_plan_log (Start / Hold / Complete / Extend)
  prod_plan_mp_log (manpower audit)
        ↓
Production Entry (optional shop floor)  →  prod_entry
        ↓
Bins / locations / shortage / tooling / dashboard (supporting)
```

**Hard split:** Planning duration and Done hours come from **`prod_plan_log` + manpower**.  
Production Entry is a **separate** qty / run booking product. Planning does **not** auto-create Entry rows.

---

## 2. Pages involved

| UI page (frontend module) | Permission module | Primary job |
|---------------------------|-------------------|-------------|
| **Maintain Job Card** (`modules/jc`) | `production_job_card` | Create / approve JC; seed plan lines |
| **Job Card Board** (`modules/job-card-board` → Board tab) | `production_planning` | Machine queue; Start / Hold / Complete / Extend; reorder |
| **Calendar** (same module → Calendar) | `production_planning` | Manpower cells; past log paint; future FIFO |
| **Plan Table** (same module) | `production_planning` | Tabular plan lines |
| **Pending** (Hold / Extend tray) | `production_planning` | Accept / Reject requests |
| **Register** (Plan History / MP log) | `production_planning` | Audit Start–Hold–Complete; pending Hold/Extend Edit · Approve · Delete; MP log on Calendar |
| **Production Entry** (`modules/production-entry`) | entry module | Manual run qty / times (`prod_entry`) |
| **Manpower** (`modules/manpower`) | (legacy / related) | Operator helpers where still used |
| **Bin / Bin Manage / Location** | production masters | Storage / tray flow |
| **Shortage** | production shortage | Shortage visibility |
| **Tooling** | tooling | Tooling approval on JC |
| **Dashboard** | production dashboard | Summary views |

Board + Calendar + Table + Pending + Register share one SPA surface under Production Planning (`job-card-board/Page.js`).

---

## 3. Databases (tables) — why each exists

| Table | Why it exists | Owned by |
|-------|---------------|----------|
| **`prod_jc`** | One job card header (prime item, qty, approval, tooling) | Maintain Job Card |
| **`prod_plan`** | One scheduling line per process × machine on a JC (status, queue, estimates, act window) | Planning |
| **`prod_plan_mp`** | Who works which machine on which date/shift; frozen shift clocks | Calendar manpower |
| **`prod_plan_log`** | Immutable-ish event ledger for Board actions and session duration | Board / Done / past paint |
| **`prod_plan_mp_log`** | Audit trail when manpower is added / changed / cleared | Calendar Register |
| **`prod_entry`** | Shop-floor production booking (qty, bins, run timestamps) | Production Entry |
| **`mst_shifts`** (Settings) | Live shift master (codes, start/end, lunch, setting_allow, active_days) | Settings → copied into MP as `ss`/`se` on save |
| **`eng_machine_master` / process / attributes** | Machines, processes, attribute scope | Engineering |

Supporting: holidays (calendar greying), HRMS employees (operator picker), IMS item codes (RM wire display).

---

## 4. Column reference by table

### 4.1 `prod_jc` — job card header

| Column | Type (concept) | Retrieved / used for |
|--------|----------------|----------------------|
| `docno` | PK | Internal id |
| `pjobcardno` | unique JC no | Join key everywhere |
| `jobcarddt` | date | Floor for scheduling; “cannot occupy before JC date” |
| `itemdcode` | int | Prime item |
| `status` / `status_code` | text / smallint | JC-level status (1…5) |
| `planqty` | numeric | Plan quantity |
| `approved` / `approved_by` / `approved_at` | bool + audit | Only approved JCs appear on Board |
| `tooling_*` | tooling gate | Tooling approval |
| `is_deleted` | soft delete | Filters |

### 4.2 `prod_plan` — plan line (Board card)

| DB column | API / UI name | Retrieved / used for |
|-----------|---------------|----------------------|
| `docno` | `docno` / plan id | Updates, log `plandoc`, Extend |
| `pjobcardno` | job card | Card label; joins |
| `proccode` | process | Stage / process name |
| `maccode` | machine | Column / calendar row |
| `stageno` | stage | Stage gates (Start / Complete) |
| `status` | status | pending / planning / running / hold / complete |
| `rmitemdcode` | `rm_itemdcode` | RM wire (IMS) |
| `rmqty` | `rm_qty` | RM KG |
| `seq` | `queue_seq` | Board FIFO order |
| `setupmin` / `runmin` | setup / run min | Est hours; Extend adds to run |
| `actstart` / `actend` | `act_start` / `act_end` | Actual window; Pl. Dt actual |
| audit `datec`/`userc`/`datee`/`usere`/`datea`/`usera` | — | Create / edit / authorize |

**Not stored:** `sys_start` / `sys_end` — computed on read (`applyLiveSystemDates`).

**Derived on read (not DB columns):** `est_hours`, `done_min`, `logged_hours` (from Entry when present), `pl_*` schedule kinds, hold metrics.

### 4.3 `prod_plan_mp` — manpower cell

| Column | Meaning | Why |
|--------|---------|-----|
| `docno` | PK | Linked from `prod_plan_log.mpdocno` |
| `mac` | Machine | Calendar row key |
| `plandate` | Date of cell | Grid X axis |
| `shiftno` | Shift index (1…N) | Grid Y / shift column |
| **`ss`** | Shift **start** TIME | Snapshot so later master edits do not rewrite history |
| **`se`** | Shift **end** TIME | Same; used for session ∩ window paint |
| `emp` / `empname` | Operators | Who is booked |
| audit cols | who / when | Traceability |

**Short names:** `ss` = shift start, `se` = shift end. Do not use `shift_start` / `sstart` on this table.

### 4.4 `prod_plan_log` — Board / session ledger

| Column | Meaning | Why |
|--------|---------|-----|
| `docno` | PK | Register row |
| `action` | start / hold / hold_request / complete / extend… | Event type |
| `plandoc` | → `prod_plan.docno` | Which card |
| `min` | Session or request minutes | Extend ledger + Activity Log (past/Consume use `ts` ∩ MP) |
| `ts` | Event timestamp | Session bounds (prefer over `datec`) |
| `seq` | Queue position at event | Context |
| `mpdocno` | → `prod_plan_mp.docno` | Which manpower cell was “current” |
| `note` | Free text | Extend hours, remarks |
| `oaction` | Previous action | Register “from → to” |
| `approved` | null / true / false | Pending Hold / Extend |
| audit cols | save metadata | `datec` = row save time |

### 4.5 `prod_plan_mp_log` — manpower audit

| Column | Meaning |
|--------|---------|
| `action` | add / update / delete (and related) |
| `mpdocno` | Manpower row |
| `mac` / `emp` | Machine / operator snapshot |
| `note` / `approved` | Context |
| audit cols | Who / when |

### 4.6 `prod_entry` — Production Entry (separate)

| Column | Meaning | Planning use? |
|--------|---------|---------------|
| `docdt` | Entry date | Optional remain via `logged_hours` |
| `jc` | Job card | Join |
| `shift` | Shift no | Display |
| `shift_start` / `shift_end` | Run **TIMESTAMP** | Entry duration (not MP `ss`/`se`) |
| `machine` | Machine | Per-machine logged hours |
| `prd_qty` / `ok_qty` / `rej_qty`… | Qty | Complete tolerance if entries exist |
| `bin` / operators / QC | Shop floor | Entry only |
| `is_deleted` | Soft delete | Ignored when summing |

Planning Hold / Complete **do not** insert here.

### 4.7 Settings shifts (master)

| Field | Use |
|-------|-----|
| `start_time` / `end_time` | Copied into MP as **`ss` / `se`** on occupy |
| `lunch` / net hours | Est / capacity helpers |
| `setting_allow` | Waste / next-JC rules |
| `active_days` | Which weekdays the shift runs |

---

## 5. Page → data flow

### 5.1 Maintain Job Card

1. User creates / edits JC → `prod_jc`.  
2. On authorize / save plan → rows in `prod_plan` (per stage × machine).  
3. Board only lists **approved** JCs.

### 5.2 Board

1. `POST /plan/table` → `prod_plan` (+ JC + machine/process names) + live dates + `done_min` from log.  
2. Start → update status + `prod_plan_log` (`start`, `ts`, `mpdocno` via `findCurrentMpDocno`).  
3. Hold → `hold_request` → Pending → approve → `hold` + `min` (painted minutes).  
4. Complete → authorize → `complete` + `act_end` + queue tidy.  
5. Drag → `POST /plan/reorder` updates **`seq` only**.

### 5.3 Calendar

1. Shifts from Settings; cells from `POST /plan/shift-op/get` → `prod_plan_mp` (`ss`/`se`).  
2. **Past** JC paint: `prod_plan_log` sessions ∩ each cell’s `ss`–`se`.  
3. **Future** paint: FIFO remain on open queue.  
4. Save operators → insert MP + `prod_plan_mp_log`; store **`ss`/`se`** from shift meta.  
5. MP mutate → SA all · `calendar_mp_today` today+future · others future only.

### 5.4 Pending / Register

- Pending: `prod_plan_log` rows with `approved IS NULL` for hold/extend requests → **Approve** (Accept / Reject).  
- Register (Board): full notes; pending Hold/Extend rows also support **Edit** · **Approve** · **Delete** (same extend APIs).  
- Register (Calendar): manpower log only (no Hold/Extend actions).  
- Export/copy match on-screen columns (`min`, `ts`, `oaction`, notes).

### 5.5 Production Entry

- Independent CRUD on `prod_entry`.  
- May feed `logged_hours` for remain displays when entries exist.  
- Not required for Board Done or calendar past paint.

---

## 6. Cross-cutting rules

| Topic | Rule |
|-------|------|
| FIFO actions | Only first **open** card in a machine column |
| Stage gates | Start needs prior stage Running/Hold/Complete; Complete needs priors Complete |
| Attribute scope | Filters **visible** machines; does not replace add/authorize |
| Manpower dates | SA all · `calendar_mp_today` today+future · others future |
| Done hours | Log paint → minutes → UI hours (`min / 60`) |
| No shift-end cron | Duration only from Start → Hold/Complete |
| Clock naming on MP | **`ss` / `se`** only |

---

## 7. Quick SQL checks

```sql
-- Manpower clocks
SELECT docno, mac, plandate, shiftno, ss, se, emp
FROM prod_plan_mp
ORDER BY docno DESC
LIMIT 20;

-- Recent board sessions
SELECT docno, action, plandoc, min, ts, mpdocno, oaction, approved
FROM prod_plan_log
ORDER BY COALESCE(ts, datec) DESC
LIMIT 20;
```

---

## 8. Doc index

| Doc | Contents |
|------|----------|
| This file | Pages + tables + columns + why |
| [production-planning-code-flow.md](./production-planning-code-flow.md) | File/function map + runtime flow |
| [production-planning-flow.md](./production-planning-flow.md) | Permissions, lifecycle, APIs |
| [job-card-board.md](./job-card-board.md) | Board / Calendar UX rules |
| [production-entry.md](./production-entry.md) | Entry module only |
| [v5.2.9 migration notes](../../../../backend/src/migrations/v5.2.9/5.2.9.md) | Schema / ops for this cut |
