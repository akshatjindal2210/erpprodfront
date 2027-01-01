# RM Product Master

Page /rmstore RM Product Master · Permission `rm_product_master`

## Sample

| Field | Value |
|---|---|
| Code | `RM-TEST-01` |
| Name | `Wire 5.5 mm` |

## Page features

Table: Code · Name. Filters: Status. Search: Code, name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Code · Name. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (RM-TEST-01, Wire 5.5 mm) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `RM-TEST-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/rm-products/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "code": "RM-TEST-01", "name": "Wire 5.5 mm" } ] }
```
