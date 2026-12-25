# RM In-Process Request — schema sample data

Target tables (structure in `backend/.../tables/in-process-request/`):

- `rmstore_in_process_request` — Register (one row per request)
- `rmstore_in_process_shop_floor` — Pending tab cache (shop-floor snapshot)

Migration: `backend/src/migrations/v5.2.16/03_rmstoreInProcessRequest.js` (any old layout → final table + shop floor refill)  
Shop-floor manual CLI: `backend/src/backfills/rmstoreInProcessShopFloorSync.js`  
Note: the API still returns `ipr_uid` + `coils[]`; the persistence layer folds rows into that shape.

---

## `rmstore_in_process_request`

| Rule | Detail |
|------|--------|
| Primary key | `docno` — one row per request |
| Coils | One coil → `coilno` on the row. More coils (reject lot) → `coilno = ''`, `qty_*` = totals, `json` = coil list |
| `type` / `typecode` | `consume` 1 · `balance` 2 · `reassign` 3 · `reject_coil` 4 · `reject_lot` 5 · `return` 6 |
| Qty | `qty_receive` issued · `qty_consume` used on machine · balance = `qty_receive − qty_consume` |
| `balance` | Consume with leftover — leftover goes to Store In. Full consume stays `consume` |
| `rjc` / `rqty` | Reassign only — target job card and qty moved to it |
| `docfile` | Reject lot only — attachment names |
| `reason` | Reject coil / reject lot only |

| type | coilno | mrn_uid | qty_receive | qty_consume | jc | machine | json | docfile | rjc | rqty | remark | reason |
|------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| consume | yes | yes | yes | yes | yes | yes | null | null | null | null | yes | null |
| balance | yes | yes | yes | yes | yes | yes | null | null | null | null | yes | null |
| reassign | yes | yes | yes | yes | yes | yes | null | null | yes | yes | yes | null |
| reject_coil | yes | yes | yes | yes | yes | yes | 2+ coils | null | null | null | yes | yes |
| reject_lot | `''` | yes | total | 0 | shared | shared | yes | yes | null | null | yes | yes |

### 1 — Partial consume, balance Store In pending (`docno = 501`)

Approve: received 1000, consume 400, balance 600 → `type = balance`, `stage = pending_store_in`.

| docno | type | typecode | coilno | mrn_uid | qty_receive | qty_consume | jc | machine | stage | isapp |
|------:|------|:-:|--------|---------|----------:|------------:|----|---------|-------|----------|
| 501 | balance | 2 | MRN24_12_3_45 | uid-mrn-8842 | 1000.000 | 400.000 | JC-14158 | BF-3 | pending_store_in | true |

After Store In receive: `stage = store_in_done` (same `docno`).

### 2 — Full consume (`docno = 502`)

| docno | type | typecode | coilno | qty_receive | qty_consume | stage |
|------:|------|:-:|--------|----------:|------------:|-------|
| 502 | consume | 1 | MRN24_08_1_12 | 850.000 | 850.000 | consumed |

### 3 — Reassign (`docno = 503`)

| docno | type | typecode | coilno | qty_receive | qty_consume | jc | machine | rjc | rqty | stage |
|------:|------|:-:|--------|----------:|------------:|----|---------|-----|-----:|-------|
| 503 | reassign | 3 | MRN24_12_3_46 | 500.000 | 200.000 | JC-14158 | BF-3 | JC-14200 | 300.000 | consumed |

### 4 — Reject coil (`docno = 504`)

| docno | type | typecode | coilno | mrn_uid | qty_receive | qty_consume | stage | reason | remark |
|------:|------|:-:|--------|---------|----------:|------------:|-------|--------|--------|
| 504 | reject_coil | 4 | MRN24_12_3_47 | uid-mrn-8842 | 420.000 | 0 | pending_store_out | Surface defect | After QC fail |

### 5 — Reject lot (`docno = 505`, two coils → one row)

| docno | type | typecode | coilno | mrn_uid | qty_receive | json | docfile | reason |
|------:|------|:-:|--------|---------|----------:|------|---------|--------|
| 505 | reject_lot | 5 | `''` | uid-mrn-9901 | 580.000 | *(2 coils)* | `["<uuid>.pdf"]` | Lot off-spec |

```json
[{ "coilno": "MRN24_12_9_01", "mrn_uid": "uid-mrn-9901", "qty_receive": 300, "qty_consume": 0 },
 { "coilno": "MRN24_12_9_02", "mrn_uid": "uid-mrn-9901", "qty_receive": 280, "qty_consume": 0 }]
```

`docno` stays unique. Per-coil readers use `IPR_LINES_SQL`, which turns this row back into one line per coil.

### Linked documents

Auto follow-up documents point at their source through `remark` (e.g. `AUTO_FROM_CONSUME:501`) — no separate column.

### Column order

Sheet columns → `stage` → audit: `userc` · `datec` (create) · `usere` · `datee` (edit) · `isapp` · `usera` · `datea` (approve) ·
`isdel` · `userd` · `dated` (delete). API responses still use `created_at` / `approved` / … names.

---

## `rmstore_in_process_shop_floor`

| Rule | Detail |
|------|--------|
| One row | Per coil while it is out on the shop floor — the IPR **Pending** tab reads it |
| Primary key | `coilno` |
| Live | DB triggers refresh the row on every issue, consume, balance, reassign, reject, Store In, delete |
| Not stored | Item / heat / vendor (from MRN via `mrn_uid`), FG item (from job card) |

### Sample — three coils on Pending

| coilno | mrn_uid | qty | out_uid | jc | machine | rjc | rmachine | datec |
|--------|---------|----:|--------:|----|---------|-----|----------|---------------|
| MRN24_12_3_45 | uid-mrn-8842 | 600.000 | 2201 | JC-14158 | BF-3 | JC-14200 | NF-2-11B | 2026-03-23 09:15:00 |
| MRN24_12_3_50 | uid-mrn-8842 | 1200.000 | 2205 | JC-14158 | BF-3 | NULL | NULL | 2026-03-23 10:30:00 |
| MRN24_08_1_15 | uid-mrn-7710 | 350.000 | 2199 | JC-14001 | H-11-M10 | NULL | NULL | 2026-03-22 16:00:00 |

- First row was reassigned: Pending shows `JC-14200` / `NF-2-11B` (target).
- Fully consumed, received back in store, or rejected → the row is removed at once.

- `qty` is current shop-floor weight (e.g. 600 after partial consume on docno 501).

---

## Flow link (docno 501)

```text
Shop floor cache              Register (docno 501)
MRN24_12_3_45  qty=1000   →   (issued to JC-14158 / BF-3)
        ↓ approve partial consume (400 used, 600 balance)
MRN24_12_3_45  qty=600    →   row: type=balance, qty_receive=1000, qty_consume=400, stage=pending_store_in
        ↓ Receive Store In 600
cache row updated/removed →   stage=store_in_done; coil active in Unassigned, qty=600
```

---

## Backfill

Boot on v5.2.16 runs **03** (`03_rmstoreInProcessRequest.js`), every step a no-op once final:

1. Any old layout (legacy `coils` JSON, old `_line` table, old column names, one row per coil) → one row per `docno`
   (multi-coil → `json` list); consume with leftover → `balance`; drops `balance_qty`, `out_uid`, `reassign_macname`, `coils`.
2. Reject lot coils from `coil.ipr_uid` · `docfile` from `documents` · text `"null"` remarks → `NULL`.
3. Shop floor:
   - Set `rmstore_in_process_request_docno_seq` to `MAX(docno)` so new IPRs do not collide with migrated `docno`.
   - Refill one row per coil with `status = out`; triggers keep it live after that.

```bash
cd backend
node src/backfills/rmstoreInProcessShopFloorSync.js --dry-run
node src/backfills/rmstoreInProcessShopFloorSync.js
```

---

## Related docs

- [in-process-request.md](./in-process-request.md) — module flow  
- [5.2.16.md](../../../backend/src/migrations/v5.2.16/5.2.16.md) — migration & column notes
