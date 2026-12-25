# RM Store — `rmstore_in_process_shop_floor` (live shop floor table)

**One row per coil that is out on the shop floor right now.**
A coil gets a row when it goes out (Store Out) and loses it when it is used up, rejected or comes back (Store In).

- Nobody writes this table from code or by hand — **DB triggers** keep it up to date.
- In-Process Request → **Pending** tab shows this table as it is.
- Server restart → the table is emptied and refilled from all out coils, so it always repairs itself.

Related: [in-process-request.md](./in-process-request.md) (page flow) · DB / migration: `backend/src/migrations/v5.2.16/5.2.16.md`.

---

## Columns

| Column | Meaning | Comes from |
|--------|---------|------------|
| `coilno` (PK) | coil number | coil table |
| `mrn_uid` · `qty` | MRN and current qty of the coil | coil table |
| `out_uid` | Store Out that sent the coil out | coil table |
| `jc` · `machine` | job card / machine of that Store Out | Store Out entry + Issue Request job card |
| `rjc` · `rmachine` | reassign target job card / machine (empty = not reassigned) | latest **approved** reassign request **after** this Store Out |
| `datec` | when the coil went to the shop floor (Store Out time) | Store Out entry |
| `datee` | last refresh | `NOW()` |

Pending tab: Job Card = `rjc` if set, else `jc` · Machine = `rmachine` if set, else `machine` · Out UID shows **R** when `rjc` is set.

---

## Example — one coil from start to end

Coil `RM_26_100_1`, qty 500.

| # | Action on screen | Shop floor table | Kind |
|---|------------------|------------------|------|
| 1 | Store Out to **JC-A**, machine **M1** | row added: `qty 500 · jc JC-A · machine M1 · rjc —` | **ADD** |
| 2 | Issue Request job card JC-A machine changed M1 → **M2** | same row: `machine M2` | **EDIT** |
| 3 | Reassign request **JC-A → JC-B** approved | same row: `rjc JC-B · rmachine M3` → Pending shows JC-B, Out UID **R** | **EDIT** |
| 4 | That reassign request deleted | same row: `rjc` / `rmachine` cleared → back to JC-A | **EDIT** |
| 5 | Consume request approved (coil fully used) | row **removed** — coil is no longer out | **DELETE** |
| 6 | That consume request deleted (mistake) | row **added back** — coil is out again | **ADD** |
| 7 | Coil rejected, or leftover received by **Store In** | row **removed** | **DELETE** |

Short version:

> Store Out → row **added**. Reassign / machine / Store Out change → row **updated**.
> Consume / reject / Store In → row **removed**. Undo (delete that request) → row **comes back**.

---

## How one refresh works

Every trigger calls the same function for the affected coil(s): `rmstore_shop_floor_refresh(coilno)`.

```
1. DELETE this coil's row
2. Is the coil  status = 'out'  and has an out_uid ?
     yes → INSERT the row again with fresh values (qty, jc, machine, rjc, rmachine …)
     no  → nothing (row stays removed)
```

So an "edit" is really *remove + add again with fresh data* — the row can never be stale or half-updated.

---

## The 4 triggers — what starts a refresh

| Trigger | Table | Fires on | Refreshes | Typical action |
|---------|-------|----------|-----------|----------------|
| `tr_rmstore_sf_coil` | `rmstore_coil_table` | insert · delete · update of `coil_no_uid`, `mrn_uid`, `qty`, `out_uid`, `status` | that coil | Store Out, consume, reject, Store In, qty change |
| `tr_rmstore_sf_ipr` | `rmstore_in_process_request` | insert · update · delete (any column) | every coil of the request (`coilno`, or each coil in `json` for a multi-coil request) | reassign approved / unapproved / deleted, any request change |
| `tr_rmstore_sf_out` | `rmstore_out_entry` | update of `pjobcardno`, `issue_uid`, `approved_at`, `is_deleted` | every coil of that Store Out | Store Out edited, approved or deleted |
| `tr_rmstore_sf_jc` | `rmstore_issue_request_job_card` | insert · update of `pjobcardno`, `macname`, `is_deleted` | every shop floor coil whose `jc` or `rjc` is that job card | machine changed on the Issue Request |

Job card match ignores the `JC-` prefix and case (`rmstore_jc_key`): `JC-14311`, `jc 14311` and `14311` are the same.

---

## Rules to remember

- **Only `status = 'out'` coils with an `out_uid`** have a row. No other check.
- **Reassign counts only if approved** and approved **after** the coil's latest Store Out — an old reassign from an
  earlier trip does not stick to a new Store Out.
- Two reassigns approved → the **latest** one wins.
- An **unapproved** request does not change anything on this table (it only shows on the Register tab).
- Never edit this table by hand — the next refresh would overwrite it anyway. Fix the source (coil / request / Store Out)
  and the row follows.

---

## Check / repair

```sql
-- rows = coils out (both numbers equal)
SELECT (SELECT COUNT(*) FROM rmstore_in_process_shop_floor) AS shop_floor,
       (SELECT COUNT(*) FROM rmstore_coil_table
         WHERE LOWER(COALESCE(status, 'active')) = 'out' AND out_uid IS NOT NULL) AS out_coils;

-- 4 triggers present
SELECT tgname FROM pg_trigger WHERE tgname LIKE 'tr_rmstore_sf_%';

-- one coil
SELECT * FROM rmstore_in_process_shop_floor WHERE coilno = 'RM_26_100_1';

-- refresh one coil by hand (same as a trigger)
SELECT rmstore_shop_floor_refresh('RM_26_100_1');
```

Full refill without a restart: `node src/backfills/rmstoreInProcessShopFloorSync.js` (from `backend/`; `--dry-run` to preview).

---

## Code

| What | File (under `backend/src/`) |
|------|-----------------------------|
| Table (CREATE only) | `apps/rmstore/lib/config/tables/in-process-request/in_process_shop_floor.table.js` |
| Refresh function + 4 triggers | `apps/rmstore/lib/config/tables/db/shopFloorTriggers.table.js` |
| Refill on boot / manual | `backfills/rmstoreInProcessShopFloorSync.js` |
| Pending tab API (`POST /in-process-requests/pending-shop-floor`) | `apps/rmstore/modules/in-process-request/models/inProcessShopFloor.model.js` |
| Pending tab UI | `frontend/src/apps/rmstore/modules/in-process-request/Page.js` |
