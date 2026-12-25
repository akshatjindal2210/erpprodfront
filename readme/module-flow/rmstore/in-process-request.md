# In-process Request

What happens to a coil after it is issued to the shop floor: consume, return to store, reassign to another job card,
or reject. Two tabs on one page — **Pending** (coils on the shop floor now) and **Register** (all requests).

|            |                                                                                     |
|------------|-------------------------------------------------------------------------------------|
| UI         | `/rmstore/dashboard/in-process-request`                                             |
| Permission | `rm_issue_request` (Store In receive: `rm_inventory_inwards`)                       |
| FE         | `frontend/src/apps/rmstore/modules/in-process-request/` (`Page.js`, `InProcessRequestModal.js`, `UpdateCoilStatusForm.js`) |
| FE service | `frontend/src/apps/rmstore/lib/services/inProcessRequest.js`                        |
| BE         | `backend/src/apps/rmstore/modules/in-process-request/`                              |
| Tables     | `rmstore_in_process_request` (Register) · `rmstore_in_process_shop_floor` (Pending, live) |
| Columns    | [in-process-request-schema-examples.md](./in-process-request-schema-examples.md)    |
| Migration  | `backend/src/migrations/v5.2.16/03_rmstoreInProcessRequest.js` ([5.2.16.md](../../../../backend/src/migrations/v5.2.16/5.2.16.md)) |

---

## Flow

```mermaid
flowchart TD
  SO[Store Out: coil issued to job card] -->|coil status = out<br/>trigger| SF[(shop_floor row)]
  SF --> P[Pending tab]
  P -->|double-click / New| M[Update Coil Status modal]
  M -->|save| R[(in_process_request rows<br/>isapp = false)]
  R --> REG[Register tab]
  REG -->|Approve| A{type}
  A -->|consume| C[coil consumed<br/>row leaves shop floor]
  A -->|balance| SI[stage pending_store_in<br/>Store In receives leftover]
  A -->|reassign| RJ[coil stays out<br/>shop floor rjc / rmachine = target, OUT UID shows R]
  A -->|reject_coil / reject_lot| RJT[stage pending_store_in or pending_store_out<br/>→ Store Out to vendor]
  SI -->|complete-store-in| ST[coil back in store<br/>row leaves shop floor]
```

Every coil / request / Store Out / job card change fires a DB trigger that refreshes that coil's shop floor row —
the Pending tab is always live; nothing is cached on the client. Full add / edit / delete example:
[in-process-shop-floor.md](./in-process-shop-floor.md).

---

## Pending tab — coils on the shop floor

| | |
|---|---|
| API | `POST /in-process-requests/pending-shop-floor` `{ page, limit, search }` |
| BE | `inProcessShopFloor.model.js` → `findPendingShopFloor` |
| Source | `rmstore_in_process_shop_floor` (one row per coil while it is out) + MRN (item / heat / vendor) + job card (FG item) |
| FE fetch | `Page.js` → `fetchRows` → `fetchAllListPages(getPendingShopFloor)` — all pages, then client search / sort |

**Columns**

| Column | Field | From |
|--------|-------|------|
| Job Card | `pjobcardno` | `rjc` when reassigned, else `jc` |
| FG Item | `fg_item_code` | job card of the displayed JC |
| Machine | `macname` | `rmachine` when reassigned, else `machine` |
| Shop Floor | `shop_floor_at` | `datec` (Store Out time) |
| Coil No · MRN · Qty | `coil_no_uid` · `mrn_uid` · `qty` | shop floor row |
| RM Item · Description · Heat No | `item_code` · `item_desc` · `heat_no` | MRN |
| Out UID | `out_uid` — shows **R** when `rjc` is set (reassigned; tooltip `JC → target · Out n`) | shop floor row |

**Actions**: select + **New** (or double-click) opens **Update Coil Status** for that coil (needs `add`).
Unapproved requests are **not** listed here — they are on the Register tab.

---

## Register tab — all requests

| | |
|---|---|
| API | `POST /in-process-requests/list` `{ page, limit, filters }` |
| BE | `findInProcessRequests` → `findInProcessRequestsTabular` (rows grouped by `docno`) → `buildIprListFromFoldedRows` |
| FE fetch | first page painted at once, remaining pages appended in the background; search runs on the client |

**Filters (sent to the API)**

| UI | Filter |
|----|--------|
| From / To date | `from_date` / `to_date` on `datec` |
| Status | `approved: true / false` (`isapp`) |
| Type | `request_type: rejection / store_in` or `type: consume / reassign / …` |

The API returns the request in the app shape: `ipr_uid` (= `docno`), `coils[]`, `reassign_jc`, `remarks`,
`approved` / `approved_by` / `approved_at`, `created_*`, `updated_*` — mapped from the DB columns
(`isapp/usera/datea`, `userc/datec`, `usere/datee`). DB `balance` rows show as `consume`.

**Actions**: View (`/get`) · Edit (`/update`) · Approve (`/approve`, needs `authorize`) · Delete (`/delete`, soft).

---

## Types

| DB `type` (`typecode`) | UI | The row (one per request) holds |
|------------------------|----|------------------------|
| `consume` (1) | Full Consume | `qty_receive` = `qty_consume` |
| `balance` (2) | Return (leftover → Store In) | `qty_receive` > `qty_consume` |
| `reassign` (3) | Reassign | `rjc` target JC · `rqty` qty moved |
| `reject_coil` (4) | Reject coil | `reason` |
| `reject_lot` (5) | Reject lot (every coil of the MRN) | `coilno = ''` · lot totals · `json` coil list · `reason` · `docfile` |
| `return` (6) | Standalone Store In | — |

### Update Coil Status — Return qty

| Mode | Field | Result |
|------|--------|--------|
| Full Consume | — | Entire coil consumed |
| **Return** | **Return qty** = amount to Store In | saved as `balance` → `pending_store_in` |
| Reassign | Consumed qty on current JC | Balance stays on shop floor on target JC |

Do not treat the Return field as consumed qty.

---

## What each action writes

| Action | `rmstore_in_process_request` | Coil / shop floor |
|--------|------------------------------|-------------------|
| Create | one row (`docno`), `isapp = false`, `userc / datec`; 2+ coils → `json` list | — |
| Edit | header fields; coils changed → same row, coil columns / `json` rewritten (never deleted); `usere / datee` | — |
| Approve consume | `isapp / usera / datea`, `stage = consumed` | coil `consumed` → shop floor row removed |
| Approve balance | `stage = pending_store_in` | coil waits for Store In |
| Approve reassign | `isapp`, `rjc`, `rqty` | coil stays `out` → shop floor `rjc / rmachine` set (R) |
| Approve reject | `stage = pending_store_in` (on shop floor) or `pending_store_out` | coil `rejected`, `ipr_uid = docno` → shop floor row removed |
| Store In receive | `stage = store_in_done` | coil back in store → shop floor row removed |
| Delete | `isdel / userd / dated` (soft) | approved effects reverted → shop floor row comes back if the coil is out again |

---

## Linking

- Per-coil readers (Coils, journey search, Store Out, shop floor trigger) use `IPR_LINES_SQL` (`models/iprLegacySql.js`) —
  one line per coil, also for a multi-coil `json` row. Issue Request uses `IPR_LEGACY_SQL` — the old
  `ipr_uid` / `coils` / `reassign_jc` shape. Production Entry reads the shop floor table.
- Store Out queue: approved rejects with `stage = pending_store_out`.
- Store In queue: approved `balance` / `return` / reject rows with `stage = pending_store_in`.
