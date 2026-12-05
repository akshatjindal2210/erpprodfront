# Item RM → `eng_item_process` (impact scan)

**Date:** 2026-04-04  
**Scope:** RM Store stops owning Item RM. Source of truth is Engineering table `eng_item_process`.  
**Status of this change:** RM Store list / Issue Request / IPR / Coil FG lookup now **read** Engineering. Create / Edit / Approve / Delete on RM Store Item RM Master are **removed**.

Related Engineering doc: [eng-item-process.md](../engineering/eng-item-process.md)

---

## 1. Simple picture

| Before | After |
|--------|--------|
| FG ↔ RM lived in `rmstore_master_production` | FG ↔ RM lives in `eng_item_process.rm_items` |
| RM Store Item RM Master had full CRUD | RM Store Item RM Master is **view only** |
| Issue Request / IPR / Coil FG used RM Store table | Same flows use Engineering table (via same model helpers) |
| Row key often `production_id` | Row key is `item_dcode` |

**Who writes RM now:** Engineering → Prime Process Master (saves `rm_items` on `eng_item_process`).  
**Who only reads RM:** RM Store Item RM list, Issue Request, In-Process Request, Coil FG enrich.

---

## 2. Source of truth

### New table (Engineering)

**`eng_item_process`**

| Column | Use for Item RM |
|--------|-----------------|
| `item_dcode` | PK — one row per item |
| `rm_items` | JSONB array of RM wires |
| `is_approved` | Treated as “approved mapping” for Issue / IPR |
| `is_deleted` | Soft delete |

Live check (this DB): **397** non-deleted rows with non-empty `rm_items`, all approved — same count as the old master.

### Old table (RM Store) — still in schema

**`rmstore_master_production`**

- Still created on boot (`production_master.table.js`).
- Still filled / kept by migration `engItemProcessRmUnionBackfill.js` (copies RM **into** Engineering).
- **RM Store runtime reads no longer use this table** after the model switch.
- Do **not** drop it until Engineering + Production shortage stop using it as a fallback (see §6).

---

## 3. What we changed (and why)

### Backend — read path

| File | Change | Why |
|------|--------|-----|
| `backend/src/apps/rmstore/modules/production/models/productionMaster.model.js` | All reads go to `ENGINEERING_TABLES.ITEM_PROCESS`. Maps `is_approved` → `approved`. Dropped insert/update/delete. Sort/filter by `item_dcode`. | Single source for RM; no more `production_id` SQL. |
| `backend/src/apps/rmstore/modules/production/utils/erpItems.js` | Added `fgLabelMap()` for FG code/desc from IMS. | Engineering row has no `item_code` / `item_desc` columns. |
| `backend/src/apps/rmstore/modules/production/controllers/productionMaster.controller.js` | Only `list` + `get` by `item_dcode`. Removed create/update/delete. | Screen is view-only; writes belong in Engineering. |
| `backend/src/apps/rmstore/modules/production/routes/productionMaster.routes.js` | Removed `/create`, `/update`, `/delete` routes. | Match controller. |
| `backend/src/apps/rmstore/modules/issue-request/controllers/issueRequest.controller.js` | Still calls `findProductions` (now Engineering). Removed legacy create by `production_id` only. | Issue Request must resolve RM from Engineering; legacy path could not use serial safely. |

### Frontend — Item RM Master

| File | Change | Why |
|------|--------|-----|
| `frontend/src/apps/rmstore/modules/master/production/Page.js` | View-only list. No New / Edit / Approve / Delete. Row id = `item_dcode`. Removed Production ID column. | CRUD moved to Engineering. |

### Not rewritten yet (still old names / dead code)

| File | Note |
|------|------|
| `frontend/src/apps/rmstore/modules/master/production/ProductionModal.js` | Still has create/update UI — **not opened** by Page anymore. |
| `frontend/src/apps/rmstore/lib/services/production.js` | Still exposes `create` / `update` / `delete` — routes are gone (will 404). |
| `frontend/src/apps/rmstore/modules/issue-request/IssueRequestModal.js` | Still keeps `production_id` in row state; API no longer returns it (always null). Harmless noise. |

---

## 4. Full consumer scan

### A. Already on `eng_item_process` (via productionMaster.model)

| Module | How it uses RM | Break if Engineering RM missing / not approved? |
|--------|----------------|--------------------------------------------------|
| **Item RM Master** (list/get) | Lists rows with non-empty `rm_items` | Empty list |
| **Issue Request** | `resolveProductionForItem` → approved `rm_items` by `item_dcode` / code | Cannot create / edit IR for that FG (“no approved production to RM mapping”) |
| **In-Process Request** | Same `findProductions` + `findApprovedFgItemsForRmWire` / `findApprovedProductionRowsLite` | Reassign JC picker empty; mapping errors |
| **Coil Finder FG enrich** | `findProductionFgForRmWire` | FG code blank when coil has no JC FG |

### B. Still reading `rmstore_master_production` (outside this RM Store switch)

| Module | File | Risk |
|--------|------|------|
| **Engineering** optional fallback | `itemProcess.model.js` → `planRmByPrimeItems(..., { storeFallback: true })` | Prefills RM from old table if eng row empty. OK for transition; wrong long-term. |
| **Production Shortage** | `primeItemShortage.js` (two queries) | Shortage still shows RM from **old** table. If eng is updated and old table is stale → **wrong / missing wire on shortage**. |
| **Boot migration** | `engItemProcessRmUnionBackfill.js` | Still copies master → eng. Needed until eng is the only writer forever. |

### C. Permission / nav / logs (no table read)

| Area | Status |
|------|--------|
| Portal module `rm_production_master` | Still exists — used for **view** on RM Store list + helpers |
| Activity logs | Old logs use serial `entity_id`; new RM Store CRUD logs stop (no create/update/delete from RM Store) |
| `moduleTableMap` | Still maps `rm_production_master` → `rmstore_master_production` (stale for dashboard/notify field resolve) |
| `crudModules.js` | Still lists `production_id` — unused by Item RM controller now |

---

## 5. Impact — what users will see

### Works (with eng data present)

- Open **RM Store → Item RM Master** → see FG + RM (from Engineering).
- Create **Issue Request** → mapping loads from Engineering by job-card item.
- **IPR reassign** job-card list filtered by wire → Engineering RM list.
- Coil Finder may show FG from Engineering when coil has no JC FG.

### Stops / changes

| Behaviour | What happens | Fix |
|-----------|--------------|-----|
| New / Edit / Approve / Delete on RM Store Item RM | Buttons gone; API create/update/delete removed | Use **Engineering → Prime Process Master** |
| Old Postman / script posting `/production/create|update|delete` | 404 / route missing | Call Engineering APIs instead |
| Legacy IR body `{ production_id, coils }` without `job_cards` | Rejected: “Add at least one job card” | Always send `job_cards` with `itemdcode` |
| Expecting `production_id` in list/get | Field absent (eng has no serial) | Use `item_dcode` |
| Edit RM only in old master table | RM Store UI cannot write; eng may not match if someone updates DB by hand | Write only through Engineering |

### Real issue risk (important)

1. **Two tables can disagree**  
   Eng is source for RM Store flows. Shortage still reads old master. If someone changes RM only in Engineering, Shortage can show old wires until Shortage is switched too.

2. **Approval flag is shared on eng row**  
   `is_approved` is one flag for the whole `eng_item_process` row (process + RM). Un-approving a prime process also makes Issue Request treat the mapping as not approved.

3. **Soft-delete / clear RM in Engineering**  
   Deleting or clearing prime RM in Engineering removes the mapping from Issue Request immediately (by design). Old IR rows still keep their saved `item_dcode` + RM snapshot on the job card.

4. **`production_id` vs `item_dcode` mix-up**  
   Never treat old serial as `item_dcode`. Some serials collide with other items’ dcodes (see earlier exploration). Current code uses `item_dcode` only for lookups.

---

## 6. Remaining work (recommended order)

1. **Production Shortage** — switch both `MASTER_PRODUCTION` queries in `primeItemShortage.js` to `eng_item_process`.  
2. **Engineering fallback** — stop `storeFallback` to `MASTER_PRODUCTION` once eng is complete.  
3. **Cleanup FE dead code** — delete or gut `ProductionModal.js`; trim `production.js` service to list/get.  
4. **Cleanup IR modal** — drop unused `production_id` fields.  
5. **Config** — point `moduleTableMap` / `crudModules` at eng (or mark module view-only).  
6. **Later release** — stop writing to `rmstore_master_production`; then drop table + `production_id` sequence after one release of dual-write off.

Do **not** drop `rmstore_master_production` in the same release as the RM Store read switch while Shortage + migration + eng fallback still read it.

---

## 7. API contract (RM Store production)

| Method | Route | Body | Response |
|--------|-------|------|----------|
| POST | `/api/rmstore/production/list` | filters / search / sort (`item_dcode`, `approved`, …) | Rows from eng + live FG labels |
| POST | `/api/rmstore/production/get` | `{ item_dcode }` (or `id`) | One row |
| POST | `/api/rmstore/production/create` | — | **Removed** |
| POST | `/api/rmstore/production/update` | — | **Removed** |
| POST | `/api/rmstore/production/delete` | — | **Removed** |
| Helpers | `/production-items|rm-items|prd-run-jc/helper` | unchanged | ERP helpers |

Approval filter uses eng column `is_approved`, exposed as `approved` for the FE.

---

## 8. Test checklist

- [ ] Item RM Master list shows same items as Engineering rows with RM.
- [ ] Issue Request: pick JC → RM dropdown matches eng `rm_items`.
- [ ] Issue Request: unapproved eng row → clear “not approved” error.
- [ ] IPR reassign: wire only shows JCs for FGs that map that wire in eng.
- [ ] Coil Finder: shop-floor coil without JC FG still gets FG from eng when possible.
- [ ] Confirm New/Edit/Approve/Delete are gone on RM Store Item RM.
- [ ] Engineering save/approve of RM → appears on RM Store list after refresh.
- [ ] (Until §6.1) Shortage may still show old-master RM — verify separately.

---

## 9. Cleanup pass (after first switch)

| Fix | Why |
|-----|-----|
| `findProductions` / `findProduction` always attach FG labels | Without search, `item_code` was blank (breaking IR display / code match if merge skipped) |
| Strip `production_id` from Issue Request controller + modal | Always null from eng; noise only |
| FE service + endpoints = list/get only; delete `ProductionModal.js` | CRUD routes already removed |
| Remove unused imports in `productionErpHelpers.controller.js` | Dead imports |

Live smoke: 397 approved eng rows; list/get/search return `item_code`; wire → FG lookup works.

---

## 10. One-line summary

**RM mapping now lives in Engineering (`eng_item_process`). RM Store only displays it and uses it for Issue / IPR / Coil FG. Do not edit RM on RM Store. Switch Production Shortage next, then drop the old table later.**
