# Production Entry — changes summary

Module: `PRODUCTION > PRODUCTION ENTRY`  
Paths: `frontend/.../production-entry/`, `backend/.../modules/entry/`

**Board / Calendar / shift-end cron (how entries feed remain hours):** [job-card-board.md](./job-card-board.md)

### Shift-end cron (final rules)

- File: `backend/src/jobs/production/prodEntry.cron.js`
- Creates `prod_entry` when a shift ends (IST), from Calendar manpower + active plan line (**planning / running / hold** only).
- `logged_hours` for Board/Calendar are **per machine** (not all stages summed).
- Target / Loose / OK on the manual form are calculated; Target / Loose / OK inputs are read-only where designed.

---

## What was done

### 1. CRUD (create / update / delete)
- **Update** was append-only (`updateEntry` → `createEntry`) — every edit created a **new DOC row**.
- Fixed: **in-place `UPDATE`** on same `docno`.
- **Delete**: soft-delete (`is_deleted = true`); list hides deleted rows.
- FE: `entryService` uses `idKey: "docno"` for update/delete.

### 2. DB — `prod_entry` (`entry.table.js`)
Structure only (`CREATE TABLE IF NOT EXISTS`). No migrate/ALTER.

| Column | Type | Notes |
|--------|------|--------|
| `docdt` | `DATE` | Entry / plan date (separate) |
| `shift` | `SMALLINT` | Shift index (1, 2, …) |
| `shift_start` / `shift_end` | `TIMESTAMP` | Actual run **date + time** |
| `dept` | `SMALLINT` | `0` = Production, `1` = Job Work |
| `qc_person_id` / `qc_person` | text | QC person |
| qty / audit / soft-delete | standard IMS | |

> Drop old table manually if it still has `TIME` on shift columns, then restart backend so new schema is created.

### 3. Form (`EntryModal.js`)
- Date (`docdt`) separate from start/end datetime.
- Start day locked to **Date**; end = **same day or +1** (overnight).
- If end clock ≤ start clock → end day auto **+1**.
- Shift dropdown: **code only** (`A`, `B`, …) — no time in label.
- Multi operator + single QC; blank produce/reject by default.
- Save sends `shift_start` / `shift_end` as `YYYY-MM-DD HH:MM:SS`.

### 4. List (`Page.js`) — IMS style
- Compact `text-[11px]`, same slate color (no green OK qty).
- **Shift** column: settings **name** (`A` / `B`) via API `shift_name`.
- **Remark** column added.
- Audit: Created By/At, Updated By/At (`auditPair`).

### 5. Backend model (`entry.model.js`)
- Helpers: `ymd`, `stamp`, `normalizeRow`, shared `writeParams`.
- Create / update / delete clean paths (no `??` + `||` syntax crash).
- List enriches rows with `shift_name` from active shifts.

---

## Key files

| File | Role |
|------|------|
| `backend/.../entry/entry.table.js` | Table structure |
| `backend/.../entry/models/entry.model.js` | CRUD + normalize |
| `backend/.../entry/controllers/entry.controller.js` | HTTP |
| `frontend/.../production-entry/Page.js` | List + columns |
| `frontend/.../production-entry/EntryModal.js` | Add / Edit form |
| `frontend/.../lib/services/entry.js` | API client |

---
