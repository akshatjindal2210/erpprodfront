# Packing Standard

Page /ims Packing Standard · Permission `packing_standard`

## Sample

| Field | Value |
|---|---|
| Item | `FG-TEST-01` |
| Qty per box | `100` |

## Page features

Table: Item · Qty / box. Filters: Item. Search: Item. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item · Qty / box. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (FG-TEST-01, 100) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Item | Only matching rows | |
| 7 | Search `FG-TEST-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/packing-standard/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "item": "FG-TEST-01", "qty_per_box": "100" } ] }
```
