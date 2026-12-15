# Engineering Item Process (`eng_item_process`) — full flow

One table, one row per item. Used by **Prime Process Master**, **Finish Process Master**, Maintain JC, and Production Entry.

Related shorter note (RM picker only): [prime-process-rm.md](./prime-process-rm.md)
Same MID process in more than one stage (setting `eng_repeat_mid_process`): [repeat-process-stage.md](../production/repeat-process-stage.md)

---

## 1. Schema (current)

**Table:** `eng_item_process`  
**PK:** `item_dcode` (API `id` = same number)

| Column                | Type          | Meaning                                                       |
|-----------------------|---------------|---------------------------------------------------------------|
| `item_dcode`          | int PK        | IMS item dcode                                                |
| `rm_items`            | jsonb `[]`    | Plan RM list (prime). Not nested inside process JSON          |
| `prime_process`       | jsonb / null  | Prime stages + connecting. Shape: `{ stages, connecting? }`   |
| `finish_process`      | jsonb / null  | Finish stages + end. Shape: `{ stages, connecting? }`         |
| `is_approved`         | bool          | **Row-level** Approved / Pending (not inside JSON)            |
| `approved_by`         | text          | Who approved                                                  |
| `approved_at`         | timestamp     | When approved                                                 |
| `is_deleted` / audit  | …             | Soft delete + created/updated                                 |

**Process JSON must not store** `is_approved` / `approved_by` / `approved_at`. Those are row columns only. Saves strip leftover keys if present.

**Old shape (pre v5.2.10):** separate rows with `id` + `type` (1=prime, 2=finish) + `process`. Boot migration reshapes to one row / item.

---

## 2. How prime vs finish is chosen

Not detected from the row. Fixed by **which screen / route** is called:

| UI | Permission / entity | Controller | `PROCESS_TYPE` | Column read/write |
|----|---------------------|------------|----------------|-------------------|
| Engineering → Prime Process Master | `eng_prime_item_master` | `primeProcess` | `PRIME` (1) | `prime_process` |
| Engineering → Finish Process Master | `eng_finish_process_master` | `fgProcess` | `FG` (2) | `finish_process` |

```js
// controller factory
export const primeProcess = itemProcessController(PROCESS_TYPE.PRIME);
export const fgProcess    = itemProcessController(PROCESS_TYPE.FG);

// mapPlanRow
const process = type === PRIME ? r.prime_process : r.finish_process;
is_approved = r.is_approved === true; // always row columns
```

FE endpoints: `…/prime-item-master/*` and `…/finish-process-master/*`.

---

## 3. Approval rules (single outer columns)

| Situation | `is_approved` / by / at |
|-----------|-------------------------|
| RM-only row (both process cols null) — backfill | `true` / `system` (or master) / now → list shows **Approved**, not Pending |
| First save / edit of prime or finish process | Reset → **Pending** (`false`, null, null) |
| Approve action | Set `true` + by + at |
| Revoke approve | Set `false`, clear by/at |
| Soft delete | Cleared |

**Same `item_dcode` with both prime + finish filled (self-prime):** one shared approval flag. Editing either side resets the row to Pending. Normal data = prime item row has only `prime_process`; finish item row has only `finish_process` → no clash.

---

## 4. List / get / save / approve / delete

### List

- **Prime:** `listMasterRows(PRIME)` — all non-deleted eng rows whose IMS `primitemdcode === item_dcode` (true primes), including **RM-only** (no `prime_process` yet). Status from row `is_approved`.
- **Finish:** only rows with `finish_process IS NOT NULL`.

UI: Approve disabled until a process exists (`process_summary`). Delete allowed for RM-only (soft-delete).

### Get

1. `findPlans({ type, id|item_dcode })` — needs that process column non-null.  
2. Else (Prime only): `getEngRow` → RM-only row with `process: null`, row approval.  
3. Else 404 / empty shell for add.

### Save (create / update)

- Prime: `savePrime` → validates prime item, RM snapshot, stages, connecting (CONNECTIVITY) → writes `prime_process` + `rm_items` → Pending.  
- Finish: `saveFg` → requires **approved** prime plan for that item’s prime → writes `finish_process` → Pending.  
- Body: `{ id?, item_dcode, process: { stages, connecting_process_id }, rm_items? }`  
- API `id` = `item_dcode`.

### Approve

`setPlanApproval` → updates **row** `is_approved` / `approved_by` / `approved_at` only if that type’s process column is set.

### Delete

- **Prime:** block if any finish item (IMS prim) still has finish process; else clear `prime_process` (+ RM) or soft-delete if no finish on same row.  
- **Finish:** clear `finish_process` or soft-delete; resets row approval.  
- RM-only prime delete: soft-delete OK.

---

## 5. Boot migrations (v5.2.10, every restart while version = 5.2.10)

Files (alpha order):

1. **`engItemProcessRmUnionBackfill.js`**
   - Reshape old `id`/`type`/`process` → new PK shape (once). Soft-deleted old rows do **not** resurrect process onto an alive sibling.
   - Pull any JSON-embedded approval onto row columns; strip keys from JSON.
   - Sync RM from `rmstore` master production:
     - Insert missing items as **RM-only + Approved**.
     - If both processes null → refresh `rm_items` + keep Approved.
     - If process exists → **do not** overwrite eng `rm_items` or approval.

2. **`engItemProcessRmUnionCsv.js`**
   - Fill `prime_process` / `finish_process` from CSV **only when column is NULL** (no UI clobber).
   - Data: `migrations/v5.2.10/data/prime.csv` (and `finish.csv` if present).
   - On fill → row **Approved** (keep audit; else `system` / NOW).
   - Heal: CSV-identical process still Pending → Approved (fixes earlier Pending seed).

Manual:

```bash
node …/engItemProcessRmUnionBackfill.js [dry]
node …/engItemProcessRmUnionCsv.js [prime|finish] [dry]
```

---

## 6. Engineering UI flow

### Prime Process Master

1. List shows primes (incl. RM-only Approved).  
2. New / Edit: pick **prime item** → RM (eng or Item RM Master prefill) → stages → machines → Connecting → Save → Pending.  
3. Approve → Approved.  
4. Edit after approve → Pending again.

### Finish Process Master

1. List only items with finish process.  
2. Save requires prime process **saved + approved**.  
3. Stages / End → Save → Pending → Approve.

FE shared drawer: `process-mapping/ItemProcessModal.js`, pages under `prime-item-master` / `finish-process-master`.

---

## 7. Production consumers

### Maintain Job Card

- `findPrimeIdsByItems` → primes with `prime_process` + (optional) `is_approved`.  
- `loadPrimeProcesses` / stages from `prime_process`.  
- RM wire from eng `rm_items` (`planRmByPrimeItems`, no store fallback on JC path).  
- `checkPrimeAndFinish`: prime must have process + row approved; finish items must have `finish_process` + row approved (if config requires finish).

### Production Entry (Next Process route)

- Plan stages from JC → prime **connecting** → finish stages / end.  
- `resolveFinishPlanItemDcode(item)`: finish on that dcode, else first finish under same IMS prime.  
- Pass the **entry item** dcode when possible (not only JC prime).

### Shortage

May still read RM from RM Store production (legacy). JC SoT for plan RM = eng `rm_items`.

---

## 8. Key backend files

| Path | Role |
|------|------|
| `…/lib/config/tables/item-process/item_process.table.js` | CREATE + ensure columns |
| `…/item-process/models/itemProcess.model.js` | All CRUD, list, stages, approval, RM helpers |
| `…/item-process/controllers/itemProcess.controller.js` | HTTP for prime + fg |
| `…/prime-item-master/routes/…` | Routes → `primeProcess` |
| `…/finish-process-master/routes/…` | Routes → `fgProcess` |
| `migrations/v5.2.10/engItemProcessRmUnionBackfill.js` | Reshape + RM sync |
| `migrations/v5.2.10/engItemProcessRmUnionCsv.js` | CSV fill-null |
| `production/…/jc/models/jobCard.model.js` | `checkPrimeAndFinish`, load prime stages |
| `production/…/entry/services/entry.service.js` | Entry process route |

---

## 9. Key frontend files

| Path | Role |
|------|------|
| `engineering/lib/config/endpoints.js` | Prime / finish API URLs |
| `engineering/modules/process-mapping/ItemProcessPage.js` | List, Approve/Delete guards |
| `engineering/modules/process-mapping/ItemProcessModal.js` | Drawer |
| `engineering/modules/prime-item-master/*` | Prime screen |
| `engineering/modules/finish-process-master/*` | Finish screen |

---

## 10. End-to-end happy path

```
RM Store master production
        │ boot backfill
        ▼
eng_item_process (RM-only, Approved)
        │ user opens Prime Master → Edit/Add process → Save
        ▼
prime_process set, is_approved = false (Pending)
        │ Approve
        ▼
is_approved = true
        │ Finish Master → Save finish for child item
        ▼
finish_process on finish item_dcode, Pending → Approve
        │
        ▼
Maintain JC / Entry use approved prime (+ finish) + eng rm_items
```

---

## 11. Smoke checklist

1. Restart backend on v5.2.10 → reshape (if old) + RM upsert + CSV null-fill.  
2. Prime list count ≈ master primes (RM-only included); status Approved without process.  
3. Save prime process → Pending; Approve → Approved; Edit → Pending.  
4. Finish save blocked until prime approved; then Pending → Approve.  
5. SQL: process JSON has no `is_approved`; row columns hold approval.  
6. Restart again → eng-edited `rm_items` / process not overwritten.  
7. JC create with items → `checkPrimeAndFinish` passes when both approved.  
8. Entry Next Process shows connecting + finish/end when finish plan exists.

---

## 12. Do / don’t

| Do | Don’t |
|----|--------|
| Treat API `id` as `item_dcode` | Expect old serial `id` / `type` column |
| Put approval only on row columns | Put approval inside process JSON |
| Expect shared approval if same dcode has both processes | Assume separate prime/finish approval flags |
| Rely on boot CSV only for empty process cols | Expect CSV to overwrite UI every boot |
